import express, { Express } from "express";
import cors from "cors";
import { createRequireApiKey, requireUserAuth } from "./middleware/auth";
import { validateBody } from "./middleware/validate";
import { IngestEventSchema } from "./schemas/ingest.schema";
import { UploadTraceSchema } from "./schemas/upload.schema";
import { ingestEventHandler } from "./controllers/ingest.controller";
import {
  registerSdkHandler,
  heartbeatSdkHandler,
  listProjectServicesHandler,
  getProjectOverviewHandler,
  authorizeSourceIndexHandler
} from "./controllers/sdk.controller";
import {
  listIncidentsHandler,
  getIncidentByIdHandler,
  analyzeIncidentHandler,
  getIncidentStatsHandler,
  getIncidentTimeSeriesHandler,
  getIncidentActivityHandler,
  getIncidentServiceHealthHandler,
  uploadIncidentHandler,
  getRankedEvidenceHandler,
  createAnalysisJobHandler,
  listAnalysisJobsHandler,
  getAnalysisJobHandler,
  submitAnalysisFeedbackHandler
} from "./controllers/incidents.controller";
import {
  registerHandler,
  loginHandler,
  logoutHandler,
  authStatusHandler,
  requestPasswordResetHandler,
  resetPasswordHandler
} from "./controllers/auth.controller";
import {
  createProjectHandler,
  listProjectsHandler,
  getProjectByIdHandler,
  updateProjectHandler,
  listApiKeysHandler,
  createApiKeyHandler,
  rotateApiKeyHandler,
  revokeApiKeyHandler,
  listProjectMembersHandler,
  addProjectMemberHandler,
  removeProjectMemberHandler,
  getProjectOnboardingHandler,
  deleteProjectHandler
} from "./controllers/projects.controller";
import {
  ingestSpansHandler,
  listTracesHandler,
  getTraceByIdHandler
} from "./controllers/traces.controller";
import { auditUrlHandler } from "./controllers/scanner.controller";
import {
  registerWebsiteHandler,
  listWebsitesHandler,
  verifyWebsiteHandler,
  createScanHandler,
  listScansHandler,
  getScanHandler,
  getScanProgressHandler,
  cancelScanHandler,
  getScanFindingsHandler,
  getScanReportHandler,
  exportScanReportHandler,
  getFindingByIdHandler,
  convertFindingToBugHandler
} from "./controllers/website-scanner.controller";
import { checkQdrantConnectivity } from "./qdrant";
import { checkDatabaseReadiness, isDatabaseUnavailableError } from "./db";
import { isAuthPaused } from "./middleware/auth";
import { createRateLimiter } from "./middleware/rate-limit";

