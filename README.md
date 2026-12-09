# TracePilot — Enterprise AI Reliability & Observability Platform

TracePilot unifies real-time incident diagnosis, distributed tracing, AI-driven root-cause investigation (RAG), and synthetic website auditing into a high-performance observability platform.

---

## 🏛️ System Architecture

```text
                                  ┌─────────────────────────────┐
                                  │   TracePilot Web Dashboard  │
                                  │   (Vite + React + Dark UI)  │
                                  └──────────────┬──────────────┘
                                                 │ HTTP / REST
                                                 ▼
┌──────────────────────┐         ┌───────────────────────────────┐         ┌──────────────────────┐
│  Host Applications   │  HTTP   │      TracePilot API Server    │  Vector │   Qdrant Vector DB   │
│  (@neeravgoyal/tracepilot-sdk)   ├────────►│     (Express + TypeScript)    ├────────►│  (1024-dim Embeddings│
└──────────────────────┘         └───────┬───────────────┬───────┘         └──────────────────────┘
                                         │               │
                                         │ SQL           │ LLM / Embed
                                         ▼               ▼
                                  ┌──────────────┐┌──────────────────────┐
                                  │  PostgreSQL  ││ OpenRouter / Nemotron│
                                  │ (Prisma ORM) ││ 3.5 Embed 8B / 550B  │
                                  └──────────────┘└──────────────────────┘
```

---

## 🚀 Quick Start (Docker Compose)

Start the entire TracePilot stack (PostgreSQL, Qdrant, Backend API, and Web Dashboard) with a single command:

```bash
# 1. Clone & copy environment template
cp .env.example .env

# 2. Start all services
docker compose up -d

# 3. Access applications
# Web Dashboard: http://localhost:5173
# Backend API:   http://localhost:4000
# Health Check:  http://localhost:4000/health
# Qdrant Vector: http://localhost:6333/dashboard
```

---

## 💻 Local Development Setup

### Prerequisites
- **Node.js**: v20.x or higher
- **npm**: v10.x or higher
- **PostgreSQL**: v15+ (required by default; fails closed with HTTP `503` if unavailable unless `USE_IN_MEMORY_DB=true` is explicitly set in non-production)
- **Qdrant**: v1.11+ (optional; falls back to lexical/in-repo candidate lookup when `QDRANT_URL` is omitted)

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment
Copy `.env.example` to `.env` and verify key configurations:
```bash
PORT=4000
NODE_ENV=development
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/tracepilot?schema=public"
OPENROUTER_MODEL="nvidia/nemotron-3-ultra-550b-a55b:free"
OPENROUTER_EMBEDDING_MODEL="nvidia/nemotron-3.5-embed-8b:free"
EMBEDDING_DIMENSIONS=1024
```

### Step 3: Generate Prisma Client & Apply Migrations
```bash
npm --prefix apps/api run build
npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
```

### Step 4: Run Services
```bash
# In Terminal 1: Backend API
npm --prefix apps/api run dev

# In Terminal 2: Web Dashboard
npm --prefix apps/web run dev

# In Terminal 3: Run Demo App scenario
npm --prefix demo start
```

---

## 🧪 Testing & Verification

Run verified unit/app tests and real PostgreSQL integration tests across workspaces:
```bash
# Core API Unit & App Suite (15 files, 102 tests; mocked/in-memory)
npm --prefix apps/api test

# SDK Client Suite (1 file, 16 tests)
npm --prefix packages/sdk test

# Real PostgreSQL Integration Suite (requires isolated TEST_DATABASE_URL with migrations applied)
TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/tracepilot_test?schema=public" npm --prefix apps/api run test:db
```
Note: `GET /health/readiness` executes a live `SELECT 1` probe against PostgreSQL and returns `503 ServiceUnavailable` when the database is unreachable.

---

## 📌 Current Implementation Status & Known Limitations

TracePilot is a collaborative university engineering project built by **Neerav Goyal** (`@Neeravneeo`) and **Nikunj Vaid** (`@nikunjvaid01`).

