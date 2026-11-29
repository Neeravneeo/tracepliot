import { Request, Response } from "express";
import { IngestEventInput, SingleIngestEventInput } from "../schemas/ingest.schema";
import { generateFingerprint } from "../crypto";
import { getRepository } from "../db";
import { redactSensitiveData } from "../config";

async function persistSingleEvent(
  projectId: string,
  ev: SingleIngestEventInput
): Promise<{ incidentId: string; deduplicated: boolean }> {
  const fingerprint = generateFingerprint(
    ev.exception.type,
    ev.exception.message,
    ev.exception.stack
  );

  const serviceName =
    ev.serviceName ||
    ev.tags?.service ||
    (typeof ev.context?.service === "string" ? ev.context.service : undefined);

  const instanceId =
    ev.instanceId ||
    ev.tags?.instanceId ||
    (typeof ev.context?.instanceId === "string" ? ev.context.instanceId : undefined);

  const repo = getRepository();
  const incident = await repo.createIncident({
    projectId,
    fingerprint,
    eventId: ev.eventId,
    eventType: ev.eventType,
    exceptionType: ev.exception.type,
    message: ev.exception.message,
    stackTrace: ev.exception.stack,
    environment: ev.environment,
    release: ev.release,
    serviceName,
    instanceId,
    runtime: redactSensitiveData(ev.runtime) as Record<string, unknown>,
    context: redactSensitiveData({
      ...(ev.context || {}),
      ...(instanceId ? { instanceId } : {}),
      tags: {
        ...(ev.tags || {}),
        ...(serviceName ? { service: serviceName } : {})
      }
    }),
    occurredAt: new Date(ev.timestamp)
  });

  if (serviceName) {
    await repo.recordInstanceTelemetry(
      projectId,
      serviceName,
      ev.environment,
      instanceId,
      new Date()
    );
  }

  return { incidentId: incident.id, deduplicated: Boolean(incident.deduplicated) };
}

export async function ingestEventHandler(req: Request, res: Response): Promise<void> {
  const body = req.body as IngestEventInput;
  const project = req.project!; // Guaranteed by requireApiKey middleware
  const apiKey = req.apiKey;

  try {
    if ("events" in body && Array.isArray(body.events)) {
      const results: Array<{
        index: number;
        eventId?: string;
        incidentId?: string;
        status: "accepted" | "rejected";
        deduplicated?: boolean;
        error?: string;
      }> = [];

      for (let i = 0; i < body.events.length; i++) {
        const ev = body.events[i];
        if (apiKey?.allowedEnvironment && ev.environment !== apiKey.allowedEnvironment) {
          results.push({
            index: i,
            eventId: ev.eventId,
            status: "rejected",
            error: `Environment '${ev.environment}' is disallowed by API key`
          });
          continue;
        }
        const saved = await persistSingleEvent(project.id, ev);
        results.push({
          index: i,
          eventId: ev.eventId,
          incidentId: saved.incidentId,
          status: "accepted",
          deduplicated: saved.deduplicated
        });
      }

      const acceptedCount = results.filter((r) => r.status === "accepted").length;
      if (acceptedCount === 0) {
        res.status(403).json({
          error: "Forbidden",
          message: "All batch events were rejected by credential environment policy.",
          results
        });
        return;
      }

      res.status(202).json({
        status: "accepted",
        accepted: acceptedCount,
        rejected: results.length - acceptedCount,
        results
      });
      return;
    }

    const single = body as SingleIngestEventInput;
    if (apiKey?.allowedEnvironment && single.environment !== apiKey.allowedEnvironment) {
      res.status(403).json({
        error: "Forbidden",
        message: `API key is restricted to environment '${apiKey.allowedEnvironment}'.`
      });
      return;
    }

    const saved = await persistSingleEvent(project.id, single);
    res.status(202).json({
      incidentId: saved.incidentId,
      status: "accepted",
      deduplicated: saved.deduplicated
    });
  } catch (err: unknown) {
    console.error("[Ingest] Failed to record incident:", err);
    res.status(500).json({
      error: "InternalServerError",
      message: "Failed to persist incident event."
    });
  }
}
