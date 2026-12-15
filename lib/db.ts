import { neon } from '@neondatabase/serverless';

const databaseUrl = process.env.DATABASE_URL;
const explicitDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
const isVercelDeployment = Boolean(process.env.VERCEL);

export const isDatabaseEnabled = Boolean(databaseUrl && databaseUrl.startsWith('postgres') && !explicitDemoMode);
export const isDemoMode = explicitDemoMode || (!isVercelDeployment && !databaseUrl);
export const databaseConfigError = !isDatabaseEnabled && !isDemoMode
  ? 'Database is not configured for this deployment. Add DATABASE_URL in Vercel and redeploy.'
  : null;

export const sql = isDatabaseEnabled ? neon(databaseUrl!) : null;

// Additive columns the code depends on. `npm run db:init` applies them through
// sql/migrations; this repeats only the missing ones on a cold start, so a
// deployment whose database has not been migrated yet keeps working instead of
// failing every query that reads the new columns. One cheap catalogue query per
// server instance when nothing is missing.
const RUNTIME_COLUMNS: Array<{ table: string; column: string; statements: string[] }> = [
  {
    table: 'patients',
    column: 'uhid',
    statements: [
      'ALTER TABLE patients ADD COLUMN IF NOT EXISTS uhid TEXT',
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_uhid_center ON patients(uhid, center_id) WHERE uhid IS NOT NULL',
      'CREATE INDEX IF NOT EXISTS idx_patients_uhid ON patients(uhid) WHERE uhid IS NOT NULL'
    ]
  },
  {
    table: 'samples',
    column: 'his_visit_id',
    statements: ['ALTER TABLE samples ADD COLUMN IF NOT EXISTS his_visit_id TEXT']
  }
];

let schemaReady: Promise<void> | null = null;

async function ensureRuntimeColumns() {
  if (!sql) return;
  const present = (await sql.query(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND (table_name::text, column_name::text) IN (${RUNTIME_COLUMNS.map((_, i) => `($${i * 2 + 1}::text, $${i * 2 + 2}::text)`).join(', ')})`,
    RUNTIME_COLUMNS.flatMap((item) => [item.table, item.column])
  )) as Array<{ table_name: string; column_name: string }>;
  for (const item of RUNTIME_COLUMNS) {
    if (present.some((row) => row.table_name === item.table && row.column_name === item.column)) continue;
    for (const statement of item.statements) await sql.query(statement);
    console.warn(`[db] added missing column ${item.table}.${item.column}; run npm run db:init to keep migrations in step`);
  }
}

export async function query<T = any>(text: string, params: any[] = []): Promise<T[]> {
  if (!sql) throw new Error(databaseConfigError || 'DATABASE_URL is not configured.');
  if (!schemaReady) {
    schemaReady = ensureRuntimeColumns().catch((error) => {
      // Never block the app on this check; try again on the next request.
      console.error('[db] runtime column check failed', error);
      schemaReady = null;
    });
  }
  await schemaReady;
  // Neon supports the query(text, params) call pattern for parameterized SQL.
  return (await sql.query(text, params)) as T[];
}

export function isUuid(value?: string | null) {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}
