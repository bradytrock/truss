import { joinCustomerNames } from "@/lib/estimate-signers";
import { shareUrl } from "@/lib/share";
import type { Client, Contact, CrmState, Estimate, Invoice, Job, Opportunity } from "@/lib/types";

/** Property staff and occupants stay on the job. They do not sign as a homeowner. */
const PROJECT_CONTACT_TITLE =
  /\b(property manager|tenant|leasing agent|leasing|occupant|resident|facility manager|facilities manager|landlord)\b/i;

/** Legal entity billed as the customer. A person's name still joins with a co-owner. */
const COMPANY_CUSTOMER =
  /\b(llc|l\.l\.c\.?|pllc|inc|incorporated|corp|corporation|ltd|lp|llp|company|holdings|properties)\b/i;

export function isCompanyCustomerName(name: string | null | undefined) {
  const value = name?.trim() ?? "";
  return Boolean(value) && COMPANY_CUSTOMER.test(value);
}

/** People who sign proposals: homeowners, not trades, adjusters, referral partners, or property staff. */
export function isJobHomeowner(
  contact: Contact,
  job?: Pick<Job, "subcontractorIds"> | null,
) {
  if (job?.subcontractorIds.includes(contact.id)) return false;
  if (contact.isReferralPartner) return false;
  if (contact.title.toLowerCase().includes("adjuster")) return false;
  if (PROJECT_CONTACT_TITLE.test(contact.title)) return false;
  return true;
}

export type CustomerRecord = {
  clientId?: string | null;
  contactId?: string | null;
  secondContactId?: string | null;
  primaryContactId?: string | null;
  jobId?: string | null;
  opportunityId?: string | null;
};

type PartyBook = Pick<CrmState, "clients" | "contacts" | "jobs" | "opportunities">;

export function resolveCustomerParties(record: CustomerRecord, book: PartyBook) {
  const client = record.clientId
    ? book.clients.find((item) => item.id === record.clientId)
    : undefined;

  let contactId = record.contactId ?? record.primaryContactId ?? null;
  if (!contactId && record.jobId) {
    contactId = book.jobs.find((job) => job.id === record.jobId)?.primaryContactId ?? null;
  }
  if (!contactId && record.opportunityId) {
    contactId =
      book.opportunities.find((opportunity) => opportunity.id === record.opportunityId)
        ?.primaryContactId ?? null;
  }
  const contact = contactId ? book.contacts.find((item) => item.id === contactId) : undefined;
  const job = record.jobId ? book.jobs.find((item) => item.id === record.jobId) : undefined;
  const second =
    (record.secondContactId
      ? book.contacts.find((item) => item.id === record.secondContactId)
      : undefined) ?? coOwnerContact(job, book.contacts, contactId);
  return { client, contact, second: second ?? undefined };
}

/** Phone and email for the Prepared for block: the client, then a co-owner when the job has one. */
export function customerContactDetails(record: CustomerRecord, book: PartyBook) {
  const { contact, second } = resolveCustomerParties(record, book);
  return {
    phone: contact?.phone?.trim() ?? "",
    email: contact?.email?.trim() ?? "",
    secondPhone: second?.phone?.trim() ?? "",
    secondEmail: second?.email?.trim() ?? "",
  };
}

export function resolveCustomerName(record: CustomerRecord, book: PartyBook): string {
  const { client, contact, second } = resolveCustomerParties(record, book);
  if (client && isCompanyCustomerName(client.name)) return client.name;
  if (second?.name) {
    const primary = contact?.name ?? client?.name ?? "Homeowner";
    return joinCustomerNames(primary, second.name);
  }
  if (client?.name.trim()) return client.name.trim();
  return contact?.name ?? "Homeowner";
}

export type ShareRecipient = {
  id: string;
  name: string;
  phone: string;
  email: string;
  url?: string;
  /** Contact title, usually Homeowner. */
  role?: string;
};

function addRecipient(list: ShareRecipient[], contact: Contact | undefined, url?: string) {
  if (!contact) return;
  if (list.some((item) => item.id === contact.id)) return;
  list.push({
    id: contact.id,
    name: contact.name,
    phone: contact.phone.trim(),
    email: contact.email.trim(),
    url,
    role: contact.title.trim() || "Homeowner",
  });
}

