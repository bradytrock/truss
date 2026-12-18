import { amountForEstimate, acceptedAmountForJob } from "@/lib/estimate-totals";
import {
  formatCurrencyFull,
  formatDate,
  formatDateShort,
  formatPhone,
  formatRelative,
  localYmd,
} from "@/lib/format";
import { isDeletedJob, jobRecordHref, mapsUrl } from "@/lib/job-record";
import { formatJobSite } from "@/lib/leads";
import { derivedInvoiceStatus, invoiceBalance, invoiceTotal } from "@/lib/money";
import type { JobInsurance } from "@/lib/insurance";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS, type Permit, type PermitStatus } from "@/lib/permits";
import { phoneQueryMatches, phoneSearchText, toE164 } from "@/lib/phone";
import {
  ACTIVITY_LABELS,
  EVENT_KIND_LABELS,
  JOB_MARKET_LABELS,
  PHOTO_CATEGORY_LABELS,
  type Activity,
  type Client,
  type Contact,
  type Estimate,
  type EstimateLine,
  type Invoice,
  type InvoiceLine,
  type Job,
  type JobPhoto,
  type Opportunity,
  type Payment,
  type ScheduleEvent,
} from "@/lib/types";
import { workColumnFor, type WorkColumn } from "@/lib/work-board";

export const APP_CREATE_EVENT = "truss-open-create";

export type AppCreateAction = "opportunity" | "client";

export function requestAppCreate(action: AppCreateAction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(APP_CREATE_EVENT, { detail: { action } }));
}

export type SearchFilter = "all" | "jobs" | "contacts" | "money" | "permits" | "photos";

export type SearchGroupId = "jobs" | "contacts" | "money" | "permits" | "photos";

export type SearchBadgeTone = "green" | "blue" | "amber" | "red" | "gray";

export type SearchBadge = { label: string; tone: SearchBadgeTone };

export type SearchPipelineState = "done" | "current" | "upcoming";

export type SearchPipelineStep = { label: string; state: SearchPipelineState };

export type SearchDetailRow = { label: string; value: string };

export type SearchAction = {
  id: string;
  label: string;
  href: string;
  /** Phone, maps, and other links that leave the app. */
  external?: boolean;
};

export type SearchHitKind = "job" | "contact" | "estimate" | "invoice" | "permit" | "photo";

export type SearchHit = {
  id: string;
  kind: SearchHitKind;
  group: SearchGroupId;
  title: string;
  subtitle: string;
  amount: string;
  badge: SearchBadge | null;
  href: string;
  imageUrl: string;
  detail: {
    title: string;
    subtitle: string;
    badge: SearchBadge | null;
    pipeline: SearchPipelineStep[] | null;
    rows: SearchDetailRow[];
    note: string;
    actions: SearchAction[];
  };
};

export type SearchGroup = {
  id: SearchGroupId;
  label: string;
  total: number;
  hits: SearchHit[];
};

export type SearchQueryResult = {
  groups: SearchGroup[];
  counts: Record<SearchGroupId, number>;
  total: number;
};

export type AppSearchInput = {
  jobs: Job[];
  opportunities: Opportunity[];
  contacts: Contact[];
  clients: Client[];
  estimates: Estimate[];
  estimateLines: EstimateLine[];
  invoices: Invoice[];
  invoiceLines: InvoiceLine[];
  payments: Payment[];
  activities: Activity[];
  events: ScheduleEvent[];
  photos: JobPhoto[];
  permits: Permit[];
  insurance: JobInsurance[];
  includeEstimates: boolean;
  includeInvoices: boolean;
  includeInsurance: boolean;
  now?: Date;
};

type Entry = {
  hit: SearchHit;
  text: string;
  phones: string[];
  code: string;
  weight: number;
};

export type SearchIndex = {
  entries: Entry[];
  byId: Map<string, SearchHit>;
};

const GROUP_LABELS: Record<SearchGroupId, string> = {
  jobs: "Jobs",
  contacts: "Contacts",
  money: "Estimates & invoices",
  permits: "Permits",
  photos: "Photos",
};

const GROUP_ORDER: SearchGroupId[] = ["jobs", "contacts", "money", "permits", "photos"];

const GROUP_CAP: Record<SearchGroupId, number> = {
  jobs: 8,
  contacts: 6,
  money: 6,
  permits: 5,
  photos: 6,
};

const FOCUSED_CAP = 24;

const OPEN_CLAIM = new Set(["intake", "inspected", "estimate_sent", "supplementing", "approved", "depreciation"]);

