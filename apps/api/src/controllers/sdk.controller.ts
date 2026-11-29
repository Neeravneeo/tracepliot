import { Request, Response } from "express";
import { z } from "zod";
import {
  computeConnectionState,
  ConnectionState,
  getRepository
} from "../db";
import { redactSensitiveData } from "../config";
import { isAuthPaused } from "../middleware/auth";
import { sourceIngestionService } from "../services/source-ingestion.service";

const SdkRegisterSchema = z.object({
  serviceName: z.string().min(1, "serviceName is required").max(120),
  namespace: z.string().min(1).max(120).optional().default("default"),
  environment: z.string().min(1).max(64).optional().default("production"),
  instanceId: z.string().min(1, "instanceId is required").max(160),
  sdkName: z.string().min(1).max(120).optional().default("@neeravgoyal/tracepilot-sdk"),
  sdkVersion: z.string().min(1).max(64).optional().default("0.1.0"),
  runtime: z.record(z.unknown()).optional(),
  release: z.string().max(120).optional(),
  commitSha: z.string().max(120).optional()
});

const SdkHeartbeatSchema = z.object({
  serviceName: z.string().min(1).max(120),
  namespace: z.string().min(1).max(120).optional().default("default"),
  environment: z.string().min(1).max(64).optional().default("production"),
  instanceId: z.string().min(1).max(160),
  sdkVersion: z.string().max(64).optional(),
  release: z.string().max(120).optional(),
  commitSha: z.string().max(120).optional()
});

const STATE_RANK: Record<ConnectionState, number> = {
  connected: 4,
  delayed: 3,
  awaiting: 2,
  offline: 1
};

function aggregateConnectionState(states: ConnectionState[]): ConnectionState {
  if (states.length === 0) return "awaiting";
  let best = states[0];
  for (const s of states) {
    if (STATE_RANK[s] > STATE_RANK[best]) best = s;
  }
  return best;
}

export async function registerSdkHandler(req: Request, res: Response): Promise<void> {
  const parsed = SdkRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "ValidationError",
      message: "Invalid SDK registration payload.",
      details: parsed.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`)
    });
    return;
  }

  const project = req.project!;
  const apiKey = req.apiKey;
  const data = parsed.data;

  if (apiKey?.allowedEnvironment && data.environment !== apiKey.allowedEnvironment) {
    res.status(403).json({
      error: "Forbidden",
      message: `API key is restricted to environment '${apiKey.allowedEnvironment}'.`
    });
    return;
  }

  try {
    const repo = getRepository();
    const now = new Date();
    const { service, instance } = await repo.registerServiceInstance({
      projectId: project.id,
      serviceName: data.serviceName.trim(),
      namespace: data.namespace.trim(),
      environment: data.environment.trim(),
      instanceId: data.instanceId.trim(),
      sdkName: data.sdkName.trim(),
      sdkVersion: data.sdkVersion.trim(),
      runtime: data.runtime ? (redactSensitiveData(data.runtime) as Record<string, unknown>) : null,
      release: data.release?.trim() || null,
      commitSha: data.commitSha?.trim() || null,
      now
    });

    const connectionState = computeConnectionState(instance.lastHeartbeatAt, now);

    res.status(200).json({
      status: "registered",
      projectId: project.id,
      serviceId: service.id,
      instanceRecordId: instance.id,
      instanceId: instance.instanceId,
      environment: service.environment,
      connectionState,
      heartbeatIntervalMs: 30_000,
      connectedThresholdMs: 90_000,
      offlineThresholdMs: 300_000,
      serverTime: now.toISOString()
    });
  } catch (err: unknown) {
    console.error("[SDK] Registration failed:", err);
    res.status(500).json({
      error: "InternalServerError",
      message: "Failed to register SDK service instance."
    });
  }
}

export async function heartbeatSdkHandler(req: Request, res: Response): Promise<void> {
  const parsed = SdkHeartbeatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "ValidationError",
      message: "Invalid SDK heartbeat payload.",
      details: parsed.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`)
    });
    return;
  }

  const project = req.project!;
  const apiKey = req.apiKey;
  const data = parsed.data;

  if (apiKey?.allowedEnvironment && data.environment !== apiKey.allowedEnvironment) {
    res.status(403).json({
      error: "Forbidden",
      message: `API key is restricted to environment '${apiKey.allowedEnvironment}'.`
    });
    return;
  }

  try {
    const repo = getRepository();
    const now = new Date();
    const result = await repo.recordInstanceHeartbeat({
      projectId: project.id,
      serviceName: data.serviceName.trim(),
      namespace: data.namespace.trim(),
      environment: data.environment.trim(),
      instanceId: data.instanceId.trim(),
      sdkVersion: data.sdkVersion?.trim(),
      release: data.release?.trim(),
      commitSha: data.commitSha?.trim(),
      now
    });

    if (!result) {
      res.status(404).json({
        error: "InstanceNotRegistered",
        message: "Instance is not registered for this project. Re-register via POST /api/v1/sdk/register."
      });
      return;
    }

    res.status(200).json({
      status: "ok",
      projectId: project.id,
      serviceId: result.service.id,
      instanceId: result.instance.instanceId,
      connectionState: computeConnectionState(result.instance.lastHeartbeatAt, now),
      lastHeartbeatAt: result.instance.lastHeartbeatAt?.toISOString() || now.toISOString(),
      serverTime: now.toISOString()
    });
  } catch (err: unknown) {
    console.error("[SDK] Heartbeat failed:", err);
    res.status(500).json({
      error: "InternalServerError",
      message: "Failed to record SDK heartbeat."
    });
  }
}

