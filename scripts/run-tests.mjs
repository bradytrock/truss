/**
 * Runs every *.test.ts / *.test.tsx under src, each in its own process.
 *
 *   npm test                 every test
 *   npm test -- solar-roof   only files whose path contains "solar-roof"
 */
import { spawn } from "node:child_process";
import { globSync } from "node:fs";
import { availableParallelism } from "node:os";

const TIMEOUT_MS = 120_000;
const filters = process.argv.slice(2);
const files = globSync("src/**/*.test.{ts,tsx}")
  .filter((file) => !filters.length || filters.some((filter) => file.includes(filter)))
  .sort();

if (!files.length) {
  console.error("No test files matched.");
  process.exit(1);
}

function run(file) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--enable-source-maps", "--import", "./scripts/register-test-alias.mjs", file], { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => (output += String(error)));
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ file, ok: code === 0, output: timedOut ? `${output}\nTimed out after ${TIMEOUT_MS / 1000}s.` : output });
    });
  });
}

const queue = [...files];
const failed = [];
await Promise.all(
  Array.from({ length: Math.min(availableParallelism(), files.length) }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const result = await run(file);
      if (!result.ok) failed.push(result);
    }
  }),
);

for (const result of failed) console.error(`\nFAILED ${result.file}\n${result.output.trimEnd()}`);
console.log(`\n${files.length - failed.length} of ${files.length} test files passed.`);
process.exit(failed.length ? 1 : 0);
