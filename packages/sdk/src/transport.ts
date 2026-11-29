import { IngestPayload, IngestResponse } from "./types";

export interface TransportOptions {
  endpoint: string;
  apiKey: string;
  timeoutMs: number;
  debug: boolean;
  maxRetries?: number;
  maxQueueSize?: number;
}

export interface TransportStats {
  pending: number;
  dropped: number;
  sent: number;
}

export class HttpTransport {
  private endpoint: string;
  private apiKey: string;
  private timeoutMs: number;
  private debug: boolean;
  private maxRetries: number;
  private maxQueueSize: number;
  private pendingRequests = new Set<Promise<any>>();
  private isClosed = false;
  private droppedCount = 0;
  private sentCount = 0;

  constructor(options: TransportOptions) {
    this.endpoint = options.endpoint.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs;
    this.debug = options.debug;
    this.maxRetries = options.maxRetries ?? 2;
    this.maxQueueSize = options.maxQueueSize ?? 100;
  }

  public getStats(): TransportStats {
    return {
      pending: this.pendingRequests.size,
      dropped: this.droppedCount,
      sent: this.sentCount
    };
  }

  public async send(payload: IngestPayload): Promise<IngestResponse | null> {
    return this.postJson<IngestResponse>("/api/v1/ingest/events", payload, true);
  }

  public async sendBatch(events: IngestPayload[]): Promise<any | null> {
    if (events.length === 0) return { status: "accepted", accepted: 0, results: [] };
    return this.postJson("/api/v1/ingest/events", { events }, true);
  }

  public async postJson<T = any>(
    routePath: string,
    body: unknown,
    logSuccess = false
  ): Promise<T | null> {
    if (this.isClosed) {
      if (this.debug) {
        console.warn("[TracePilot] Transport is closed. Request discarded.");
      }
      this.droppedCount++;
      return null;
    }

    if (this.pendingRequests.size >= this.maxQueueSize) {
      this.droppedCount++;
      if (this.debug) {
        console.warn(`[TracePilot] Transport queue full (limit: ${this.maxQueueSize}). Dropping event.`);
      }
      return null;
    }

    const sendPromise = this.performPostWithRetries<T>(routePath, body, logSuccess);
    this.pendingRequests.add(sendPromise);

    try {
      return await sendPromise;
    } finally {
      this.pendingRequests.delete(sendPromise);
    }
  }

  public async flush(timeoutMs = 2500): Promise<boolean> {
    if (this.pendingRequests.size === 0) {
      return true;
    }

    const allPending = Promise.all(Array.from(this.pendingRequests));
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        if (this.debug) {
          console.warn(`[TracePilot] Flush timed out after ${timeoutMs}ms with ${this.pendingRequests.size} pending requests.`);
        }
        resolve(false);
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
    });

    try {
      return await Promise.race([
        allPending.then(() => true),
        timeoutPromise
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  public async close(timeoutMs = 2500): Promise<boolean> {
    this.isClosed = true;
    return await this.flush(timeoutMs);
  }

  private parseRetryAfterMs(headerVal: string | null): number | null {
    if (!headerVal) return null;
    const secs = Number(headerVal);
    if (!isNaN(secs) && secs >= 0) {
      return Math.min(secs * 1000, 5000);
    }
    const targetDate = new Date(headerVal).getTime();
    if (!isNaN(targetDate)) {
      return Math.min(Math.max(0, targetDate - Date.now()), 5000);
    }
    return null;
  }

  private async performPostWithRetries<T>(
    routePath: string,
    body: unknown,
    logSuccess: boolean
  ): Promise<T | null> {
    const url = `${this.endpoint}${routePath}`;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
      }, this.timeoutMs);
      if (typeof timer.unref === "function") timer.unref();

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`
          },
          body: JSON.stringify(body),
          signal: controller.signal
        });

        clearTimeout(timer);

        if (response.ok) {
          const data = (await response.json()) as T;
          this.sentCount++;
          if (logSuccess && this.debug && data && typeof data === "object" && "incidentId" in data) {
            console.log(`[TracePilot] Incident accepted with ID: ${(data as any).incidentId}`);
          }
          return data;
        }

        // 429 rate-limit: honor Retry-After if retries remain
        if (response.status === 429 && attempt < this.maxRetries) {
          const retryAfter = this.parseRetryAfterMs(response.headers?.get?.("retry-after") || null);
          const backoffMs = retryAfter ?? Math.min(250 * Math.pow(2, attempt), 2000);
          if (this.debug) {
            console.warn(`[TracePilot] Rate limited (429). Retrying in ${backoffMs}ms...`);
          }
          await this.delay(backoffMs);
          continue;
        }

        // Non-retryable 4xx (400, 401, 403, 404, 413) must fail fast without endless retries
        if (response.status >= 400 && response.status < 500) {
          const errorText = await response.text().catch(() => "");
          if (this.debug) {
            console.warn(`[TracePilot] Request rejected (status ${response.status}):`, errorText);
          }
          if (response.status === 404 && routePath === "/api/v1/sdk/heartbeat") {
            return { status: "not_registered" } as unknown as T;
          }
          return null;
        }

        // 5xx server errors: exponential backoff with jitter
        if (attempt < this.maxRetries) {
          const base = Math.min(200 * Math.pow(2, attempt), 1500);
          const jitter = Math.floor(Math.random() * 60);
          const backoffMs = base + jitter;
          if (this.debug) {
            console.warn(`[TracePilot] Server returned ${response.status}. Retrying in ${backoffMs}ms...`);
          }
          await this.delay(backoffMs);
          continue;
        }

        return null;
      } catch (err: unknown) {
        clearTimeout(timer);

        if (attempt < this.maxRetries) {
          const base = Math.min(200 * Math.pow(2, attempt), 1500);
          const jitter = Math.floor(Math.random() * 60);
          const backoffMs = base + jitter;
          if (this.debug) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn(`[TracePilot] Network error (${msg}). Retrying in ${backoffMs}ms...`);
          }
          await this.delay(backoffMs);
          continue;
        }

        if (this.debug) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`[TracePilot] Failed to send request after ${attempt} retries: ${message}`);
        }
        return null;
      }
    }

    return null;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
