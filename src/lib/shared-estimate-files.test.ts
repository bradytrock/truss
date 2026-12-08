import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseSharedEstimate } from "./share.ts";
import { clientFacingSharePayload } from "./client-proposal.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase/migrations");

/** Latest migration that replaces shared_estimate must keep estimate_files (MFS-3). */
const sharedEstimateMigrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .flatMap((name) => {
    const text = readFileSync(path.join(migrationsDir, name), "utf8");
    if (!/create or replace function public\.shared_estimate\s*\(\s*p_token\s+text\s*\)/i.test(text)) {
      return [];
    }
    return [{ name, text }];
  });

assert.ok(sharedEstimateMigrations.length > 0, "expected at least one shared_estimate migration");
const latest = sharedEstimateMigrations[sharedEstimateMigrations.length - 1]!;
assert.match(
  latest.text,
  /from public\.estimate_files/,
  `${latest.name} must select estimate_files for the guest proposal (MFS-3)`,
);
assert.match(
  latest.text,
  /'files',\s*coalesce\(/,
  `${latest.name} must include a files array on the shared_estimate payload (MFS-3)`,
);
assert.match(
  latest.text,
  /'storagePath',\s*coalesce\(attachment\.storage_path/,
  `${latest.name} must expose storagePath so share links can open private blobs`,
);

const companyId = "1a5cc5ce-18d4-4ea9-9bc8-50b636e1c21b";
const estimateId = "09f9eaf6-138a-4dbf-8ae2-7509652e3229";
const shareToken = "sharetokenmfs3";
const raw = {
  customer: "Brady Jones",
  estimate: {
    id: estimateId,
    number: "EST-1",
    name: "Roof",
    status: "sent",
    createdAt: "2026-12-08",
    taxRate: 0,
    discountKind: "percent",
    discountValue: 0,
    discountDescription: "",
    depositKind: "percent",
    depositValue: 0,
    marginPercent: 0,
    hideLinePrices: false,
    shareToken,
  },
  lines: [],
  files: [
    {
      id: "f1",
      name: "T Rock Lifetime Warranty",
      mimeType: "application/pdf",
      sizeBytes: 162816,
      storagePath: `${companyId}/estimate-files/${estimateId}/warranty.pdf`,
      url: `https://f005.backblazeb2.com/file/TheCRM/${companyId}/estimate-files/${estimateId}/warranty.pdf`,
      createdAt: "2026-12-08T12:00:00.000Z",
    },
  ],
};

const parsed = parseSharedEstimate(raw);
assert.equal(parsed?.files.length, 1);
assert.equal(parsed?.files[0]?.name, "T Rock Lifetime Warranty");

const facing = clientFacingSharePayload(raw, shareToken);
assert.equal(facing?.files.length, 1);
assert.match(facing?.files[0]?.url ?? "", /^\/api\/storage\/object\?/);
assert.equal(facing?.files[0]?.url.includes(`share=${shareToken}`), true);

const withoutFiles = parseSharedEstimate({ ...raw, files: undefined });
assert.deepEqual(withoutFiles?.files, []);

console.log("shared-estimate-files.test.ts ok");
