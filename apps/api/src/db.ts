import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import { hashApiKey, hmacApiKey, verifyApiKeyHash } from "./crypto";

// Global Prisma client instance
let prismaInstance: PrismaClient | null = null;

export function getPrismaClient(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
    });
  }
  return prismaInstance;
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectRecord {
  id: string;
  name: string;
  ownerId: string | null;
  environments?: string[];
  retentionDays?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectMemberRecord {
  id: string;
  projectId: string;
  userId?: string;
  email: string;
  role: "owner" | "admin" | "member";
  createdAt: Date;
}

export interface SpanRecord {
  id: string;
  traceId: string;
  spanId: string;
  parentSpanId?: string | null;
  projectId: string;
  serviceName: string;
  name: string;
  startTime: Date;
  endTime: Date;
  durationMs: number;
  statusCode: "ok" | "error" | "unset";
  statusMessage?: string | null;
  attributes: Record<string, unknown>;
  events?: Array<{ name: string; timestamp: Date; attributes?: Record<string, unknown> }>;
  createdAt: Date;
}

export interface IngestSpanInput {
  traceId: string;
  spanId: string;
  parentSpanId?: string | null;
  projectId: string;
  serviceName: string;
  name: string;
  startTime: Date;
  endTime: Date;
  durationMs?: number;
  statusCode?: "ok" | "error" | "unset";
  statusMessage?: string | null;
  attributes?: Record<string, unknown>;
  events?: Array<{ name: string; timestamp: Date; attributes?: Record<string, unknown> }>;
}

export interface TraceSummary {
  traceId: string;
  projectId: string;
  rootSpanName: string;
  serviceName: string;
  serviceCount: number;
  spanCount: number;
  durationMs: number;
  hasError: boolean;
  startTime: Date;
}

export type ApiKeyType = "sdk" | "source";
export type ApiKeyScope =
  | "sdk:register"
  | "sdk:heartbeat"
  | "ingest:events"
  | "ingest:traces"
  | "ingest:source";

export const DEFAULT_SDK_SCOPES: ApiKeyScope[] = [
  "sdk:register",
  "sdk:heartbeat",
  "ingest:events",
  "ingest:traces"
];

export const DEFAULT_SOURCE_SCOPES: ApiKeyScope[] = ["ingest:source"];

export type ConnectionState = "awaiting" | "connected" | "delayed" | "offline";

export const HEARTBEAT_CONNECTED_MAX_AGE_MS = 90_000;
export const HEARTBEAT_DELAYED_MAX_AGE_MS = 300_000;

export function computeConnectionState(
  lastHeartbeatAt?: Date | string | null,
  now: Date = new Date()
): ConnectionState {
  if (!lastHeartbeatAt) return "awaiting";
  const ts = lastHeartbeatAt instanceof Date ? lastHeartbeatAt.getTime() : new Date(lastHeartbeatAt).getTime();
  if (isNaN(ts)) return "awaiting";
  const ageMs = Math.max(0, now.getTime() - ts);
  if (ageMs <= HEARTBEAT_CONNECTED_MAX_AGE_MS) return "connected";
  if (ageMs <= HEARTBEAT_DELAYED_MAX_AGE_MS) return "delayed";
  return "offline";
}

export interface ApiKeyRecord {
  id: string;
  projectId: string;
  keyHash: string;
  publicId?: string | null;
  maskedKey?: string | null;
  keyType?: ApiKeyType;
  scopes?: ApiKeyScope[];
  allowedEnvironment?: string | null;
  name: string;
  expiresAt?: Date | null;
  lastUsedAt?: Date | null;
  rotatedFromId?: string | null;
  createdAt: Date;
  revokedAt: Date | null;
}

export interface CreateApiKeyOptions {
  publicId?: string;
  maskedKey?: string;
  keyType?: ApiKeyType;
  scopes?: ApiKeyScope[];
  allowedEnvironment?: string | null;
  expiresAt?: Date | null;
  rotatedFromId?: string | null;
  actorUserId?: string | null;
}

export interface CredentialAuditRecord {
  id: string;
  projectId: string;
  apiKeyId?: string | null;
  actorUserId?: string | null;
  action: "created" | "rotated" | "revoked";
  metadata?: Record<string, unknown> | null;
  createdAt: Date;
}

export interface ServiceRecord {
  id: string;
  projectId: string;
  namespace: string;
  name: string;
  environment: string;
  latestRelease?: string | null;
  latestCommitSha?: string | null;
  sdkVersion?: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
}

export interface ServiceInstanceRecord {
  id: string;
  serviceId: string;
  projectId: string;
  instanceId: string;
  sdkName: string;
  sdkVersion: string;
  runtime?: Record<string, unknown> | null;
  release?: string | null;
  commitSha?: string | null;
  registeredAt: Date;
  lastHeartbeatAt?: Date | null;
  lastTelemetryAt?: Date | null;
}

export interface RegisterServiceInstanceInput {
  projectId: string;
  serviceName: string;
  namespace?: string;
  environment: string;
  instanceId: string;
  sdkName?: string;
  sdkVersion?: string;
  runtime?: Record<string, unknown> | null;
  release?: string | null;
  commitSha?: string | null;
  now?: Date;
}

export interface IncidentRecord {
  id: string;
  projectId: string;
  fingerprint: string;
  eventType: string;
  exceptionType: string;
  message: string;
  stackTrace?: string | null;
  environment: string;
  release: string;
  serviceName?: string | null;
  instanceId?: string | null;
  runtime: any;
  context?: any;
  occurredAt: Date;
  status: string;
  occurrences?: number;
  lastSeenAt?: Date;
  eventId?: string | null;
  deduplicated?: boolean;
  createdAt: Date;
}

export interface CreateIncidentInput {
  projectId: string;
  fingerprint: string;
  eventType: string;
  exceptionType: string;
  message: string;
  stackTrace?: string;
  environment: string;
  release: string;
  serviceName?: string;
  instanceId?: string;
  runtime: Record<string, unknown>;
  context?: Record<string, unknown>;
  occurredAt: Date;
  status?: string;
  occurrences?: number;
  lastSeenAt?: Date;
  eventId?: string;
}

export interface WebsiteRecord {
  id: string;
  projectId: string;
  createdBy: string | null;
  domain: string;
  normalizedBaseUrl: string;
  verificationStatus: string;
  verificationMethod: string;
  verificationToken: string;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebsiteScanRecord {
  id: string;
  websiteId: string;
  projectId: string;
  initiatedBy: string | null;
  scanType: string;
  status: string;
  configurationJson: any;
  startedAt: Date | null;
  completedAt: Date | null;
  pagesDiscovered: number;
  pagesScanned: number;
  healthScore: number | null;
  coverageJson: any | null;
  errorSummary: string | null;
  createdAt: Date;
}

export interface ScannedPageRecord {
  id: string;
  scanId: string;
  normalizedUrl: string;
  httpStatus: number | null;
  pageTitle: string | null;
  loadMetricsJson: any | null;
  screenshotRef: string | null;
  scanStatus: string;
  errorMessage: string | null;
  scannedAt: Date;
}

export interface ScanFindingRecord {
  id: string;
  scanId: string;
  websiteId: string;
  pageId: string | null;
  issueFingerprint: string;
  title: string;
  description: string;
  category: string;
  severity: string;
  confidence: string;
  verificationStatus: string;
  expectedBehavior: string | null;
  actualBehavior: string | null;
  reproductionSteps: any | null;
  evidenceJson: any | null;
  suggestedFix: string | null;
  aiAnalysisJson: any | null;
  incidentId: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  createdAt: Date;
}

export interface ScanReportRecord {
  id: string;
  scanId: string;
  summaryJson: any;
  scoreBreakdownJson: any;
  coverageJson: any;
  generatedAt: Date;
  exportStorageKey: string | null;
}

export interface CodeEvidenceRecord {
  id: string;
  projectId: string;
  repo: string;
  commitSha: string;
  filePath: string;
  contentHash: string;
  chunkIndex: number;
  startLine: number;
  endLine: number;
  content: string;
  embeddingModel: string;
  createdAt: Date;
}

export interface IngestionJobRecord {
  id: string;
  projectId: string;
  repo: string;
  commitSha: string;
  commitTime?: Date | null;
  commitAuthor?: string | null;
  changedFiles?: string[] | null;
  environment?: string | null;
  status: "pending" | "running" | "completed" | "failed";
  filesProcessed: number;
  chunksCreated: number;
  error?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  createdAt: Date;
}

export interface AnalysisJobRecord {
  id: string;
  incidentId: string;
  projectId: string;
  status: "pending" | "running" | "completed" | "failed";
  summary?: string | null;
  rootCause?: string | null;
  supportLevel?: string | null;
  alternativeHypotheses?: string[];
  suggestedFix?: string | null;
  validationSteps?: string[];
  patchDiff?: string | null;
  uncertainty?: string | null;
  evidenceRefs?: string[];
  modelVersion?: string | null;
  rankingVersion?: string | null;
  patchValidationStatus?: "Passed" | "Failed" | "Not run" | null;
  isRootCauseConfirmed?: boolean | null;
  manifestId?: string | null;
  manifestJson?: Record<string, unknown> | null;
  error?: string | null;
  feedback?: { helpful: boolean; score?: number; comment?: string; submittedAt: Date } | null;
  createdAt: Date;
  completedAt?: Date | null;
}

export class DatabaseUnavailableError extends Error {
  public readonly statusCode = 503;
  constructor(message = "PostgreSQL database dependency is unavailable.") {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

export function isRecordNotFoundError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as any).code === "P2025");
}

export function isDatabaseUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (err instanceof DatabaseUnavailableError) return true;
  const anyErr = err as any;
  const name = String(anyErr.name || "");
  const code = String(anyErr.code || "");
  const message = String(anyErr.message || "").toLowerCase();

  if (name === "PrismaClientInitializationError" || name === "PrismaClientRustPanicError") {
    return true;
  }
  if (/^P10\d{2}$/.test(code)) {
    return true;
  }
  return (
    message.includes("can't reach database server") ||
    message.includes("connection refused") ||
    message.includes("econnrefused") ||
    message.includes("etimedout") ||
    message.includes("database unavailable") ||
    message.includes("environment variable not found: database_url")
  );
}

export interface ITracePilotRepository {
  // Auth & Users
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(email: string, passwordHash: string): Promise<UserRecord>;
  
