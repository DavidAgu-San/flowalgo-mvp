import { Pool, type QueryResultRow } from 'pg';

let pool: Pool | undefined;

/** Runs one query. Values always go in `values`, never in the SQL text. */
export async function query<Row extends QueryResultRow>(sql: string, values: unknown[]): Promise<Row[]> {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      // Let go of unused connections quickly, so the database can go to sleep.
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 10_000,
    });
    // Neon drops idle connections when it sleeps. Without a listener that would crash the server.
    pool.on('error', (error) => console.error(`[db] idle connection: ${error.message}`));
  }
  return (await pool.query<Row>(sql, values)).rows;
}
