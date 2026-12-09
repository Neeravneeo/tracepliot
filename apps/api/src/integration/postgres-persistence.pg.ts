/**
 * Real PostgreSQL Persistence Integration Suite (Phase 2A)
 *
 * Requires an isolated disposable PostgreSQL database (`TEST_DATABASE_URL`)
 * with schema migrations already applied (`npx prisma migrate deploy`).
 * Run explicitly via: `npm --prefix apps/api run test:db`
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import {
  PrismaTracePilotRepository,
  setRepository,
  getRepository,
  checkDatabaseReadiness
} from "../db";
import { createApp } from "../app";

const testDbUrl = process.env.TEST_DATABASE_URL;

describe("Real PostgreSQL Persistence Integration (Phase 2A)", () => {
  if (!testDbUrl) {
    it("requires TEST_DATABASE_URL pointing to an isolated local/disposable PostgreSQL database", () => {
      throw new Error(
        "TEST_DATABASE_URL is not set. Point TEST_DATABASE_URL to a disposable PostgreSQL DB (never production/live Neon) before running test:db."
      );
    });
    return;
  }

  let prisma: PrismaClient;
  let repo: PrismaTracePilotRepository;
  const originalRepo = getRepository();
  const prevPauseAuth = process.env.PAUSE_AUTH;
  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];

  beforeAll(async () => {
    process.env.PAUSE_AUTH = "false";
    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();
    repo = new PrismaTracePilotRepository(prisma);
    setRepository(repo);
  });

  afterAll(async () => {
    for (const projectId of createdProjectIds) {
      await prisma.project.deleteMany({ where: { id: projectId } }).catch(() => {});
    }
    for (const userId of createdUserIds) {
      await prisma.user.deleteMany({ where: { id: userId } }).catch(() => {});
    }
    setRepository(originalRepo);
    if (prevPauseAuth === undefined) {
      delete process.env.PAUSE_AUTH;
    } else {
      process.env.PAUSE_AUTH = prevPauseAuth;
    }
    await prisma.$disconnect();
  });

  it("persists TraceSpan, CodeEvidence, IngestionJob, and AnalysisJob across fresh PrismaClient and repository instances", async () => {
    const readiness = await checkDatabaseReadiness();
    expect(readiness.ready).toBe(true);
    expect(readiness.mode).toBe("postgresql");

    const user = await repo.createUser(`pg_test_${Date.now()}@tracepilot.local`, "hashed_pw");
    createdUserIds.push(user.id);

    const project = await repo.createProject("Phase2A PG Test Project", user.id, undefined, user.email);
    createdProjectIds.push(project.id);

    const now = new Date();
    const spanRows = await repo.ingestSpans([
      {
        traceId: "tr_pg_verify_01",
        spanId: "sp_pg_01",
        projectId: project.id,
        serviceName: "checkout",
        name: "POST /pay",
        startTime: now,
        endTime: new Date(now.getTime() + 55),
        statusCode: "error",
        statusMessage: "TypeError"
      }
    ]);
    expect(spanRows).toHaveLength(1);

    const job = await repo.createIngestionJob({
      projectId: project.id,
      repo: "sample/repo",
      commitSha: "sha_pg_01",
      commitTime: now,
      commitAuthor: "qa",
      changedFiles: ["src/pay.ts"],
      environment: "test",
      status: "completed",
      filesProcessed: 1,
      chunksCreated: 1
    });

    await repo.upsertCodeEvidence([
      {
        id: "11111111-1111-4111-a111-111111111111",
        projectId: project.id,
        repo: "sample/repo",
        commitSha: "sha_pg_01",
        filePath: "src/pay.ts",
        contentHash: "hash_01",
        chunkIndex: 0,
        startLine: 1,
        endLine: 15,
        content: "export function pay() {}",
        embeddingModel: "nvidia/nemotron-3.5-embed-8b:free",
        createdAt: now
      }
    ]);

    const incident = await repo.createIncident({
      projectId: project.id,
      fingerprint: "fp_pg_01",
      eventType: "exception",
      exceptionType: "TypeError",
      message: "Cannot read properties of undefined",
      environment: "test",
      release: "1.0.0",
      runtime: { language: "typescript" },
      occurredAt: now
    });

    const analysis = await repo.createAnalysisJob({
      incidentId: incident.id,
      projectId: project.id,
      status: "completed",
      summary: "Null dereference",
      manifestId: "manifest_pg_01",
      manifestJson: { manifestId: "manifest_pg_01", allowedEvidenceIds: ["11111111-1111-4111-a111-111111111111"] }
    });

    // Fresh PrismaClient + repository instance simulates reading after process restart
    const secondPrisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await secondPrisma.$connect();
    try {
      const freshRepo = new PrismaTracePilotRepository(secondPrisma);
      expect((await freshRepo.findTraceSpans(project.id, "tr_pg_verify_01")).length).toBe(1);
      expect((await freshRepo.listCodeEvidence(project.id)).length).toBe(1);
      expect((await freshRepo.findIngestionJobById(job.id))?.changedFiles).toEqual(["src/pay.ts"]);
      expect((await freshRepo.findAnalysisJobById(analysis.id))?.manifestJson).toEqual({
        manifestId: "manifest_pg_01",
        allowedEvidenceIds: ["11111111-1111-4111-a111-111111111111"]
      });

      expect(await freshRepo.deleteProject(project.id)).toBe(true);
      expect((await freshRepo.findTraceSpans(project.id, "tr_pg_verify_01")).length).toBe(0);
      expect((await freshRepo.listCodeEvidence(project.id)).length).toBe(0);
    } finally {
      await secondPrisma.$disconnect();
    }
  });

  it("enforces duplicate prevention for TraceSpan, Incident (eventId & fingerprint), and CodeEvidence in PostgreSQL", async () => {
    const user = await repo.createUser(`pg_dup_${Date.now()}@tracepilot.local`, "hashed_pw");
    createdUserIds.push(user.id);
    const project = await repo.createProject("Phase2A Duplicate Check", user.id, undefined, user.email);
    createdProjectIds.push(project.id);

    const t0 = new Date("2026-12-09T12:00:00Z");

    // 1. TraceSpan unique (projectId, traceId, spanId) upsert
    await repo.ingestSpans([
      {
        traceId: "tr_dup_check_01",
        spanId: "sp_dup_01",
        projectId: project.id,
        serviceName: "billing",
        name: "POST /charge",
        startTime: t0,
        endTime: new Date(t0.getTime() + 25),
        statusCode: "ok"
      }
    ]);
    await repo.ingestSpans([
      {
        traceId: "tr_dup_check_01",
        spanId: "sp_dup_01",
        projectId: project.id,
        serviceName: "billing",
        name: "POST /charge",
        startTime: t0,
        endTime: new Date(t0.getTime() + 90),
        statusCode: "error",
        statusMessage: "Timeout"
      }
    ]);
    const spans = await repo.findTraceSpans(project.id, "tr_dup_check_01");
    expect(spans).toHaveLength(1);
    expect(spans[0].durationMs).toBe(25);
    expect(spans[0].statusCode).toBe("ok");

    // 2. Incident duplicate eventId vs same-fingerprint occurrence aggregation
    const inc1 = await repo.createIncident({
      projectId: project.id,
      eventId: "evt_unique_001",
      fingerprint: "fp_dup_01",
      eventType: "exception",
      exceptionType: "RangeError",
      message: "Out of bounds",
      environment: "production",
      release: "1.0.0",
      runtime: { language: "node" },
      occurredAt: t0
    });
    expect(inc1.deduplicated).toBe(false);
    expect(inc1.occurrences).toBe(1);

    const incDupEvent = await repo.createIncident({
      projectId: project.id,
      eventId: "evt_unique_001",
      fingerprint: "fp_dup_01",
      eventType: "exception",
      exceptionType: "RangeError",
      message: "Out of bounds",
      environment: "production",
      release: "1.0.0",
      runtime: { language: "node" },
      occurredAt: t0
    });
    expect(incDupEvent.deduplicated).toBe(true);
    expect(incDupEvent.id).toBe(inc1.id);
    expect(incDupEvent.occurrences).toBe(1);

    const incSameFingerprint = await repo.createIncident({
      projectId: project.id,
      eventId: "evt_unique_002",
      fingerprint: "fp_dup_01",
      eventType: "exception",
      exceptionType: "RangeError",
      message: "Out of bounds",
      environment: "production",
      release: "1.0.0",
      runtime: { language: "node" },
      occurredAt: new Date(t0.getTime() + 5000)
    });
    expect(incSameFingerprint.deduplicated).toBe(false);
    expect(incSameFingerprint.id).toBe(inc1.id);
    expect(incSameFingerprint.occurrences).toBe(2);
    expect(await prisma.incident.count({ where: { projectId: project.id } })).toBe(1);

    // 3. CodeEvidence idempotent upsert + pruneStaleEvidence
    const chunkKeepId = "22222222-2222-4222-a222-222222222221";
    const chunkStaleId = "22222222-2222-4222-a222-222222222222";
    await repo.upsertCodeEvidence([
      {
        id: chunkKeepId,
        projectId: project.id,
        repo: "acme/billing",
        commitSha: "sha_dup_01",
        filePath: "src/charge.ts",
        contentHash: "v1",
        chunkIndex: 0,
        startLine: 1,
        endLine: 10,
        content: "export const charge = () => 1;",
        embeddingModel: "nvidia/nemotron-3.5-embed-8b:free",
        createdAt: t0
      },
      {
        id: chunkStaleId,
        projectId: project.id,
        repo: "acme/billing",
        commitSha: "sha_dup_01",
        filePath: "src/legacy.ts",
        contentHash: "v1",
        chunkIndex: 0,
        startLine: 1,
        endLine: 5,
        content: "export const legacy = () => 0;",
        embeddingModel: "nvidia/nemotron-3.5-embed-8b:free",
        createdAt: t0
      }
    ]);
    // Re-upsert same ID with updated content
    await repo.upsertCodeEvidence([
      {
        id: chunkKeepId,
        projectId: project.id,
        repo: "acme/billing",
        commitSha: "sha_dup_01",
        filePath: "src/charge.ts",
        contentHash: "v2",
        chunkIndex: 0,
        startLine: 1,
        endLine: 12,
        content: "export const charge = () => 2;",
        embeddingModel: "nvidia/nemotron-3.5-embed-8b:free",
        createdAt: t0
      }
    ]);
    expect(await prisma.codeEvidence.count({ where: { projectId: project.id } })).toBe(2);

    const prunedCount = await repo.pruneStaleEvidence(project.id, "sha_dup_01", ["src/charge.ts"]);
    expect(prunedCount).toBe(1);
    const remainingEvidence = await repo.listCodeEvidence(project.id);
    expect(remainingEvidence).toHaveLength(1);
    expect(remainingEvidence[0].contentHash).toBe("v2");
  });

  it("enforces tenant isolation across HTTP routes and cascades deletes cleanly in PostgreSQL", async () => {
    const app = createApp();
    const suffix = Date.now();

    // Register Tenant A and Tenant B
    const regA = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: `tenant_a_${suffix}@tracepilot.local`, password: "Password123!" });
    expect(regA.status).toBe(201);
    const tokenA = regA.body.token as string;
    createdUserIds.push(regA.body.user.id);

    const regB = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: `tenant_b_${suffix}@tracepilot.local`, password: "Password123!" });
    expect(regB.status).toBe(201);
    const tokenB = regB.body.token as string;
    createdUserIds.push(regB.body.user.id);

    // Tenant A & Tenant B each create a project
    const projARes = await request(app)
      .post("/api/v1/projects")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "Tenant A Core" });
    expect(projARes.status).toBe(201);
    const projectAId = projARes.body.project.id as string;
    const sdkKeyA = projARes.body.initialApiKey as string;
    createdProjectIds.push(projectAId);

    const projBRes = await request(app)
      .post("/api/v1/projects")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "Tenant B Core" });
    expect(projBRes.status).toBe(201);
    const projectBId = projBRes.body.project.id as string;
    const sdkKeyB = projBRes.body.initialApiKey as string;
    createdProjectIds.push(projectBId);

    // Source credential separation: SDK key cannot index source code
    const sdkSourceAttempt = await request(app)
      .post(`/api/v1/projects/${projectAId}/source-index`)
      .set("x-api-key", sdkKeyA)
      .send({
        repoName: "tenant-a/repo",
        commitSha: "commit_a_01",
        files: [{ filePath: "src/app.ts", content: "export function handler(x: any) { return x.id; }" }]
      });
    expect(sdkSourceAttempt.status).toBe(403);

    // Dedicated source key CAN index source code for Project A
    const srcKeyRes = await request(app)
      .post(`/api/v1/projects/${projectAId}/keys`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "CI Source Key", keyType: "source" });
    expect(srcKeyRes.status).toBe(201);
    const sourceKeyA = srcKeyRes.body.key as string;
    expect(sourceKeyA.startsWith("tp_src_")).toBe(true);

    const indexARes = await request(app)
      .post(`/api/v1/projects/${projectAId}/source-index`)
      .set("x-api-key", sourceKeyA)
      .send({
        repoName: "tenant-a/repo",
        commitSha: "commit_a_01",
        files: [{ filePath: "src/app.ts", content: "export function handler(x: any) { return x.id; }" }]
      });
    expect(indexARes.status).toBe(200);
    expect(indexARes.body.chunksIndexed).toBeGreaterThanOrEqual(1);

    // Register SDK service and instance for Project A
    const sdkRegARes = await request(app)
      .post("/api/v1/sdk/register")
      .set("x-api-key", sdkKeyA)
      .send({
        serviceName: "orders-a",
        environment: "production",
        instanceId: "inst-a-1",
        release: "1.0.0"
      });
    expect([200, 201]).toContain(sdkRegARes.status);

    // Populate Project A telemetry: incident, trace spans (+ service & serviceInstance), analysis job
    const ingestARes = await request(app)
      .post("/api/v1/ingest/events")
      .set("x-api-key", sdkKeyA)
      .send({
        eventId: `evt_a_${suffix}`,
        eventType: "exception",
        timestamp: new Date().toISOString(),
        environment: "production",
        release: "1.0.0",
        serviceName: "orders-a",
        instanceId: "inst-a-1",
        runtime: { language: "typescript", version: "20.0.0" },
        exception: { type: "TypeError", message: "Cannot read properties of null (reading 'id')" }
      });
    expect(ingestARes.status).toBe(202);
    const incidentAId = ingestARes.body.incidentId as string;

    const traceAId = `tr_tenant_a_${suffix}`;
    const spansARes = await request(app)
      .post("/api/v1/traces/spans")
      .set("x-api-key", sdkKeyA)
      .send({
        environment: "production",
        instanceId: "inst-a-1",
        spans: [
          {
            traceId: traceAId,
            spanId: "sp_a_01",
            serviceName: "orders-a",
            name: "GET /orders",
            startTime: new Date(Date.now() - 50).toISOString(),
            endTime: new Date().toISOString(),
            statusCode: "error",
            statusMessage: "Null id"
          }
        ]
      });
    expect(spansARes.status).toBe(201);

    const analysisARes = await request(app)
      .post(`/api/v1/incidents/${incidentAId}/analyses`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({});
    expect(analysisARes.status).toBe(202);
    const analysisAId = analysisARes.body.data.id as string;

    // Populate Project B telemetry so we prove deleting Project A leaves Tenant B intact
    const ingestBRes = await request(app)
      .post("/api/v1/ingest/events")
      .set("x-api-key", sdkKeyB)
      .send({
        eventId: `evt_b_${suffix}`,
        eventType: "exception",
        timestamp: new Date().toISOString(),
        environment: "production",
        release: "1.0.0",
        serviceName: "orders-b",
        runtime: { language: "typescript", version: "20.0.0" },
        exception: { type: "Error", message: "Tenant B isolated error" }
      });
    expect(ingestBRes.status).toBe(202);

    // Cross-tenant isolation checks: Tenant B must not access Tenant A resources
    const bListIncidentsA = await request(app)
      .get(`/api/v1/incidents?projectId=${projectAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(bListIncidentsA.status).toBe(403);

    const bGetIncidentA = await request(app)
      .get(`/api/v1/incidents/${incidentAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect([403, 404]).toContain(bGetIncidentA.status);

    const bListTracesA = await request(app)
      .get(`/api/v1/traces?projectId=${projectAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(bListTracesA.status).toBe(403);

    const bGetTraceA = await request(app)
      .get(`/api/v1/traces/${traceAId}?projectId=${projectAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(bGetTraceA.status).toBe(403);

    const bCreateAnalysisA = await request(app)
      .post(`/api/v1/incidents/${incidentAId}/analyses`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({});
    expect(bCreateAnalysisA.status).toBe(403);

    const bDeleteProjectA = await request(app)
      .delete(`/api/v1/projects/${projectAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect([403, 404]).toContain(bDeleteProjectA.status);

    // Verify all Project A rows exist before deletion
    expect(await prisma.analysisJob.count({ where: { id: analysisAId } })).toBe(1);
    expect(await prisma.traceSpan.count({ where: { projectId: projectAId } })).toBe(1);
    expect(await prisma.codeEvidence.count({ where: { projectId: projectAId } })).toBeGreaterThanOrEqual(1);
    expect(await prisma.ingestionJob.count({ where: { projectId: projectAId } })).toBeGreaterThanOrEqual(1);
    expect(await prisma.service.count({ where: { projectId: projectAId } })).toBeGreaterThanOrEqual(1);
    expect(await prisma.serviceInstance.count({ where: { projectId: projectAId } })).toBeGreaterThanOrEqual(1);

    // Tenant A deletes Project A -> full relational cascade in PostgreSQL
    const delARes = await request(app)
      .delete(`/api/v1/projects/${projectAId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect(delARes.status).toBe(200);

    expect(await prisma.project.count({ where: { id: projectAId } })).toBe(0);
    expect(await prisma.apiKey.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.credentialAudit.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.service.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.serviceInstance.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.incident.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.traceSpan.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.codeEvidence.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.ingestionJob.count({ where: { projectId: projectAId } })).toBe(0);
    expect(await prisma.analysisJob.count({ where: { projectId: projectAId } })).toBe(0);

    // Tenant B data remains intact
    expect(await prisma.project.count({ where: { id: projectBId } })).toBe(1);
    expect(await prisma.incident.count({ where: { projectId: projectBId } })).toBe(1);
  });
});