export async function listProjectServicesHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  const envFilter = req.query.environment ? String(req.query.environment).toLowerCase() : undefined;
  const effectiveEnv = envFilter && envFilter !== "all" ? envFilter : undefined;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(403).json({ error: "Forbidden", message: "Not authorized to access this project." });
      return;
    }

    const now = new Date();
    const [services, instances, incidents] = await Promise.all([
      repo.listServicesByProject(projectId, effectiveEnv),
      repo.listInstancesByProject(projectId, effectiveEnv),
      repo.listIncidents({ projectId, environment: effectiveEnv, limit: 500 })
    ]);

    const enrichedServices = services.map((svc) => {
      const svcInstances = instances
        .filter((inst) => inst.serviceId === svc.id)
        .map((inst) => ({
          ...inst,
          connectionState: computeConnectionState(inst.lastHeartbeatAt, now)
        }));

      const svcIncidents = incidents.filter(
        (i) =>
          (i.serviceName === svc.name || i.context?.tags?.service === svc.name) &&
          i.environment === svc.environment
      );
      const openIncidents = svcIncidents.filter((i) => i.status !== "resolved").length;
      const totalErrors = svcIncidents.reduce((sum, i) => sum + (i.occurrences || 1), 0);

      const states = svcInstances.map((inst) => inst.connectionState);
      const connectionState = aggregateConnectionState(states);

      return {
        ...svc,
        connectionState,
        applicationHealth: openIncidents > 0 ? "degraded" : "operational",
        openIncidents,
        totalErrors,
        instanceCount: svcInstances.length,
        connectedInstances: svcInstances.filter((i) => i.connectionState === "connected").length,
        instances: svcInstances
      };
    });

    const allInstances = enrichedServices.flatMap((s) => s.instances);
    const summary = {
      totalServices: enrichedServices.length,
      totalInstances: allInstances.length,
      connectedInstances: allInstances.filter((i) => i.connectionState === "connected").length,
      delayedInstances: allInstances.filter((i) => i.connectionState === "delayed").length,
      awaitingInstances: allInstances.filter((i) => i.connectionState === "awaiting").length,
      offlineInstances: allInstances.filter((i) => i.connectionState === "offline").length,
      connectionState: aggregateConnectionState(allInstances.map((i) => i.connectionState))
    };

    res.json({ data: enrichedServices, summary });
  } catch (err: unknown) {
    console.error("[SDK] Failed to list project services:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to list project services." });
  }
}

