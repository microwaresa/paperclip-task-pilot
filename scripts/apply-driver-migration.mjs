import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const connection = process.env.LOVABLE_DB_MIGRATION_URL;
if (!connection) {
  console.error(
    "Set LOVABLE_DB_MIGRATION_URL securely in the process environment. Public Supabase keys cannot apply migrations.",
  );
  process.exit(1);
}
const client = postgres(connection, { max: 1, prepare: false, connect_timeout: 15 });
try {
  // Require the existing migration ledger; never replay the store's baseline on a live schema.
  const exists =
    await client`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present`;
  if (!exists[0]?.present)
    throw new Error(
      "Existing Drizzle migration history is required; use the connected project migration tool instead.",
    );
  const history =
    await client`SELECT max(created_at)::text AS latest FROM drizzle.__drizzle_migrations`;
  const latest = Number(history[0]?.latest);
  if (latest !== 1794903775263 && latest !== 1795294800000) {
    throw new Error(
      "Unexpected database migration version. Inspect the target project before applying this migration.",
    );
  }
  await migrate(drizzle(client), {
    migrationsFolder: fileURLToPath(new URL("../drizzle/migrations", import.meta.url)),
  });
  const checks =
    await client`SELECT to_regprocedure('public.driver_workspace()') IS NOT NULL AS workspace,
    to_regprocedure('public.admin_dispatch_workspace()') IS NOT NULL AS dispatch,
    to_regprocedure('public.driver_transition_delivery(jsonb)') IS NOT NULL AS transitions`;
  if (!checks[0]?.workspace || !checks[0]?.dispatch || !checks[0]?.transitions)
    throw new Error("Driver migration verification failed.");
  console.log(
    "Driver migration applied and required RPCs verified. Run authenticated workflow acceptance checks before publishing.",
  );
} catch (error) {
  // Do not print connection strings, passwords or arbitrary server error payloads.
  console.error(
    error instanceof Error && !error.message.includes(connection)
      ? error.message
      : "Driver migration failed.",
  );
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