  // Projects & SDK Keys
  findProjectByApiKeyHash(hash: string): Promise<ProjectRecord | null>;
  findApiKeyWithProject(rawApiKey: string): Promise<{ apiKey: ApiKeyRecord; project: ProjectRecord } | null>;
  touchApiKeyLastUsed(keyId: string, now?: Date): Promise<void>;
  findProjectByIdAndOwner(projectId: string, ownerId: string): Promise<ProjectRecord | null>;
  findProjectAccess(
    projectId: string,
    userId: string,
    email?: string
  ): Promise<{ project: ProjectRecord; role: "owner" | "admin" | "member" } | null>;
  listProjectsByOwner(ownerId: string, email?: string): Promise<ProjectRecord[]>;
  createProject(name: string, ownerId: string, id?: string, creatorEmail?: string): Promise<ProjectRecord>;
  updateProject(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null>;
  deleteProject(id: string): Promise<boolean>;
  listProjectMembers(projectId: string): Promise<ProjectMemberRecord[]>;
  addProjectMember(projectId: string, email: string, role?: "owner" | "admin" | "member", userId?: string): Promise<ProjectMemberRecord>;
  removeProjectMember(projectId: string, memberId: string): Promise<boolean>;
  createApiKey(projectId: string, keyHash: string, name: string, options?: CreateApiKeyOptions): Promise<ApiKeyRecord>;
  listApiKeys(projectId: string): Promise<ApiKeyRecord[]>;
  findApiKeyById(projectId: string, keyId: string): Promise<ApiKeyRecord | null>;
  rotateApiKey(
    projectId: string,
    keyId: string,
    replacement: { keyHash: string; publicId: string; maskedKey: string; name?: string; expiresAt?: Date | null },
    actorUserId?: string
  ): Promise<ApiKeyRecord | null>;
  revokeApiKey(projectId: string, keyId: string, actorUserId?: string): Promise<boolean>;
  listCredentialAudits(projectId: string): Promise<CredentialAuditRecord[]>;

  // Services & Running Instances (SDK Connectivity)
  registerServiceInstance(input: RegisterServiceInstanceInput): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord }>;
  recordInstanceHeartbeat(input: {
    projectId: string;
    serviceName: string;
    namespace?: string;
    environment: string;
    instanceId: string;
    sdkVersion?: string;
    release?: string;
    commitSha?: string;
    now?: Date;
  }): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord } | null>;
  recordInstanceTelemetry(
    projectId: string,
    serviceName: string,
    environment: string,
    instanceId?: string,
    now?: Date
  ): Promise<void>;
  listServicesByProject(projectId: string, environment?: string): Promise<ServiceRecord[]>;
  listInstancesByProject(projectId: string, environment?: string): Promise<ServiceInstanceRecord[]>;
  createIncident(data: CreateIncidentInput): Promise<IncidentRecord>;
  findIncidentById(id: string): Promise<IncidentRecord | null>;
  listIncidents(filters?: {
    projectId?: string;
    environment?: string;
    release?: string;
    status?: string;
    service?: string;
    severity?: string;
    search?: string;
    cursor?: string;
    limit?: number;
  }): Promise<IncidentRecord[]>;

  // Distributed Tracing
  ingestSpans(spans: IngestSpanInput[]): Promise<SpanRecord[]>;
  listTraces(filters: { projectId: string; serviceName?: string; status?: string; minDurationMs?: number; limit?: number }): Promise<TraceSummary[]>;
  findTraceSpans(projectId: string, traceId: string): Promise<SpanRecord[]>;

  // Website Bug Scanner
  createWebsite(data: { projectId: string; domain: string; normalizedBaseUrl: string; createdBy?: string }): Promise<WebsiteRecord>;
  findWebsiteById(id: string): Promise<WebsiteRecord | null>;
  findWebsiteByDomain(projectId: string, domain: string): Promise<WebsiteRecord | null>;
  listWebsitesByProject(projectId: string): Promise<WebsiteRecord[]>;
  updateWebsiteVerification(id: string, status: string, verifiedAt?: Date): Promise<WebsiteRecord>;

  createWebsiteScan(data: {
    websiteId: string;
    projectId: string;
    initiatedBy?: string;
    scanType?: string;
    configurationJson: any;
  }): Promise<WebsiteScanRecord>;
  findScanById(id: string): Promise<WebsiteScanRecord | null>;
  listScansByWebsite(websiteId: string): Promise<WebsiteScanRecord[]>;
  listScansByProject(projectId: string): Promise<WebsiteScanRecord[]>;
  updateScanProgress(id: string, progress: { status?: string; pagesDiscovered?: number; pagesScanned?: number; healthScore?: number; coverageJson?: any; errorSummary?: string; startedAt?: Date; completedAt?: Date }): Promise<WebsiteScanRecord>;

  createScannedPage(data: {
    scanId: string;
    normalizedUrl: string;
    httpStatus?: number;
    pageTitle?: string;
    loadMetricsJson?: any;
    screenshotRef?: string;
    scanStatus?: string;
    errorMessage?: string;
  }): Promise<ScannedPageRecord>;
  listScannedPages(scanId: string): Promise<ScannedPageRecord[]>;

  createScanFinding(data: {
    scanId: string;
    websiteId: string;
    pageId?: string;
    issueFingerprint: string;
    title: string;
    description: string;
    category: string;
    severity: string;
    confidence?: string;
    verificationStatus?: string;
    expectedBehavior?: string;
    actualBehavior?: string;
    reproductionSteps?: any;
    evidenceJson?: any;
    suggestedFix?: string;
    aiAnalysisJson?: any;
  }): Promise<ScanFindingRecord>;
  findScanFindingById(id: string): Promise<ScanFindingRecord | null>;
  listScanFindings(scanId: string, filters?: { category?: string; severity?: string; verificationStatus?: string }): Promise<ScanFindingRecord[]>;
  updateScanFindingIncident(findingId: string, incidentId: string): Promise<ScanFindingRecord>;

  createScanReport(data: {
    scanId: string;
    summaryJson: any;
    scoreBreakdownJson: any;
    coverageJson: any;
    exportStorageKey?: string;
  }): Promise<ScanReportRecord>;
  findScanReportByScanId(scanId: string): Promise<ScanReportRecord | null>;

  // Code Ingestion & Evidence
  upsertCodeEvidence(chunks: CodeEvidenceRecord[]): Promise<number>;
  findCodeEvidenceById(id: string): Promise<CodeEvidenceRecord | null>;
  findCodeEvidenceByRevision(projectId: string, commitSha: string): Promise<CodeEvidenceRecord[]>;
  findCodeEvidenceByFile(projectId: string, filePath: string, commitSha?: string): Promise<CodeEvidenceRecord[]>;
  listCodeEvidence(projectId: string): Promise<CodeEvidenceRecord[]>;
  pruneStaleEvidence(projectId: string, commitSha: string, activeFilePaths: string[]): Promise<number>;

  // Ingestion Jobs
  createIngestionJob(data: Omit<IngestionJobRecord, "id" | "createdAt">): Promise<IngestionJobRecord>;
  updateIngestionJob(id: string, updates: Partial<IngestionJobRecord>): Promise<IngestionJobRecord | null>;
  findIngestionJobById(id: string): Promise<IngestionJobRecord | null>;
  listIngestionJobs(projectId: string): Promise<IngestionJobRecord[]>;

  // Analysis Jobs & Feedback
  createAnalysisJob(data: Omit<AnalysisJobRecord, "id" | "createdAt">): Promise<AnalysisJobRecord>;
  updateAnalysisJob(id: string, updates: Partial<AnalysisJobRecord>): Promise<AnalysisJobRecord | null>;
  findAnalysisJobById(id: string): Promise<AnalysisJobRecord | null>;
  listAnalysisJobsByIncident(incidentId: string): Promise<AnalysisJobRecord[]>;
  saveAnalysisFeedback(jobId: string, feedback: { helpful: boolean; score?: number; comment?: string }): Promise<AnalysisJobRecord | null>;
}

export class PrismaTracePilotRepository implements ITracePilotRepository {
  private prisma: PrismaClient;

  constructor(prisma?: PrismaClient) {
    this.prisma = prisma || getPrismaClient();
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return await this.prisma.user.findUnique({ where: { email } });
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return await this.prisma.user.findUnique({ where: { id } });
  }

  async createUser(email: string, passwordHash: string): Promise<UserRecord> {
    return await this.prisma.user.create({
      data: { email, passwordHash }
    });
  }

  private mapPrismaApiKey(k: any): ApiKeyRecord {
    return {
      id: k.id,
      projectId: k.projectId,
      keyHash: k.keyHash,
      publicId: k.publicId ?? null,
      maskedKey: k.maskedKey ?? null,
      keyType: (k.keyType === "source" ? "source" : "sdk") as ApiKeyType,
      scopes: Array.isArray(k.scopesJson) ? k.scopesJson : DEFAULT_SDK_SCOPES,
      allowedEnvironment: k.allowedEnvironment ?? null,
      name: k.name,
      expiresAt: k.expiresAt ?? null,
      lastUsedAt: k.lastUsedAt ?? null,
      rotatedFromId: k.rotatedFromId ?? null,
      createdAt: k.createdAt,
      revokedAt: k.revokedAt ?? null
    };
  }

  private mapPrismaProject(p: any): ProjectRecord {
    return {
      id: p.id,
      name: p.name,
      ownerId: p.ownerId ?? null,
      environments: Array.isArray(p.environmentsJson) ? p.environmentsJson : undefined,
      retentionDays: p.retentionDays ?? 30,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt
    };
  }

  private mapPrismaSpan(s: any): SpanRecord {
    return {
      id: s.id,
      traceId: s.traceId,
      spanId: s.spanId,
      parentSpanId: s.parentSpanId ?? null,
      projectId: s.projectId,
      serviceName: s.serviceName,
      name: s.name,
      startTime: new Date(s.startTime),
      endTime: new Date(s.endTime),
      durationMs: s.durationMs,
      statusCode: (s.statusCode === "ok" || s.statusCode === "error" ? s.statusCode : "unset") as "ok" | "error" | "unset",
      statusMessage: s.statusMessage ?? null,
      attributes: (s.attributes && typeof s.attributes === "object" ? s.attributes : {}) as Record<string, unknown>,
      events: Array.isArray(s.events)
        ? s.events.map((e: any) => ({
            name: String(e.name || "event"),
            timestamp: new Date(e.timestamp || Date.now()),
            attributes: e.attributes && typeof e.attributes === "object" ? e.attributes : undefined
          }))
        : undefined,
      createdAt: new Date(s.createdAt)
    };
  }

  private mapPrismaIngestionJob(j: any): IngestionJobRecord {
    return {
      id: j.id,
      projectId: j.projectId,
      repo: j.repo,
      commitSha: j.commitSha,
      commitTime: j.commitTime ? new Date(j.commitTime) : null,
      commitAuthor: j.commitAuthor ?? null,
      changedFiles: Array.isArray(j.changedFilesJson) ? j.changedFilesJson : null,
      environment: j.environment ?? null,
      status: (j.status || "pending") as IngestionJobRecord["status"],
      filesProcessed: j.filesProcessed ?? 0,
      chunksCreated: j.chunksCreated ?? 0,
      error: j.error ?? null,
      startedAt: j.startedAt ? new Date(j.startedAt) : null,
      completedAt: j.completedAt ? new Date(j.completedAt) : null,
      createdAt: new Date(j.createdAt)
    };
  }

  private mapPrismaAnalysisJob(j: any): AnalysisJobRecord {
    const rawFeedback = j.feedbackJson && typeof j.feedbackJson === "object" ? j.feedbackJson : null;
    return {
      id: j.id,
      incidentId: j.incidentId,
      projectId: j.projectId,
      status: (j.status || "pending") as AnalysisJobRecord["status"],
      summary: j.summary ?? null,
      rootCause: j.rootCause ?? null,
      supportLevel: j.supportLevel ?? null,
      alternativeHypotheses: Array.isArray(j.alternativeHypothesesJson) ? j.alternativeHypothesesJson : [],
      suggestedFix: j.suggestedFix ?? null,
      validationSteps: Array.isArray(j.validationStepsJson) ? j.validationStepsJson : [],
      patchDiff: j.patchDiff ?? null,
      uncertainty: j.uncertainty ?? null,
      evidenceRefs: Array.isArray(j.evidenceRefsJson) ? j.evidenceRefsJson : [],
      modelVersion: j.modelVersion ?? null,
      rankingVersion: j.rankingVersion ?? null,
      patchValidationStatus: (j.patchValidationStatus ?? "Not run") as AnalysisJobRecord["patchValidationStatus"],
      isRootCauseConfirmed: j.isRootCauseConfirmed ?? false,
      manifestId: j.manifestId ?? null,
      manifestJson: j.manifestJson && typeof j.manifestJson === "object" ? j.manifestJson : null,
      error: j.error ?? null,
      feedback: rawFeedback
        ? {
            helpful: Boolean(rawFeedback.helpful),
            score: rawFeedback.score,
            comment: rawFeedback.comment,
            submittedAt: new Date(rawFeedback.submittedAt || Date.now())
          }
        : null,
      createdAt: new Date(j.createdAt),
      completedAt: j.completedAt ? new Date(j.completedAt) : null
    };
  }

