-- Additive baseline migration for TracePilot core tables (pre-20261127_sdk_connectivity)
-- Safe on both fresh databases and existing databases via IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS "users" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");

CREATE TABLE IF NOT EXISTS "projects" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "owner_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "projects_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "api_keys" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "key_hash" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revoked_at" TIMESTAMP(3),
  CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_keys_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "api_keys_key_hash_key" ON "api_keys"("key_hash");
CREATE INDEX IF NOT EXISTS "api_keys_project_id_idx" ON "api_keys"("project_id");

CREATE TABLE IF NOT EXISTS "environments" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "environments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "environments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "environments_project_id_name_key" ON "environments"("project_id", "name");

CREATE TABLE IF NOT EXISTS "incidents" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "event_type" TEXT NOT NULL DEFAULT 'exception',
  "exception_type" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "stack_trace" TEXT,
  "environment" TEXT NOT NULL,
  "release" TEXT NOT NULL,
  "runtime_json" JSONB NOT NULL,
  "context_json" JSONB,
  "occurred_at" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'unresolved',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "incidents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "incidents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "incidents_project_id_idx" ON "incidents"("project_id");
CREATE INDEX IF NOT EXISTS "incidents_fingerprint_idx" ON "incidents"("fingerprint");
CREATE INDEX IF NOT EXISTS "incidents_status_idx" ON "incidents"("status");
CREATE INDEX IF NOT EXISTS "incidents_occurred_at_idx" ON "incidents"("occurred_at");

CREATE TABLE IF NOT EXISTS "websites" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "created_by" TEXT,
  "domain" TEXT NOT NULL,
  "normalized_base_url" TEXT NOT NULL,
  "verification_status" TEXT NOT NULL DEFAULT 'pending',
  "verification_method" TEXT NOT NULL DEFAULT 'token',
  "verification_token" TEXT NOT NULL,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "websites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "websites_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "websites_project_id_domain_key" ON "websites"("project_id", "domain");
CREATE INDEX IF NOT EXISTS "websites_project_id_idx" ON "websites"("project_id");

CREATE TABLE IF NOT EXISTS "website_scans" (
  "id" TEXT NOT NULL,
  "website_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "initiated_by" TEXT,
  "scan_type" TEXT NOT NULL DEFAULT 'quick',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "configuration_json" JSONB NOT NULL,
  "started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "pages_discovered" INTEGER NOT NULL DEFAULT 0,
  "pages_scanned" INTEGER NOT NULL DEFAULT 0,
  "health_score" DOUBLE PRECISION,
  "coverage_json" JSONB,
  "error_summary" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "website_scans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "website_scans_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "website_scans_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "website_scans_website_id_idx" ON "website_scans"("website_id");
CREATE INDEX IF NOT EXISTS "website_scans_project_id_idx" ON "website_scans"("project_id");
CREATE INDEX IF NOT EXISTS "website_scans_status_idx" ON "website_scans"("status");

CREATE TABLE IF NOT EXISTS "scanned_pages" (
  "id" TEXT NOT NULL,
  "scan_id" TEXT NOT NULL,
  "normalized_url" TEXT NOT NULL,
  "http_status" INTEGER,
  "page_title" TEXT,
  "load_metrics_json" JSONB,
  "screenshot_ref" TEXT,
  "scan_status" TEXT NOT NULL DEFAULT 'scanned',
  "error_message" TEXT,
  "scanned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "scanned_pages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "scanned_pages_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "website_scans"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "scanned_pages_scan_id_idx" ON "scanned_pages"("scan_id");
CREATE INDEX IF NOT EXISTS "scanned_pages_normalized_url_idx" ON "scanned_pages"("normalized_url");

CREATE TABLE IF NOT EXISTS "scan_findings" (
  "id" TEXT NOT NULL,
  "scan_id" TEXT NOT NULL,
  "website_id" TEXT NOT NULL,
  "page_id" TEXT,
  "issue_fingerprint" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "confidence" TEXT NOT NULL DEFAULT 'high',
  "verification_status" TEXT NOT NULL DEFAULT 'confirmed',
  "expected_behavior" TEXT,
  "actual_behavior" TEXT,
  "reproduction_steps_json" JSONB,
  "evidence_json" JSONB,
  "suggested_fix" TEXT,
  "ai_analysis_json" JSONB,
  "incident_id" TEXT,
  "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "scan_findings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "scan_findings_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "website_scans"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "scan_findings_website_id_fkey" FOREIGN KEY ("website_id") REFERENCES "websites"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "scan_findings_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "scanned_pages"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "scan_findings_scan_id_idx" ON "scan_findings"("scan_id");
CREATE INDEX IF NOT EXISTS "scan_findings_website_id_idx" ON "scan_findings"("website_id");
CREATE INDEX IF NOT EXISTS "scan_findings_category_idx" ON "scan_findings"("category");
CREATE INDEX IF NOT EXISTS "scan_findings_severity_idx" ON "scan_findings"("severity");
CREATE INDEX IF NOT EXISTS "scan_findings_issue_fingerprint_idx" ON "scan_findings"("issue_fingerprint");

CREATE TABLE IF NOT EXISTS "scan_reports" (
  "id" TEXT NOT NULL,
  "scan_id" TEXT NOT NULL,
  "summary_json" JSONB NOT NULL,
  "score_breakdown_json" JSONB NOT NULL,
  "coverage_json" JSONB NOT NULL,
  "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "export_storage_key" TEXT,
  CONSTRAINT "scan_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "scan_reports_scan_id_fkey" FOREIGN KEY ("scan_id") REFERENCES "website_scans"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "scan_reports_scan_id_key" ON "scan_reports"("scan_id");
