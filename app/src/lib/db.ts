import { Pool } from "pg";

if (typeof window !== "undefined") {
  throw new Error("The PostgreSQL connection pool is server-only.");
}

const schema = process.env.PGSCHEMA ?? "public";
if (!/^[a-z][a-z0-9_]*$/.test(schema)) {
  throw new Error("PGSCHEMA must be a lowercase PostgreSQL identifier.");
}

declare global {
  var workflowPostgresPool: Pool | undefined;
}

export const pool =
  globalThis.workflowPostgresPool ??
  new Pool({
    host: process.env.PGHOST,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    options: `-c search_path=${schema}`,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.workflowPostgresPool = pool;
}

export function getWorkspaceSchema(): string {
  return schema;
}