export function resolveShareContacts(record: CustomerRecord, book: PartyBook): ShareRecipient[] {
  const list: ShareRecipient[] = [];
  let contactId = record.contactId ?? record.primaryContactId ?? null;
  if (!contactId && record.jobId) {
    contactId = book.jobs.find((job) => job.id === record.jobId)?.primaryContactId ?? null;
  }
  if (!contactId && record.opportunityId) {
    contactId =
      book.opportunities.find((opportunity) => opportunity.id === record.opportunityId)
        ?.primaryContactId ?? null;
  }
  addRecipient(list, contactId ? book.contacts.find((item) => item.id === contactId) : undefined);
  const job = record.jobId ? book.jobs.find((item) => item.id === record.jobId) : undefined;
  const second =
    (record.secondContactId
      ? book.contacts.find((item) => item.id === record.secondContactId)
      : undefined) ?? coOwnerContact(job, book.contacts, contactId);
  addRecipient(list, second ?? undefined);
  return list;
}

export function shareContactsForEstimate(estimate: Estimate, book: PartyBook) {
  const list = resolveShareContacts(estimate, book);
  let primaryId = estimate.contactId ?? null;
  if (!primaryId && estimate.jobId) {
    primaryId = book.jobs.find((job) => job.id === estimate.jobId)?.primaryContactId ?? null;
  }
  const job = estimate.jobId ? book.jobs.find((item) => item.id === estimate.jobId) : undefined;
  const secondId =
    estimate.secondContactId || coOwnerContact(job, book.contacts, primaryId)?.id || null;
  const primaryUrl = estimate.shareToken ? shareUrl("e", estimate.shareToken) : undefined;
  const secondUrl =
    estimate.secondShareToken && estimate.secondShareToken !== estimate.shareToken
      ? shareUrl("e", estimate.secondShareToken)
      : undefined;
  return list.map((person) => {
    if (secondId && person.id === secondId && person.id !== primaryId) {
      return secondUrl ? { ...person, url: secondUrl } : person;
    }
    return primaryUrl ? { ...person, url: primaryUrl } : person;
  });
}

export function shareContactsForInvoice(
  invoice: Invoice,
  book: PartyBook & { estimates: Estimate[] }
) {
  const estimate = invoice.estimateId
    ? book.estimates.find((item) => item.id === invoice.estimateId)
    : undefined;
  return resolveShareContacts(
    {
      clientId: invoice.clientId,
      jobId: invoice.jobId,
      contactId: estimate?.contactId,
      secondContactId: estimate?.secondContactId,
    },
    book
  );
}

export function jobsForContact(contact: Contact, jobs: Job[]) {
  return jobs.filter((job) => {
    if (job.deletedAt) return false;
    if (job.primaryContactId === contact.id) return true;
    if ((job.relatedContactIds ?? []).includes(contact.id)) return true;
    if ((job.subcontractorIds ?? []).includes(contact.id)) return true;
    if (contact.clientId && job.clientId === contact.clientId) return true;
    return false;
  });
}

/** People named on a job: primary, related contacts, and any extra ids.
 *  With no job, only the extra ids are returned. */
export function contactsOnJob(
  job: Pick<Job, "primaryContactId" | "relatedContactIds"> | undefined,
  contacts: Contact[],
  extraIds: Array<string | null | undefined> = [],
) {
  const ids: string[] = [];
  const seen = new Set<string>();
  function push(id: string | null | undefined) {
    const trimmed = id?.trim() ?? "";
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    ids.push(trimmed);
  }
  push(job?.primaryContactId);
  for (const id of job?.relatedContactIds ?? []) push(id);
  for (const id of extraIds) push(id);
  return ids
    .map((id) => contacts.find((contact) => contact.id === id))
    .filter((contact): contact is Contact => Boolean(contact));
}

export function homeownersOnJob(
  job: Pick<Job, "primaryContactId" | "relatedContactIds" | "subcontractorIds"> | undefined,
  contacts: Contact[],
  extraIds: Array<string | null | undefined> = [],
) {
  return contactsOnJob(job, contacts, extraIds).filter((contact) => isJobHomeowner(contact, job));
}

