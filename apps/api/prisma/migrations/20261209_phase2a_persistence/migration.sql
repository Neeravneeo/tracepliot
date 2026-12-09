-- Additive non-destructive migration for TracePilot Phase 2A PostgreSQL Persistence
-- Covers: trace_spans, code_evidence, ingestion_jobs (with source revision metadata),
-- and analysis_jobs (with persistent evidence manifests and feedback).

CREATE TABLE IF NOT EXISTS "trace_spans" (
  "id" TEXT NOT NULL,
  "trace_id" TEXT NOT NULL,
  "span_id" TEXT NOT NULL,
  "parent_span_id" TEXT,
  "project_id" TEXT NOT NULL,
  "service_name" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "start_time" TIMESTAMP(3) NOT NULL,
  "end_time" TIMESTAMP(3) NOT NULL,
  "duration_ms" INTEGER NOT NULL,
  "status_code" TEXT NOT NULL DEFAULT 'unset',
  "status_message" TEXT,
  "attributes_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "events_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "trace_spans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "trace_spans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "trace_spans_project_id_trace_id_span_id_key" ON "trace_spans"("project_id", "trace_id", "span_id");
CREATE INDEX IF NOT EXISTS "trace_spans_project_id_start_time_idx" ON "trace_spans"("project_id", "start_time");
CREATE INDEX IF NOT EXISTS "trace_spans_project_id_trace_id_idx" ON "trace_spans"("project_id", "trace_id");
CREATE INDEX IF NOT EXISTS "trace_spans_project_id_service_name_idx" ON "trace_spans"("project_id", "service_name");

CREATE TABLE IF NOT EXISTS "code_evidence" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "repo" TEXT NOT NULL,
  "commit_sha" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "content_hash" TEXT NOT NULL,
  "chunk_index" INTEGER NOT NULL,
  "start_line" INTEGER NOT NULL,
  "end_line" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "embedding_model" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "code_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "code_evidence_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "code_evidence_project_id_commit_sha_file_path_chunk_index_key" ON "code_evidence"("project_id", "commit_sha", "file_path", "chunk_index");
CREATE INDEX IF NOT EXISTS "code_evidence_project_id_idx" ON "code_evidence"("project_id");
CREATE INDEX IF NOT EXISTS "code_evidence_project_id_commit_sha_idx" ON "code_evidence"("project_id", "commit_sha");
CREATE INDEX IF NOT EXISTS "code_evidence_project_id_file_path_idx" ON "code_evidence"("project_id", "file_path");

CREATE TABLE IF NOT EXISTS "ingestion_jobs" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "repo" TEXT NOT NULL,
  "commit_sha" TEXT NOT NULL,
  "commit_time" TIMESTAMP(3),
  "commit_author" TEXT,
  "changed_files_json" JSONB,
  "environment" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "files_processed" INTEGER NOT NULL DEFAULT 0,
  "chunks_created" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ingestion_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ingestion_jobs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ingestion_jobs_project_id_idx" ON "ingestion_jobs"("project_id");
CREATE INDEX IF NOT EXISTS "ingestion_jobs_project_id_commit_sha_idx" ON "ingestion_jobs"("project_id", "commit_sha");
CREATE INDEX IF NOT EXISTS "ingestion_jobs_project_id_created_at_idx" ON "ingestion_jobs"("project_id", "created_at");

CREATE TABLE IF NOT EXISTS "analysis_jobs" (
  "id" TEXT NOT NULL,
  "incident_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "summary" TEXT,
  "root_cause" TEXT,
  "support_level" TEXT,
  "alternative_hypotheses_json" JSONB,
  "suggested_fix" TEXT,
  "validation_steps_json" JSONB,
  "patch_diff" TEXT,
  "uncertainty" TEXT,
  "evidence_refs_json" JSONB,
  "model_version" TEXT,
  "ranking_version" TEXT,
  "patch_validation_status" TEXT DEFAULT 'Not run',
  "is_root_cause_confirmed" BOOLEAN DEFAULT false,
  "manifest_id" TEXT,
  "manifest_json" JSONB,
  "error" TEXT,
  "feedback_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3),
  CONSTRAINT "analysis_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "analysis_jobs_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "analysis_jobs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "analysis_jobs_incident_id_idx" ON "analysis_jobs"("incident_id");
CREATE INDEX IF NOT EXISTS "analysis_jobs_project_id_idx" ON "analysis_jobs"("project_id");
CREATE INDEX IF NOT EXISTS "analysis_jobs_incident_id_created_at_idx" ON "analysis_jobs"("incident_id", "created_at");
