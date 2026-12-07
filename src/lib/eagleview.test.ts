import assert from "node:assert/strict";
import {
  applySquaresToEstimateLines,
  eagleviewMockAllowed,
  eagleviewNotConfiguredMessage,
  eagleviewNotConfiguredPayload,
  eagleviewReportDownloadUrl,
  mockEagleviewMeasurements,
} from "./eagleview.ts";

const originalAllow = process.env.EAGLEVIEW_ALLOW_MOCK;
const originalNodeEnv = process.env.NODE_ENV;

try {
  process.env.NODE_ENV = "production";
  delete process.env.EAGLEVIEW_ALLOW_MOCK;
  assert.equal(eagleviewMockAllowed(), false);

  process.env.EAGLEVIEW_ALLOW_MOCK = "true";
  assert.equal(eagleviewMockAllowed(), true);

  process.env.NODE_ENV = "development";
  delete process.env.EAGLEVIEW_ALLOW_MOCK;
  assert.equal(eagleviewMockAllowed(), true);
} finally {
  if (originalAllow == null) delete process.env.EAGLEVIEW_ALLOW_MOCK;
  else process.env.EAGLEVIEW_ALLOW_MOCK = originalAllow;
  if (originalNodeEnv == null) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
}

const payload = eagleviewNotConfiguredPayload();
assert.equal(payload.code, "eagleview_not_configured");
assert.match(eagleviewNotConfiguredMessage(), /Client ID/);
assert.equal(payload.credentials.length, 2);
assert.ok(payload.credentials.some((item) => item.key === "EAGLEVIEW_CLIENT_ID"));

const mock = mockEagleviewMeasurements("123 Main St");
assert.ok((mock.totalSquares ?? 0) > 0);
assert.ok((mock.wastePercent ?? 0) > 0);

assert.equal(
  eagleviewReportDownloadUrl({ ReportDownloadLink: "https://example.com/report.pdf" }),
  "https://example.com/report.pdf",
);
assert.equal(eagleviewReportDownloadUrl({ ReportDownloadLink: "not-a-url" }), "");

const applied = applySquaresToEstimateLines(
  [
    { id: "1", title: "Architectural shingles", unit: "sq", quantity: 1 },
    { id: "2", title: "Ridge cap", unit: "lf", quantity: 1 },
    { id: "3", title: "Valley metal", unit: "lf", quantity: 1 },
  ],
  20,
  10,
  { ridgesLf: 40, valleysLf: 25 },
);
assert.equal(applied.quantity, 22);
assert.deepEqual(
  applied.updated.map((item) => item.id).sort(),
  ["1", "2", "3"],
);
assert.equal(applied.updated.find((item) => item.id === "1")?.quantity, 22);
assert.equal(applied.updated.find((item) => item.id === "2")?.quantity, 40);
assert.equal(applied.updated.find((item) => item.id === "3")?.quantity, 25);

console.log("eagleview.test.ts ok");
