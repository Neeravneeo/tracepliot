-- Additive schema parity fix: ensure scan_evidence table and missing indexes exist idempotently
CREATE TABLE IF NOT EXISTS "scan_evidence" (
    "id" TEXT NOT NULL,
    "finding_id" TEXT NOT NULL,
    "evidence_type" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sanitized_metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scan_evidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "scan_evidence_finding_id_idx" ON "scan_evidence"("finding_id");

CREATE INDEX IF NOT EXISTS "credential_audits_api_key_id_idx" ON "credential_audits"("api_key_id");

DO $$ BEGIN
    ALTER TABLE "scan_evidence"
        ADD CONSTRAINT "scan_evidence_finding_id_fkey"
        FOREIGN KEY ("finding_id") REFERENCES "scan_findings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
