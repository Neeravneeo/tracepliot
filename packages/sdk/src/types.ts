export type SeverityLevel = "debug" | "info" | "warning" | "error" | "critical";

export interface UserContext {
  id?: string;
  email?: string;
  username?: string;
  ipAddress?: string;
  [key: string]: unknown;
}

export interface Breadcrumb {
  category?: string;
  message: string;
  level?: SeverityLevel;
  timestamp?: string; // ISO 8601 string
  data?: Record<string, unknown>;
}

export interface TracePilotConfig {
  apiKey?: string;
  endpoint?: string;
  serviceName?: string;
  namespace?: string;
  instanceId?: string;
  release?: string;
  commitSha?: string;
  environment?: string;
  timeoutMs?: number;
  debug?: boolean;
  maxBreadcrumbs?: number; // Maximum breadcrumbs in buffer (default: 100)
  maxRetries?: number; // Number of retries on transient network errors (default: 2)
  maxQueueSize?: number; // Bounded pending transport queue size (default: 100)
  heartbeatIntervalMs?: number; // Default 30000ms (0 disables timer)
  autoRegister?: boolean; // Default true when apiKey is configured
  enableHeartbeat?: boolean; // Default true when apiKey is configured
  autoBreadcrumbs?: {
    console?: boolean;
  };
}

export interface CaptureOptions {
  tags?: Record<string, string>;
  context?: Record<string, unknown>;
  level?: SeverityLevel;
  user?: UserContext;
  breadcrumbs?: Breadcrumb[];
}

export interface RuntimeInfo {
  language: string;
  version: string;
  platform?: string;
  arch?: string;
  hostname?: string;
}

export interface ExceptionInfo {
  type: string;
  message: string;
  stack?: string;
}

export interface IngestPayload {
  eventId?: string;
  eventType: "exception";
  timestamp: string;
  environment: string;
  release: string;
  serviceName?: string;
  namespace?: string;
  instanceId?: string;
  runtime: RuntimeInfo;
  exception: ExceptionInfo;
  context?: Record<string, unknown>;
  tags?: Record<string, string>;
}

export interface IngestResponse {
  incidentId: string;
  status: "accepted" | "rejected";
  deduplicated?: boolean;
  message?: string;
}

export interface SdkRegisterResponse {
  status: "registered";
  projectId: string;
  serviceId: string;
  instanceRecordId: string;
  instanceId: string;
  environment: string;
  connectionState: "awaiting" | "connected" | "delayed" | "offline";
  heartbeatIntervalMs: number;
  serverTime: string;
}

export interface SdkHeartbeatResponse {
  status: "ok";
  projectId: string;
  serviceId: string;
  instanceId: string;
  connectionState: "awaiting" | "connected" | "delayed" | "offline";
  lastHeartbeatAt: string;
  serverTime: string;
}

export interface TraceSpanInput {
  traceId: string;
  spanId: string;
  parentSpanId?: string | null;
  serviceName?: string;
  name: string;
  startTime: Date | string;
  endTime: Date | string;
  statusCode?: "ok" | "error" | "unset";
  statusMessage?: string | null;
  attributes?: Record<string, unknown>;
}

export interface RequestInfo {
  method?: string;
  url?: string;
  path?: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string>;
  ip?: string;
}
