-- Drift provenance: which tool ran the check (CLI env fingerprint — a tool
-- name only, never code). Enables per-assistant drift segmentation.

-- AlterTable
ALTER TABLE "CheckRun" ADD COLUMN "agent" TEXT;
