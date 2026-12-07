import assert from "node:assert/strict";
import {
  INSURANCE_CSV_TEMPLATE,
  isEsxFileName,
  parseInsuranceEstimateCsv,
  parseInsuranceEstimatePdfText,
  xactimateEsxConfigured,
  xactimateEsxEmptyState,
} from "./insurance-import.ts";

const csv = parseInsuranceEstimateCsv(INSURANCE_CSV_TEMPLATE, {
  idFactory: (() => {
    let n = 0;
    return () => `line_${++n}`;
  })(),
});
assert.equal(csv.lines.length, 3);
assert.equal(csv.lines[0]?.cat, "RFG");
assert.equal(csv.lines[0]?.sel, "240");
assert.equal(csv.lines[1]?.rcv, 11900);
assert.ok(csv.totals.rcv > 10000);
assert.equal(csv.source, "csv");

const emptyCsv = parseInsuranceEstimateCsv("   \n  ");
assert.equal(emptyCsv.lines.length, 0);
assert.ok(emptyCsv.issues.some((issue) => /empty/i.test(issue.message)));

const headerOnly = parseInsuranceEstimateCsv("cat,sel,description,quantity,unit,rcv\n");
assert.equal(headerOnly.lines.length, 0);

const pdf = parseInsuranceEstimatePdfText(
  `
Coverage A - Dwelling
RFG|240 Remove laminate composition shingles 28 SQ 85.00 2,380.00 1,900.00 480.00
RFG|300S Laminate composition shingles - r&r 28 SQ 425.00 11,900.00 9,520.00 2,380.00
`,
  {
    idFactory: (() => {
      let n = 0;
      return () => `pdf_${++n}`;
    })(),
  },
);
assert.equal(pdf.lines.length, 2);
assert.equal(pdf.lines[0]?.cat, "RFG");
assert.equal(pdf.source, "pdf");
assert.ok(pdf.totals.rcv >= 14000);

const emptyPdf = parseInsuranceEstimatePdfText("This PDF has no estimate lines.");
assert.equal(emptyPdf.lines.length, 0);
assert.ok(emptyPdf.issues.some((issue) => /No line items/i.test(issue.message)));

assert.equal(isEsxFileName("claim.esx"), true);
assert.equal(isEsxFileName("claim.PDF"), false);
assert.equal(xactimateEsxConfigured({}), false);
assert.equal(
  xactimateEsxConfigured({ XACTIMATE_API_KEY: "k", XACTIMATE_INSTANCE_URL: "https://example.test" }),
  true,
);
const empty = xactimateEsxEmptyState();
assert.match(empty.title, /esx/i);
assert.deepEqual(empty.credentials, ["XACTIMATE_API_KEY", "XACTIMATE_INSTANCE_URL"]);

console.log("insurance-import.test.ts ok");