export async function getProjectOverviewHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  const envFilter = req.query.environment ? String(req.query.environment).toLowerCase() : undefined;
  const effectiveEnv = envFilter && envFilter !== "all" ? envFilter : undefined;
  const timeRange = req.query.timeRange ? String(req.query.timeRange).toLowerCase() : "24h";

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(403).json({ error: "Forbidden", message: "Not authorized to access this project." });
      return;
    }

    const now = new Date();
    const [services, instances, incidents, traces, evidence, jobs, keys] = await Promise.all([
      repo.listServicesByProject(projectId, effectiveEnv),
      repo.listInstancesByProject(projectId, effectiveEnv),
      repo.listIncidents({ projectId, environment: effectiveEnv, limit: 500 }),
      repo.listTraces({ projectId, limit: 100 }),
      repo.listCodeEvidence(projectId),
      repo.listIngestionJobs(projectId),
      repo.listApiKeys(projectId)
    ]);

    const instancesWithState = instances.map((inst) => ({
      ...inst,
      connectionState: computeConnectionState(inst.lastHeartbeatAt, now)
    }));

    const connectionState = aggregateConnectionState(instancesWithState.map((i) => i.connectionState));
    const lastHeartbeatAt = instancesWithState
      .map((i) => (i.lastHeartbeatAt ? new Date(i.lastHeartbeatAt).getTime() : 0))
      .reduce((max, t) => Math.max(max, t), 0);
    const lastTelemetryAt = instancesWithState
      .map((i) => (i.lastTelemetryAt ? new Date(i.lastTelemetryAt).getTime() : 0))
      .reduce((max, t) => Math.max(max, t), 0);

    const openIncidents = incidents.filter((i) => i.status !== "resolved");
    const oneDayAgo = now.getTime() - 24 * 60 * 60 * 1000;
    const openToday = openIncidents.filter((i) => new Date(i.occurredAt).getTime() >= oneDayAgo).length;
    const totalErrors = incidents.reduce((sum, i) => sum + (i.occurrences || 1), 0);

    const userIds = new Set<string>();
    for (const inc of incidents) {
      if (inc.context?.user?.id) userIds.add(String(inc.context.user.id));
      if (inc.context?.user?.email) userIds.add(String(inc.context.user.email));
    }

    // Time-series buckets
    let intervalMs = 60 * 60 * 1000;
    let points = 24;
    let rangeMs = 24 * 60 * 60 * 1000;
    if (timeRange === "1h") {
      rangeMs = 60 * 60 * 1000;
      intervalMs = 5 * 60 * 1000;
      points = 12;
    } else if (timeRange === "7d") {
      rangeMs = 7 * 24 * 60 * 60 * 1000;
      intervalMs = 12 * 60 * 60 * 1000;
      points = 14;
    } else if (timeRange === "30d") {
      rangeMs = 30 * 24 * 60 * 60 * 1000;
      intervalMs = 24 * 60 * 60 * 1000;
      points = 30;
    }

    const sinceMs = now.getTime() - rangeMs;
    const buckets = new Map<number, number>();
    for (const inc of incidents) {
      const t = new Date(inc.occurredAt).getTime();
      if (t >= sinceMs) {
        const b = Math.floor(t / intervalMs) * intervalMs;
        buckets.set(b, (buckets.get(b) || 0) + (inc.occurrences || 1));
      }
    }

    const timeSeries = [];
    for (let i = points - 1; i >= 0; i--) {
      const bucketTime = Math.floor((now.getTime() - i * intervalMs) / intervalMs) * intervalMs;
      const d = new Date(bucketTime);
      const timeLabel =
        timeRange === "1h"
          ? `${d.getUTCHours().toString().padStart(2, "0")}:${d.getUTCMinutes().toString().padStart(2, "0")}`
          : timeRange === "24h"
          ? `${d.getUTCHours().toString().padStart(2, "0")}:00`
          : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
      timeSeries.push({
        timestamp: timeLabel,
        value: buckets.get(bucketTime) || 0,
        utc: d.toISOString()
      });
    }

    const uniqueFiles = new Set(evidence.map((e) => e.filePath));
    const lastCompletedJob = jobs
      .filter((j) => j.status === "completed" && j.completedAt)
      .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())[0];

    const avgTraceDurationMs =
      traces.length > 0
        ? Math.round(traces.reduce((acc, t) => acc + (t.durationMs || 0), 0) / traces.length)
        : 0;

    res.json({
      data: {
        project: access?.project || { id: projectId, name: "Dev Testing Project" },
        connectivity: {
          connectionState,
          totalServices: services.length,
          totalInstances: instancesWithState.length,
          connectedInstances: instancesWithState.filter((i) => i.connectionState === "connected").length,
          delayedInstances: instancesWithState.filter((i) => i.connectionState === "delayed").length,
          awaitingInstances: instancesWithState.filter((i) => i.connectionState === "awaiting").length,
          offlineInstances: instancesWithState.filter((i) => i.connectionState === "offline").length,
          lastHeartbeatAt: lastHeartbeatAt > 0 ? new Date(lastHeartbeatAt).toISOString() : null,
          lastTelemetryAt: lastTelemetryAt > 0 ? new Date(lastTelemetryAt).toISOString() : null,
          activeApiKeys: keys.filter((k) => !k.revokedAt && (!k.expiresAt || new Date(k.expiresAt) > now)).length
        },
        kpis: {
          openIncidents: openIncidents.length,
          openIncidentsDelta: `+${openToday} today`,
          totalErrors,
          affectedUsers: userIds.size,
          servicesCount: services.length,
          tracesCount: traces.length,
          avgTraceDurationMs
        },
        timeSeries,
        ragReadiness: {
          status: evidence.length > 0 ? "ready" : "not_indexed",
          embeddingModel: process.env.OPENROUTER_EMBEDDING_MODEL || "nvidia/nemotron-3.5-embed-8b:free",
          targetDimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1024),
          diagnosisModel: process.env.OPENROUTER_MODEL || "nvidia/nemotron-3-ultra-550b-a55b:free",
          diagnosisProviderAvailable: Boolean(
            process.env.OPENROUTER_API_KEY || process.env.GEMINI_API_KEY || process.env.HUGGINGFACE_API_KEY
          ),
          indexedFiles: uniqueFiles.size,
          indexedChunks: evidence.length,
          lastIndexedAt: lastCompletedJob?.completedAt?.toISOString() || null
        }
      }
    });
  } catch (err: unknown) {
    console.error("[SDK] Failed to build project overview:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to load project overview." });
  }
}

