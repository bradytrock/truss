import assert from "node:assert/strict";
import { extractText } from "unpdf";
import { getDocument } from "unpdf/pdfjs";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { buildInvoicePdf } from "./document-pdf.ts";
import { appendInvoiceAttachments, filesForInvoicePdf, invoiceAttachmentSkipMessage } from "./invoice-pdf-attachments.ts";
import type { CompanySettings, Invoice, InvoiceLine } from "./types.ts";

const company = {
  name: "T Rock Roofing",
  slug: "t-rock",
  phone: "2145550100",
  email: "office@example.com",
  website: "",
  street: "1 Main",
  city: "Dallas",
  state: "TX",
  postalCode: "75000",
  licenseNumber: "",
} as CompanySettings;

const invoice = {
  id: "inv_pack",
  number: "INV-PACK",
  name: "Keown",
  clientId: null,
  jobId: null,
  estimateId: null,
  status: "sent",
  issuedAt: "2026-12-16",
  dueAt: "2027-01-15",
  notes: "Allowance note",
  terms: "",
  shareToken: "",
  qbStatus: "not_in_qb",
} as Invoice;

const lines: InvoiceLine[] = [
  {
    id: "line_1",
    invoiceId: invoice.id,
    description: "Final balance",
    quantity: 1,
    unit: "LS",
    unitCost: 1950,
    sortOrder: 0,
  },
];

const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

async function markerPdf(text: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 72, y: 720, size: 18, font });
  return new Uint8Array(await doc.save());
}

async function pageCount(blob: Blob) {
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await getDocument({ data, disableWorker: true, isEvalSupported: false }).promise;
  return doc.numPages;
}

async function textFromPdf(blob: Blob) {
  const extracted = await extractText(new Uint8Array(await blob.arrayBuffer()));
  const pages = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
  return pages.join("\n");
}

const invoicePdf = await buildInvoicePdf({
  invoice,
  lines,
  payments: [],
  company,
  customer: "Adam Kubitz",
});
const invoicePages = await pageCount(invoicePdf);

const packed = await appendInvoiceAttachments(invoicePdf, [
  {
    name: "later.pdf",
    mimeType: "application/pdf",
    createdAt: "2026-12-16T12:00:00.000Z",
    bytes: await markerPdf("LATER-ATTACHMENT"),
  },
  {
    name: "earlier.pdf",
    mimeType: "application/pdf",
    createdAt: "2026-12-15T12:00:00.000Z",
    bytes: await markerPdf("EARLIER-ATTACHMENT"),
  },
  { name: "photo.png", mimeType: "image/png", createdAt: "2026-12-17T12:00:00.000Z", bytes: PNG },
  {
    name: "scope.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    createdAt: "2026-12-18T12:00:00.000Z",
    bytes: Uint8Array.from([1, 2, 3, 4]),
  },
]);

assert.deepEqual(packed.skipped, ["scope.docx"]);
assert.equal(await pageCount(packed.blob), invoicePages + 3);
const text = await textFromPdf(packed.blob);
assert.match(text, /INV-PACK/);
assert.match(text, /Final balance/);
assert.match(text, /Allowance note/);
const earlier = text.indexOf("EARLIER-ATTACHMENT");
const later = text.indexOf("LATER-ATTACHMENT");
assert.ok(earlier > 0 && later > earlier, "attachments follow the invoice, oldest first");

const untouched = await appendInvoiceAttachments(invoicePdf, []);
assert.equal(await pageCount(untouched.blob), invoicePages);
assert.deepEqual(untouched.skipped, []);

assert.deepEqual(
  filesForInvoicePdf(
    [
      {
        invoiceId: "other",
        name: "nope.pdf",
        mimeType: "application/pdf",
        url: "https://example.com/nope.pdf",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        invoiceId: invoice.id,
        name: "second.pdf",
        mimeType: "application/pdf",
        url: "https://example.com/second.pdf",
        createdAt: "2026-02-01T00:00:00.000Z",
      },
      {
        invoiceId: invoice.id,
        name: "first.pdf",
        mimeType: "application/pdf",
        url: "https://example.com/first.pdf",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    invoice.id,
  ).map((file) => file.name),
  ["first.pdf", "second.pdf"],
);

assert.equal(invoiceAttachmentSkipMessage(["scope.docx"]), "Could not add scope.docx to the PDF.");
assert.equal(
  invoiceAttachmentSkipMessage(["scope.docx", "plans.zip"]),
  "Could not add scope.docx and plans.zip to the PDF.",
);

console.log("invoice attachment pdf tests passed");
