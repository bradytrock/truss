import assert from "node:assert/strict";
import {
  canAddSecondHomeowner,
  coOwnerContact,
  contactsOnJob,
  customerContactDetails,
  homeownersOnJob,
  isCompanyCustomerName,
  isJobHomeowner,
  jobHomeownersForEstimate,
  relatedContactIdsWithHomeowner,
  resolveCustomerName,
  secondHomeownerDraft,
  shareContactsForEstimate,
  shareContactsForInvoice,
  withCoOwnerSigner,
} from "./parties.ts";
import type { Contact, Estimate, Invoice, Job } from "./types.ts";

function contact(partial: Partial<Contact> & Pick<Contact, "id" | "name">): Contact {
  return {
    clientId: null,
    title: "Homeowner",
    email: "",
    phone: "",
    ownerStaffId: "staff-1",
    isReferralPartner: false,
    listingWatchUrl: "",
    listingWatchEnabled: false,
    ...partial,
  };
}

function job(partial: Partial<Job> & Pick<Job, "id" | "primaryContactId">): Job {
  return {
    relatedContactIds: [],
    subcontractorIds: [],
    ...partial,
  } as Job;
}

const dana = contact({ id: "c1", name: "Dana Alvarez", phone: "2145550101" });
const jordan = contact({ id: "c2", name: "Jordan Alvarez" });
const adjuster = contact({ id: "c3", name: "Pat Adjuster", title: "Public adjuster" });
const manager = contact({ id: "c4", name: "Riley Chen", title: "Property manager" });

assert.equal(canAddSecondHomeowner(undefined, [dana]), false);
assert.deepEqual(homeownersOnJob(undefined, [dana, jordan, adjuster, manager]), []);
assert.equal(canAddSecondHomeowner(job({ id: "j1", primaryContactId: "" }), [dana]), false);
assert.equal(
  canAddSecondHomeowner(job({ id: "j1", primaryContactId: dana.id }), [dana]),
  true,
);
assert.equal(
  canAddSecondHomeowner(
    job({ id: "j1", primaryContactId: dana.id, relatedContactIds: [jordan.id] }),
    [dana, jordan],
  ),
  false,
);
assert.equal(
  canAddSecondHomeowner(
    job({ id: "j1", primaryContactId: dana.id, relatedContactIds: [adjuster.id] }),
    [dana, adjuster],
  ),
  true,
);
assert.equal(isJobHomeowner(manager), false);
assert.equal(isJobHomeowner(contact({ id: "c5", name: "Sam Cole", title: "Tenant" })), false);
assert.equal(
  canAddSecondHomeowner(
    job({ id: "j1", primaryContactId: dana.id, relatedContactIds: [manager.id] }),
    [dana, manager],
  ),
  true,
);

const company = {
  id: "llc",
  name: "Maple Street Holdings LLC",
  type: "owner" as const,
  city: "Plano",
  state: "TX",
  notes: "",
};
const personCompany = { ...company, id: "person", name: "Dana Alvarez" };
assert.equal(isCompanyCustomerName("Maple Street Holdings LLC"), true);
assert.equal(isCompanyCustomerName("Dana Alvarez"), false);
assert.equal(
  resolveCustomerName(
    { clientId: company.id, contactId: dana.id, secondContactId: jordan.id },
    { clients: [company], contacts: [dana, jordan], jobs: [], opportunities: [] },
  ),
  "Maple Street Holdings LLC",
);
assert.equal(
  resolveCustomerName(
    { clientId: personCompany.id, contactId: dana.id, secondContactId: jordan.id },
    { clients: [personCompany], contacts: [dana, jordan], jobs: [], opportunities: [] },
  ),
  "Dana Alvarez and Jordan Alvarez",
);

assert.deepEqual(relatedContactIdsWithHomeowner(["c1"], "c2"), ["c1", "c2"]);
assert.deepEqual(relatedContactIdsWithHomeowner(["c2"], "c2"), ["c2"]);
assert.deepEqual(relatedContactIdsWithHomeowner(["c1"], "  "), ["c1"]);

const draft = secondHomeownerDraft({
  name: "  Jordan Alvarez  ",
  email: " jordan@home.test ",
  phone: "2145550199",
  clientId: null,
  ownerStaffId: "staff-1",
});
assert.equal(draft.name, "Jordan Alvarez");
assert.equal(draft.title, "Homeowner");
assert.equal(draft.isReferralPartner, false);
assert.equal(draft.email, "jordan@home.test");