  async findProjectByApiKeyHash(hash: string): Promise<ProjectRecord | null> {
    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash: hash },
      include: { project: true }
    });
    if (apiKey && !apiKey.revokedAt) {
      return this.mapPrismaProject(apiKey.project);
    }
    return null;
  }

  async findApiKeyWithProject(rawApiKey: string): Promise<{ apiKey: ApiKeyRecord; project: ProjectRecord } | null> {
    const candidateHmac = hmacApiKey(rawApiKey);
    const candidateSha = hashApiKey(rawApiKey);
    const rows = await this.prisma.apiKey.findMany({
      where: { keyHash: { in: [candidateHmac, candidateSha] } },
      include: { project: true }
    });
    for (const row of rows) {
      if (verifyApiKeyHash(rawApiKey, row.keyHash)) {
        return { apiKey: this.mapPrismaApiKey(row), project: this.mapPrismaProject(row.project) };
      }
    }
    return null;
  }

  async touchApiKeyLastUsed(keyId: string, now: Date = new Date()): Promise<void> {
    await this.prisma.apiKey.updateMany({
      where: { id: keyId },
      data: { lastUsedAt: now }
    });
  }

  async findProjectByIdAndOwner(projectId: string, ownerId: string): Promise<ProjectRecord | null> {
    const access = await this.findProjectAccess(projectId, ownerId);
    return access ? access.project : null;
  }

  async findProjectAccess(
    projectId: string,
    userId: string,
    email?: string
  ): Promise<{ project: ProjectRecord; role: "owner" | "admin" | "member" } | null> {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return null;
    const mapped = this.mapPrismaProject(project);
    if (project.ownerId === userId) return { project: mapped, role: "owner" };
    const member = await this.prisma.projectMember.findFirst({
      where: {
        projectId,
        OR: [...(userId ? [{ userId }] : []), ...(email ? [{ email }] : [])]
      }
    });
    if (!member) return null;
    const role = (member.role === "owner" || member.role === "admin" ? member.role : "member") as "owner" | "admin" | "member";
    return { project: mapped, role };
  }

  async listProjectsByOwner(ownerId: string, email?: string): Promise<ProjectRecord[]> {
    const memberRows = await this.prisma.projectMember.findMany({
      where: { OR: [{ userId: ownerId }, ...(email ? [{ email }] : [])] },
      select: { projectId: true }
    });
    const memberProjectIds = memberRows.map((m: any) => m.projectId);
    const rows = await this.prisma.project.findMany({
      where: {
        OR: [
          { ownerId },
          ...(memberProjectIds.length > 0 ? [{ id: { in: memberProjectIds } }] : [])
        ]
      },
      orderBy: { createdAt: "desc" }
    });
    return rows.map((p) => this.mapPrismaProject(p));
  }

  async createProject(name: string, ownerId: string, id?: string, creatorEmail?: string): Promise<ProjectRecord> {
    const proj = await this.prisma.project.create({
      data: {
        ...(id ? { id } : {}),
        name,
        ownerId
      }
    });
    if (creatorEmail) {
      await this.prisma.projectMember.upsert({
        where: { projectId_email: { projectId: proj.id, email: creatorEmail } },
        update: { userId: ownerId, role: "owner" },
        create: { projectId: proj.id, userId: ownerId, email: creatorEmail, role: "owner" }
      });
    }
    return this.mapPrismaProject(proj);
  }

  async createApiKey(projectId: string, keyHash: string, name: string, options?: CreateApiKeyOptions): Promise<ApiKeyRecord> {
    const keyType = options?.keyType || "sdk";
    const scopes = options?.scopes || (keyType === "source" ? DEFAULT_SOURCE_SCOPES : DEFAULT_SDK_SCOPES);
    const created = await this.prisma.apiKey.create({
      data: {
        projectId,
        keyHash,
        publicId: options?.publicId || null,
        maskedKey: options?.maskedKey || null,
        keyType,
        scopesJson: scopes,
        allowedEnvironment: options?.allowedEnvironment || null,
        expiresAt: options?.expiresAt || null,
        rotatedFromId: options?.rotatedFromId || null,
        name
      }
    });
    await this.prisma.credentialAudit.create({
      data: {
        projectId,
        apiKeyId: created.id,
        actorUserId: options?.actorUserId || null,
        action: options?.rotatedFromId ? "rotated" : "created",
        metadata: { keyType, scopes, allowedEnvironment: options?.allowedEnvironment || null }
      }
    });
    return this.mapPrismaApiKey(created);
  }

  async listApiKeys(projectId: string): Promise<ApiKeyRecord[]> {
    const rows = await this.prisma.apiKey.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" }
    });
    return rows.map((r: any) => this.mapPrismaApiKey(r));
  }

  async findApiKeyById(projectId: string, keyId: string): Promise<ApiKeyRecord | null> {
    const row = await this.prisma.apiKey.findFirst({
      where: { id: keyId, projectId }
    });
    return row ? this.mapPrismaApiKey(row) : null;
  }

  async rotateApiKey(
    projectId: string,
    keyId: string,
    replacement: { keyHash: string; publicId: string; maskedKey: string; name?: string; expiresAt?: Date | null },
    actorUserId?: string
  ): Promise<ApiKeyRecord | null> {
    const existing = await this.findApiKeyById(projectId, keyId);
    if (!existing || existing.revokedAt) return null;
    await this.revokeApiKey(projectId, keyId, actorUserId);
    return await this.createApiKey(projectId, replacement.keyHash, replacement.name || `${existing.name} (rotated)`, {
      publicId: replacement.publicId,
      maskedKey: replacement.maskedKey,
      keyType: existing.keyType || "sdk",
      scopes: existing.scopes,
      allowedEnvironment: existing.allowedEnvironment,
      expiresAt: replacement.expiresAt !== undefined ? replacement.expiresAt : existing.expiresAt,
      rotatedFromId: existing.id,
      actorUserId
    });
  }

  async revokeApiKey(projectId: string, keyId: string, actorUserId?: string): Promise<boolean> {
    const res = await this.prisma.apiKey.updateMany({
      where: { id: keyId, projectId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    if (res.count > 0) {
      await this.prisma.credentialAudit.create({
        data: { projectId, apiKeyId: keyId, actorUserId: actorUserId || null, action: "revoked" }
      });
    }
    return res.count > 0;
  }

  async listCredentialAudits(projectId: string): Promise<CredentialAuditRecord[]> {
    const rows = await this.prisma.credentialAudit.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
      take: 50
    });
    return rows.map((a: any) => ({
      id: a.id,
      projectId: a.projectId,
      apiKeyId: a.apiKeyId ?? null,
      actorUserId: a.actorUserId ?? null,
      action: a.action as CredentialAuditRecord["action"],
      metadata: (a.metadata && typeof a.metadata === "object" ? a.metadata : null) as Record<string, unknown> | null,
      createdAt: new Date(a.createdAt)
    }));
  }

  async registerServiceInstance(input: RegisterServiceInstanceInput): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord }> {
    const now = input.now || new Date();
    const namespace = input.namespace || "default";
    const service = await this.prisma.service.upsert({
      where: {
        projectId_namespace_name_environment: {
          projectId: input.projectId,
          namespace,
          name: input.serviceName,
          environment: input.environment
        }
      },
      update: {
        latestRelease: input.release || undefined,
        latestCommitSha: input.commitSha || undefined,
        sdkVersion: input.sdkVersion || undefined,
        lastSeenAt: now
      },
      create: {
        projectId: input.projectId,
        namespace,
        name: input.serviceName,
        environment: input.environment,
        latestRelease: input.release || null,
        latestCommitSha: input.commitSha || null,
        sdkVersion: input.sdkVersion || "0.1.0",
        firstSeenAt: now,
        lastSeenAt: now
      }
    });
    const instance = await this.prisma.serviceInstance.upsert({
      where: {
        serviceId_instanceId: {
          serviceId: service.id,
          instanceId: input.instanceId
        }
      },
      update: {
        sdkName: input.sdkName || "@neeravgoyal/tracepilot-sdk",
        sdkVersion: input.sdkVersion || "0.1.0",
        runtimeJson: (input.runtime as any) || undefined,
        release: input.release || undefined,
        commitSha: input.commitSha || undefined,
        lastHeartbeatAt: now
      },
      create: {
        serviceId: service.id,
        projectId: input.projectId,
        instanceId: input.instanceId,
        sdkName: input.sdkName || "@neeravgoyal/tracepilot-sdk",
        sdkVersion: input.sdkVersion || "0.1.0",
        runtimeJson: (input.runtime as any) || null,
        release: input.release || null,
        commitSha: input.commitSha || null,
        registeredAt: now,
        lastHeartbeatAt: now
      }
    });
    return {
      service,
      instance: {
        ...instance,
        runtime: (instance.runtimeJson && typeof instance.runtimeJson === "object"
          ? instance.runtimeJson
          : null) as Record<string, unknown> | null
      }
    };
  }

  async recordInstanceHeartbeat(input: {
    projectId: string;
    serviceName: string;
    namespace?: string;
    environment: string;
    instanceId: string;
    sdkVersion?: string;
    release?: string;
    commitSha?: string;
    now?: Date;
  }): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord } | null> {
    const now = input.now || new Date();
    const namespace = input.namespace || "default";
    const service = await this.prisma.service.findUnique({
      where: {
        projectId_namespace_name_environment: {
          projectId: input.projectId,
          namespace,
          name: input.serviceName,
          environment: input.environment
        }
      }
    });
    if (!service) return null;
    const existing = await this.prisma.serviceInstance.findUnique({
      where: {
        serviceId_instanceId: {
          serviceId: service.id,
          instanceId: input.instanceId
        }
      }
    });
    if (!existing || existing.projectId !== input.projectId) return null;
    const updatedService = await this.prisma.service.update({
      where: { id: service.id },
      data: { lastSeenAt: now }
    });
    const updatedInstance = await this.prisma.serviceInstance.update({
      where: { id: existing.id },
      data: {
        lastHeartbeatAt: now,
        sdkVersion: input.sdkVersion || existing.sdkVersion,
        release: input.release || existing.release,
        commitSha: input.commitSha || existing.commitSha
      }
    });
    return {
      service: updatedService,
      instance: {
        ...updatedInstance,
        runtime: (updatedInstance.runtimeJson && typeof updatedInstance.runtimeJson === "object"
          ? updatedInstance.runtimeJson
          : null) as Record<string, unknown> | null
      }
    };
  }

  async recordInstanceTelemetry(
    projectId: string,
    serviceName: string,
    environment: string,
    instanceId?: string,
    now: Date = new Date()
  ): Promise<void> {
    const service = await this.prisma.service.findFirst({
      where: { projectId, name: serviceName, environment }
    });
    if (service) {
      await this.prisma.service.update({
        where: { id: service.id },
        data: { lastSeenAt: now }
      });
      if (instanceId) {
        await this.prisma.serviceInstance.updateMany({
          where: { serviceId: service.id, projectId, instanceId },
          data: { lastTelemetryAt: now }
        });
      }
    }
  }

  async listServicesByProject(projectId: string, environment?: string): Promise<ServiceRecord[]> {
    return await this.prisma.service.findMany({
      where: {
        projectId,
        ...(environment ? { environment } : {})
      },
      orderBy: { lastSeenAt: "desc" }
    });
  }

  async listInstancesByProject(projectId: string, environment?: string): Promise<ServiceInstanceRecord[]> {
    const rows = await this.prisma.serviceInstance.findMany({
      where: {
        projectId,
        ...(environment ? { service: { environment } } : {})
      },
      orderBy: { registeredAt: "desc" }
    });
    return rows.map((r: any) => ({
      ...r,
      runtime: (r.runtimeJson && typeof r.runtimeJson === "object" ? r.runtimeJson : null) as Record<string, unknown> | null
    }));
  }

  async updateProject(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null> {
    try {
      const updated = await this.prisma.project.update({
        where: { id },
        data: {
          ...(updates.name !== undefined ? { name: updates.name } : {}),
          ...(updates.environments !== undefined ? { environmentsJson: updates.environments } : {}),
          ...(updates.retentionDays !== undefined ? { retentionDays: updates.retentionDays } : {})
        }
      });
      return this.mapPrismaProject(updated);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }

  async deleteProject(id: string): Promise<boolean> {
    try {
      await this.prisma.project.delete({ where: { id } });
      return true;
    } catch (error) {
      if (isRecordNotFoundError(error)) return false;
      throw error;
    }
  }

  async listProjectMembers(projectId: string): Promise<ProjectMemberRecord[]> {
    const rows = await this.prisma.projectMember.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" }
    });
    return rows.map((m: any) => ({
      id: m.id,
      projectId: m.projectId,
      userId: m.userId ?? undefined,
      email: m.email,
      role: (m.role === "owner" || m.role === "admin" ? m.role : "member") as ProjectMemberRecord["role"],
      createdAt: new Date(m.createdAt)
    }));
  }

  async addProjectMember(projectId: string, email: string, role: "owner" | "admin" | "member" = "member", userId?: string): Promise<ProjectMemberRecord> {
    const row = await this.prisma.projectMember.upsert({
      where: { projectId_email: { projectId, email } },
      update: { role, ...(userId ? { userId } : {}) },
      create: { projectId, email, role, userId: userId || null }
    });
    return {
      id: row.id,
      projectId: row.projectId,
      userId: row.userId ?? undefined,
      email: row.email,
      role: (row.role === "owner" || row.role === "admin" ? row.role : "member") as ProjectMemberRecord["role"],
      createdAt: new Date(row.createdAt)
    };
  }

  async removeProjectMember(projectId: string, memberId: string): Promise<boolean> {
    const target = await this.prisma.projectMember.findFirst({ where: { id: memberId, projectId } });
    if (!target) return false;
    if (target.role === "owner") {
      const ownerCount = await this.prisma.projectMember.count({ where: { projectId, role: "owner" } });
      if (ownerCount <= 1) throw new Error("Cannot remove the last owner of the project.");
    }
    await this.prisma.projectMember.delete({ where: { id: memberId } });
    return true;
  }

  async ingestSpans(spans: IngestSpanInput[]): Promise<SpanRecord[]> {
    const results: SpanRecord[] = [];
    for (const s of spans) {
      const durationMs = s.durationMs !== undefined
        ? s.durationMs
        : Math.max(0, s.endTime.getTime() - s.startTime.getTime());

      const row = await this.prisma.traceSpan.upsert({
        where: {
          projectId_traceId_spanId: {
            projectId: s.projectId,
            traceId: s.traceId,
            spanId: s.spanId
          }
        },
        update: {},
        create: {
          traceId: s.traceId,
          spanId: s.spanId,
          parentSpanId: s.parentSpanId || null,
          projectId: s.projectId,
          serviceName: s.serviceName,
          name: s.name,
          startTime: s.startTime,
          endTime: s.endTime,
          durationMs,
          statusCode: s.statusCode || "unset",
          statusMessage: s.statusMessage || null,
          attributes: (s.attributes || {}) as any,
          events: s.events
            ? (s.events.map((e) => ({
                name: e.name,
                timestamp: e.timestamp instanceof Date ? e.timestamp.toISOString() : String(e.timestamp),
                attributes: e.attributes || {}
              })) as any)
            : undefined
        }
      });
      results.push(this.mapPrismaSpan(row));
    }
    return results;
  }

  async listTraces(filters: {
    projectId: string;
    serviceName?: string;
    status?: string;
    minDurationMs?: number;
    limit?: number;
  }): Promise<TraceSummary[]> {
    const rows = await this.prisma.traceSpan.findMany({
      where: { projectId: filters.projectId },
      orderBy: { startTime: "asc" }
    });
    const projectSpans = rows.map((r) => this.mapPrismaSpan(r));
    const traceMap = new Map<string, SpanRecord[]>();
    for (const span of projectSpans) {
      if (!traceMap.has(span.traceId)) {
        traceMap.set(span.traceId, []);
      }
      traceMap.get(span.traceId)!.push(span);
    }

    const summaries: TraceSummary[] = [];
    for (const [traceId, spans] of traceMap.entries()) {
      spans.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
      const rootSpan = spans.find((s) => !s.parentSpanId) || spans[0];
      const services = new Set(spans.map((s) => s.serviceName));
      const hasError = spans.some((s) => s.statusCode === "error");
      const startTime = spans[0].startTime;
      const latestEndTime = new Date(Math.max(...spans.map((s) => s.endTime.getTime())));
      const durationMs = Math.max(0, latestEndTime.getTime() - startTime.getTime());

      if (filters.serviceName && !services.has(filters.serviceName)) continue;
      if (filters.status === "error" && !hasError) continue;
      if (filters.status === "ok" && hasError) continue;
      if (filters.minDurationMs && durationMs < filters.minDurationMs) continue;

      summaries.push({
        traceId,
        projectId: filters.projectId,
        rootSpanName: rootSpan.name,
        serviceName: rootSpan.serviceName,
        serviceCount: services.size,
        spanCount: spans.length,
        durationMs,
        hasError,
        startTime
      });
    }

    summaries.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
    return summaries.slice(0, filters.limit ?? 50);
  }

  async findTraceSpans(projectId: string, traceId: string): Promise<SpanRecord[]> {
    const rows = await this.prisma.traceSpan.findMany({
      where: { projectId, traceId },
      orderBy: { startTime: "asc" }
    });
    return rows.map((r) => this.mapPrismaSpan(r));
  }

  async createIncident(data: CreateIncidentInput): Promise<IncidentRecord> {
    if (data.eventId) {
      const existingEvent = await this.prisma.incident.findFirst({
        where: { projectId: data.projectId, eventId: data.eventId }
      });
      if (existingEvent) {
        return { ...existingEvent, deduplicated: true };
      }
    }
    const existingFp = await this.prisma.incident.findFirst({
      where: { projectId: data.projectId, fingerprint: data.fingerprint }
    });
    if (existingFp) {
      const updated = await this.prisma.incident.update({
        where: { id: existingFp.id },
        data: {
          occurrences: (existingFp.occurrences || 1) + (data.occurrences || 1),
          lastSeenAt: data.occurredAt || new Date(),
          ...(data.serviceName ? { serviceName: data.serviceName } : {}),
          ...(data.instanceId ? { instanceId: data.instanceId } : {})
        }
      });
      return { ...updated, deduplicated: false };
    }
    const created = await this.prisma.incident.create({
      data: {
        projectId: data.projectId,
        fingerprint: data.fingerprint,
        eventId: data.eventId || null,
        eventType: data.eventType,
        exceptionType: data.exceptionType,
        message: data.message,
        stackTrace: data.stackTrace,
        environment: data.environment,
        release: data.release,
        serviceName: data.serviceName || (data.context?.tags as any)?.service || null,
        instanceId: data.instanceId || (data.context?.instanceId as string) || null,
        occurrences: data.occurrences || 1,
        lastSeenAt: data.occurredAt,
        runtime: data.runtime as any,
        context: data.context as any,
        occurredAt: data.occurredAt,
        status: data.status || "unresolved"
      }
    });
    return { ...created, deduplicated: false };
  }

  async findIncidentById(id: string): Promise<IncidentRecord | null> {
    return await this.prisma.incident.findUnique({
      where: { id }
    });
  }

  async listIncidents(filters?: {
    projectId?: string;
    environment?: string;
    release?: string;
    status?: string;
    service?: string;
    severity?: string;
    search?: string;
    cursor?: string;
    limit?: number;
  }): Promise<IncidentRecord[]> {
    const search = filters?.search?.trim();
    const where: any = {
      ...(filters?.projectId ? { projectId: filters.projectId } : {}),
      ...(filters?.environment ? { environment: filters.environment } : {}),
      ...(filters?.release ? { release: filters.release } : {}),
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.service ? { serviceName: filters.service } : {}),
      ...(search
        ? {
            OR: [
              { message: { contains: search, mode: "insensitive" } },
              { exceptionType: { contains: search, mode: "insensitive" } },
              { stackTrace: { contains: search, mode: "insensitive" } }
            ]
          }
        : {})
    };

    return await this.prisma.incident.findMany({
      where,
      ...(filters?.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
      orderBy: { occurredAt: "desc" },
      take: filters?.limit ?? 50
    });
  }

  // --- Website Bug Scanner methods ---
  async createWebsite(data: { projectId: string; domain: string; normalizedBaseUrl: string; createdBy?: string }): Promise<WebsiteRecord> {
    const token = `tp_verify_${crypto.randomBytes(16).toString("hex")}`;
    return await this.prisma.website.create({
      data: {
        projectId: data.projectId,
        domain: data.domain,
        normalizedBaseUrl: data.normalizedBaseUrl,
        createdBy: data.createdBy,
        verificationToken: token,
        verificationStatus: "pending",
        verificationMethod: "token"
      }
    });
  }

  async findWebsiteById(id: string): Promise<WebsiteRecord | null> {
    return await this.prisma.website.findUnique({ where: { id } });
  }

  async findWebsiteByDomain(projectId: string, domain: string): Promise<WebsiteRecord | null> {
    return await this.prisma.website.findFirst({ where: { projectId, domain } });
  }

  async listWebsitesByProject(projectId: string): Promise<WebsiteRecord[]> {
    return await this.prisma.website.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } });
  }

  async updateWebsiteVerification(id: string, status: string, verifiedAt?: Date): Promise<WebsiteRecord> {
    return await this.prisma.website.update({
      where: { id },
      data: { verificationStatus: status, verifiedAt: verifiedAt || (status === "verified" ? new Date() : null) }
    });
  }

  async createWebsiteScan(data: {
    websiteId: string;
    projectId: string;
    initiatedBy?: string;
    scanType?: string;
    configurationJson: any;
  }): Promise<WebsiteScanRecord> {
    return await this.prisma.websiteScan.create({
      data: {
        websiteId: data.websiteId,
        projectId: data.projectId,
        initiatedBy: data.initiatedBy,
        scanType: data.scanType || "quick",
        status: "pending",
        configurationJson: data.configurationJson,
        pagesDiscovered: 0,
        pagesScanned: 0
      }
    });
  }

  async findScanById(id: string): Promise<WebsiteScanRecord | null> {
    return await this.prisma.websiteScan.findUnique({ where: { id } });
  }

  async listScansByWebsite(websiteId: string): Promise<WebsiteScanRecord[]> {
    return await this.prisma.websiteScan.findMany({ where: { websiteId }, orderBy: { createdAt: "desc" } });
  }

  async listScansByProject(projectId: string): Promise<WebsiteScanRecord[]> {
    return await this.prisma.websiteScan.findMany({ where: { projectId }, orderBy: { createdAt: "desc" } });
  }

  async updateScanProgress(id: string, progress: { status?: string; pagesDiscovered?: number; pagesScanned?: number; healthScore?: number; coverageJson?: any; errorSummary?: string; startedAt?: Date; completedAt?: Date }): Promise<WebsiteScanRecord> {
    return await this.prisma.websiteScan.update({
      where: { id },
      data: progress
    });
  }

  async createScannedPage(data: {
    scanId: string;
    normalizedUrl: string;
    httpStatus?: number;
    pageTitle?: string;
    loadMetricsJson?: any;
    screenshotRef?: string;
    scanStatus?: string;
    errorMessage?: string;
  }): Promise<ScannedPageRecord> {
    return await this.prisma.scannedPage.create({ data });
  }

  async listScannedPages(scanId: string): Promise<ScannedPageRecord[]> {
    return await this.prisma.scannedPage.findMany({ where: { scanId }, orderBy: { scannedAt: "asc" } });
  }

  async createScanFinding(data: {
    scanId: string;
    websiteId: string;
    pageId?: string;
    issueFingerprint: string;
    title: string;
    description: string;
    category: string;
    severity: string;
    confidence?: string;
    verificationStatus?: string;
    expectedBehavior?: string;
    actualBehavior?: string;
    reproductionSteps?: any;
    evidenceJson?: any;
    suggestedFix?: string;
    aiAnalysisJson?: any;
  }): Promise<ScanFindingRecord> {
    return await this.prisma.scanFinding.create({ data });
  }

  async findScanFindingById(id: string): Promise<ScanFindingRecord | null> {
    return await this.prisma.scanFinding.findUnique({ where: { id } });
  }

  async listScanFindings(scanId: string, filters?: { category?: string; severity?: string; verificationStatus?: string }): Promise<ScanFindingRecord[]> {
    return await this.prisma.scanFinding.findMany({
      where: {
        scanId,
        category: filters?.category,
        severity: filters?.severity,
        verificationStatus: filters?.verificationStatus
      },
      orderBy: { createdAt: "desc" }
    });
  }

  async updateScanFindingIncident(findingId: string, incidentId: string): Promise<ScanFindingRecord> {
    return await this.prisma.scanFinding.update({
      where: { id: findingId },
      data: { incidentId }
    });
  }

  async createScanReport(data: {
    scanId: string;
    summaryJson: any;
    scoreBreakdownJson: any;
    coverageJson: any;
    exportStorageKey?: string;
  }): Promise<ScanReportRecord> {
    return await this.prisma.scanReport.create({ data });
  }

  async findScanReportByScanId(scanId: string): Promise<ScanReportRecord | null> {
    return await this.prisma.scanReport.findUnique({ where: { scanId } });
  }

  // Code Evidence (PostgreSQL via Prisma)
  async upsertCodeEvidence(chunks: CodeEvidenceRecord[]): Promise<number> {
    if (chunks.length === 0) return 0;
    await this.prisma.$transaction(
      chunks.map((chunk) =>
        this.prisma.codeEvidence.upsert({
          where: { id: chunk.id },
          update: {
            repo: chunk.repo,
            commitSha: chunk.commitSha,
            filePath: chunk.filePath,
            contentHash: chunk.contentHash,
            chunkIndex: chunk.chunkIndex,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
            content: chunk.content,
            embeddingModel: chunk.embeddingModel
          },
          create: {
            id: chunk.id,
            projectId: chunk.projectId,
            repo: chunk.repo,
            commitSha: chunk.commitSha,
            filePath: chunk.filePath,
            contentHash: chunk.contentHash,
            chunkIndex: chunk.chunkIndex,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
            content: chunk.content,
            embeddingModel: chunk.embeddingModel,
            createdAt: chunk.createdAt
          }
        })
      )
    );
    return chunks.length;
  }

  async findCodeEvidenceById(id: string): Promise<CodeEvidenceRecord | null> {
    return await this.prisma.codeEvidence.findUnique({ where: { id } });
  }

  async findCodeEvidenceByRevision(projectId: string, commitSha: string): Promise<CodeEvidenceRecord[]> {
    return await this.prisma.codeEvidence.findMany({
      where: { projectId, commitSha },
      orderBy: [{ filePath: "asc" }, { chunkIndex: "asc" }]
    });
  }

  async findCodeEvidenceByFile(projectId: string, filePath: string, commitSha?: string): Promise<CodeEvidenceRecord[]> {
    return await this.prisma.codeEvidence.findMany({
      where: {
        projectId,
        filePath,
        ...(commitSha ? { commitSha } : {})
      },
      orderBy: { chunkIndex: "asc" }
    });
  }

  async listCodeEvidence(projectId: string): Promise<CodeEvidenceRecord[]> {
    return await this.prisma.codeEvidence.findMany({
      where: { projectId },
      orderBy: [{ filePath: "asc" }, { chunkIndex: "asc" }]
    });
  }

  async pruneStaleEvidence(projectId: string, commitSha: string, activeFilePaths: string[]): Promise<number> {
    const res = await this.prisma.codeEvidence.deleteMany({
      where: {
        projectId,
        commitSha,
        ...(activeFilePaths.length > 0 ? { filePath: { notIn: activeFilePaths } } : {})
      }
    });
    return res.count;
  }

  // Ingestion Jobs (PostgreSQL via Prisma)
  async createIngestionJob(data: Omit<IngestionJobRecord, "id" | "createdAt">): Promise<IngestionJobRecord> {
    const created = await this.prisma.ingestionJob.create({
      data: {
        projectId: data.projectId,
        repo: data.repo,
        commitSha: data.commitSha,
        commitTime: data.commitTime ?? null,
        commitAuthor: data.commitAuthor ?? null,
        changedFilesJson: data.changedFiles ? (data.changedFiles as any) : undefined,
        environment: data.environment ?? null,
        status: data.status,
        filesProcessed: data.filesProcessed,
        chunksCreated: data.chunksCreated,
        error: data.error ?? null,
        startedAt: data.startedAt ?? null,
        completedAt: data.completedAt ?? null
      }
    });
    return this.mapPrismaIngestionJob(created);
  }

  async updateIngestionJob(id: string, updates: Partial<IngestionJobRecord>): Promise<IngestionJobRecord | null> {
    try {
      const updated = await this.prisma.ingestionJob.update({
        where: { id },
        data: {
          ...(updates.status !== undefined ? { status: updates.status } : {}),
          ...(updates.filesProcessed !== undefined ? { filesProcessed: updates.filesProcessed } : {}),
          ...(updates.chunksCreated !== undefined ? { chunksCreated: updates.chunksCreated } : {}),
          ...(updates.error !== undefined ? { error: updates.error } : {}),
          ...(updates.startedAt !== undefined ? { startedAt: updates.startedAt } : {}),
          ...(updates.completedAt !== undefined ? { completedAt: updates.completedAt } : {}),
          ...(updates.commitTime !== undefined ? { commitTime: updates.commitTime } : {}),
          ...(updates.commitAuthor !== undefined ? { commitAuthor: updates.commitAuthor } : {}),
          ...(updates.changedFiles !== undefined ? { changedFilesJson: updates.changedFiles as any } : {}),
          ...(updates.environment !== undefined ? { environment: updates.environment } : {})
        }
      });
      return this.mapPrismaIngestionJob(updated);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }

  async findIngestionJobById(id: string): Promise<IngestionJobRecord | null> {
    const row = await this.prisma.ingestionJob.findUnique({ where: { id } });
    return row ? this.mapPrismaIngestionJob(row) : null;
  }

  async listIngestionJobs(projectId: string): Promise<IngestionJobRecord[]> {
    const rows = await this.prisma.ingestionJob.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" }
    });
    return rows.map((j) => this.mapPrismaIngestionJob(j));
  }

  // Analysis Jobs & Feedback (PostgreSQL via Prisma)
  async createAnalysisJob(data: Omit<AnalysisJobRecord, "id" | "createdAt">): Promise<AnalysisJobRecord> {
    const created = await this.prisma.analysisJob.create({
      data: {
        incidentId: data.incidentId,
        projectId: data.projectId,
        status: data.status,
        summary: data.summary ?? null,
        rootCause: data.rootCause ?? null,
        supportLevel: data.supportLevel ?? null,
        alternativeHypothesesJson: (data.alternativeHypotheses ?? []) as any,
        suggestedFix: data.suggestedFix ?? null,
        validationStepsJson: (data.validationSteps ?? []) as any,
        patchDiff: data.patchDiff ?? null,
        uncertainty: data.uncertainty ?? null,
        evidenceRefsJson: (data.evidenceRefs ?? []) as any,
        modelVersion: data.modelVersion ?? null,
        rankingVersion: data.rankingVersion ?? null,
        patchValidationStatus: data.patchValidationStatus ?? "Not run",
        isRootCauseConfirmed: data.isRootCauseConfirmed ?? false,
        manifestId: data.manifestId ?? null,
        manifestJson: data.manifestJson ? (data.manifestJson as any) : undefined,
        error: data.error ?? null,
        feedbackJson: data.feedback ? (data.feedback as any) : undefined,
        completedAt: data.completedAt ?? null
      }
    });
    return this.mapPrismaAnalysisJob(created);
  }

  async updateAnalysisJob(id: string, updates: Partial<AnalysisJobRecord>): Promise<AnalysisJobRecord | null> {
    try {
      const updated = await this.prisma.analysisJob.update({
        where: { id },
        data: {
          ...(updates.status !== undefined ? { status: updates.status } : {}),
          ...(updates.summary !== undefined ? { summary: updates.summary } : {}),
          ...(updates.rootCause !== undefined ? { rootCause: updates.rootCause } : {}),
          ...(updates.supportLevel !== undefined ? { supportLevel: updates.supportLevel } : {}),
          ...(updates.alternativeHypotheses !== undefined ? { alternativeHypothesesJson: updates.alternativeHypotheses as any } : {}),
          ...(updates.suggestedFix !== undefined ? { suggestedFix: updates.suggestedFix } : {}),
          ...(updates.validationSteps !== undefined ? { validationStepsJson: updates.validationSteps as any } : {}),
          ...(updates.patchDiff !== undefined ? { patchDiff: updates.patchDiff } : {}),
          ...(updates.uncertainty !== undefined ? { uncertainty: updates.uncertainty } : {}),
          ...(updates.evidenceRefs !== undefined ? { evidenceRefsJson: updates.evidenceRefs as any } : {}),
          ...(updates.modelVersion !== undefined ? { modelVersion: updates.modelVersion } : {}),
          ...(updates.rankingVersion !== undefined ? { rankingVersion: updates.rankingVersion } : {}),
          ...(updates.patchValidationStatus !== undefined ? { patchValidationStatus: updates.patchValidationStatus } : {}),
          ...(updates.isRootCauseConfirmed !== undefined ? { isRootCauseConfirmed: updates.isRootCauseConfirmed } : {}),
          ...(updates.manifestId !== undefined ? { manifestId: updates.manifestId } : {}),
          ...(updates.manifestJson !== undefined ? { manifestJson: updates.manifestJson as any } : {}),
          ...(updates.error !== undefined ? { error: updates.error } : {}),
          ...(updates.feedback !== undefined ? { feedbackJson: updates.feedback as any } : {}),
          ...(updates.completedAt !== undefined ? { completedAt: updates.completedAt } : {})
        }
      });
      return this.mapPrismaAnalysisJob(updated);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }

  async findAnalysisJobById(id: string): Promise<AnalysisJobRecord | null> {
    const row = await this.prisma.analysisJob.findUnique({ where: { id } });
    return row ? this.mapPrismaAnalysisJob(row) : null;
  }

  async listAnalysisJobsByIncident(incidentId: string): Promise<AnalysisJobRecord[]> {
    const rows = await this.prisma.analysisJob.findMany({
      where: { incidentId },
      orderBy: { createdAt: "desc" }
    });
    return rows.map((j) => this.mapPrismaAnalysisJob(j));
  }

  async saveAnalysisFeedback(jobId: string, feedback: { helpful: boolean; score?: number; comment?: string }): Promise<AnalysisJobRecord | null> {
    const payload = {
      ...feedback,
      submittedAt: new Date().toISOString()
    };
    try {
      const updated = await this.prisma.analysisJob.update({
        where: { id: jobId },
        data: { feedbackJson: payload as any }
      });
      return this.mapPrismaAnalysisJob(updated);
    } catch (error) {
      if (isRecordNotFoundError(error)) return null;
      throw error;
    }
  }
}

