-- Governance: change-review approval flow.

-- AlterTable: org-wide toggle — when on, publishes land as `pending`.
ALTER TABLE "Organization" ADD COLUMN "changeReview" BOOLEAN NOT NULL DEFAULT false;

-- AlterEnum: a declined change is kept for the audit trail, never served.
ALTER TYPE "VersionStatus" ADD VALUE 'rejected';
