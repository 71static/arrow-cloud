-- Bind the RLS policies to the runtime role.
--
-- On Supabase the `postgres` role carries BYPASSRLS, so policies targeting it
-- are never evaluated for the app's own connection. The runtime instead
-- connects as `arrow_app` (LOGIN, NOBYPASSRLS, no DDL — created by
-- scripts/setup-app-role.mjs, an environment concern kept out of migrations so
-- no secret ever lands in git). This migration adds arrow_app to every policy's
-- role list; postgres stays listed for environments where it lacks BYPASSRLS.
-- Guarded: on a database without the role (plain local Postgres), nothing changes.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'arrow_app') THEN
    EXECUTE 'ALTER POLICY tenant_isolation ON "Organization" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "Membership" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "DesignSystem" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "ApiToken" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "CheckRun" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "AuditLog" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "Subscription" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "Invitation" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "SystemVersion" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY tenant_isolation ON "RuleStat" TO postgres, arrow_app';
    EXECUTE 'ALTER POLICY app_only ON "User" TO postgres, arrow_app';
  END IF;
END $$;
