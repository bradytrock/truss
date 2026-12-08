import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SCOPE_PACKET_DOWNLOAD_NOTE,
  SCOPE_REVIEW_OUTPUT,
  assertScopeReviewDownloadOnly,
  refuseScopeReviewSend,
} from "./no-send.ts";

assert.equal(assertScopeReviewDownloadOnly(), "pdf_download_only");
assert.equal(SCOPE_REVIEW_OUTPUT, "pdf_download_only");
assert.equal(SCOPE_PACKET_DOWNLOAD_NOTE, "Download the PDF and attach it to your email to the adjuster.");
assert.doesNotThrow(() => refuseScopeReviewSend("download_pdf"));
assert.throws(() => refuseScopeReviewSend("send_to_adjuster"), /cannot email, text, or send/);
assert.throws(() => refuseScopeReviewSend("email the carrier"), /cannot email, text, or send/);
assert.throws(() => refuseScopeReviewSend("resend supplement"), /cannot email, text, or send/);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function walk(dir: string): string[] {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) files.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".test.ts")) files.push(full);
  }
  return files;
}

const guardedDirs = [
  "src/lib/scope-review",
  "src/app/api/insurance/scope",
  "src/app/api/insurance/analytics",
  "src/app/api/insurance/accessories",
  "src/app/api/photos/analyze",
  "src/components/scope-review-panel.tsx",
  "src/components/photo-analysis-controls.tsx",
  "src/lib/scope-review-pdf.ts",
];

const files = guardedDirs.flatMap((rel) => {
  const full = path.join(root, rel);
  const stat = statSync(full);
  return stat.isDirectory() ? walk(full) : [full];
});

assert.ok(files.length >= 8, "scope review files should exist so the no-send scan has something to guard");

const routes = files.filter((file) => file.includes(`${path.sep}app${path.sep}api${path.sep}`) && file.endsWith(`${path.sep}route.ts`));
assert.ok(routes.length >= 4, "API routes for scope review, analytics, accessories, and photo analysis are required");

for (const file of files) {
  const text = readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  assert.doesNotMatch(text, /from ["']resend["']/, `${rel} must not import Resend`);
  assert.doesNotMatch(text, /api\.resend\.com/, `${rel} must not call Resend`);
  assert.doesNotMatch(text, /Send to adjuster/i, `${rel} must not offer a send action`);
  assert.doesNotMatch(text, /negotiate your claim/i, `${rel} must not frame this as coverage negotiation`);
  if (file.endsWith(`${path.sep}route.ts`)) {
    assert.match(text, /assertScopeReviewDownloadOnly/, `${rel} must call the download-only guard`);
  }
}

const panel = readFileSync(path.join(root, "src/components/scope-review-panel.tsx"), "utf8");
const pdf = readFileSync(path.join(root, "src/lib/scope-review-pdf.ts"), "utf8");
assert.match(panel, /SCOPE_PACKET_DOWNLOAD_NOTE/);
assert.match(pdf, /SCOPE_PACKET_DOWNLOAD_NOTE/);
assert.match(pdf, /assertScopeReviewDownloadOnly/);
