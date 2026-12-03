/**
 * Runs the database tests in supabase/tests/*.test.sql.
 *
 * Normal use (your computer, with the local Supabase running):
 *   pnpm db:reset   # rebuild the local database from migrations + seed data
 *   pnpm db:test
 *
 * Fresh mode (CI, or any plain PostgreSQL without Supabase):
 *   DB_TEST_FRESH=1 DATABASE_URL=postgresql://... pnpm db:test
 * builds the schema from scratch: Supabase stand-in, migrations, seed.
 *
 * Each test file runs inside a transaction that is rolled back, so tests never
 * change the database.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const root = join(import.meta.dirname, "..");
const supabaseDir = join(root, "supabase");
const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const fresh = process.env.DB_TEST_FRESH === "1";

const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");

async function main() {
  const client = new pg.Client({ connectionString: databaseUrl });
  try {
    await client.connect();
  } catch (error) {
    console.error(`Could not connect to ${databaseUrl}.`);
    console.error("Is the local database running? Start it with:  pnpm db:start");
    throw error;
  }

  const notices: string[] = [];
  client.on("notice", (n) => notices.push(n.message ?? ""));

  if (fresh) {
    console.log("Fresh mode: building the database from scratch…");
    await client.query(read(root, "scripts", "db", "supabase-stub.sql"));
    const migrations = readdirSync(join(supabaseDir, "migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of migrations) {
      console.log(`  migration ${file}`);
      await client.query(read(supabaseDir, "migrations", file));
    }
    console.log("  seed.sql");
    await client.query(read(supabaseDir, "seed.sql"));
  }

  const helpers = read(supabaseDir, "tests", "_helpers.sql");
  const testFiles = readdirSync(join(supabaseDir, "tests"))
    .filter((f) => f.endsWith(".test.sql"))
    .sort();

  let failed = 0;
  for (const file of testFiles) {
    notices.length = 0;
    console.log(`\n${file}`);
    try {
      await client.query("begin");
      await client.query(helpers);
      await client.query(read(supabaseDir, "tests", file));
      for (const n of notices) console.log(`  ${n}`);
    } catch (error) {
      failed++;
      for (const n of notices) console.log(`  ${n}`);
      console.log(`  ✗ ${(error as Error).message}`);
    } finally {
      await client.query("rollback");
    }
  }

  await client.end();

  if (failed > 0) {
    console.log(`\n${failed} test file(s) failed.`);
    process.exit(1);
  }
  console.log(`\nAll ${testFiles.length} database test file(s) passed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