const book = {
  clients: [],
  contacts: [dana, jordan],
  jobs: [job({ id: "j1", primaryContactId: dana.id, relatedContactIds: [jordan.id] })],
  opportunities: [],
};
assert.deepEqual(
  customerContactDetails({ jobId: "j1" }, book),
  {
    phone: "2145550101",
    email: "",
    secondPhone: "",
    secondEmail: "",
  },
);
jordan.email = "jordan@home.test";
jordan.phone = "4695550199";
assert.equal(customerContactDetails({ contactId: dana.id, secondContactId: jordan.id }, book).secondEmail, "jordan@home.test");

assert.equal(
  resolveCustomerName(
    { contactId: dana.id, jobId: "j-home" },
    {
      clients: [],
      contacts: [dana, jordan],
      jobs: [job({ id: "j-home", primaryContactId: dana.id, relatedContactIds: [jordan.id] })],
      opportunities: [],
    },
  ),
  "Dana Alvarez and Jordan Alvarez",
);

const riley = contact({
  id: "riley",
  name: "Riley Chen",
  title: "Property manager",
  clientId: "llc",
});
const spouse = contact({ id: "spouse", name: "Alex Chen", title: "Homeowner" });
const llc = {
  id: "llc",
  name: "Maple Street Holdings LLC",
  type: "owner" as const,
  city: "",
  state: "",
  notes: "",
};
assert.equal(
  resolveCustomerName(
    { clientId: llc.id, contactId: riley.id, jobId: "j-llc" },
    {
      clients: [llc],
      contacts: [riley, spouse],
      jobs: [job({ id: "j-llc", primaryContactId: riley.id, relatedContactIds: [spouse.id] })],
      opportunities: [],
    },
  ),
  "Maple Street Holdings LLC",
);

// MFS-6: a related homeowner with a company link and a blank title still co-signs.
const jenn = contact({
  id: "jenn",
  name: "Jenn Whitby",
  title: "",
  email: "jenn@home.test",
  phone: "9405550100",
  clientId: "household",
});
const arrowwood = job({
  id: "j-arrowwood",
  primaryContactId: dana.id,
  relatedContactIds: [jenn.id, manager.id],
});
assert.equal(coOwnerContact(arrowwood, [dana, jenn, manager], dana.id)?.id, jenn.id);
assert.equal(
  withCoOwnerSigner(
    { status: "sent", contactId: dana.id, secondContactId: null },
    arrowwood,
    [dana, jenn, manager],
  ).secondContactId,
  jenn.id,
);
assert.equal(
  withCoOwnerSigner(
    { status: "accepted", contactId: dana.id, secondContactId: null },
    arrowwood,
    [dana, jenn, manager],
  ).secondContactId,
  null,
);
assert.deepEqual(jobHomeownersForEstimate(arrowwood, [dana, jenn, manager]), {
  contactId: dana.id,
  secondContactId: jenn.id,
});
assert.equal(canAddSecondHomeowner(arrowwood, [dana, jenn, manager]), false);

const estimate = {
  id: "est-1",
  jobId: arrowwood.id,
  contactId: dana.id,
  secondContactId: null,
  shareToken: "primary-token",
  secondShareToken: "",
} as Estimate;
const shareBook = {
  clients: [],
  contacts: [dana, jenn, manager],
  jobs: [arrowwood],
  opportunities: [],
  estimates: [estimate],
};
assert.deepEqual(
  shareContactsForEstimate(estimate, shareBook).map((person) => person.id),
  [dana.id, jenn.id],
);

const invoice = {
  id: "inv-1",
  jobId: arrowwood.id,
  clientId: null,
  estimateId: estimate.id,
} as Invoice;
assert.deepEqual(
  shareContactsForInvoice(invoice, shareBook).map((person) => person.id),
  [dana.id, jenn.id],
);

// Property managers stay off the signer list even when they sit on the job.
assert.equal(
  coOwnerContact(
    job({ id: "j-pm", primaryContactId: dana.id, relatedContactIds: [manager.id] }),
    [dana, manager],
    dana.id,
  ),
  null,
);

const everyone = [dana, jordan, adjuster, manager];
assert.deepEqual(
  contactsOnJob(undefined, everyone).map((person) => person.id),
  [],
);
assert.deepEqual(
  homeownersOnJob(undefined, everyone, [dana.id]).map((person) => person.id),
  [dana.id],
);
assert.deepEqual(
  homeownersOnJob(job({ id: "j1", primaryContactId: dana.id }), everyone).map((person) => person.id),
  [dana.id],
);

console.log("parties.test.ts ok");