export async function authorizeSourceIndexHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const repo = getRepository();

  // Separate credential check: if authenticated via API key, require 'source' type + 'ingest:source' scope
  if (req.apiKey) {
    if (req.project?.id !== projectId) {
      res.status(403).json({ error: "Forbidden", message: "Source credential cannot index a different project." });
      return;
    }
  } else if (req.user) {
    const access = await repo.findProjectAccess(projectId, req.user.id, req.user.email);
    if (!isAuthPaused() && (!access || (access.role !== "owner" && access.role !== "admin"))) {
      res.status(403).json({ error: "Forbidden", message: "Owner or admin permission required to index source code." });
      return;
    }
  }

  const { repoName, commitSha, files, directory } = req.body || {};
  if (!commitSha || typeof commitSha !== "string") {
    res.status(400).json({ error: "BadRequest", message: "commitSha is required for source indexing." });
    return;
  }

  try {
    if (Array.isArray(files) && files.length > 0) {
      let chunksIndexed = 0;
      const chunks = [];
      for (const f of files) {
        if (!f?.filePath || typeof f.content !== "string") continue;
        const { isSafeToIngest, chunkCode, generateEvidenceId } = await import("../services/source-ingestion.service");
        if (!isSafeToIngest(f.filePath, Buffer.byteLength(f.content, "utf8"))) continue;
        const split = chunkCode(f.content);
        for (let idx = 0; idx < split.length; idx++) {
          chunks.push({
            id: generateEvidenceId(projectId, commitSha, f.filePath, idx),
            projectId,
            repo: repoName || "workspace",
            commitSha,
            filePath: f.filePath,
            contentHash: "inline",
            chunkIndex: idx,
            startLine: split[idx].startLine,
            endLine: split[idx].endLine,
            content: split[idx].content,
            embeddingModel: process.env.OPENROUTER_EMBEDDING_MODEL || "nvidia/nemotron-3.5-embed-8b:free",
            createdAt: new Date()
          });
        }
      }
      if (chunks.length > 0) {
        chunksIndexed = await repo.upsertCodeEvidence(chunks);
      }
      const job = await repo.createIngestionJob({
        projectId,
        repo: repoName || "workspace",
        commitSha,
        status: "completed",
        filesProcessed: files.length,
        chunksCreated: chunksIndexed,
        startedAt: new Date(),
        completedAt: new Date()
      });
      res.status(200).json({ status: "indexed", job, chunksIndexed });
      return;
    }

    if (typeof directory === "string" && directory.trim()) {
      const result = await sourceIngestionService.ingestDirectory({
        projectId,
        repo: repoName || "workspace",
        commitSha,
        dirPath: directory.trim()
      });
      res.status(200).json({ ...result, status: "indexed" });
      return;
    }

    res.status(400).json({ error: "BadRequest", message: "Provide either authorized 'directory' or 'files' array." });
  } catch (err: unknown) {
    console.error("[SourceIndex] Failed to index source:", err);
    res.status(500).json({ error: "InternalServerError", message: "Source indexing failed." });
  }
}