/**
 * Second signer when a job has two homeowners (primary + a related co-owner).
 * Matches the Homeowners card: anyone `homeownersOnJob` returns, not only contacts
 * whose title literally contains "homeowner". Blank titles and company-linked
 * co-owners (MFS-6) still get their own signing link.
 */
export function coOwnerContact(
  job: Pick<Job, "primaryContactId" | "relatedContactIds" | "subcontractorIds"> | undefined,
  contacts: Contact[],
  primaryId?: string | null,
) {
  if (!job) return null;
  const primary = (primaryId || job.primaryContactId || "").trim();
  return homeownersOnJob(job, contacts).find((contact) => contact.id !== primary) ?? null;
}

/** Keep a co-owner on the job in the signer set before that id is saved on the proposal. */
export function withCoOwnerSigner<
  T extends Pick<Estimate, "status" | "contactId" | "secondContactId">,
>(
  estimate: T,
  job: Parameters<typeof coOwnerContact>[0],
  contacts: Contact[],
): T {
  if (estimate.secondContactId) return estimate;
  if (estimate.status === "accepted" || estimate.status === "declined") return estimate;
  const secondContactId = coOwnerContact(job, contacts, estimate.contactId)?.id ?? null;
  if (!secondContactId) return estimate;
  return { ...estimate, secondContactId };
}

/** Primary + co-owner from the job — estimates should not invent people outside that set. */
export function jobHomeownersForEstimate(
  job: Pick<Job, "primaryContactId" | "relatedContactIds" | "subcontractorIds"> | undefined,
  contacts: Contact[],
) {
  if (!job) {
    return { contactId: null as string | null, secondContactId: null as string | null };
  }
  const contactId = (job.primaryContactId || "").trim() || null;
  const secondContactId = coOwnerContact(job, contacts, contactId)?.id ?? null;
  return { contactId, secondContactId };
}

/** Estimates come from jobs. A second signer is only offered when the job has exactly one homeowner. */
export function canAddSecondHomeowner(
  job: Pick<Job, "primaryContactId" | "relatedContactIds" | "subcontractorIds"> | undefined,
  contacts: Contact[],
) {
  if (!job) return false;
  const primary = (job.primaryContactId || "").trim();
  if (!primary) return false;
  return homeownersOnJob(job, contacts).length === 1;
}

export function relatedContactIdsWithHomeowner(relatedContactIds: string[], contactId: string) {
  const id = contactId.trim();
  if (!id || relatedContactIds.includes(id)) return relatedContactIds;
  return [...relatedContactIds, id];
}

export function secondHomeownerDraft(input: {
  name: string;
  email?: string;
  phone?: string;
  clientId?: string | null;
  ownerStaffId: string;
}): Omit<Contact, "id"> {
  return {
    clientId: input.clientId ?? null,
    name: input.name.trim(),
    title: "Homeowner",
    email: (input.email ?? "").trim(),
    phone: (input.phone ?? "").trim(),
    ownerStaffId: input.ownerStaffId,
    isReferralPartner: false,
    listingWatchUrl: "",
    listingWatchEnabled: false,
  };
}

export function applyCoOwnerToEstimate<
  T extends { contactId: string | null; secondContactId: string | null; jobId: string | null },
>(estimate: T, jobs: Job[], contacts: Contact[]): T {
  const job = estimate.jobId ? jobs.find((item) => item.id === estimate.jobId) : undefined;
  if (!job) return estimate;
  const fromJob = jobHomeownersForEstimate(job, contacts);
  return {
    ...estimate,
    contactId: fromJob.contactId || estimate.contactId,
    secondContactId: fromJob.secondContactId,
  };
}

export function opportunitiesForContact(contact: Contact, opportunities: Opportunity[]) {
  return opportunities.filter((opportunity) => {
    if (opportunity.primaryContactId === contact.id) return true;
    if (contact.clientId && opportunity.clientId === contact.clientId) return true;
    return false;
  });
}

export function companyOrHomeowner(client: Client | undefined, contact: Contact | undefined) {
  if (client) return client.name;
  if (contact) return contact.name;
  return "Homeowner";
}