const COLUMN_BADGE: Record<WorkColumn, SearchBadge> = {
  lead: { label: "LEAD", tone: "gray" },
  inspection: { label: "INSPECTION", tone: "amber" },
  proposal_sent: { label: "PROPOSAL", tone: "blue" },
  supplementing: { label: "SUPPLEMENT", tone: "amber" },
  in_progress: { label: "IN PROGRESS", tone: "blue" },
  punch: { label: "PUNCH", tone: "amber" },
  complete: { label: "COMPLETE", tone: "green" },
  on_hold: { label: "ON HOLD", tone: "gray" },
  unqualified: { label: "UNQUALIFIED", tone: "gray" },
  lost: { label: "LOST", tone: "red" },
  deleted: { label: "DELETED", tone: "gray" },
};

export function buildSearchIndex(input: AppSearchInput): SearchIndex {
  const now = input.now ?? new Date();
  const contactsById = new Map(input.contacts.map((contact) => [contact.id, contact]));
  const clientsById = new Map(input.clients.map((client) => [client.id, client]));
  const jobsById = new Map(input.jobs.filter((job) => !isDeletedJob(job)).map((job) => [job.id, job]));
  const opportunitiesById = new Map(input.opportunities.map((opportunity) => [opportunity.id, opportunity]));
  const claimsByJob = new Map<string, JobInsurance[]>();
  if (input.includeInsurance) {
    for (const claim of input.insurance) {
      const list = claimsByJob.get(claim.jobId) ?? [];
      list.push(claim);
      claimsByJob.set(claim.jobId, list);
    }
  }

  const estimates = input.includeEstimates ? input.estimates.filter((estimate) => !estimate.archivedAt) : [];
  const invoices = input.includeInvoices ? input.invoices : [];
  const payments = input.includeInvoices ? input.payments : [];

  const estimatesByJob = groupBy(estimates, (estimate) => estimate.jobId);
  const estimatesByOpportunity = groupBy(estimates, (estimate) => estimate.opportunityId);
  const invoicesByJob = groupBy(invoices, (invoice) => invoice.jobId);
  const eventsByJob = groupBy(input.events, (event) => event.jobId);
  const activitiesByEntity = new Map<string, Activity[]>();
  for (const activity of input.activities) {
    const key = `${activity.entityType}:${activity.entityId}`;
    const list = activitiesByEntity.get(key) ?? [];
    list.push(activity);
    activitiesByEntity.set(key, list);
  }

  const entries: Entry[] = [];

  for (const job of jobsById.values()) {
    const opportunity = job.opportunityId ? opportunitiesById.get(job.opportunityId) : undefined;
    const contact = job.primaryContactId ? contactsById.get(job.primaryContactId) : undefined;
    const claims = claimsByJob.get(job.id) ?? [];
    const jobEstimates = relatedEstimates(job, estimatesByJob, estimatesByOpportunity);
    const jobInvoices = invoicesByJob.get(job.id) ?? [];
    const jobEvents = eventsByJob.get(job.id) ?? [];
    const jobActivities = [
      ...(activitiesByEntity.get(`job:${job.id}`) ?? []),
      ...(job.opportunityId ? activitiesByEntity.get(`opportunity:${job.opportunityId}`) ?? [] : []),
    ];
    entries.push(jobEntry({
      job,
      opportunity,
      contact,
      claims,
      estimates: jobEstimates,
      lines: input.estimateLines,
      invoices: jobInvoices,
      invoiceLines: input.invoiceLines,
      payments,
      events: jobEvents,
      activities: jobActivities,
      now,
      showInsurance: input.includeInsurance,
    }));
  }

  const coveredOpportunities = new Set(
    [...jobsById.values()].map((job) => job.opportunityId).filter((id): id is string => Boolean(id)),
  );
  for (const opportunity of input.opportunities) {
    if (coveredOpportunities.has(opportunity.id)) continue;
    if (opportunity.stage === "lost" || opportunity.stage === "unqualified") continue;
    const contact = contactsById.get(opportunity.primaryContactId);
    entries.push(opportunityEntry(opportunity, contact));
  }

  for (const contact of input.contacts) {
    const jobs = [...jobsById.values()].filter(
      (job) => job.primaryContactId === contact.id || job.relatedContactIds?.includes(contact.id),
    );
    const client = contact.clientId ? clientsById.get(contact.clientId) : undefined;
    const adjusterClaims = input.includeInsurance
      ? input.insurance.filter((claim) => sameName(claim.adjusterName, contact.name))
      : [];
    entries.push(contactEntry(contact, jobs, client, adjusterClaims));
  }

  for (const estimate of estimates) {
    const job = estimate.jobId ? jobsById.get(estimate.jobId) : undefined;
    const contact = estimate.contactId ? contactsById.get(estimate.contactId) : undefined;
    entries.push(estimateEntry(estimate, input.estimateLines, job, contact));
  }

  for (const invoice of invoices) {
    const job = invoice.jobId ? jobsById.get(invoice.jobId) : undefined;
    entries.push(invoiceEntry(invoice, input.invoiceLines, payments, job));
  }

  for (const permit of input.permits) {
    const job = jobsById.get(permit.jobId);
    entries.push(permitEntry(permit, job));
  }

  for (const photo of input.photos) {
    if (photo.deletedAt) continue;
    const job = jobsById.get(photo.jobId);
    entries.push(photoEntry(photo, job));
  }

  const byId = new Map(entries.map((entry) => [entry.hit.id, entry.hit]));
  return { entries, byId };
}

