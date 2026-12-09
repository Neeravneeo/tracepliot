import { describe, it, expect, vi, afterEach } from "vitest";
import request from "supertest";
import fs from "fs";
import path from "path";
import { createApp } from "./app";
import {
  PrismaTracePilotRepository,
  InMemoryTracePilotRepository,
  setRepository,
  getRepository,
  isExplicitInMemoryMode,
  isDatabaseUnavailableError
} from "./db";

describe("Phase 2A — Persistence Contracts, Explicit Modes & Genuine Readiness", () => {
  const originalRepo = getRepository();

  afterEach(() => {
    setRepository(originalRepo);
    delete process.env.USE_IN_MEMORY_DB;
  });

  it("never falls back silently to in-memory storage in development when Prisma fails", async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const dbError = Object.assign(new Error("Can't reach database server at localhost:5432"), {
        code: "P1001"
      });
      const mockPrisma = {
        user: { findUnique: vi.fn().mockRejectedValue(dbError) },
        traceSpan: { findMany: vi.fn().mockRejectedValue(dbError) },
        codeEvidence: { findMany: vi.fn().mockRejectedValue(dbError) },
        ingestionJob: { create: vi.fn().mockRejectedValue(dbError) },
        analysisJob: { create: vi.fn().mockRejectedValue(dbError) }
      };

      const repo = new PrismaTracePilotRepository(mockPrisma as never);

      await expect(repo.findUserByEmail("alice@example.com")).rejects.toThrow("Can't reach database server");
      await expect(repo.listTraces({ projectId: "proj_1" })).rejects.toThrow("Can't reach database server");
      await expect(repo.listCodeEvidence("proj_1")).rejects.toThrow("Can't reach database server");
      await expect(
        repo.createIngestionJob({
          projectId: "proj_1",
          repo: "repo",
          commitSha: "abc1234",
          status: "pending",
          filesProcessed: 0,
          chunksCreated: 0
        })
      ).rejects.toThrow("Can't reach database server");
      await expect(
        repo.createAnalysisJob({
          incidentId: "inc_1",
          projectId: "proj_1",
          status: "running"
        })
      ).rejects.toThrow("Can't reach database server");
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it("requires explicit opt-in for in-memory mode outside test environments", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevPause = process.env.PAUSE_AUTH;
    try {
      process.env.NODE_ENV = "development";
      process.env.PAUSE_AUTH = "true";
      process.env.USE_IN_MEMORY_DB = "false";
      expect(isExplicitInMemoryMode()).toBe(false);

      process.env.USE_IN_MEMORY_DB = "true";
      expect(isExplicitInMemoryMode()).toBe(true);

      process.env.NODE_ENV = "production";
      expect(isExplicitInMemoryMode()).toBe(false);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.PAUSE_AUTH = prevPause;
    }
  });

  it("delegates TraceSpan, CodeEvidence, IngestionJob, and AnalysisJob operations to Prisma", async () => {
    const now = new Date("2026-12-09T10:00:00Z");
    const mockPrisma = {
      $transaction: vi.fn(async (ops: any[]) => Promise.all(ops)),
      traceSpan: {
        upsert: vi.fn().mockResolvedValue({
          id: "sp_row_1",
          traceId: "tr_12345678",
          spanId: "sp_1",
          parentSpanId: null,
          projectId: "proj_1",
          serviceName: "api",
          name: "GET /orders",
          startTime: now,
          endTime: new Date(now.getTime() + 40),
          durationMs: 40,
          statusCode: "ok",
          statusMessage: null,
          attributes: {},
          events: null,
          createdAt: now
        }),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "sp_row_1",
            traceId: "tr_12345678",
            spanId: "sp_1",
            parentSpanId: null,
            projectId: "proj_1",
            serviceName: "api",
            name: "GET /orders",
            startTime: now,
            endTime: new Date(now.getTime() + 40),
            durationMs: 40,
            statusCode: "ok",
            statusMessage: null,
            attributes: {},
            events: null,
            createdAt: now
          }
        ])
      },
      codeEvidence: {
        upsert: vi.fn().mockResolvedValue({ id: "ev_1" }),
        findMany: vi.fn().mockResolvedValue([]),
        deleteMany: vi.fn().mockResolvedValue({ count: 2 })
      },
      ingestionJob: {
        create: vi.fn().mockResolvedValue({
          id: "ing_1",
          projectId: "proj_1",
          repo: "acme/api",
          commitSha: "deadbeef",
          commitTime: now,
          commitAuthor: "neerav",
          changedFilesJson: ["src/pay.ts"],
          environment: "production",
          status: "completed",
          filesProcessed: 1,
          chunksCreated: 3,
          error: null,
          startedAt: now,
          completedAt: now,
          createdAt: now
        })
      },
      analysisJob: {
        create: vi.fn().mockResolvedValue({
          id: "an_1",
          incidentId: "inc_1",
          projectId: "proj_1",
          status: "completed",
          summary: "Null guard missing",
          rootCause: "req.body undefined",
          supportLevel: "strong",
          alternativeHypothesesJson: [],
          suggestedFix: "Validate payload",
          validationStepsJson: ["Run vitest"],
          patchDiff: null,
          uncertainty: "Low",
          evidenceRefsJson: ["ev_1"],
          modelVersion: "nemotron",
          rankingVersion: "1.0.0",
          patchValidationStatus: "Not run",
          isRootCauseConfirmed: false,
          manifestId: "manifest_1",
          manifestJson: { manifestId: "manifest_1", allowedEvidenceIds: ["ev_1"] },
          error: null,
          feedbackJson: null,
          createdAt: now,
          completedAt: now
        }),
        update: vi.fn().mockResolvedValue({
          id: "an_1",
          incidentId: "inc_1",
          projectId: "proj_1",
          status: "completed",
          feedbackJson: { helpful: true, score: 5, submittedAt: now.toISOString() },
          createdAt: now,
          completedAt: now
        })
      }
    };

    const repo = new PrismaTracePilotRepository(mockPrisma as never);

    const spans = await repo.ingestSpans([
      {
        traceId: "tr_12345678",
        spanId: "sp_1",
        projectId: "proj_1",
        serviceName: "api",
        name: "GET /orders",
        startTime: now,
        endTime: new Date(now.getTime() + 40)
      }
    ]);
    expect(spans).toHaveLength(1);
    expect(mockPrisma.traceSpan.upsert).toHaveBeenCalledTimes(1);

    const traces = await repo.listTraces({ projectId: "proj_1" });
    expect(traces).toHaveLength(1);
    expect(traces[0].durationMs).toBe(40);

    const upsertedCount = await repo.upsertCodeEvidence([
      {
        id: "ev_1",
        projectId: "proj_1",
        repo: "acme/api",
        commitSha: "deadbeef",
        filePath: "src/pay.ts",
        contentHash: "h1",
        chunkIndex: 0,
        startLine: 1,
        endLine: 20,
        content: "export const x = 1;",
        embeddingModel: "nvidia/nemotron-3.5-embed-8b:free",
        createdAt: now
      }
    ]);
    expect(upsertedCount).toBe(1);
    expect(mockPrisma.codeEvidence.upsert).toHaveBeenCalledTimes(1);

    const pruned = await repo.pruneStaleEvidence("proj_1", "deadbeef", ["src/pay.ts"]);
    expect(pruned).toBe(2);
    expect(mockPrisma.codeEvidence.deleteMany).toHaveBeenCalledTimes(1);

    const ingJob = await repo.createIngestionJob({
      projectId: "proj_1",
      repo: "acme/api",
      commitSha: "deadbeef",
      commitTime: now,
      commitAuthor: "neerav",
      changedFiles: ["src/pay.ts"],
      environment: "production",
      status: "completed",
      filesProcessed: 1,
      chunksCreated: 3
    });
    expect(ingJob.changedFiles).toEqual(["src/pay.ts"]);
    expect(ingJob.commitAuthor).toBe("neerav");

    const anJob = await repo.createAnalysisJob({
      incidentId: "inc_1",
      projectId: "proj_1",
      status: "completed",
      manifestId: "manifest_1",
      manifestJson: { manifestId: "manifest_1", allowedEvidenceIds: ["ev_1"] }
    });
    expect(anJob.manifestId).toBe("manifest_1");
    expect(anJob.manifestJson).toEqual({ manifestId: "manifest_1", allowedEvidenceIds: ["ev_1"] });

    const fbJob = await repo.saveAnalysisFeedback("an_1", { helpful: true, score: 5 });
    expect(fbJob?.feedback?.helpful).toBe(true);
  });

  it("maps P2025 record-not-found to null/false without swallowing real DB errors", async () => {
    const p2025 = Object.assign(new Error("Record to update not found."), { code: "P2025" });
    const mockPrisma = {
      project: {
        update: vi.fn().mockRejectedValue(p2025),
        delete: vi.fn().mockRejectedValue(p2025)
      },
      ingestionJob: { update: vi.fn().mockRejectedValue(p2025) },
      analysisJob: { update: vi.fn().mockRejectedValue(p2025) }
    };
    const repo = new PrismaTracePilotRepository(mockPrisma as never);

    expect(await repo.updateProject("missing", { name: "X" })).toBeNull();
    expect(await repo.deleteProject("missing")).toBe(false);
    expect(await repo.updateIngestionJob("missing", { status: "failed" })).toBeNull();
    expect(await repo.updateAnalysisJob("missing", { status: "failed" })).toBeNull();
    expect(await repo.saveAnalysisFeedback("missing", { helpful: false })).toBeNull();
  });

  it("/health/readiness verifies PostgreSQL via SELECT 1 and returns 503 when unavailable", async () => {
    const app = createApp();

    // 1. Healthy PostgreSQL probe
    const healthyPrisma = { $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]) };
    setRepository(new PrismaTracePilotRepository(healthyPrisma as never));
    const okRes = await request(app).get("/health/readiness");
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe("ready");
    expect(okRes.body.database).toBe("connected");
    expect(okRes.body.databaseMode).toBe("postgresql");
    expect(healthyPrisma.$queryRaw).toHaveBeenCalledTimes(1);

    // 2. Failing PostgreSQL probe -> 503 Service Unavailable
    const downPrisma = {
      $queryRaw: vi.fn().mockRejectedValue(Object.assign(new Error("connect ECONNREFUSED"), { code: "P1001" }))
    };
    setRepository(new PrismaTracePilotRepository(downPrisma as never));
    const downRes = await request(app).get("/health/readiness");
    expect(downRes.status).toBe(503);
    expect(downRes.body.status).toBe("not_ready");
    expect(downRes.body.database).toBe("unavailable");
    expect(downRes.body.databaseMode).toBe("postgresql");

    // 3. Explicit InMemory test mode -> 200 with honest in_memory mode
    setRepository(new InMemoryTracePilotRepository());
    const memRes = await request(app).get("/health/readiness");
    expect(memRes.status).toBe(200);
    expect(memRes.body.database).toBe("in_memory");
    expect(memRes.body.databaseMode).toBe("in_memory");
  });

  it("returns HTTP 503 without leaking secrets when database fails during auth/routes", async () => {
    const dbErr = Object.assign(new Error("Can't reach database server at postgresql://secret:pass@db:5432"), {
      code: "P1001"
    });
    expect(isDatabaseUnavailableError(dbErr)).toBe(true);

    const downPrisma = {
      user: { findUnique: vi.fn().mockRejectedValue(dbErr) }
    };
    setRepository(new PrismaTracePilotRepository(downPrisma as never));
    const app = createApp();

    const prevPause = process.env.PAUSE_AUTH;
    process.env.PAUSE_AUTH = "false";
    try {
      const loginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: "user@example.com", password: "password123" });
      expect(loginRes.status).toBe(503);
      expect(loginRes.body.error).toBe("ServiceUnavailable");
      expect(JSON.stringify(loginRes.body)).not.toContain("secret:pass");
    } finally {
      process.env.PAUSE_AUTH = prevPause;
    }
  });

  it("includes additive migration SQL covering all four new persistence tables", () => {
    const migrationPath = path.resolve(
      __dirname,
      "../prisma/migrations/20261209_phase2a_persistence/migration.sql"
    );
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "trace_spans"');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "code_evidence"');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "ingestion_jobs"');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "analysis_jobs"');
    expect(sql).toContain('"manifest_json"');
    expect(sql).toContain('"changed_files_json"');
  });
});
