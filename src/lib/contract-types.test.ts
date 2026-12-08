import assert from "node:assert/strict";
import { DEFAULT_ESTIMATE_TERMS } from "./estimate-totals.ts";
import {
  addCompanyContractType,
  companyEstimateTermsFor,
  contractTypesFromCompany,
  defaultContractType,
  normalizeContractTypes,
  parseContractTypes,
  patchCompanyContractType,
  removeCompanyContractType,
  setDefaultCompanyContractType,
  companyInvoiceTermsFor,
  invoiceContractForDocument,
  invoiceContractTypesFromCompany,
  suggestInvoiceContract,
  withSyncedDefaultEstimateTerms,
  withSyncedDefaultInvoiceTerms,
} from "./contract-types.ts";

assert.equal(parseContractTypes(null).length, 0);
assert.equal(parseContractTypes("nope").length, 0);

const parsed = parseContractTypes([
  { id: "a", name: " Residential ", body: "Res body", isDefault: true },
  { id: "a", name: "Dup", body: "skip" },
  { id: "b", name: "Commercial", body: "Com body", isDefault: false },
]);
assert.equal(parsed.length, 2);
assert.equal(parsed[0]?.name, "Residential");

const fromEmpty = contractTypesFromCompany({ defaultEstimateTerms: null, contractTypes: [] });
assert.equal(fromEmpty.length, 1);
assert.equal(fromEmpty[0]?.name, "Standard");
assert.equal(fromEmpty[0]?.isDefault, true);
assert.equal(fromEmpty[0]?.body, DEFAULT_ESTIMATE_TERMS);
assert.equal(companyEstimateTermsFor({ defaultEstimateTerms: null, contractTypes: [] }), "");
assert.equal(companyEstimateTermsFor(undefined), "");
assert.equal(
  companyEstimateTermsFor({ defaultEstimateTerms: "T Rock contract", contractTypes: [] }),
  "T Rock contract",
);

const fromLegacy = contractTypesFromCompany({
  defaultEstimateTerms: "Legacy company contract",
  contractTypes: [],
});
assert.equal(fromLegacy[0]?.body, "Legacy company contract");

const two = addCompanyContractType(fromLegacy, { name: "Insurance" });
assert.equal(two.length, 2);
assert.equal(two[1]?.name, "Insurance");
assert.equal(two[1]?.body, "Legacy company contract");
assert.equal(two.filter((type) => type.isDefault).length, 1);

const promoted = setDefaultCompanyContractType(two, two[1]!.id);
assert.equal(defaultContractType(promoted).id, two[1]!.id);
assert.equal(companyEstimateTermsFor({ contractTypes: promoted, defaultEstimateTerms: null }, two[1]!.id), "Legacy company contract");

const renamed = patchCompanyContractType(promoted, two[1]!.id, {
  name: "Insurance claim",
  body: "Claim language",
});
assert.equal(defaultContractType(renamed).name, "Insurance claim");
assert.equal(defaultContractType(renamed).body, "Claim language");

const stillTwo = removeCompanyContractType(renamed, renamed[0]!.id);
assert.equal(stillTwo.length, 1);
assert.equal(stillTwo[0]?.isDefault, true);
assert.deepEqual(removeCompanyContractType(stillTwo, stillTwo[0]!.id), stillTwo);

const synced = withSyncedDefaultEstimateTerms({
  defaultEstimateTerms: "old",
  contractTypes: renamed,
});
assert.equal(synced.defaultEstimateTerms, "Claim language");
assert.equal(synced.contractTypes?.length, 2);

const normalized = normalizeContractTypes([
  { id: "x", name: "A", body: "a", isDefault: true },
  { id: "y", name: "B", body: "b", isDefault: true },
]);
assert.equal(normalized.filter((type) => type.isDefault).length, 1);
assert.equal(normalized[0]?.isDefault, true);

const invoiceTypes = invoiceContractTypesFromCompany(
  {
    defaultInvoiceTerms: "Pay on receipt.",
    invoiceContractTypes: [
      { id: "std", name: "Standard", body: "Pay on receipt.", isDefault: true },
      { id: "final", name: "Final Invoice", body: "Final language.", isDefault: false },
      { id: "iaf", name: "IAF", body: "IAF language.", isDefault: false },
    ],
  },
  "",
);
assert.equal(suggestInvoiceContract(invoiceTypes, "final").id, "final");
assert.equal(
  invoiceContractForDocument(
    { invoiceContractTypes: invoiceTypes, defaultInvoiceTerms: null },
    { drawKind: "final" },
  ).id,
  "final",
);
assert.equal(
  invoiceContractForDocument(
    { invoiceContractTypes: invoiceTypes, defaultInvoiceTerms: null },
    { contractTypeId: "iaf", drawKind: "final" },
  ).id,
  "iaf",
);
assert.equal(suggestInvoiceContract(invoiceTypes, "deposit").id, "std");
assert.equal(suggestInvoiceContract(invoiceTypes, "iaf").name, "IAF");
assert.equal(companyInvoiceTermsFor({ invoiceContractTypes: invoiceTypes, defaultInvoiceTerms: null }, "iaf"), "IAF language.");
assert.equal(companyInvoiceTermsFor({ invoiceContractTypes: invoiceTypes, defaultInvoiceTerms: "Pay on receipt." }, "missing"), "Pay on receipt.");

const untouched = withSyncedDefaultInvoiceTerms({
  defaultInvoiceTerms: "Keep me",
  invoiceContractTypes: [],
});
assert.equal(untouched.defaultInvoiceTerms, "Keep me");
assert.equal(untouched.invoiceContractTypes?.length, 0);

const syncedInvoices = withSyncedDefaultInvoiceTerms({
  defaultInvoiceTerms: "old",
  invoiceContractTypes: invoiceTypes,
});
assert.equal(syncedInvoices.defaultInvoiceTerms, "Pay on receipt.");
