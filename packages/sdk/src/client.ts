import crypto from "crypto";
import os from "os";
import {
  Breadcrumb,
  CaptureOptions,
  IngestPayload,
  IngestResponse,
  SdkHeartbeatResponse,
  SdkRegisterResponse,
  SeverityLevel,
  TracePilotConfig,
  TraceSpanInput,
  UserContext
} from "./types";
import { HttpTransport, TransportStats } from "./transport";
import { Scope } from "./scope";
import {
  createExpressErrorHandler,
  createExpressRequestHandler
} from "./integrations/express";

const SDK_NAME = "@neeravgoyal/tracepilot-sdk";
const SDK_VERSION = "0.1.0";
const SENSITIVE_FIELD_REGEX = /^(password|token|secret|authorization|api_?key|cookie|credential)$/i;

function sanitizeObject(value: unknown): unknown {
  if (value === null || value === undefined || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sanitizeObject);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_REGEX.test(k)) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "object" && v !== null) {
      out[k] = sanitizeObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export class TracePilotClient {
  private config: Required<TracePilotConfig> | null = null;
  private transport: HttpTransport | null = null;
  private globalScope = new Scope(100);
  private isInitialized = false;
  private isConsoleHooked = false;
  private defaultInstanceId = `${os.hostname()}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private registrationPromise: Promise<SdkRegisterResponse | null> | null = null;
  private isRegistered = false;
  private uncaughtListener: ((error: Error) => void) | null = null;
  private unhandledRejectionListener: ((reason: unknown) => void) | null = null;
  private eventBatchBuffer: IngestPayload[] = [];

  /**
   * Initialize TracePilot client with configuration.
   * Preserves singleton instanceId and prevents duplicate timers on repeated calls.
   */
  public init(config: TracePilotConfig): void {
    const resolvedApiKey = config.apiKey ?? process.env.TRACEPILOT_API_KEY ?? "";
    const resolvedEndpoint =
      config.endpoint || process.env.TRACEPILOT_ENDPOINT || "http://localhost:4000";
    const resolvedServiceName =
      config.serviceName || process.env.TRACEPILOT_SERVICE || "default-service";
    const resolvedNamespace =
      config.namespace || process.env.TRACEPILOT_NAMESPACE || "default";
    const resolvedInstanceId =
      config.instanceId ||
      process.env.TRACEPILOT_INSTANCE_ID ||
      this.config?.instanceId ||
      this.defaultInstanceId;
    const resolvedRelease = config.release || process.env.TRACEPILOT_RELEASE || "1.0.0";
    const resolvedCommitSha =
      config.commitSha || process.env.TRACEPILOT_COMMIT_SHA || process.env.GIT_COMMIT || "";
    const resolvedEnv =
      config.environment || process.env.NODE_ENV || "development";
    const resolvedTimeout = config.timeoutMs ?? 3000;
    const resolvedDebug = config.debug ?? (resolvedEnv !== "production");
    const resolvedMaxBreadcrumbs = config.maxBreadcrumbs ?? 100;
    const resolvedMaxRetries = config.maxRetries ?? 2;
    const resolvedMaxQueueSize = config.maxQueueSize ?? 100;
    const resolvedHeartbeatMs = config.heartbeatIntervalMs ?? 30_000;
    const resolvedAutoRegister = config.autoRegister ?? true;
    const resolvedEnableHeartbeat = config.enableHeartbeat ?? true;
    const resolvedAutoBreadcrumbs = config.autoBreadcrumbs ?? { console: true };

    if (!/^https?:\/\//i.test(resolvedEndpoint)) {
      if (resolvedDebug) {
        console.warn(`[TracePilot] Invalid endpoint URL '${resolvedEndpoint}'. Must start with http:// or https://.`);
      }
    }

    this.stopHeartbeat();

    this.config = {
      apiKey: resolvedApiKey,
      endpoint: resolvedEndpoint,
      serviceName: resolvedServiceName,
      namespace: resolvedNamespace,
      instanceId: resolvedInstanceId,
      release: resolvedRelease,
      commitSha: resolvedCommitSha,
      environment: resolvedEnv,
      timeoutMs: resolvedTimeout,
      debug: resolvedDebug,
      maxBreadcrumbs: resolvedMaxBreadcrumbs,
      maxRetries: resolvedMaxRetries,
      maxQueueSize: resolvedMaxQueueSize,
      heartbeatIntervalMs: resolvedHeartbeatMs,
      autoRegister: resolvedAutoRegister,
      enableHeartbeat: resolvedEnableHeartbeat,
      autoBreadcrumbs: resolvedAutoBreadcrumbs
    };

    this.globalScope = new Scope(this.config.maxBreadcrumbs);
    if (config.serviceName || process.env.TRACEPILOT_SERVICE) {
      this.globalScope.setTag("service", resolvedServiceName);
    }

    if (!resolvedApiKey && this.config.debug) {
      console.warn("[TracePilot] Warning: Initialized without an API key. Events will not be transmitted.");
    }

    this.transport = new HttpTransport({
      endpoint: this.config.endpoint,
      apiKey: this.config.apiKey,
      timeoutMs: this.config.timeoutMs,
      debug: this.config.debug,
      maxRetries: this.config.maxRetries,
      maxQueueSize: this.config.maxQueueSize
    });

    if (this.config.autoBreadcrumbs?.console) {
      this.enableConsoleBreadcrumbs();
    }

    this.isInitialized = true;
    this.isRegistered = false;
    this.registrationPromise = null;

    if (resolvedApiKey && resolvedAutoRegister) {
      this.register().catch(() => {});
    }
    if (resolvedApiKey && resolvedEnableHeartbeat && resolvedHeartbeatMs > 0) {
      this.startHeartbeat();
    }
  }

  public getInstanceId(): string {
    return this.config?.instanceId || this.defaultInstanceId;
  }

  public getStats(): TransportStats {
    return this.transport?.getStats() || { pending: 0, dropped: 0, sent: 0 };
  }

  /**
   * Registers this SDK service & instance with the TracePilot backend (idempotent).
   */
  public async register(): Promise<SdkRegisterResponse | null> {
    if (!this.config?.apiKey || !this.transport) return null;
    if (this.registrationPromise) return this.registrationPromise;

    const payload = {
      serviceName: this.config.serviceName,
      namespace: this.config.namespace,
      environment: this.config.environment,
      instanceId: this.config.instanceId,
      sdkName: SDK_NAME,
      sdkVersion: SDK_VERSION,
      runtime: {
        language: "javascript",
        version: typeof process !== "undefined" ? process.version : "unknown",
        platform: typeof process !== "undefined" ? process.platform : undefined,
        arch: typeof process !== "undefined" ? process.arch : undefined,
        hostname: os.hostname()
      },
      release: this.config.release,
      ...(this.config.commitSha ? { commitSha: this.config.commitSha } : {})
    };

    this.registrationPromise = this.transport
      .postJson<SdkRegisterResponse>("/api/v1/sdk/register", payload)
      .then((res) => {
        if (res && res.status === "registered") {
          this.isRegistered = true;
        }
        return res;
      })
      .finally(() => {
        this.registrationPromise = null;
      });

    return this.registrationPromise;
  }

  /**
   * Sends a single authenticated heartbeat to update server-side lastHeartbeatAt.
   * Automatically triggers registration recovery if backend reports instance not registered.
   */
  public async sendHeartbeat(): Promise<SdkHeartbeatResponse | null> {
    if (!this.config?.apiKey || !this.transport) return null;

    if (!this.isRegistered) {
      await this.register();
    }

    const res = await this.transport.postJson<any>("/api/v1/sdk/heartbeat", {
      serviceName: this.config.serviceName,
      namespace: this.config.namespace,
      environment: this.config.environment,
      instanceId: this.config.instanceId,
      sdkVersion: SDK_VERSION,
      release: this.config.release,
      ...(this.config.commitSha ? { commitSha: this.config.commitSha } : {})
    });

    if (res && res.status === "not_registered") {
      this.isRegistered = false;
      await this.register();
      return await this.transport.postJson<SdkHeartbeatResponse>("/api/v1/sdk/heartbeat", {
        serviceName: this.config.serviceName,
        namespace: this.config.namespace,
        environment: this.config.environment,
        instanceId: this.config.instanceId,
        sdkVersion: SDK_VERSION,
        release: this.config.release,
        ...(this.config.commitSha ? { commitSha: this.config.commitSha } : {})
      });
    }

    return res as SdkHeartbeatResponse | null;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (!this.config || this.config.heartbeatIntervalMs <= 0) return;

    const scheduleNext = () => {
      if (!this.config || this.config.heartbeatIntervalMs <= 0) return;
      const base = this.config.heartbeatIntervalMs;
      const jitter = Math.floor((Math.random() - 0.5) * 0.2 * base);
      const delayMs = Math.max(100, base + jitter);
      this.heartbeatTimer = setTimeout(async () => {
        await this.sendHeartbeat().catch(() => {});
        if (this.heartbeatTimer) {
          scheduleNext();
        }
      }, delayMs);
      if (typeof this.heartbeatTimer.unref === "function") {
        this.heartbeatTimer.unref();
      }
    };

    scheduleNext();
  }

  public stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public setUser(user: UserContext | null): this {
    this.globalScope.setUser(user);
    return this;
  }

  public getUser(): UserContext | null {
    return this.globalScope.getUser();
  }

  public setTag(key: string, value: string): this {
    this.globalScope.setTag(key, value);
    return this;
  }

  public setTags(tags: Record<string, string>): this {
    this.globalScope.setTags(tags);
    return this;
  }

  public getTags(): Record<string, string> {
    return this.globalScope.getTags();
  }

  public setContext(key: string, value: unknown): this {
    this.globalScope.setContext(key, value);
    return this;
  }

  public setExtra(key: string, value: unknown): this {
    return this.setContext(key, value);
  }

  public getContext(): Record<string, unknown> {
    return this.globalScope.getContext();
  }

  public addBreadcrumb(breadcrumb: Breadcrumb): this {
    this.globalScope.addBreadcrumb(breadcrumb);
    return this;
  }

  public getBreadcrumbs(): Breadcrumb[] {
    return this.globalScope.getBreadcrumbs();
  }

  public clearBreadcrumbs(): this {
    this.globalScope.clearBreadcrumbs();
    return this;
  }

  public getScope(): Scope {
    return this.globalScope;
  }

  public configureScope(callback: (scope: Scope) => void): this {
    try {
      callback(this.globalScope);
    } catch (err) {
      if (this.config?.debug) {
        console.warn("[TracePilot] Error in configureScope callback:", err);
      }
    }
    return this;
  }

  public async withScope<T>(callback: (scope: Scope) => Promise<T> | T): Promise<T> {
    const childScope = this.globalScope.clone();
    return await callback(childScope);
  }

  public async captureException(
    error: unknown,
    options?: CaptureOptions
  ): Promise<IngestResponse | null> {
    return await this.captureExceptionWithScope(error, this.globalScope, options);
  }

  public async captureExceptionWithScope(
    error: unknown,
    scope?: Scope,
    options?: CaptureOptions
  ): Promise<IngestResponse | null> {
    try {
      this.ensureInitialized();

      if (!this.config?.apiKey) {
        if (this.config?.debug) {
          console.warn("[TracePilot] captureException skipped: No API key configured.");
        }
        return null;
      }

      if (error && typeof error === "object") {
        try {
          Object.defineProperty(error, "__tracepilot_captured", { value: true, enumerable: false, configurable: true });
        } catch {
          // Ignore non-extensible error
        }
      }

      const activeScope = scope || this.globalScope;
      const payload = this.buildPayload(error, activeScope, options);

      return await this.transport!.send(payload);
    } catch (err: unknown) {
      if (this.config?.debug) {
        console.warn("[TracePilot] Safe fallback caught error inside captureException:", err);
      }
      return null;
    }
  }

  /**
   * Queue an exception into a bounded memory batch and flush via flushBatch().
   */
  public queueException(error: unknown, options?: CaptureOptions): boolean {
    this.ensureInitialized();
    const maxBatch = this.config?.maxQueueSize ?? 100;
    if (this.eventBatchBuffer.length >= maxBatch) {
      return false;
    }
    const payload = this.buildPayload(error, this.globalScope, options);
    this.eventBatchBuffer.push(payload);
    return true;
  }

  public async flushBatch(): Promise<any | null> {
    if (!this.config?.apiKey || !this.transport || this.eventBatchBuffer.length === 0) {
      return null;
    }
    const batch = this.eventBatchBuffer.splice(0, 50);
    return await this.transport.sendBatch(batch);
  }

  /**
   * Send distributed trace spans associated with this service and instance.
   */
  public async captureSpans(spans: TraceSpanInput[]): Promise<any | null> {
    this.ensureInitialized();
    if (!this.config?.apiKey || !this.transport || spans.length === 0) {
      return null;
    }
    const formatted = spans.map((s) => ({
      traceId: s.traceId,
      spanId: s.spanId,
      parentSpanId: s.parentSpanId || null,
      serviceName: s.serviceName || this.config!.serviceName,
      name: s.name,
      startTime: s.startTime instanceof Date ? s.startTime.toISOString() : s.startTime,
      endTime: s.endTime instanceof Date ? s.endTime.toISOString() : s.endTime,
      statusCode: s.statusCode || "ok",
      statusMessage: s.statusMessage || null,
      attributes: sanitizeObject(s.attributes || {})
    }));

    return await this.transport.postJson("/api/v1/traces/spans", {
      environment: this.config.environment,
      instanceId: this.config.instanceId,
      spans: formatted
    });
  }

  public async captureMessage(
    message: string,
    level: SeverityLevel = "info",
    options?: CaptureOptions
  ): Promise<IngestResponse | null> {
    const syntheticError = {
      name: `Message:${level.toUpperCase()}`,
      message,
      stack: new Error().stack
    };

    const mergedOptions: CaptureOptions = {
      ...(options || {}),
      level,
      tags: {
        ...(options?.tags || {}),
        level
      }
    };

    return await this.captureException(syntheticError, mergedOptions);
  }

  public requestHandler() {
    return createExpressRequestHandler(this);
  }

  public errorHandler() {
    return createExpressErrorHandler(this);
  }

  public async flush(timeoutMs = 2500): Promise<boolean> {
    if (this.eventBatchBuffer.length > 0) {
      await this.flushBatch().catch(() => {});
    }
    if (!this.transport) {
      return true;
    }
    return await this.transport.flush(timeoutMs);
  }

  public async close(timeoutMs = 2500): Promise<boolean> {
    this.stopHeartbeat();
    if (typeof process !== "undefined" && process.off) {
      if (this.uncaughtListener) {
        process.off("uncaughtException", this.uncaughtListener);
        this.uncaughtListener = null;
      }
      if (this.unhandledRejectionListener) {
        process.off("unhandledRejection", this.unhandledRejectionListener);
        this.unhandledRejectionListener = null;
      }
    }
    if (this.eventBatchBuffer.length > 0) {
      await this.flushBatch().catch(() => {});
    }
    if (!this.transport) {
      return true;
    }
    return await this.transport.close(timeoutMs);
  }

  public installGlobalHandler(): void {
    if (typeof process !== "undefined" && process.on) {
      if (!this.uncaughtListener) {
        this.uncaughtListener = (error: Error) => {
          if (error && typeof error === "object" && (error as any).__tracepilot_captured) return;
          if (this.config?.debug) {
            console.error("[TracePilot] Uncaught Exception caught by global handler:", error);
          }
          this.captureException(error, { level: "critical" });
        };
        process.on("uncaughtException", this.uncaughtListener);
      }

      if (!this.unhandledRejectionListener) {
        this.unhandledRejectionListener = (reason: unknown) => {
          if (reason && typeof reason === "object" && (reason as any).__tracepilot_captured) return;
          if (this.config?.debug) {
            console.error("[TracePilot] Unhandled Rejection caught by global handler:", reason);
          }
          this.captureException(reason, { level: "error" });
        };
        process.on("unhandledRejection", this.unhandledRejectionListener);
      }
    }
  }

  public enableConsoleBreadcrumbs(): void {
    if (this.isConsoleHooked || typeof console === "undefined") {
      return;
    }

    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;

    let isCapturing = false;

    console.log = (...args: any[]) => {
      originalLog.apply(console, args);
      if (!isCapturing) {
        try {
          isCapturing = true;
          this.addBreadcrumb({
            category: "console",
            message: args.map(a => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
            level: "info"
          });
        } catch {
          // Ignore
        } finally {
          isCapturing = false;
        }
      }
    };

    console.warn = (...args: any[]) => {
      originalWarn.apply(console, args);
      if (!isCapturing) {
        try {
          isCapturing = true;
          this.addBreadcrumb({
            category: "console",
            message: args.map(a => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
            level: "warning"
          });
        } catch {
          // Ignore
        } finally {
          isCapturing = false;
        }
      }
    };

    console.error = (...args: any[]) => {
      originalError.apply(console, args);
      if (!isCapturing) {
        try {
          isCapturing = true;
          this.addBreadcrumb({
            category: "console",
            message: args.map(a => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" "),
            level: "error"
          });
        } catch {
          // Ignore
        } finally {
          isCapturing = false;
        }
      }
    };

    this.isConsoleHooked = true;
  }

  public isDebugEnabled(): boolean {
    return Boolean(this.config?.debug);
  }

  private ensureInitialized(): void {
    if (!this.isInitialized || !this.transport || !this.config) {
      this.init({});
    }
  }

  private buildPayload(
    error: unknown,
    scope: Scope,
    options?: CaptureOptions
  ): IngestPayload {
    let exceptionType = "Error";
    let message = "Unknown error";
    let stack: string | undefined;

    if (error instanceof Error) {
      exceptionType = error.name || error.constructor.name || "Error";
      message = error.message || String(error);
      stack = error.stack;
    } else if (typeof error === "string") {
      message = error;
    } else if (error && typeof error === "object") {
      const errObj = error as Record<string, unknown>;
      exceptionType = typeof errObj.name === "string" ? errObj.name : "CustomError";
      message = typeof errObj.message === "string" ? errObj.message : JSON.stringify(error);
      stack = typeof errObj.stack === "string" ? errObj.stack : undefined;
    }

    const runtimeVersion = typeof process !== "undefined" ? process.version : "unknown";
    const runtimePlatform = typeof process !== "undefined" ? process.platform : undefined;

    const payload: IngestPayload = {
      eventId: `evt_${crypto.randomBytes(12).toString("hex")}`,
      eventType: "exception",
      timestamp: new Date().toISOString(),
      environment: this.config?.environment || "development",
      release: this.config?.release || "1.0.0",
      serviceName: this.config?.serviceName,
      namespace: this.config?.namespace,
      instanceId: this.config?.instanceId,
      runtime: {
        language: "javascript",
        version: runtimeVersion,
        platform: runtimePlatform,
        arch: typeof process !== "undefined" ? process.arch : undefined
      },
      exception: {
        type: exceptionType,
        message,
        stack
      }
    };

    scope.applyToPayload(payload, options);
    if (payload.context) {
      payload.context = sanitizeObject(payload.context) as Record<string, unknown>;
    }

    return payload;
  }
}
