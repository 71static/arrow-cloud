-- Arrow Cloud — Row-Level Security (defense-in-depth backstop).
--
-- App-level orgId scoping is the PRIMARY tenant control (see lib/registry.ts,
-- enforced + unit-tested). These policies are the backstop: even a query that
-- forgot its orgId filter can't cross tenants.
--
-- To make them effective you must (1) run the app as a DB role that does NOT
-- bypass RLS (i.e. not the table owner / not a superuser), and (2) set the
-- current org per request before querying, e.g. inside a Prisma interactive
-- transaction:
--
--     await db.$transaction(async (tx) => {
--       await tx.$executeRaw`SELECT set_config('app.current_org_id', ${orgId}, true)`;
--       // ...tenant queries on tx...
--     });
--
-- Until that wiring lands, leaving RLS enabled with a permissive bypass role is
-- a no-op; apply this only once the request-scoped GUC is in place.

-- Helper: the org id for the current request (NULL if unset).
CREATE OR REPLACE FUNCTION current_org_id() RETURNS text
  LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')
$$;

-- Directly org-scoped tables ------------------------------------------------
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON "Organization"
  USING ("id" = current_org_id());

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
CREATE POLICY membership_isolation ON "Membership"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

ALTER TABLE "DesignSystem" ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_isolation ON "DesignSystem"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

ALTER TABLE "ApiToken" ENABLE ROW LEVEL SECURITY;
CREATE POLICY token_isolation ON "ApiToken"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

ALTER TABLE "CheckRun" ENABLE ROW LEVEL SECURITY;
CREATE POLICY checkrun_isolation ON "CheckRun"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_isolation ON "AuditLog"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscription_isolation ON "Subscription"
  USING ("orgId" = current_org_id()) WITH CHECK ("orgId" = current_org_id());

-- Indirectly scoped tables (joined to their owning org) ---------------------
ALTER TABLE "SystemVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY version_isolation ON "SystemVersion"
  USING (
    "systemId" IN (SELECT "id" FROM "DesignSystem" WHERE "orgId" = current_org_id())
  )
  WITH CHECK (
    "systemId" IN (SELECT "id" FROM "DesignSystem" WHERE "orgId" = current_org_id())
  );

ALTER TABLE "RuleStat" ENABLE ROW LEVEL SECURITY;
CREATE POLICY rulestat_isolation ON "RuleStat"
  USING (
    "checkRunId" IN (SELECT "id" FROM "CheckRun" WHERE "orgId" = current_org_id())
  )
  WITH CHECK (
    "checkRunId" IN (SELECT "id" FROM "CheckRun" WHERE "orgId" = current_org_id())
  );
