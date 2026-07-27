import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

dotenv.config({ path: '.env.local' });
dotenv.config();

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is missing. Copy .env.example to .env.local or set it in your shell.');
  process.exit(1);
}

const sql = neon(process.env.DATABASE_URL);
const sqlDir = path.join(process.cwd(), 'sql');
const migrationsDir = path.join(sqlDir, 'migrations');

// Strip leading blank and `--` comment lines from a chunk. Splitting on `;`
// leaves each statement carrying the comment block that precedes it, so a
// naive `startsWith('--')` filter silently discards every documented
// statement -- which is most of them.
function stripLeadingComments(statement) {
  const lines = statement.split('\n');
  let start = 0;
  while (start < lines.length) {
    const line = lines[start].trim();
    if (line === '' || line.startsWith('--')) start += 1;
    else break;
  }
  return lines.slice(start).join('\n').trim();
}

function statementsIn(file) {
  return fs.readFileSync(file, 'utf8')
    .split(/;\s*(?:\n|$)/)
    .map((statement) => stripLeadingComments(statement.trim()))
    .filter(Boolean);
}

async function apply(label, file) {
  const statements = statementsIn(file);
  for (const statement of statements) {
    await sql.query(statement);
  }
  console.log(`  ${label}: ${statements.length} statement(s)`);
  return statements.length;
}

async function main() {
  let total = await apply('schema.sql', path.join(sqlDir, 'schema.sql'));

  // Migrations are additive and idempotent by construction (IF NOT EXISTS /
  // ON CONFLICT DO NOTHING), so re-running db:init is always safe.
  const migrations = fs.existsSync(migrationsDir)
    ? fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort()
    : [];
  for (const name of migrations) {
    total += await apply(name, path.join(migrationsDir, name));
  }

  console.log(`Schema created/updated (${total} statements). Now run: npm run db:seed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