export function createApp(): Express {
  const app = express();

  const ingestRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 120
  });

  const allowedOrigins = (process.env.CORS_ORIGINS || "").split(",").map(origin => origin.trim()).filter(Boolean);
  app.use(cors({ origin: [/^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/, ...allowedOrigins] }));
  app.use(express.json({ limit: "1mb" }));

  // Correlation ID and structured tracing metadata middleware (P4-C01)
  app.use((req, res, next) => {
    const requestId = (req.headers["x-request-id"] as string) || `req_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
    res.setHeader("x-request-id", requestId);
    (req as any).requestId = requestId;
    next();
  });

  // Health check endpoint (public liveness)
  app.get("/health", async (req, res) => {
    const [dbStatus, qdrantStatus] = await Promise.all([
      checkDatabaseReadiness(),
      checkQdrantConnectivity()
    ]);
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      database: dbStatus.status,
      databaseMode: dbStatus.mode,
      qdrant: qdrantStatus,
      authPaused: isAuthPaused()
    });
  });

  // Readiness probe endpoint (public) (P4-B03)
  app.get("/health/readiness", async (req, res) => {
    const [dbStatus, qdrantStatus] = await Promise.all([
      checkDatabaseReadiness(),
      checkQdrantConnectivity()
    ]);

    if (!dbStatus.ready) {
      res.status(503).json({
        status: "not_ready",
        database: dbStatus.status,
        databaseMode: dbStatus.mode,
        message: dbStatus.message,
        qdrant: qdrantStatus,
        version: "2.2.0",
        uptime: process.uptime()
      });
      return;
    }

    res.status(200).json({
      status: "ready",
      database: dbStatus.status,
      databaseMode: dbStatus.mode,
      message: dbStatus.message,
      qdrant: qdrantStatus,
      version: "2.2.0",
      uptime: process.uptime()
    });
  });

  // Demo buggy page for testing synthetic scanner (public)
  app.get("/demo-buggy-site", (req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.send(`<!DOCTYPE html>
<html>
  <head>
    <title>TracePilot Test Buggy Page</title>
    <style>
      body { font-family: sans-serif; padding: 40px; background: #0f172a; color: #f8fafc; }
      button { padding: 10px 20px; font-size: 16px; background: #ef4444; color: white; border: none; border-radius: 6px; cursor: pointer; }
    </style>
  </head>
  <body>
    <h1>TracePilot Synthetic Scanner Demo Page</h1>
    <p>This page intentionally triggers runtime and network errors for testing.</p>
    <button id="trigger-btn" onclick="triggerBug()">Simulate Checkout Crash</button>
    <script>
      console.error("CartService: Local cart cache corrupted (Code: ERR_STORAGE_SYNC)");
      fetch('/api/v1/missing-payment-gateway-endpoint').catch(function() {});
      function triggerBug() {
        var cart = undefined;
        return cart.items.map(function(x) { return x.price; });
      }
      setTimeout(function() {
        try {
          triggerBug();
        } catch (e) {
          console.error("Uncaught runtime crash:", e.message);
          throw e;
        }
      }, 500);
    </script>
  </body>
</html>`);
  });

  // Protected SDK Registration & Heartbeat endpoints (SDK uses API Key)
  app.post(
    "/api/v1/sdk/register",
    ingestRateLimiter,
    createRequireApiKey("sdk:register", "sdk"),
    registerSdkHandler
  );
  app.post(
    "/api/v1/sdk/heartbeat",
    ingestRateLimiter,
    createRequireApiKey("sdk:heartbeat", "sdk"),
    heartbeatSdkHandler
  );

  // Protected Ingestion endpoint (SDK uses API Key)
  app.post(
    "/api/v1/ingest/events",
    ingestRateLimiter,
    createRequireApiKey("ingest:events", "sdk"),
    validateBody(IngestEventSchema),
    ingestEventHandler
  );

  // Distributed Traces Ingestion (SDK or agent uses API Key or User Auth)
  app.post(
    "/api/v1/traces/spans",
    ingestRateLimiter,
    (req, res, next) => {
      const authHeader = String(req.headers.authorization || "");
      if (req.headers["x-api-key"] || authHeader.startsWith("Bearer tp_") || !authHeader) {
        return createRequireApiKey("ingest:traces", "sdk")(req, res, next);
      }
      return requireUserAuth(req, res, next);
    },
    ingestSpansHandler
  );

  // Distributed Traces Query endpoints
  app.get("/api/v1/traces", requireUserAuth, listTracesHandler);
  app.get("/api/v1/traces/:traceId", requireUserAuth, getTraceByIdHandler);

  // Auth endpoints (Public)
  app.get("/api/v1/auth/status", authStatusHandler);
  app.post("/api/v1/auth/register", registerHandler);
  app.post("/api/v1/auth/login", loginHandler);
  app.post("/api/v1/auth/logout", logoutHandler);
  app.post("/api/v1/auth/forgot-password", requestPasswordResetHandler);
  app.post("/api/v1/auth/reset-password", resetPasswordHandler);

  // Protected Project routes (Dashboard uses User Token)
  app.post("/api/v1/projects", requireUserAuth, createProjectHandler);
  app.get("/api/v1/projects", requireUserAuth, listProjectsHandler);
  app.get("/api/v1/projects/:projectId", requireUserAuth, getProjectByIdHandler);
  app.patch("/api/v1/projects/:projectId", requireUserAuth, updateProjectHandler);
  app.get("/api/v1/projects/:projectId/keys", requireUserAuth, listApiKeysHandler);
  app.post("/api/v1/projects/:projectId/keys", requireUserAuth, createApiKeyHandler);
  app.post("/api/v1/projects/:projectId/keys/:keyId/rotate", requireUserAuth, rotateApiKeyHandler);
  app.delete("/api/v1/projects/:projectId/keys/:keyId", requireUserAuth, revokeApiKeyHandler);
  app.delete("/api/v1/projects/:projectId", requireUserAuth, deleteProjectHandler);
  app.get("/api/v1/projects/:projectId/members", requireUserAuth, listProjectMembersHandler);
  app.post("/api/v1/projects/:projectId/members", requireUserAuth, addProjectMemberHandler);
  app.delete("/api/v1/projects/:projectId/members/:memberId", requireUserAuth, removeProjectMemberHandler);
  app.get("/api/v1/projects/:projectId/onboarding", requireUserAuth, getProjectOnboardingHandler);
  app.get("/api/v1/projects/:projectId/services", requireUserAuth, listProjectServicesHandler);
  app.get("/api/v1/projects/:projectId/overview", requireUserAuth, getProjectOverviewHandler);

  // Authorized Source Indexing (Separate source credential OR Owner/Admin session — rejects SDK keys)
  app.post(
    "/api/v1/projects/:projectId/source-index",
    (req, res, next) => {
      const authHeader = String(req.headers.authorization || "");
      if (req.headers["x-api-key"] || authHeader.startsWith("Bearer tp_")) {
        return createRequireApiKey("ingest:source", "source")(req, res, next);
      }
      return requireUserAuth(req, res, next);
    },
    authorizeSourceIndexHandler
  );

  // Protected Incident queries & Aggregates (Dashboard uses User Token)
  app.post("/api/v1/incidents/upload", requireUserAuth, validateBody(UploadTraceSchema), uploadIncidentHandler);
  app.get("/api/v1/incidents/stats", requireUserAuth, getIncidentStatsHandler);
  app.get("/api/v1/incidents/time-series", requireUserAuth, getIncidentTimeSeriesHandler);
  app.get("/api/v1/incidents/activity", requireUserAuth, getIncidentActivityHandler);
  app.get("/api/v1/incidents/service-health", requireUserAuth, getIncidentServiceHealthHandler);
  app.get("/api/v1/incidents", requireUserAuth, listIncidentsHandler);
  app.get("/api/v1/incidents/:incidentId", requireUserAuth, getIncidentByIdHandler);
  app.post("/api/v1/incidents/:incidentId/analyze", requireUserAuth, analyzeIncidentHandler);

  // Ranked Evidence & Analysis Workflows (Part 2)
  app.get("/api/v1/incidents/:incidentId/evidence", requireUserAuth, getRankedEvidenceHandler);
  app.post("/api/v1/incidents/:incidentId/analyses", requireUserAuth, createAnalysisJobHandler);
  app.get("/api/v1/incidents/:incidentId/analyses", requireUserAuth, listAnalysisJobsHandler);
  app.get("/api/v1/incidents/:incidentId/analyses/:jobId", requireUserAuth, getAnalysisJobHandler);
  app.post("/api/v1/incidents/:incidentId/analyses/:jobId/feedback", requireUserAuth, submitAnalysisFeedbackHandler);

  // URL Scanner (Synthetic website bug auditor)
  app.post("/api/v1/scanner/audit", requireUserAuth, auditUrlHandler);

  // AI Website Bug Scanner (Production Suite)
  app.post("/api/v1/websites", requireUserAuth, registerWebsiteHandler);
  app.get("/api/v1/websites", requireUserAuth, listWebsitesHandler);
  app.post("/api/v1/websites/:websiteId/verify", requireUserAuth, verifyWebsiteHandler);

  app.post("/api/v1/website-scans", requireUserAuth, createScanHandler);
  app.get("/api/v1/website-scans", requireUserAuth, listScansHandler);
  app.get("/api/v1/website-scans/:scanId", requireUserAuth, getScanHandler);
  app.get("/api/v1/website-scans/:scanId/progress", requireUserAuth, getScanProgressHandler);
  app.post("/api/v1/website-scans/:scanId/cancel", requireUserAuth, cancelScanHandler);
  app.get("/api/v1/website-scans/:scanId/findings", requireUserAuth, getScanFindingsHandler);
  app.get("/api/v1/website-scans/:scanId/report", requireUserAuth, getScanReportHandler);
  app.get("/api/v1/website-scans/:scanId/export", requireUserAuth, exportScanReportHandler);

  app.get("/api/v1/scan-findings/:findingId", requireUserAuth, getFindingByIdHandler);
  app.post("/api/v1/scan-findings/:findingId/create-bug", requireUserAuth, convertFindingToBugHandler);

  // 404 Handler
  app.use((req, res) => {
    res.status(404).json({
      error: "NotFound",
      message: `Route '${req.method} ${req.path}' not found.`
    });
  });

  // Global error handler for meaningful database/internal responses
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    if (isDatabaseUnavailableError(err)) {
      res.status(503).json({
        error: "ServiceUnavailable",
        message: "Database dependency is temporarily unavailable."
      });
      return;
    }
    console.error("[API] Unhandled route error:", err);
    res.status(500).json({
      error: "InternalServerError",
      message: "An unexpected server error occurred."
    });
  });

  return app;
}
