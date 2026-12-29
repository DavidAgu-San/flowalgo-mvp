// Manual backup, since Neon's free plan has no scheduled ones. See docs/database.md.
//   npm run backup                      writes backups/flowcharts-<date>.json
//   npm run backup -- restore <file>    puts back charts that are missing, and changes nothing else
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';

const [command, file] = process.argv.slice(2);
if (command && (command !== 'restore' || !file)) {
  console.error('Usage: npm run backup, or npm run backup -- restore <file>');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL in .env.local first (Neon dashboard > Connect).');
  process.exit(1);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  if (command === 'restore') {
    const { flowcharts } = JSON.parse(await readFile(file, 'utf8'));
    const { rowCount } = await db.query(
      'insert into flowcharts select * from jsonb_populate_recordset(null::flowcharts, $1::jsonb) on conflict (id) do nothing',
      [JSON.stringify(flowcharts)],
    );
    console.log(`Restored ${rowCount} of ${flowcharts.length} flowcharts. The rest were already there.`);
  } else {
    // As JSON from Postgres, so dates keep their full precision.
    const all = async (table) =>
      (await db.query(`select coalesce(jsonb_agg(to_jsonb(t)), '[]') as rows from ${table} t`)).rows[0].rows;
    const flowcharts = await all('flowcharts');
    // Who owns which chart, in case accounts have to be matched up again.
    const hasUsers = (await db.query(`select to_regclass('neon_auth."user"') is not null as found`)).rows[0].found;
    const users = hasUsers ? (await all('neon_auth."user"')).map(({ id, email }) => ({ id, email })) : [];
    const path = `backups/flowcharts-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`;
    await mkdir('backups', { recursive: true });
    await writeFile(path, JSON.stringify({ flowcharts, users }), { mode: 0o600 });
    console.log(`Saved ${flowcharts.length} flowcharts to ${path}. It holds students' notes, so keep it private.`);
  }
} finally {
  await db.end();
}
