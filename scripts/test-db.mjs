/**
 * Database checks against a throwaway Postgres with PostGIS. Never point this at a real project:
 * it drops and creates the databases truss_test_migrations and truss_test_bootstrap.
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
 *
 *  1. Every migration applies, in order, to a new database.
 *  2. bootstrap.sql installs in one paste, and can be pasted again.
 *  3. Every supabase/tests/*.test.sql passes on both. Each runs in a transaction that is rolled back.
 */
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

const base = process.env.TEST_DATABASE_URL?.trim();
if (!base) {
  console.error("Set TEST_DATABASE_URL to a throwaway Postgres server.");
  process.exit(1);
}
const host = new URL(base).searchParams.get("host") || new URL(base).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host) && !host.startsWith("/")) {
  console.error("TEST_DATABASE_URL must be on this machine.");
  process.exit(1);
}

const read = (path) => readFileSync(path, "utf8");
const list = (dir, suffix) => readdirSync(dir).filter((name) => name.endsWith(suffix)).sort().map((name) => `${dir}/${name}`);
const stub = read("supabase/tests/supabase-stub.sql");
const tests = list("supabase/tests", ".test.sql");

async function connect(database) {
  const url = new URL(base);
  url.pathname = `/${database}`;
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  return client;
}

async function run(client, label, sql) {
  try {
    await client.query(sql);
  } catch (error) {
    throw new Error(`${label}: ${error.message}${error.where ? `\n${error.where}` : ""}`);
  }
}

async function check(name, steps) {
  const admin = await connect("postgres");
  await admin.query(`drop database if exists ${name}`);
  await admin.query(`create database ${name}`);
  await admin.query(`alter database ${name} set search_path = public, extensions`);
  await admin.end();
  const client = await connect(name);
  try {
    await run(client, "supabase-stub.sql", stub);
    for (const [label, sql] of steps) await run(client, label, sql);
    for (const file of tests) {
      await client.query("begin");
      await run(client, file, read(file));
      await client.query("rollback");
    }
    console.log(`ok ${name}: ${steps.length} step(s), ${tests.length} test file(s)`);
  } finally {
    await client.end();
  }
}

try {
  // One at a time: both create the same server-wide roles.
  await check("truss_test_migrations", list("supabase/migrations", ".sql").map((path) => [path, read(path)]));
  const bootstrap = read("supabase/bootstrap.sql");
  await check("truss_test_bootstrap", [
    ["bootstrap.sql", bootstrap],
    ["bootstrap.sql, second paste", bootstrap],
  ]);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
