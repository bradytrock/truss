import assert from "node:assert/strict";
import { estimateSignatureLines } from "./estimate-signers.ts";
import {
  estimatesForPaperContract,
  isContractScan,
  paperContractBlock,
  paperContractConsentText,
  paperContractPatch,
  signedContractFileName,
  signedContractForFile,
} from "./signed-contract.ts";
import type { Estimate } from "./types.ts";

function estimate(partial: Partial<Estimate> & Pick<Estimate, "id" | "status">): Estimate {
  return {
    number: "EST-1057",
    name: "100 Falcon Ct",
    clientId: null,
    opportunityId: null,
    jobId: "job-1",
    contactId: "jenn",
    secondContactId: null,
    notes: "",
    validUntil: null,
    sentAt: null,
    acceptedAt: null,
    secondAcceptedAt: null,
    ownerSignedAt: null,
    ownerSignedName: "",
    createdAt: "2026-09-28T21:30:51.000Z",
    taxRate: 0,
    discountKind: "percent",
    discountValue: 0,
    discountDescription: "",
    depositKind: "percent",
    depositValue: 0,
    intro: "",
    terms: "Net 15",
    street: "",
    city: "",
    state: "",
    postalCode: "",
    shareToken: "share-1",
    secondShareToken: "",
    signatureName: "",
    signatureImage: "",
    secondSignatureName: "",
    secondSignatureImage: "",
    packageMode: "",
    selectedPackage: "better",
    marginPercent: 0,
    subtotalOverride: null,
    hideLinePrices: false,
    contractTypeId: null,
    archivedAt: null,
    ...partial,
  };
}

const now = "2026-12-03T14:00:00.000Z";
const draft = estimate({ id: "est", status: "draft" });

assert.equal(isContractScan({ name: "Contract.PDF", mimeType: "" }), true);
assert.equal(isContractScan({ name: "photo.heic", mimeType: "" }), true);
assert.equal(isContractScan({ name: "notes.txt", mimeType: "text/plain" }), false);
assert.match(paperContractConsentText("Roof.pdf"), /Roof\.pdf/);
assert.equal(paperContractBlock(estimate({ id: "est", status: "draft", jobId: null })), "This proposal needs a job before a signed contract can be attached.");
assert.match(paperContractBlock(estimate({ id: "est", status: "declined" })) ?? "", /declined/);
assert.match(
  paperContractBlock(estimate({ id: "est", status: "accepted", signedContractFileId: "file-1" })) ?? "",
  /already has a signed contract/,
);

const accepted = paperContractPatch({
  estimate: draft,
  fileId: "file-1",
  signerName: "Jenn Whitby",
  coversBoth: false,
  now,
  terms: "Locked terms",
});
assert.equal(accepted.ok, true);
if (accepted.ok) {
  assert.equal(accepted.attachOnly, false);
  assert.equal(accepted.patch.status, "accepted");
  assert.equal(accepted.patch.signedContractFileId, "file-1");
  assert.equal(accepted.patch.signatureName, "Jenn Whitby");
  assert.equal(accepted.patch.signatureImage, "");
  assert.equal(accepted.patch.sentAt, now);
  assert.equal(accepted.patch.terms, "Locked terms");
  assert.equal(accepted.events.length, 1);
}

const both = paperContractPatch({
  estimate: estimate({ id: "est", status: "sent", secondContactId: "tom", sentAt: "2026-12-01T00:00:00.000Z" }),
  fileId: "file-2",
  signerName: "Jenn Whitby and Tom Whitby",
  coversBoth: true,
  secondName: "Tom Whitby",
  now,
  terms: "Locked terms",
});
assert.equal(both.ok, true);
if (both.ok) {
  assert.equal(both.patch.status, "accepted");
  assert.equal(both.patch.sentAt, "2026-12-01T00:00:00.000Z");
  assert.equal(both.patch.secondSignatureName, "Tom Whitby");
  assert.equal(both.events.length, 2);
}

const oneOfTwo = paperContractPatch({
  estimate: estimate({ id: "est", status: "draft", secondContactId: "tom" }),
  fileId: "file-3",
  signerName: "Jenn Whitby",
  coversBoth: false,
  secondName: "Tom Whitby",
  now,
  terms: "Locked terms",
});
assert.equal(oneOfTwo.ok, true);
if (oneOfTwo.ok) {
  assert.notEqual(oneOfTwo.patch.status, "accepted");
  assert.equal(oneOfTwo.patch.signedContractFileId, "file-3");
}

const already = paperContractPatch({
  estimate: estimate({
    id: "est",
    status: "accepted",
    acceptedAt: "2026-11-01T00:00:00.000Z",
    signatureName: "Jenn Whitby",
    signatureImage: "data:image/png;base64," + "a".repeat(120),
    sentAt: "2026-10-01T00:00:00.000Z",
  }),
  fileId: "file-4",
  signerName: "Jenn Whitby",
  coversBoth: false,
  now,
  terms: "Should stay",
});
assert.equal(already.ok, true);
if (already.ok) {
  assert.equal(already.attachOnly, true);
  assert.equal(already.patch.signedContractFileId, "file-4");
  assert.equal(already.patch.signatureImage, undefined);
  assert.equal(already.patch.status, undefined);
  assert.equal(already.patch.terms, undefined);
}

assert.equal(paperContractPatch({ ...{ estimate: draft, fileId: "file-1", signerName: "J", coversBoth: false, now, terms: "" } }).ok, false);

const locked = signedContractForFile(
  [estimate({ id: "est", status: "accepted", number: "EST-1057", signedContractFileId: "file-1" })],
  "file-1",
);
assert.equal(locked?.number, "EST-1057");
assert.equal(signedContractForFile([draft], "file-1"), null);

assert.equal(
  signedContractFileName(estimate({ id: "est", status: "accepted", signedContractFileId: "file-1", signedContractFileName: "fallback.pdf" }), [
    { id: "file-1", name: "Signed roof.pdf" },
  ]),
  "Signed roof.pdf",
);

const open = estimatesForPaperContract(
  [
    estimate({ id: "old", status: "draft", createdAt: "2026-01-01T00:00:00.000Z" }),
    estimate({ id: "new", status: "sent", createdAt: "2026-06-01T00:00:00.000Z" }),
    estimate({ id: "done", status: "accepted", signedContractFileId: "file-9" }),
    estimate({ id: "other", status: "draft", jobId: "job-2" }),
  ],
  "job-1",
);
assert.deepEqual(open.map((item) => item.id), ["new", "old"]);

const lines = estimateSignatureLines(
  estimate({
    id: "est",
    status: "accepted",
    acceptedAt: now,
    signatureName: "Jenn Whitby",
    signedContractFileId: "file-1",
    signedContractFileName: "Signed roof.pdf",
  }),
  { primary: "Jenn Whitby" },
);
const homeowner = lines.find((line) => line.role === "primary");
assert.equal(homeowner?.paper, true);
assert.equal(homeowner?.paperFileName, "Signed roof.pdf");

console.log("signed-contract tests passed");