### Implemented & Verified (Phase 2A Checkpoint)
- **Multi-Tenant API & Credential Security**: Project-scoped JWT auth, HMAC-SHA-256 API keys, SDK vs. `source` key separation, rotation/expiry/revocation, and audit trails.
- **SDK Connectivity & Ingestion**: `@neeravgoyal/tracepilot-sdk` service/instance registration, heartbeat state computation (`awaiting` / `connected` / `delayed` / `offline`), exception capture, deduplication, and trace span ingestion.
- **PostgreSQL Persistence & Readiness**: Prisma persistence across restarts for `TraceSpan`, `CodeEvidence`, `IngestionJob`, `AnalysisJob` (including `manifestJson`), duplicate prevention, relational cascade deletes, and fail-closed `503` behavior on database outage (with explicit `USE_IN_MEMORY_DB=true` opt-in for isolated non-production tests).

### Partially Implemented / Known Limitations
- **Hybrid RAG Integration (Phase 1 Pending)**: Hybrid retrieval (`RagRetrievalService` BM25 + exact stack match + RRF + manifests) is implemented and unit-tested (`rag-hybrid.test.ts`), while `POST /api/v1/incidents/:incidentId/analyses` currently still calls `EvidenceRetrievalService` + `EvidenceRankingService` without passing a Git `repoPath` and coexists with legacy `/api/v1/incidents/:incidentId/analyze`.
- **LLM Fallback Behavior**: When `OPENROUTER_API_KEY` is unconfigured, `AnalysisService` uses a deterministic `OfflineTestProvider` response rather than live LLM reasoning.
- **Partial `503` Coverage**: Auth, incident, analysis, and `/health/readiness` endpoints map database connectivity failures to `503 ServiceUnavailable`, while some secondary handlers (e.g., trace ingestion/listing) still return `500` on database loss.
- **Website Scanner & Demo Suite**: Website scanner SSRF and lifecycle tests pass under test mocks; live Qdrant, live OpenRouter, and demo end-to-end tests depend on external service configuration.

---

## 📦 SDK Installation & Usage

Install the `@neeravgoyal/tracepilot-sdk` into your Node.js or Express service:

```bash
npm install @neeravgoyal/tracepilot-sdk
```

Initialize TracePilot at your application entrypoint:

```typescript
import { init, captureException, requestHandler, errorHandler } from '@neeravgoyal/tracepilot-sdk';
import express from 'express';

const app = express();

init({
  apiKey: process.env.TRACEPILOT_API_KEY,
  serviceName: 'order-service',
  environment: 'production'
});

// Capture incoming request context
app.use(requestHandler());

app.get('/api/orders', (req, res) => {
  try {
    // Application business logic
  } catch (err) {
    captureException(err, { tags: { endpoint: '/api/orders' } });
    res.status(500).json({ error: 'Internal Error' });
  }
});

// Automatic uncaught exception handler
app.use(errorHandler());
```

---

## 🛡️ Security & Tenant Isolation
- **Multi-Tenant Scoping**: All incident, trace, and setting records are strictly bound to `projectId` and `ownerId`. Cross-tenant queries return `403 Forbidden`.
- **Credential Redaction**: Incoming trace span attributes matching `password`, `token`, `secret`, `authorization`, or `cookie` are automatically redacted to `[REDACTED]`.
- **Enumeration Resistance**: Auth endpoints (`/api/v1/auth/forgot-password`) return identical responses regardless of email existence to prevent user enumeration.

---

## 🔧 Troubleshooting

| Issue | Resolution |
|---|---|
| `Qdrant connection refused` | Verify Qdrant is running on port 6333 (`curl http://localhost:6333/healthz`). Omit `QDRANT_URL` in local dev to disable vector queries cleanly. |
| `PostgreSQL connection failed / 503` | Ensure PostgreSQL is running and migrations are applied (`prisma migrate deploy`), or set `USE_IN_MEMORY_DB=true` for isolated non-production testing. |
| `Prisma Client not generated` | Run `npm --prefix apps/api run build` to regenerate the Prisma client for your local OS. |
| `OpenRouter rate limit / 429` | TracePilot automatically applies exponential backoff with jitter and degrades gracefully to cached local RAG evidence. |
