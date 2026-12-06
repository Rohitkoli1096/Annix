import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

declare global {
  var _postgresPool: Pool | undefined;
}

export function isCloudSqlConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_USER?.trim() &&
      process.env.SQL_PASSWORD?.trim() &&
      process.env.SQL_DB_NAME?.trim(),
  );
}

// Detect Supabase PostgreSQL
function isSupabaseDatabase(): boolean {
  return Boolean(
    process.env.SQL_HOST?.includes("supabase.com") ||
      process.env.SQL_HOST?.includes("supabase.co"),
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    if (!isCloudSqlConfigured()) {
      throw new Error(
        "PostgreSQL configuration missing. Check SQL_HOST, SQL_USER, SQL_PASSWORD and SQL_DB_NAME.",
      );
    }

    const isSupabase = isSupabaseDatabase();

    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      port: Number(process.env.SQL_PORT || 5432),
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,

      // Supabase requires SSL; preserve existing Cloud SQL behavior.
      ssl: isSupabase ? { rejectUnauthorized: false } : false,

      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      keepAlive: true,
    });

    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }

  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

// Database connection health check
export async function checkDatabaseConnection() {
  const result = await pool.query(`
    SELECT
      current_database() AS database,
      current_user AS connected_user,
      NOW() AS server_time
  `);

  return result.rows[0];
}
