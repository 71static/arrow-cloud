-- Row-Level Security activation.
--
-- Model: "strict when scoped, open when unscoped", enforced for the app's own
-- connection role (postgres) and DENIED entirely to Supabase's Data API roles.
--
--  1. The app sets `app.current_org_id` per transaction (lib/tenant-db.ts
--     withOrg) on every code path whose target org comes from the credential.
--     With the GUC set, tenant tables are hard-limited to that org — a query
--     that forgets its orgId filter cannot cross tenants.
--  2. With the GUC unset (NULL), policies allow — those are the audited
--     cross-tenant entry points (token lookup by hash, public registry reads,
--     invite acceptance by token, Stripe webhooks, session bootstrap), where
--     app-level scoping is the control.
--  3. anon/authenticated (PostgREST / supabase-js with the anon key) get no
--     policies and no grants: the Data API cannot touch app tables at all.
--     The app talks to Postgres via Prisma only.
--
-- FORCE ROW LEVEL SECURITY makes the policies bind the table owner (postgres,
-- the Prisma connection role) too. service_role keeps BYPASSRLS by design.

-- ── Data API lockdown ────────────────────────────────────────────────────────
-- Conditional: the PostgREST roles exist on Supabase; a plain local Postgres
-- has neither the roles nor the exposure, so there is nothing to revoke.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated;
  END IF;
END $$;

-- ── request-scoped org ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION current_org_id() RETURNS text
  LANGUAGE sql STABLE
  SET search_path = ''
  AS $$ SELECT NULLIF(current_setting('app.current_org_id', true), '') $$;

-- ── directly org-scoped tables ───────────────────────────────────────────────
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Organization" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Organization" TO postgres
  USING (current_org_id() IS NULL OR "id" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "id" = current_org_id());

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Membership" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "DesignSystem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DesignSystem" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "DesignSystem" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "ApiToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ApiToken" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ApiToken" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "CheckRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckRun" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "CheckRun" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuditLog" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Subscription" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Subscription" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invitation" TO postgres
  USING (current_org_id() IS NULL OR "orgId" = current_org_id())
  WITH CHECK (current_org_id() IS NULL OR "orgId" = current_org_id());

-- ── indirectly scoped tables (via their owning aggregate) ────────────────────
ALTER TABLE "SystemVersion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SystemVersion" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "SystemVersion" TO postgres
  USING (
    current_org_id() IS NULL
    OR "systemId" IN (SELECT "id" FROM "DesignSystem" WHERE "orgId" = current_org_id())
  )
  WITH CHECK (
    current_org_id() IS NULL
    OR "systemId" IN (SELECT "id" FROM "DesignSystem" WHERE "orgId" = current_org_id())
  );

ALTER TABLE "RuleStat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RuleStat" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "RuleStat" TO postgres
  USING (
    current_org_id() IS NULL
    OR "checkRunId" IN (SELECT "id" FROM "CheckRun" WHERE "orgId" = current_org_id())
  )
  WITH CHECK (
    current_org_id() IS NULL
    OR "checkRunId" IN (SELECT "id" FROM "CheckRun" WHERE "orgId" = current_org_id())
  );

-- ── not tenant-owned: readable/writable by the app role, closed to Data API ──
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" FORCE ROW LEVEL SECURITY;
CREATE POLICY app_only ON "User" TO postgres USING (true) WITH CHECK (true);
