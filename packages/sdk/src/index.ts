import { TracePilotClient } from "./client";
import type {
  Breadcrumb,
  CaptureOptions,
  IngestResponse,
  SdkHeartbeatResponse,
  SdkRegisterResponse,
  SeverityLevel,
  TracePilotConfig,
  TraceSpanInput,
  UserContext
} from "./types";

export * from "./types";
export * from "./client";
export * from "./transport";
export * from "./scope";
export * from "./integrations/express";

const defaultClient = new TracePilotClient();
export const tracepilot = defaultClient;
export default defaultClient;

/**
 * Initialize the default singleton TracePilot client.
 */
export const init = (config: TracePilotConfig): void =>
  TracePilotClient.prototype.init.call(defaultClient, config);

/**
 * Capture an exception using the default singleton TracePilot client.
 */
export const captureException = (
  error: unknown,
  options?: CaptureOptions
): Promise<IngestResponse | null> =>
  TracePilotClient.prototype.captureException.call(defaultClient, error, options);

/**
 * Capture a message using the default singleton TracePilot client.
 */
export const captureMessage = (
  message: string,
  level?: SeverityLevel,
  options?: CaptureOptions
): Promise<IngestResponse | null> =>
  TracePilotClient.prototype.captureMessage.call(defaultClient, message, level, options);

export const addBreadcrumb = (breadcrumb: Breadcrumb): TracePilotClient =>
  TracePilotClient.prototype.addBreadcrumb.call(defaultClient, breadcrumb);

export const setUser = (user: UserContext | null): TracePilotClient =>
  TracePilotClient.prototype.setUser.call(defaultClient, user);

export const setTag = (key: string, value: string): TracePilotClient =>
  TracePilotClient.prototype.setTag.call(defaultClient, key, value);

export const setTags = (tags: Record<string, string>): TracePilotClient =>
  TracePilotClient.prototype.setTags.call(defaultClient, tags);

export const requestHandler = () =>
  TracePilotClient.prototype.requestHandler.call(defaultClient);

export const errorHandler = () =>
  TracePilotClient.prototype.errorHandler.call(defaultClient);

export const flush = (timeoutMs?: number): Promise<boolean> =>
  TracePilotClient.prototype.flush.call(defaultClient, timeoutMs);

export const close = (timeoutMs?: number): Promise<boolean> =>
  TracePilotClient.prototype.close.call(defaultClient, timeoutMs);

export const installGlobalHandler = (): void =>
  TracePilotClient.prototype.installGlobalHandler.call(defaultClient);

export const register = (): Promise<SdkRegisterResponse | null> =>
  TracePilotClient.prototype.register.call(defaultClient);

export const sendHeartbeat = (): Promise<SdkHeartbeatResponse | null> =>
  TracePilotClient.prototype.sendHeartbeat.call(defaultClient);

export const captureSpans = (spans: TraceSpanInput[]): Promise<any | null> =>
  TracePilotClient.prototype.captureSpans.call(defaultClient, spans);