export function runSearch(index: SearchIndex, query: string, filter: SearchFilter): SearchQueryResult {
  const counts = emptyCounts();
  const needle = query.trim();
  if (!needle) {
    return { groups: [], counts, total: 0 };
  }

  const matched = new Map<SearchGroupId, Array<{ hit: SearchHit; score: number }>>();
  for (const entry of index.entries) {
    const score = scoreEntry(entry, needle);
    if (score == null) continue;
    counts[entry.hit.group] += 1;
    if (filter !== "all" && filter !== entry.hit.group) continue;
    const list = matched.get(entry.hit.group) ?? [];
    list.push({ hit: entry.hit, score });
    matched.set(entry.hit.group, list);
  }

  const groups: SearchGroup[] = [];
  for (const id of GROUP_ORDER) {
    const list = matched.get(id);
    if (!list?.length) continue;
    list.sort((a, b) => b.score - a.score || a.hit.title.localeCompare(b.hit.title));
    const cap = filter === "all" ? GROUP_CAP[id] : FOCUSED_CAP;
    groups.push({
      id,
      label: GROUP_LABELS[id],
      total: list.length,
      hits: list.slice(0, cap).map((item) => item.hit),
    });
  }

  const total = filter === "all" ? GROUP_ORDER.reduce((sum, id) => sum + counts[id], 0) : counts[filter];
  return { groups, counts, total };
}

export function hitsForIds(index: SearchIndex, ids: string[]) {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const hit = index.byId.get(id);
    if (!hit) continue;
    seen.add(id);
    hits.push(hit);
  }
  return hits;
}

