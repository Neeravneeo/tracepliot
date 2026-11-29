-- Additive non-destructive migration for TracePilot Part 5 SDK Connectivity & Service Discovery
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "environments_json" JSONB;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "retention_days" INTEGER NOT NULL DEFAULT 30;

CREATE TABLE IF NOT EXISTS "project_members" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "user_id" TEXT,
  "email" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "project_members_project_id_email_key" ON "project_members"("project_id", "email");
CREATE INDEX IF NOT EXISTS "project_members_project_id_idx" ON "project_members"("project_id");
CREATE INDEX IF NOT EXISTS "project_members_user_id_idx" ON "project_members"("user_id");

ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "public_id" TEXT;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "masked_key" TEXT;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "key_type" TEXT NOT NULL DEFAULT 'sdk';
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "scopes_json" JSONB;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "allowed_environment" TEXT;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP(3);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "last_used_at" TIMESTAMP(3);
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "rotated_from_id" TEXT;
CREATE INDEX IF NOT EXISTS "api_keys_public_id_idx" ON "api_keys"("public_id");

CREATE TABLE IF NOT EXISTS "credential_audits" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "api_key_id" TEXT,
  "actor_user_id" TEXT,
  "action" TEXT NOT NULL,
  "metadata_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "credential_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credential_audits_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "credential_audits_project_id_idx" ON "credential_audits"("project_id");

CREATE TABLE IF NOT EXISTS "services" (
  "id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "namespace" TEXT NOT NULL DEFAULT 'default',
  "name" TEXT NOT NULL,
  "environment" TEXT NOT NULL DEFAULT 'production',
  "latest_release" TEXT,
  "latest_commit_sha" TEXT,
  "sdk_version" TEXT,
  "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "services_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "services_project_id_namespace_name_environment_key" ON "services"("project_id", "namespace", "name", "environment");
CREATE INDEX IF NOT EXISTS "services_project_id_idx" ON "services"("project_id");

CREATE TABLE IF NOT EXISTS "service_instances" (
  "id" TEXT NOT NULL,
  "service_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "instance_id" TEXT NOT NULL,
  "sdk_name" TEXT NOT NULL DEFAULT '@neeravgoyal/tracepilot-sdk',
  "sdk_version" TEXT NOT NULL DEFAULT '0.1.0',
  "runtime_json" JSONB,
  "release" TEXT,
  "commit_sha" TEXT,
  "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_heartbeat_at" TIMESTAMP(3),
  "last_telemetry_at" TIMESTAMP(3),
  CONSTRAINT "service_instances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_instances_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "service_instances_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "service_instances_service_id_instance_id_key" ON "service_instances"("service_id", "instance_id");
CREATE INDEX IF NOT EXISTS "service_instances_project_id_idx" ON "service_instances"("project_id");

ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "event_id" TEXT;
ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "service_name" TEXT;
ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "instance_id" TEXT;
ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "occurrences" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "incidents" ADD COLUMN IF NOT EXISTS "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS "incidents_project_id_event_id_key" ON "incidents"("project_id", "event_id");