/**
 * In-memory fallback repository for isolated unit/integration tests without external DB dependencies.
 */
export class InMemoryTracePilotRepository implements ITracePilotRepository {
  public users: UserRecord[] = [];
  public projects: ProjectRecord[] = [];
  public incidents: IncidentRecord[] = [];
  public apiKeys: ApiKeyRecord[] = [];
  public websites: WebsiteRecord[] = [];
  public scans: WebsiteScanRecord[] = [];
  public pages: ScannedPageRecord[] = [];
  public findings: ScanFindingRecord[] = [];
  public reports: ScanReportRecord[] = [];
  public codeEvidence: CodeEvidenceRecord[] = [];
  public ingestionJobs: IngestionJobRecord[] = [];
  public analysisJobs: AnalysisJobRecord[] = [];
  public spans: SpanRecord[] = [];
  public projectMembers: ProjectMemberRecord[] = [];
  public services: ServiceRecord[] = [];
  public serviceInstances: ServiceInstanceRecord[] = [];
  public credentialAudits: CredentialAuditRecord[] = [];
  private seenEventIds = new Map<string, string>();

  constructor() {
    const devUser: UserRecord = {
      id: "usr_dev_testing",
      email: "developer@tracepilot.dev",
      passwordHash: "dev_pw_hash",
      createdAt: new Date(),
      updatedAt: new Date()
    };
    const devProj: ProjectRecord = {
      id: "proj_dev_testing",
      name: "TracePilot Demo Project",
      ownerId: "usr_dev_testing",
      environments: ["production", "staging", "development"],
      retentionDays: 30,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.users.push(devUser);
    this.projects.push(devProj);
    this.projectMembers.push({
      id: "mem_dev_owner",
      projectId: "proj_dev_testing",
      userId: "usr_dev_testing",
      email: "developer@tracepilot.dev",
      role: "owner",
      createdAt: new Date()
    });

    const defaultKey = process.env.TRACEPILOT_API_KEY || "tp_dev_secret_key_demo123456789";
    const defaultKeyHash = hmacApiKey(defaultKey);
    this.apiKeys.push({
      id: "key_default_demo",
      projectId: "proj_dev_testing",
      keyHash: defaultKeyHash,
      publicId: "demo1234",
      maskedKey: `tp_dev_demo1234••••••••${defaultKey.slice(-4)}`,
      keyType: "sdk",
      scopes: [...DEFAULT_SDK_SCOPES],
      allowedEnvironment: null,
      name: "Default Demo Key",
      expiresAt: null,
      lastUsedAt: null,
      rotatedFromId: null,
      createdAt: new Date(),
      revokedAt: null
    });
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find(u => u.email === email) || null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.find(u => u.id === id) || null;
  }

  async createUser(email: string, passwordHash: string): Promise<UserRecord> {
    const user: UserRecord = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      email,
      passwordHash,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.users.push(user);
    return user;
  }

  async findProjectByApiKeyHash(hash: string): Promise<ProjectRecord | null> {
    const key = this.apiKeys.find(k => k.keyHash === hash && !k.revokedAt);
    if (key) {
      return this.projects.find(p => p.id === key.projectId) || null;
    }
    return null;
  }

  async findApiKeyWithProject(rawApiKey: string): Promise<{ apiKey: ApiKeyRecord; project: ProjectRecord } | null> {
    for (const k of this.apiKeys) {
      if (verifyApiKeyHash(rawApiKey, k.keyHash)) {
        const project = this.projects.find(p => p.id === k.projectId);
        if (!project) return null;
        return { apiKey: k, project };
      }
    }
    return null;
  }

  async touchApiKeyLastUsed(keyId: string, now: Date = new Date()): Promise<void> {
    const key = this.apiKeys.find(k => k.id === keyId);
    if (key) {
      key.lastUsedAt = now;
    }
  }

  async findProjectByIdAndOwner(projectId: string, ownerId: string): Promise<ProjectRecord | null> {
    const access = await this.findProjectAccess(projectId, ownerId);
    return access ? access.project : null;
  }

  async findProjectAccess(
    projectId: string,
    userId: string,
    email?: string
  ): Promise<{ project: ProjectRecord; role: "owner" | "admin" | "member" } | null> {
    const project = this.projects.find(p => p.id === projectId);
    if (!project) return null;
    if (project.ownerId === userId) return { project, role: "owner" };
    const member = this.projectMembers.find(
      m => m.projectId === projectId && ((userId && m.userId === userId) || (email && m.email === email))
    );
    if (!member) return null;
    return { project, role: member.role };
  }

  async listProjectsByOwner(ownerId: string, email?: string): Promise<ProjectRecord[]> {
    const memberProjectIds = new Set(
      this.projectMembers
        .filter(m => (ownerId && m.userId === ownerId) || (email && m.email === email))
        .map(m => m.projectId)
    );
    return this.projects.filter(p => p.ownerId === ownerId || memberProjectIds.has(p.id));
  }

  async createProject(name: string, ownerId: string, id?: string, creatorEmail?: string): Promise<ProjectRecord> {
    const project: ProjectRecord = {
      id: id || `proj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name,
      ownerId,
      environments: ["production", "staging", "development"],
      retentionDays: 30,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.projects.push(project);
    const ownerUser = this.users.find(u => u.id === ownerId);
    const resolvedEmail = creatorEmail || ownerUser?.email;
    if (resolvedEmail) {
      this.projectMembers.push({
        id: `mem_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        projectId: project.id,
        userId: ownerId,
        email: resolvedEmail,
        role: "owner",
        createdAt: new Date()
      });
    }
    return project;
  }

  async createApiKey(projectId: string, keyHash: string, name: string, options?: CreateApiKeyOptions): Promise<ApiKeyRecord> {
    const keyType: ApiKeyType = options?.keyType || "sdk";
    const scopes = options?.scopes || (keyType === "source" ? [...DEFAULT_SOURCE_SCOPES] : [...DEFAULT_SDK_SCOPES]);
    const key: ApiKeyRecord = {
      id: `key_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId,
      keyHash,
      publicId: options?.publicId || null,
      maskedKey: options?.maskedKey || null,
      keyType,
      scopes,
      allowedEnvironment: options?.allowedEnvironment || null,
      name,
      expiresAt: options?.expiresAt || null,
      lastUsedAt: null,
      rotatedFromId: options?.rotatedFromId || null,
      createdAt: new Date(),
      revokedAt: null
    };
    this.apiKeys.push(key);
    this.credentialAudits.push({
      id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId,
      apiKeyId: key.id,
      actorUserId: options?.actorUserId || null,
      action: options?.rotatedFromId ? "rotated" : "created",
      metadata: { name, keyType, scopes, allowedEnvironment: key.allowedEnvironment },
      createdAt: new Date()
    });
    return key;
  }

  async listApiKeys(projectId: string): Promise<ApiKeyRecord[]> {
    return this.apiKeys
      .filter(k => k.projectId === projectId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findApiKeyById(projectId: string, keyId: string): Promise<ApiKeyRecord | null> {
    return this.apiKeys.find(k => k.id === keyId && k.projectId === projectId) || null;
  }

  async rotateApiKey(
    projectId: string,
    keyId: string,
    replacement: { keyHash: string; publicId: string; maskedKey: string; name?: string; expiresAt?: Date | null },
    actorUserId?: string
  ): Promise<ApiKeyRecord | null> {
    const existing = this.apiKeys.find(k => k.id === keyId && k.projectId === projectId && !k.revokedAt);
    if (!existing) return null;
    await this.revokeApiKey(projectId, keyId, actorUserId);
    return this.createApiKey(projectId, replacement.keyHash, replacement.name || `${existing.name} (rotated)`, {
      publicId: replacement.publicId,
      maskedKey: replacement.maskedKey,
      keyType: existing.keyType || "sdk",
      scopes: existing.scopes,
      allowedEnvironment: existing.allowedEnvironment,
      expiresAt: replacement.expiresAt !== undefined ? replacement.expiresAt : existing.expiresAt,
      rotatedFromId: existing.id,
      actorUserId
    });
  }

  async revokeApiKey(projectId: string, keyId: string, actorUserId?: string): Promise<boolean> {
    const key = this.apiKeys.find((k) => k.id === keyId && k.projectId === projectId && !k.revokedAt);
    if (key) {
      key.revokedAt = new Date();
      this.credentialAudits.push({
        id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        projectId,
        apiKeyId: key.id,
        actorUserId: actorUserId || null,
        action: "revoked",
        metadata: { name: key.name },
        createdAt: new Date()
      });
      return true;
    }
    return false;
  }

  async listCredentialAudits(projectId: string): Promise<CredentialAuditRecord[]> {
    return this.credentialAudits
      .filter(a => a.projectId === projectId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 50);
  }

  async registerServiceInstance(input: RegisterServiceInstanceInput): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord }> {
    const now = input.now || new Date();
    const namespace = input.namespace || "default";
    let service = this.services.find(
      s =>
        s.projectId === input.projectId &&
        s.namespace === namespace &&
        s.name === input.serviceName &&
        s.environment === input.environment
    );
    if (!service) {
      service = {
        id: `svc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        projectId: input.projectId,
        namespace,
        name: input.serviceName,
        environment: input.environment,
        latestRelease: input.release || null,
        latestCommitSha: input.commitSha || null,
        sdkVersion: input.sdkVersion || "0.1.0",
        firstSeenAt: now,
        lastSeenAt: now
      };
      this.services.push(service);
    } else {
      if (input.release) service.latestRelease = input.release;
      if (input.commitSha) service.latestCommitSha = input.commitSha;
      if (input.sdkVersion) service.sdkVersion = input.sdkVersion;
      service.lastSeenAt = now;
    }

    let instance = this.serviceInstances.find(
      inst => inst.serviceId === service!.id && inst.instanceId === input.instanceId
    );
    if (!instance) {
      instance = {
        id: `inst_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        serviceId: service.id,
        projectId: input.projectId,
        instanceId: input.instanceId,
        sdkName: input.sdkName || "@neeravgoyal/tracepilot-sdk",
        sdkVersion: input.sdkVersion || "0.1.0",
        runtime: input.runtime || null,
        release: input.release || null,
        commitSha: input.commitSha || null,
        registeredAt: now,
        lastHeartbeatAt: now,
        lastTelemetryAt: null
      };
      this.serviceInstances.push(instance);
    } else {
      instance.lastHeartbeatAt = now;
      instance.sdkName = input.sdkName || instance.sdkName;
      instance.sdkVersion = input.sdkVersion || instance.sdkVersion;
      if (input.runtime) instance.runtime = input.runtime;
      if (input.release) instance.release = input.release;
      if (input.commitSha) instance.commitSha = input.commitSha;
    }
    return { service, instance };
  }

  async recordInstanceHeartbeat(input: {
    projectId: string;
    serviceName: string;
    namespace?: string;
    environment: string;
    instanceId: string;
    sdkVersion?: string;
    release?: string;
    commitSha?: string;
    now?: Date;
  }): Promise<{ service: ServiceRecord; instance: ServiceInstanceRecord } | null> {
    const now = input.now || new Date();
    const namespace = input.namespace || "default";
    const service = this.services.find(
      s =>
        s.projectId === input.projectId &&
        s.namespace === namespace &&
        s.name === input.serviceName &&
        s.environment === input.environment
    );
    if (!service) return null;
    const instance = this.serviceInstances.find(
      inst => inst.serviceId === service.id && inst.projectId === input.projectId && inst.instanceId === input.instanceId
    );
    if (!instance) return null;
    service.lastSeenAt = now;
    instance.lastHeartbeatAt = now;
    if (input.sdkVersion) instance.sdkVersion = input.sdkVersion;
    if (input.release) instance.release = input.release;
    if (input.commitSha) instance.commitSha = input.commitSha;
    return { service, instance };
  }

  async recordInstanceTelemetry(
    projectId: string,
    serviceName: string,
    environment: string,
    instanceId?: string,
    now: Date = new Date()
  ): Promise<void> {
    const service = this.services.find(
      s => s.projectId === projectId && s.name === serviceName && s.environment === environment
    );
    if (service) {
      service.lastSeenAt = now;
      if (instanceId) {
        const inst = this.serviceInstances.find(
          i => i.serviceId === service.id && i.projectId === projectId && i.instanceId === instanceId
        );
        if (inst) inst.lastTelemetryAt = now;
      }
    }
  }

  async listServicesByProject(projectId: string, environment?: string): Promise<ServiceRecord[]> {
    return this.services
      .filter(s => s.projectId === projectId && (!environment || s.environment === environment))
      .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
  }

  async listInstancesByProject(projectId: string, environment?: string): Promise<ServiceInstanceRecord[]> {
    const allowedServiceIds = environment
      ? new Set(this.services.filter(s => s.projectId === projectId && s.environment === environment).map(s => s.id))
      : null;
    return this.serviceInstances
      .filter(inst => inst.projectId === projectId && (!allowedServiceIds || allowedServiceIds.has(inst.serviceId)))
      .sort((a, b) => b.registeredAt.getTime() - a.registeredAt.getTime());
  }

  async updateProject(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null> {
    const project = this.projects.find((p) => p.id === id);
    if (!project) return null;
    if (updates.name !== undefined) project.name = updates.name;
    if (updates.environments !== undefined) project.environments = updates.environments;
    if (updates.retentionDays !== undefined) project.retentionDays = updates.retentionDays;
    project.updatedAt = new Date();
    return project;
  }

  async deleteProject(id: string): Promise<boolean> {
    const idx = this.projects.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.projects.splice(idx, 1);
    this.incidents = this.incidents.filter((i) => i.projectId !== id);
    this.spans = this.spans.filter((s) => s.projectId !== id);
    this.apiKeys = this.apiKeys.filter((k) => k.projectId !== id);
    this.projectMembers = this.projectMembers.filter((m) => m.projectId !== id);
    this.services = this.services.filter((s) => s.projectId !== id);
    this.serviceInstances = this.serviceInstances.filter((inst) => inst.projectId !== id);
    this.credentialAudits = this.credentialAudits.filter((a) => a.projectId !== id);
    this.codeEvidence = this.codeEvidence.filter((e) => e.projectId !== id);
    this.ingestionJobs = this.ingestionJobs.filter((j) => j.projectId !== id);
    this.analysisJobs = this.analysisJobs.filter((j) => j.projectId !== id);
    this.websites = this.websites.filter((w) => w.projectId !== id);
    this.scans = this.scans.filter((s) => s.projectId !== id);
    return true;
  }

  async listProjectMembers(projectId: string): Promise<ProjectMemberRecord[]> {
    return this.projectMembers.filter((m) => m.projectId === projectId);
  }

  async addProjectMember(projectId: string, email: string, role: "owner" | "admin" | "member" = "member", userId?: string): Promise<ProjectMemberRecord> {
    const existing = this.projectMembers.find((m) => m.projectId === projectId && m.email === email);
    if (existing) {
      existing.role = role;
      if (userId) existing.userId = userId;
      return existing;
    }
    const matchingUser = this.users.find(u => u.email === email);
    const member: ProjectMemberRecord = {
      id: `mem_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId,
      userId: userId || matchingUser?.id,
      email,
      role,
      createdAt: new Date()
    };
    this.projectMembers.push(member);
    return member;
  }

  async removeProjectMember(projectId: string, memberId: string): Promise<boolean> {
    const index = this.projectMembers.findIndex((m) => m.projectId === projectId && m.id === memberId);
    if (index === -1) return false;
    const member = this.projectMembers[index];
    if (member.role === "owner") {
      const ownerCount = this.projectMembers.filter((m) => m.projectId === projectId && m.role === "owner").length;
      if (ownerCount <= 1) {
        throw new Error("Cannot remove the last owner of the project.");
      }
    }
    this.projectMembers.splice(index, 1);
    return true;
  }

  async createIncident(data: CreateIncidentInput): Promise<IncidentRecord> {
    // Atomic idempotent deduplication by stable (projectId, eventId)
    if (data.eventId) {
      const eventKey = `${data.projectId}::${data.eventId}`;
      const seenIncidentId = this.seenEventIds.get(eventKey);
      if (seenIncidentId) {
        const existingByEvent = this.incidents.find(i => i.id === seenIncidentId);
        if (existingByEvent) {
          return { ...existingByEvent, deduplicated: true };
        }
      }
    }

    // Group occurrences by deterministic (projectId, fingerprint)
    const existing = this.incidents.find(
      (i) => i.projectId === data.projectId && i.fingerprint === data.fingerprint
    );
    if (existing) {
      existing.occurrences = (existing.occurrences || 1) + (data.occurrences || 1);
      existing.lastSeenAt = data.occurredAt || new Date();
      if (data.serviceName) existing.serviceName = data.serviceName;
      if (data.instanceId) existing.instanceId = data.instanceId;
      if (data.eventId) {
        this.seenEventIds.set(`${data.projectId}::${data.eventId}`, existing.id);
      }
      return { ...existing, deduplicated: false };
    }

    const incident: IncidentRecord = {
      id: `inc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: data.projectId,
      fingerprint: data.fingerprint,
      eventType: data.eventType,
      exceptionType: data.exceptionType,
      message: data.message,
      stackTrace: data.stackTrace || null,
      environment: data.environment,
      release: data.release,
      serviceName: data.serviceName || (data.context?.tags as any)?.service || (data.context?.service as string) || null,
      instanceId: data.instanceId || (data.context?.instanceId as string) || null,
      runtime: data.runtime,
      context: data.context || null,
      occurredAt: data.occurredAt,
      status: data.status || "unresolved",
      occurrences: data.occurrences || 1,
      lastSeenAt: data.occurredAt,
      eventId: data.eventId || null,
      deduplicated: false,
      createdAt: new Date()
    };
    this.incidents.push(incident);
    if (data.eventId) {
      this.seenEventIds.set(`${data.projectId}::${data.eventId}`, incident.id);
    }
    return incident;
  }

  async findIncidentById(id: string): Promise<IncidentRecord | null> {
    return this.incidents.find((i) => i.id === id) || null;
  }

  async listIncidents(filters?: {
    projectId?: string;
    environment?: string;
    release?: string;
    status?: string;
    search?: string;
    cursor?: string;
    limit?: number;
  }): Promise<IncidentRecord[]> {
    let results = [...this.incidents];
    if (filters?.projectId) results = results.filter((i) => i.projectId === filters.projectId);
    if (filters?.environment) results = results.filter((i) => i.environment === filters.environment);
    if (filters?.release) results = results.filter((i) => i.release === filters.release);
    if (filters?.status) results = results.filter((i) => i.status === filters.status);
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      results = results.filter(
        (i) =>
          i.message.toLowerCase().includes(q) ||
          i.exceptionType.toLowerCase().includes(q) ||
          (i.stackTrace && i.stackTrace.toLowerCase().includes(q))
      );
    }
    results.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    if (filters?.cursor) {
      const cursorIndex = results.findIndex((i) => i.id === filters.cursor);
      if (cursorIndex >= 0) {
        results = results.slice(cursorIndex + 1);
      }
    }
    return results.slice(0, filters?.limit ?? 50);
  }

  // --- P3-C01 - P3-C03: Distributed Tracing in-memory methods ---
  async ingestSpans(spansInput: IngestSpanInput[]): Promise<SpanRecord[]> {
    const created: SpanRecord[] = [];
    for (const s of spansInput) {
      // Deduplicate by (projectId, traceId, spanId)
      const existing = this.spans.find(
        (sp) => sp.projectId === s.projectId && sp.traceId === s.traceId && sp.spanId === s.spanId
      );
      if (existing) {
        created.push(existing);
        continue;
      }

      const durationMs = s.durationMs !== undefined
        ? s.durationMs
        : Math.max(0, s.endTime.getTime() - s.startTime.getTime());

      const span: SpanRecord = {
        id: `span_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        traceId: s.traceId,
        spanId: s.spanId,
        parentSpanId: s.parentSpanId || null,
        projectId: s.projectId,
        serviceName: s.serviceName,
        name: s.name,
        startTime: s.startTime,
        endTime: s.endTime,
        durationMs,
        statusCode: s.statusCode || "ok",
        statusMessage: s.statusMessage || null,
        attributes: s.attributes || {},
        events: s.events || [],
        createdAt: new Date()
      };
      this.spans.push(span);
      created.push(span);
    }
    return created;
  }

  async listTraces(filters: {
    projectId: string;
    serviceName?: string;
    status?: string;
    minDurationMs?: number;
    limit?: number;
  }): Promise<TraceSummary[]> {
    const projectSpans = this.spans.filter((s) => s.projectId === filters.projectId);
    const traceMap = new Map<string, SpanRecord[]>();
    for (const span of projectSpans) {
      if (!traceMap.has(span.traceId)) {
        traceMap.set(span.traceId, []);
      }
      traceMap.get(span.traceId)!.push(span);
    }

    const summaries: TraceSummary[] = [];
    for (const [traceId, spans] of traceMap.entries()) {
      spans.sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
      const rootSpan = spans.find((s) => !s.parentSpanId) || spans[0];
      const services = new Set(spans.map((s) => s.serviceName));
      const hasError = spans.some((s) => s.statusCode === "error");
      const startTime = spans[0].startTime;
      const latestEndTime = new Date(Math.max(...spans.map((s) => s.endTime.getTime())));
      const durationMs = Math.max(0, latestEndTime.getTime() - startTime.getTime());

      if (filters.serviceName && !services.has(filters.serviceName)) continue;
      if (filters.status === "error" && !hasError) continue;
      if (filters.status === "ok" && hasError) continue;
      if (filters.minDurationMs && durationMs < filters.minDurationMs) continue;

      summaries.push({
        traceId,
        projectId: filters.projectId,
        rootSpanName: rootSpan.name,
        serviceName: rootSpan.serviceName,
        serviceCount: services.size,
        spanCount: spans.length,
        durationMs,
        hasError,
        startTime
      });
    }

    summaries.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
    return summaries.slice(0, filters.limit ?? 50);
  }

  async findTraceSpans(projectId: string, traceId: string): Promise<SpanRecord[]> {
    return this.spans
      .filter((s) => s.projectId === projectId && s.traceId === traceId)
      .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  }

  // --- Website Bug Scanner in-memory methods ---
  async createWebsite(data: { projectId: string; domain: string; normalizedBaseUrl: string; createdBy?: string }): Promise<WebsiteRecord> {
    const website: WebsiteRecord = {
      id: `web_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: data.projectId,
      domain: data.domain,
      normalizedBaseUrl: data.normalizedBaseUrl,
      verificationToken: `tp_verify_${crypto.randomBytes(16).toString("hex")}`,
      verificationStatus: process.env.PAUSE_AUTH === "true" ? "verified" : "pending",
      verificationMethod: "http_token",
      verifiedAt: process.env.PAUSE_AUTH === "true" ? new Date() : null,
      createdBy: data.createdBy || null,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.websites.push(website);
    return website;
  }

  async findWebsiteById(id: string): Promise<WebsiteRecord | null> {
    return this.websites.find((w) => w.id === id) || null;
  }

  async findWebsiteByDomain(projectId: string, domain: string): Promise<WebsiteRecord | null> {
    return this.websites.find((w) => w.projectId === projectId && w.domain === domain) || null;
  }

  async listWebsitesByProject(projectId: string): Promise<WebsiteRecord[]> {
    return this.websites.filter((w) => w.projectId === projectId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateWebsiteVerification(id: string, status: string, verifiedAt?: Date): Promise<WebsiteRecord> {
    const website = this.websites.find((w) => w.id === id);
    if (!website) throw new Error(`Website not found: ${id}`);
    website.verificationStatus = status;
    website.verifiedAt = verifiedAt || (status === "verified" ? new Date() : null);
    website.updatedAt = new Date();
    return website;
  }

  async createWebsiteScan(data: {
    websiteId: string;
    projectId: string;
    initiatedBy?: string;
    scanType?: string;
    configurationJson: any;
  }): Promise<WebsiteScanRecord> {
    const scan: WebsiteScanRecord = {
      id: `scan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      websiteId: data.websiteId,
      projectId: data.projectId,
      initiatedBy: data.initiatedBy || null,
      scanType: data.scanType || "quick",
      status: "pending",
      configurationJson: data.configurationJson,
      pagesDiscovered: 0,
      pagesScanned: 0,
      healthScore: null,
      coverageJson: null,
      errorSummary: null,
      startedAt: null,
      completedAt: null,
      createdAt: new Date()
    };
    this.scans.push(scan);
    return scan;
  }

  async findScanById(id: string): Promise<WebsiteScanRecord | null> {
    return this.scans.find((s) => s.id === id) || null;
  }

  async listScansByWebsite(websiteId: string): Promise<WebsiteScanRecord[]> {
    return this.scans.filter((s) => s.websiteId === websiteId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listScansByProject(projectId: string): Promise<WebsiteScanRecord[]> {
    return this.scans.filter((s) => s.projectId === projectId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateScanProgress(id: string, progress: {
    status?: string;
    pagesDiscovered?: number;
    pagesScanned?: number;
    healthScore?: number;
    coverageJson?: any;
    errorSummary?: string;
    startedAt?: Date;
    completedAt?: Date;
  }): Promise<WebsiteScanRecord> {
    const scan = this.scans.find((s) => s.id === id);
    if (!scan) throw new Error(`Scan not found: ${id}`);
    if (progress.status !== undefined) scan.status = progress.status;
    if (progress.pagesDiscovered !== undefined) scan.pagesDiscovered = progress.pagesDiscovered;
    if (progress.pagesScanned !== undefined) scan.pagesScanned = progress.pagesScanned;
    if (progress.healthScore !== undefined) scan.healthScore = progress.healthScore;
    if (progress.coverageJson !== undefined) scan.coverageJson = progress.coverageJson;
    if (progress.errorSummary !== undefined) scan.errorSummary = progress.errorSummary;
    if (progress.startedAt !== undefined) scan.startedAt = progress.startedAt;
    if (progress.completedAt !== undefined) scan.completedAt = progress.completedAt;
    return scan;
  }

  async createScannedPage(data: {
    scanId: string;
    normalizedUrl: string;
    httpStatus?: number;
    pageTitle?: string;
    loadMetricsJson?: any;
    screenshotRef?: string;
    scanStatus?: string;
    errorMessage?: string;
  }): Promise<ScannedPageRecord> {
    const page: ScannedPageRecord = {
      id: `page_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      scanId: data.scanId,
      normalizedUrl: data.normalizedUrl,
      httpStatus: data.httpStatus ?? 200,
      pageTitle: data.pageTitle || null,
      loadMetricsJson: data.loadMetricsJson || null,
      screenshotRef: data.screenshotRef || null,
      scanStatus: data.scanStatus || "completed",
      errorMessage: data.errorMessage || null,
      scannedAt: new Date()
    };
    this.pages.push(page);
    return page;
  }

  async listScannedPages(scanId: string): Promise<ScannedPageRecord[]> {
    return this.pages.filter((p) => p.scanId === scanId).sort((a, b) => a.scannedAt.getTime() - b.scannedAt.getTime());
  }

  async createScanFinding(data: {
    scanId: string;
    websiteId: string;
    pageId?: string;
    issueFingerprint: string;
    title: string;
    description: string;
    category: string;
    severity: string;
    confidence?: string;
    verificationStatus?: string;
    expectedBehavior?: string;
    actualBehavior?: string;
    reproductionSteps?: any;
    evidenceJson?: any;
    suggestedFix?: string;
    aiAnalysisJson?: any;
  }): Promise<ScanFindingRecord> {
    const finding: ScanFindingRecord = {
      id: `fnd_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      scanId: data.scanId,
      websiteId: data.websiteId,
      pageId: data.pageId || null,
      issueFingerprint: data.issueFingerprint,
      title: data.title,
      description: data.description,
      category: data.category,
      severity: data.severity,
      confidence: data.confidence || "high",
      verificationStatus: data.verificationStatus || "verified",
      expectedBehavior: data.expectedBehavior || null,
      actualBehavior: data.actualBehavior || null,
      reproductionSteps: data.reproductionSteps || null,
      evidenceJson: data.evidenceJson || null,
      suggestedFix: data.suggestedFix || null,
      aiAnalysisJson: data.aiAnalysisJson || null,
      incidentId: null,
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
      createdAt: new Date()
    };
    this.findings.push(finding);
    return finding;
  }

  async findScanFindingById(id: string): Promise<ScanFindingRecord | null> {
    return this.findings.find((f) => f.id === id) || null;
  }

  async listScanFindings(scanId: string, filters?: { category?: string; severity?: string; verificationStatus?: string }): Promise<ScanFindingRecord[]> {
    let results = this.findings.filter((f) => f.scanId === scanId);
    if (filters?.category) results = results.filter((f) => f.category === filters.category);
    if (filters?.severity) results = results.filter((f) => f.severity === filters.severity);
    if (filters?.verificationStatus) results = results.filter((f) => f.verificationStatus === filters.verificationStatus);
    results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return results;
  }

  async updateScanFindingIncident(findingId: string, incidentId: string): Promise<ScanFindingRecord> {
    const finding = this.findings.find((f) => f.id === findingId);
    if (!finding) throw new Error(`Finding not found: ${findingId}`);
    finding.incidentId = incidentId;
    return finding;
  }

  async createScanReport(data: {
    scanId: string;
    summaryJson: any;
    scoreBreakdownJson: any;
    coverageJson: any;
    exportStorageKey?: string;
  }): Promise<ScanReportRecord> {
    const report: ScanReportRecord = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      scanId: data.scanId,
      summaryJson: data.summaryJson,
      scoreBreakdownJson: data.scoreBreakdownJson,
      coverageJson: data.coverageJson,
      exportStorageKey: data.exportStorageKey || null,
      generatedAt: new Date()
    };
    this.reports.push(report);
    return report;
  }

  async findScanReportByScanId(scanId: string): Promise<ScanReportRecord | null> {
    return this.reports.find((r) => r.scanId === scanId) || null;
  }

  // Code Evidence implementation
  async upsertCodeEvidence(chunks: CodeEvidenceRecord[]): Promise<number> {
    let count = 0;
    for (const chunk of chunks) {
      const idx = this.codeEvidence.findIndex(c => c.id === chunk.id);
      if (idx >= 0) {
        this.codeEvidence[idx] = chunk;
      } else {
        this.codeEvidence.push(chunk);
      }
      count++;
    }
    return count;
  }

  async findCodeEvidenceById(id: string): Promise<CodeEvidenceRecord | null> {
    return this.codeEvidence.find(c => c.id === id) || null;
  }

  async findCodeEvidenceByRevision(projectId: string, commitSha: string): Promise<CodeEvidenceRecord[]> {
    return this.codeEvidence.filter(c => c.projectId === projectId && c.commitSha === commitSha);
  }

  async findCodeEvidenceByFile(projectId: string, filePath: string, commitSha?: string): Promise<CodeEvidenceRecord[]> {
    return this.codeEvidence.filter(c => {
      if (c.projectId !== projectId) return false;
      if (c.filePath !== filePath) return false;
      if (commitSha && c.commitSha !== commitSha) return false;
      return true;
    });
  }

  async listCodeEvidence(projectId: string): Promise<CodeEvidenceRecord[]> {
    return this.codeEvidence.filter(c => c.projectId === projectId);
  }

  async pruneStaleEvidence(projectId: string, commitSha: string, activeFilePaths: string[]): Promise<number> {
    const initialCount = this.codeEvidence.length;
    const activeSet = new Set(activeFilePaths);
    this.codeEvidence = this.codeEvidence.filter(c => {
      if (c.projectId === projectId && c.commitSha === commitSha) {
        return activeSet.has(c.filePath);
      }
      return true;
    });
    return initialCount - this.codeEvidence.length;
  }

  // Ingestion Jobs implementation
  async createIngestionJob(data: Omit<IngestionJobRecord, "id" | "createdAt">): Promise<IngestionJobRecord> {
    const job: IngestionJobRecord = {
      ...data,
      id: `ingest_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date()
    };
    this.ingestionJobs.push(job);
    return job;
  }

  async updateIngestionJob(id: string, updates: Partial<IngestionJobRecord>): Promise<IngestionJobRecord | null> {
    const job = this.ingestionJobs.find(j => j.id === id);
    if (!job) return null;
    Object.assign(job, updates);
    return job;
  }

  async findIngestionJobById(id: string): Promise<IngestionJobRecord | null> {
    return this.ingestionJobs.find(j => j.id === id) || null;
  }

  async listIngestionJobs(projectId: string): Promise<IngestionJobRecord[]> {
    return this.ingestionJobs.filter(j => j.projectId === projectId);
  }

  // Analysis Jobs & Feedback implementation
  async createAnalysisJob(data: Omit<AnalysisJobRecord, "id" | "createdAt">): Promise<AnalysisJobRecord> {
    const job: AnalysisJobRecord = {
      ...data,
      id: `analysis_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date()
    };
    this.analysisJobs.push(job);
    return job;
  }

  async updateAnalysisJob(id: string, updates: Partial<AnalysisJobRecord>): Promise<AnalysisJobRecord | null> {
    const job = this.analysisJobs.find(j => j.id === id);
    if (!job) return null;
    Object.assign(job, updates);
    return job;
  }

  async findAnalysisJobById(id: string): Promise<AnalysisJobRecord | null> {
    return this.analysisJobs.find(j => j.id === id) || null;
  }

  async listAnalysisJobsByIncident(incidentId: string): Promise<AnalysisJobRecord[]> {
    return this.analysisJobs
      .filter(j => j.incidentId === incidentId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async saveAnalysisFeedback(jobId: string, feedback: { helpful: boolean; score?: number; comment?: string }): Promise<AnalysisJobRecord | null> {
    const job = this.analysisJobs.find(j => j.id === jobId);
    if (!job) return null;
    job.feedback = {
      ...feedback,
      submittedAt: new Date()
    };
    return job;
  }
}

export function isExplicitInMemoryMode(): boolean {
  if (process.env.NODE_ENV === "production") {
    return false;
  }
  return process.env.USE_IN_MEMORY_DB === "true" || process.env.NODE_ENV === "test";
}

// Active repository instance. Uses InMemory only when explicitly enabled for tests or local USE_IN_MEMORY_DB=true.
let currentRepository: ITracePilotRepository = isExplicitInMemoryMode()
  ? new InMemoryTracePilotRepository()
  : new PrismaTracePilotRepository();

export function getRepository(): ITracePilotRepository {
  return currentRepository;
}

export function setRepository(repo: ITracePilotRepository): void {
  currentRepository = repo;
}

export interface DatabaseReadinessStatus {
  status: "connected" | "in_memory" | "unavailable";
  ready: boolean;
  mode: "postgresql" | "in_memory";
  message: string;
}

export async function checkDatabaseReadiness(): Promise<DatabaseReadinessStatus> {
  const repo = getRepository();
  if (repo instanceof InMemoryTracePilotRepository) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: "unavailable",
        ready: false,
        mode: "in_memory",
        message: "In-memory repository is not permitted in production."
      };
    }
    return {
      status: "in_memory",
      ready: true,
      mode: "in_memory",
      message: "Using explicit in-memory repository (PostgreSQL disabled for test/dev mode)."
    };
  }

  const prisma = (repo as any).prisma as PrismaClient | undefined;
  const client = prisma || getPrismaClient();

  try {
    await Promise.race([
      client.$queryRaw`SELECT 1`,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new DatabaseUnavailableError("Database readiness probe timed out.")), 3000)
      )
    ]);
    return {
      status: "connected",
      ready: true,
      mode: "postgresql",
      message: "PostgreSQL connection verified."
    };
  } catch (err) {
    const safeMsg = err instanceof Error ? err.message.split("\n")[0].slice(0, 120) : "Unknown error";
    console.error("[DB] Readiness check failed:", safeMsg);
    return {
      status: "unavailable",
      ready: false,
      mode: "postgresql",
      message: "PostgreSQL database is unavailable or unreachable."
    };
  }
}