export function recentJobIds(input: Pick<AppSearchInput, "jobs" | "activities">, limit = 4) {
  const stamps = new Map<string, string>();
  for (const activity of input.activities) {
    if (activity.entityType !== "job") continue;
    const prev = stamps.get(activity.entityId) ?? "";
    if (activity.createdAt > prev) stamps.set(activity.entityId, activity.createdAt);
  }
  return input.jobs
    .filter((job) => !isDeletedJob(job))
    .map((job) => ({ id: `job:${job.id}`, stamp: stamps.get(job.id) ?? "" }))
    .sort((a, b) => b.stamp.localeCompare(a.stamp) || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((item) => item.id);
}

export function searchHomeStats(input: {
  events: Array<Pick<ScheduleEvent, "startsAt">>;
  permits: Array<Pick<Permit, "status">>;
  now?: Date;
}) {
  const today = localYmd(input.now ?? new Date());
  const appointments = input.events.filter((event) => dayKey(event.startsAt) === today).length;
  const awaiting = input.permits.filter((permit) =>
    permit.status === "requested" || permit.status === "submitted" || permit.status === "inspection_scheduled",
  ).length;
  return {
    calendar:
      appointments === 0
        ? "Nothing on the calendar today"
        : appointments === 1
          ? "1 appointment today"
          : `${appointments} appointments today`,
    map: "Jobs near me",
    permits:
      awaiting === 0
        ? "Permit queue"
        : awaiting === 1
          ? "1 awaiting inspection"
          : `${awaiting} awaiting inspection`,
  };
}

function jobEntry(input: {
  job: Job;
  opportunity: Opportunity | undefined;
  contact: Contact | undefined;
  claims: JobInsurance[];
  estimates: Estimate[];
  lines: EstimateLine[];
  invoices: Invoice[];
  invoiceLines: InvoiceLine[];
  payments: Payment[];
  events: ScheduleEvent[];
  activities: Activity[];
  now: Date;
  showInsurance: boolean;
}): Entry {
  const { job, opportunity, contact, claims } = input;
  const column = workColumnFor(job, opportunity);
  const accepted = input.estimates.some((estimate) => estimate.status === "accepted");
  const openEstimate = input.estimates.some((estimate) => estimate.status === "draft" || estimate.status === "sent" || estimate.status === "viewed");
  const overdue = input.invoices.some(
    (invoice) => derivedInvoiceStatus(invoice, input.invoiceLines, input.payments) === "overdue",
  );
  const badge = jobBadge({ column, accepted, openEstimate, overdue, inspection: inspecting(input.events, job.id, input.now) });
  const signedAmount = accepted ? acceptedAmountForJob(job, input.estimates, input.lines, job.market) : 0;
  const openAmount = !accepted
    ? input.estimates.reduce((max, estimate) => Math.max(max, safeEstimateTotal(estimate, input.lines, job.market)), 0)
    : 0;
  const amountValue = signedAmount || job.contractValue || openAmount || opportunity?.value || 0;
  const address = formatJobSite(job) || job.location || formatJobSite(opportunity ?? {}) || opportunity?.location || "";
  const market = JOB_MARKET_LABELS[job.market] ?? "";
  const subtitle = [address, market].filter(Boolean).join(" · ");
  const paid = paidOnJob(job.id, input.invoices, input.payments);
  const pipeline = pipelineFor({ signed: accepted || column === "complete", paid: amountValue > 0 && paid >= amountValue * 0.98 });
  const upcoming = nextEvent(input.events, input.now);
  const activity = latestActivity(input.activities);
  const latestPayment = latestJobPayment(job.id, input.invoices, input.payments);
  const crew = unique([job.superintendent, job.projectManager, ...(job.assigned ?? [])]);
  const claim = claims[0];
  const phone = contact?.phone ?? "";
  const actions: SearchAction[] = [{ id: "open", label: "Open job", href: jobRecordHref(job.id) }];
  const tel = telHref(phone);
  if (tel) actions.push({ id: "call", label: "Call", href: tel, external: true });
  if (address) actions.push({ id: "directions", label: "Directions", href: mapsUrl(address), external: true });
  const note = latestPayment ? `Deposit paid · ${formatRelative(latestPayment.paidAt)}` : "";
  const rows: SearchDetailRow[] = [
    { label: "Contract", value: amountValue > 0 ? formatCurrencyFull(amountValue) : "—" },
  ];
  if (input.showInsurance) {
    rows.push({
      label: "Insurance",
      value: claim ? [claim.carrier, claim.claimNumber ? `Claim ${claim.claimNumber}` : ""].filter(Boolean).join(" · ") || "—" : "—",
    });
  }
  rows.push(
    { label: "Crew", value: crew.join(", ") || "—" },
    { label: "Last activity", value: upcoming ? eventLine(upcoming) : activity ? activityLine(activity) : "—" },
  );
  const hit = makeHit({
    id: `job:${job.id}`,
    kind: "job",
    group: "jobs",
    title: job.name || job.code || "Job",
    subtitle,
    amount: amountValue > 0 ? formatCurrencyFull(amountValue) : "",
    badge,
    href: jobRecordHref(job.id),
    pipeline,
    rows,
    note,
    actions,
  });
  return {
    hit,
    code: job.code,
    phones: [phone, ...claims.map((item) => item.adjusterPhone)],
    weight: column === "in_progress" || column === "punch" ? 8 : column === "lost" || column === "complete" ? -6 : 0,
    text: blob(
      job.name,
      job.code,
      opportunity?.name,
      opportunity?.code,
      opportunity?.location,
      job.location,
      job.street,
      job.city,
      job.state,
      job.postalCode,
      job.description,
      ...(job.tags ?? []),
      contact?.name,
      contact?.email,
      phoneSearchText(phone),
      ...claims.flatMap((item) => [item.carrier, item.claimNumber, item.policyNumber, item.adjusterName, phoneSearchText(item.adjusterPhone)]),
      ...input.estimates.flatMap((estimate) => [estimate.number, estimate.name]),
      ...input.invoices.flatMap((invoice) => [invoice.number, invoice.name]),
    ),
  };
}

function opportunityEntry(opportunity: Opportunity, contact: Contact | undefined): Entry {
  const address = formatJobSite(opportunity) || opportunity.location;
  const badge = opportunityBadge(opportunity.stage);
  const href = `/opportunities/${opportunity.id}`;
  const actions: SearchAction[] = [{ id: "open", label: "Open lead", href }];
  const tel = telHref(contact?.phone ?? "");
  if (tel) actions.push({ id: "call", label: "Call", href: tel, external: true });
  if (address) actions.push({ id: "directions", label: "Directions", href: mapsUrl(address), external: true });
  const hit = makeHit({
    id: `opportunity:${opportunity.id}`,
    kind: "job",
    group: "jobs",
    title: opportunity.name || opportunity.code || "Lead",
    subtitle: [address, "Lead"].filter(Boolean).join(" · "),
    amount: opportunity.value > 0 ? formatCurrencyFull(opportunity.value) : "",
    badge,
    href,
    pipeline: pipelineFor({ signed: false, paid: false }),
    rows: [
      { label: "Value", value: opportunity.value > 0 ? formatCurrencyFull(opportunity.value) : "—" },
      { label: "Stage", value: badge.label.charAt(0) + badge.label.slice(1).toLowerCase() },
      { label: "Contact", value: contact?.name || "—" },
    ],
    note: "",
    actions,
  });
  return {
    hit,
    code: opportunity.code,
    phones: [contact?.phone ?? ""],
    weight: -2,
    text: blob(
      opportunity.name,
      opportunity.code,
      opportunity.location,
      opportunity.street,
      opportunity.city,
      opportunity.state,
      opportunity.postalCode,
      opportunity.notes,
      contact?.name,
      contact?.email,
      phoneSearchText(contact?.phone),
    ),
  };
}

function contactEntry(contact: Contact, jobs: Job[], client: Client | undefined, claims: JobInsurance[]): Entry {
  const primary = jobs.find((job) => job.primaryContactId === contact.id) ?? jobs[0];
  const place = primary ? primary.street || primary.city || formatJobSite(primary) : "";
  const adjuster = claims[0];
  const openClaims = claims.filter((claim) => OPEN_CLAIM.has(claim.status)).length;
  const role = adjuster
    ? "Adjuster"
    : contact.title.trim() || (primary ? (primary.market === "commercial" ? "Contact" : "Homeowner") : client?.name || "Contact");
  const phone = shownPhone(contact.phone);
  const subtitle = adjuster
    ? ["Adjuster", adjuster.carrier, openClaims ? `${openClaims} open claim${openClaims === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")
    : [role, place, phone].filter(Boolean).join(" · ");
  const href = `/contacts?contact=${contact.id}`;
  const badge: SearchBadge = { label: adjuster ? "ADJUSTER" : "CONTACT", tone: "gray" };
  const actions: SearchAction[] = [{ id: "open", label: "Open contact", href }];
  const tel = telHref(contact.phone);
  if (tel) actions.push({ id: "call", label: "Call", href: tel, external: true });
  if (contact.email.trim()) actions.push({ id: "email", label: "Email", href: `mailto:${contact.email.trim()}`, external: true });
  const hit = makeHit({
    id: `contact:${contact.id}`,
    kind: "contact",
    group: "contacts",
    title: contact.name || "Contact",
    subtitle,
    amount: "",
    badge,
    href,
    pipeline: null,
    rows: [
      { label: "Phone", value: phone || "—" },
      { label: "Email", value: contact.email.trim() || "—" },
      { label: "Role", value: role },
      { label: "Jobs", value: jobs.length ? String(jobs.length) : "—" },
    ],
    note: "",
    actions,
  });
  return {
    hit,
    code: "",
    phones: [contact.phone],
    weight: 0,
    text: blob(
      contact.name,
      contact.title,
      contact.email,
      phoneSearchText(contact.phone),
      client?.name,
      ...jobs.flatMap((job) => [job.name, job.code, job.street, job.city]),
      ...claims.flatMap((claim) => [claim.carrier, claim.claimNumber, "adjuster"]),
    ),
  };
}

function estimateEntry(estimate: Estimate, lines: EstimateLine[], job: Job | undefined, contact: Contact | undefined): Entry {
  const total = safeEstimateTotal(estimate, lines, job?.market);
  const address = formatJobSite(estimate) || (job ? formatJobSite(job) || job.location : "");
  const badge = estimateBadge(estimate.status);
  const href = `/estimates/${estimate.id}`;
  const actions: SearchAction[] = [{ id: "open", label: "Open estimate", href }];
  if (job) actions.push({ id: "job", label: "Open job", href: jobRecordHref(job.id) });
  const hit = makeHit({
    id: `estimate:${estimate.id}`,
    kind: "estimate",
    group: "money",
    title: [estimate.number, estimate.name].filter(Boolean).join(" · ") || "Estimate",
    subtitle: [job?.name, address].filter(Boolean).join(" · "),
    amount: total > 0 ? formatCurrencyFull(total) : "",
    badge,
    href,
    pipeline: null,
    rows: [
      { label: "Total", value: total > 0 ? formatCurrencyFull(total) : "—" },
      { label: "Status", value: badge.label.charAt(0) + badge.label.slice(1).toLowerCase() },
      { label: "Job", value: job?.name || "—" },
      { label: "Address", value: address || "—" },
    ],
    note: "",
    actions,
  });
  return {
    hit,
    code: estimate.number,
    phones: [contact?.phone ?? ""],
    weight: estimate.status === "accepted" ? 4 : 0,
    text: blob(estimate.number, estimate.name, estimate.notes, address, job?.name, job?.code, contact?.name),
  };
}

function invoiceEntry(invoice: Invoice, lines: InvoiceLine[], payments: Payment[], job: Job | undefined): Entry {
  const status = derivedInvoiceStatus(invoice, lines, payments);
  const total = invoiceTotal(invoice.id, lines);
  const balance = invoiceBalance(invoice.id, lines, payments);
  const badge = invoiceBadge(status);
  const href = `/invoices/${invoice.id}`;
  const actions: SearchAction[] = [{ id: "open", label: "Open invoice", href }];
  if (job) actions.push({ id: "job", label: "Open job", href: jobRecordHref(job.id) });
  const due = invoice.dueAt ? formatDate(invoice.dueAt) : "";
  const hit = makeHit({
    id: `invoice:${invoice.id}`,
    kind: "invoice",
    group: "money",
    title: [invoice.number, invoice.name].filter(Boolean).join(" · ") || "Invoice",
    subtitle: [job?.name, due ? `Due ${due}` : ""].filter(Boolean).join(" · "),
    amount: total > 0 ? formatCurrencyFull(total) : "",
    badge,
    href,
    pipeline: null,
    rows: [
      { label: "Total", value: total > 0 ? formatCurrencyFull(total) : "—" },
      { label: "Balance", value: formatCurrencyFull(balance) },
      { label: "Status", value: badge.label.charAt(0) + badge.label.slice(1).toLowerCase() },
      { label: "Due", value: due || "—" },
      { label: "Job", value: job?.name || "—" },
    ],
    note: status === "overdue" && due ? `Past due ${due}` : "",
    actions,
  });
  return {
    hit,
    code: invoice.number,
    phones: [],
    weight: status === "overdue" ? 6 : 0,
    text: blob(invoice.number, invoice.name, invoice.notes, job?.name, job?.code, job?.street, job?.city),
  };
}

function permitEntry(permit: Permit, job: Job | undefined): Entry {
  const badge = permitBadge(permit.status);
  const address = job ? formatJobSite(job) || job.location : "";
  const number = permit.permitNumber || permit.number;
  const href = `/permits?permit=${permit.id}`;
  const actions: SearchAction[] = [{ id: "open", label: "Open permit", href }];
  if (job) actions.push({ id: "job", label: "Open job", href: jobRecordHref(job.id) });
  const typeLabel = PERMIT_TYPE_LABELS[permit.type] ?? permit.type;
  const hit = makeHit({
    id: `permit:${permit.id}`,
    kind: "permit",
    group: "permits",
    title: number ? `Permit ${number}` : "Permit",
    subtitle: [address, permit.jurisdiction].filter(Boolean).join(" · "),
    amount: "",
    badge,
    href,
    pipeline: null,
    rows: [
      { label: "Status", value: PERMIT_STATUS_LABELS[permit.status] ?? badge.label },
      { label: "Type", value: typeLabel || "—" },
      { label: "Jurisdiction", value: permit.jurisdiction || "—" },
      { label: "Number", value: number || "—" },
      { label: "Job", value: job?.name || "—" },
      { label: "Expires", value: permit.expiresOn ? formatDate(permit.expiresOn) : "—" },
    ],
    note: "",
    actions,
  });
  return {
    hit,
    code: number,
    phones: [],
    weight: 0,
    text: blob(permit.number, permit.permitNumber, permit.jurisdiction, permit.notes, typeLabel, job?.name, job?.code, address),
  };
}

function photoEntry(photo: JobPhoto, job: Job | undefined): Entry {
  const category = PHOTO_CATEGORY_LABELS[photo.category] ?? photo.category;
  const href = job ? jobRecordHref(job.id, { tab: "photos" }) : "/photos";
  const title = photo.caption.trim() || category || "Photo";
  const hit = makeHit({
    id: `photo:${photo.id}`,
    kind: "photo",
    group: "photos",
    title,
    subtitle: [job?.name, category].filter(Boolean).join(" · "),
    amount: "",
    badge: { label: category.toUpperCase(), tone: "gray" },
    href,
    imageUrl: photo.imageUrl,
    pipeline: null,
    rows: [
      { label: "Job", value: job?.name || "—" },
      { label: "Category", value: category || "—" },
      { label: "Taken", value: photo.takenAt ? formatDateShort(photo.takenAt) : "—" },
      { label: "Notes", value: photo.notes?.trim() || "—" },
    ],
    note: "",
    actions: [{ id: "open", label: "Open photos", href }],
  });
  return {
    hit,
    code: "",
    phones: [],
    weight: 0,
    text: blob(photo.caption, photo.notes, category, job?.name, job?.code, job?.street, job?.city),
  };
}

function jobBadge(input: {
  column: WorkColumn;
  accepted: boolean;
  openEstimate: boolean;
  overdue: boolean;
  inspection: boolean;
}): SearchBadge {
  if (input.overdue) return { label: "OVERDUE", tone: "red" };
  if (input.accepted) return { label: "SIGNED", tone: "green" };
  if (
    input.inspection &&
    (input.column === "lead" ||
      input.column === "inspection" ||
      input.column === "proposal_sent" ||
      input.column === "supplementing")
  ) {
    return { label: "INSPECTION", tone: "amber" };
  }
  if (input.openEstimate) return { label: "UNSIGNED", tone: "gray" };
  return COLUMN_BADGE[input.column];
}

function opportunityBadge(stage: Opportunity["stage"]): SearchBadge {
  if (stage === "awarded") return { label: "SIGNED", tone: "green" };
  if (stage === "bid_submitted" || stage === "interview") return { label: "PROPOSAL", tone: "blue" };
  if (stage === "inspection") return { label: "INSPECTION", tone: "amber" };
  if (stage === "estimating" || stage === "supplementing") return { label: "SUPPLEMENT", tone: "amber" };
  if (stage === "lost") return { label: "LOST", tone: "red" };
  if (stage === "unqualified") return { label: "UNQUALIFIED", tone: "gray" };
  return { label: "LEAD", tone: "gray" };
}

function estimateBadge(status: Estimate["status"]): SearchBadge {
  if (status === "accepted") return { label: "SIGNED", tone: "green" };
  if (status === "declined") return { label: "DECLINED", tone: "red" };
  if (status === "sent" || status === "viewed") return { label: "SENT", tone: "blue" };
  return { label: "UNSIGNED", tone: "gray" };
}

function invoiceBadge(status: Invoice["status"] | "overdue"): SearchBadge {
  if (status === "overdue") return { label: "OVERDUE", tone: "red" };
  if (status === "paid") return { label: "PAID", tone: "green" };
  if (status === "partial") return { label: "PARTIAL", tone: "amber" };
  if (status === "sent") return { label: "SENT", tone: "blue" };
  if (status === "void") return { label: "VOID", tone: "gray" };
  return { label: "DRAFT", tone: "gray" };
}

function permitBadge(status: PermitStatus): SearchBadge {
  if (status === "issued" || status === "inspection_passed" || status === "closed") return { label: "APPROVED", tone: "green" };
  if (status === "inspection_scheduled") return { label: "INSPECTION", tone: "amber" };
  if (status === "inspection_failed" || status === "denied" || status === "expired") return { label: "DENIED", tone: "red" };
  return { label: "OPEN", tone: "gray" };
}

function pipelineFor(input: { signed: boolean; paid: boolean }): SearchPipelineStep[] {
  return [
    { label: "Lead", state: "done" },
    { label: "Signed", state: input.paid || input.signed ? "done" : "current" },
    { label: "Paid", state: input.paid ? "done" : input.signed ? "current" : "upcoming" },
  ];
}

function makeHit(input: {
  id: string;
  kind: SearchHitKind;
  group: SearchGroupId;
  title: string;
  subtitle: string;
  amount: string;
  badge: SearchBadge | null;
  href: string;
  imageUrl?: string;
  pipeline: SearchPipelineStep[] | null;
  rows: SearchDetailRow[];
  note: string;
  actions: SearchAction[];
}): SearchHit {
  return {
    id: input.id,
    kind: input.kind,
    group: input.group,
    title: input.title,
    subtitle: input.subtitle,
    amount: input.amount,
    badge: input.badge,
    href: input.href,
    imageUrl: input.imageUrl ?? "",
    detail: {
      title: input.title,
      subtitle: input.subtitle,
      badge: input.badge,
      pipeline: input.pipeline,
      rows: input.rows,
      note: input.note,
      actions: input.actions,
    },
  };
}

function scoreEntry(entry: Entry, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const tokens = q.split(/\s+/).filter(Boolean);
  const tokenHit = tokens.every((token) => entry.text.includes(token) || phoneToken(entry.phones, token));
  const phoneHit = entry.phones.some((phone) => phoneQueryMatches(phone, q));
  if (!tokenHit && !phoneHit) return null;
  let score = 10 + entry.weight;
  const title = entry.hit.title.toLowerCase();
  if (title === q) score += 120;
  else if (title.startsWith(q)) score += 80;
  else if (title.includes(q)) score += 36;
  const code = entry.code.trim().toLowerCase();
  if (code && (code === q || code.includes(q))) score += 70;
  for (const token of tokens) {
    if (title.includes(token)) score += 12;
  }
  return score;
}

function phoneToken(phones: string[], token: string) {
  return /\d/.test(token) && phones.some((phone) => phoneQueryMatches(phone, token));
}

function relatedEstimates(
  job: Job,
  byJob: Map<string, Estimate[]>,
  byOpportunity: Map<string, Estimate[]>,
) {
  const direct = byJob.get(job.id) ?? [];
  if (!job.opportunityId) return direct;
  const linked = byOpportunity.get(job.opportunityId) ?? [];
  const seen = new Set(direct.map((estimate) => estimate.id));
  return direct.concat(linked.filter((estimate) => !seen.has(estimate.id)));
}

function safeEstimateTotal(estimate: Estimate, lines: EstimateLine[], market: Job["market"] | undefined) {
  try {
    const total = amountForEstimate(estimate, lines, market);
    return Number.isFinite(total) ? total : 0;
  } catch {
    return 0;
  }
}

function paidOnJob(jobId: string, invoices: Invoice[], payments: Payment[]) {
  const invoiceIds = new Set(invoices.filter((invoice) => invoice.jobId === jobId).map((invoice) => invoice.id));
  return payments.reduce((sum, payment) => {
    if (payment.postingStatus === "pending" || payment.postingStatus === "rejected") return sum;
    if (payment.jobId === jobId || (payment.invoiceId && invoiceIds.has(payment.invoiceId))) return sum + payment.amount;
    return sum;
  }, 0);
}

function latestJobPayment(jobId: string, invoices: Invoice[], payments: Payment[]) {
  const invoiceIds = new Set(invoices.filter((invoice) => invoice.jobId === jobId).map((invoice) => invoice.id));
  return payments
    .filter((payment) => payment.postingStatus !== "pending" && payment.postingStatus !== "rejected")
    .filter((payment) => payment.jobId === jobId || (payment.invoiceId && invoiceIds.has(payment.invoiceId)))
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0];
}

function inspecting(events: ScheduleEvent[], jobId: string, now: Date) {
  const cutoff = now.getTime() - 14 * 86_400_000;
  return events.some((event) => {
    if (event.jobId !== jobId || event.kind !== "inspection") return false;
    const time = new Date(event.startsAt).getTime();
    return !Number.isNaN(time) && time >= cutoff;
  });
}

function nextEvent(events: ScheduleEvent[], now: Date) {
  const cutoff = now.toISOString();
  return events
    .filter((event) => event.startsAt >= cutoff)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
}

function latestActivity(activities: Activity[]) {
  return activities
    .filter((activity) => activity.type !== "audit" && activity.body.trim())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

function eventLine(event: ScheduleEvent) {
  const when = formatDateShort(event.startsAt);
  const title = event.title.trim() || EVENT_KIND_LABELS[event.kind] || "Visit";
  if (/scheduled/i.test(title)) return `${title} · ${when}`;
  return `${title} scheduled ${when}`;
}

function activityLine(activity: Activity) {
  const body = activity.body.trim();
  if (body.length > 0 && body.length <= 80) return body;
  const label = ACTIVITY_LABELS[activity.type] ?? "Update";
  return `${label} · ${formatRelative(activity.createdAt)}`;
}

function shownPhone(phone: string) {
  const formatted = formatPhone(phone);
  return formatted === "—" ? "" : formatted;
}

function telHref(phone: string) {
  const value = toE164(phone);
  return value ? `tel:${value}` : "";
}

function sameName(left: string, right: string) {
  const a = left.trim().toLowerCase();
  const b = right.trim().toLowerCase();
  return Boolean(a) && a === b;
}

function unique(values: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const value of values) {
    const trimmed = value?.trim() ?? "";
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    next.push(trimmed);
  }
  return next;
}

function blob(...parts: Array<string | null | undefined>) {
  return parts
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ")
    .toLowerCase();
}

function groupBy<T>(items: T[], keyOf: (item: T) => string | null | undefined) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return map;
}

function dayKey(iso: string) {
  if (!iso) return "";
  if (!iso.includes("T")) return iso.slice(0, 10);
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return localYmd(date);
}

function emptyCounts(): Record<SearchGroupId, number> {
  return { jobs: 0, contacts: 0, money: 0, permits: 0, photos: 0 };
}
