import { fillJobRecord, parseCustomFields } from "@/lib/job-record";
import { normalizeLinePhotoIds, resolveEstimateLinePhotoUrl } from "@/lib/estimate-line-photos";
import { parseEstimatePackage, parseEstimatePackageMode, parseLinePackage } from "@/lib/estimate-packages";
import { parsePageTemplate, parsePhotoReportPages } from "@/lib/photo-report";
import { parseContractTypes } from "@/lib/contract-types";
import { resolveStoredFileUrl } from "@/lib/storage/urls";
import type { CompanySettings, EstimateLinePhoto, Job, JobPhoto, PhotoReport } from "@/lib/types";
import type { ProjectManagerContact } from "@/lib/document-owner";

export function newShareToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Strip SMS/iMessage wrapping so a pasted or tapped share URL still matches. */
export function normalizeShareToken(raw: string | string[] | undefined | null) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "";
  let decoded = value;
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  return decoded
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, "")
    .replace(/[<>"'“”‘’]/g, "")
    .trim()
    .replace(/^[(\[]+/, "")
    .replace(/[.,;:!?)\]]+$/g, "")
    .trim();
}

export type ShareSender = {
  company: {
    name: string;
    phone: string;
    email: string;
    website: string;
  };
  projectManager: ProjectManagerContact | null;
};

export function parseShareSender(raw: unknown): ShareSender | null {
  if (!isRecord(raw)) return null;
  const companyRaw = isRecord(raw.company) ? raw.company : raw;
  const name = asString(companyRaw.name).trim();
  const phone = asString(companyRaw.phone).trim();
  const email = asString(companyRaw.email).trim();
  const website = asString(companyRaw.website).trim();
  const projectManager = parseProjectManager(raw.projectManager);
  if (!name && !phone && !email && !website && !projectManager) return null;
  return {
    company: {
      name: name || "Your contractor",
      phone,
      email,
      website,
    },
    projectManager,
  };
}

export function seedShareToken(kind: "e" | "i", number: string) {
  const digits = number.replace(/\D/g, "");
  return digits ? `nl-${kind}-${digits}` : newShareToken();
}

/** e = estimate, i = invoice, p = page, f = file, q = pay-at-close homeowner application. */
export {
  APPLICATION_TOKEN_LENGTH,
  displayShareLink,
  isApplicationToken,
  newApplicationToken,
  sharePath,
  shareUrl,
  type ShareKind,
} from "./share-link";

function copyTextLegacy(value: string) {
  try {
    const input = document.createElement("textarea");
    input.value = value;
    input.setAttribute("readonly", "");
    input.style.position = "fixed";
    input.style.top = "0";
    input.style.left = "0";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.focus();
    input.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(input);
    return ok;
  } catch {
    return false;
  }
}

export function copyText(value: string) {
  // Run the textarea copy inside the click. clipboard.writeText can hang on a
  // permission prompt, and awaiting it first drops the user gesture.
  const legacyOk = copyTextLegacy(value);
  if (legacyOk) return Promise.resolve(true);
  const write = navigator.clipboard?.writeText?.bind(navigator.clipboard);
  if (!write) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(false), 400);
    write(value).then(
      () => {
        window.clearTimeout(timer);
        resolve(true);
      },
      () => {
        window.clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : Number(value) || fallback;
}

function asBool(value: unknown, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function asNullable(value: unknown) {
  if (value === null || value === undefined) return null;
  const next = asString(value);
  return next ? next : null;
}

export type SharedCompany = {
  name: string;
  slug: string;
  phone: string;
  email: string;
  website: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  licenseNumber: string;
  logoUrl?: string;
  paymentVenmo?: string;
  paymentZelle?: string;
  paymentCashapp?: string;
  paymentPaypal?: string;
  paymentNote?: string;
  defaultEstimateTerms?: string | null;
  defaultInvoiceTerms?: string | null;
  contractTypes?: CompanySettings["contractTypes"];
};

export type SharedEstimatePayload = {
  customer: string;
  customerPhone?: string;
  customerEmail?: string;
  primaryCustomer?: string;
  secondCustomer?: string | null;
  secondCustomerPhone?: string;
  secondCustomerEmail?: string;
  viewerSigner?: "primary" | "second";
  company: SharedCompany;
  market?: "residential" | "commercial";
  estimate: {
    id: string;
    number: string;
    name: string;
    clientId: string | null;
    opportunityId: string | null;
    jobId: string | null;
    contactId: string | null;
    secondContactId: string | null;
    status: "draft" | "sent" | "viewed" | "accepted" | "declined";
    notes: string;
    validUntil: string | null;
    sentAt: string | null;
    acceptedAt: string | null;
    secondAcceptedAt: string | null;
    ownerSignedAt: string | null;
    ownerSignedName: string;
    ownerSignedImage?: string;
    ownerSignedStaffId?: string | null;
    ownerSignedTitle?: string;
    createdAt: string;
    taxRate: number;
    discountKind: "percent" | "amount";
    discountValue: number;
    discountDescription?: string;
    depositKind: "percent" | "amount";
    depositValue: number;
    intro: string;
    terms: string;
    street: string;
    city: string;
    state: string;
    postalCode: string;
    shareToken: string;
    secondShareToken: string;
    signatureName: string;
    signatureImage: string;
    secondSignatureName: string;
    secondSignatureImage: string;
    packageMode: "" | "gbb";
    selectedPackage: string;
    marginPercent: number;
    subtotalOverride: number | null;
    hideLinePrices: boolean;
    contractTypeId?: string | null;
    signedContractFileId?: string | null;
    signedContractFileName?: string;
  };
  lines: Array<{
    id: string;
    estimateId: string;
    catalogItemId: string | null;
    title: string;
    description: string;
    quantity: number;
    unit: string;
    unitCost: number;
    sortOrder: number;
    groupName: string;
    optional: boolean;
    selected: boolean;
    taxable: boolean;
    package: string;
    photoIds: string[];
    photos?: EstimateLinePhoto[];
  }>;
  payments?: SharedInvoicePayload["payments"];
  projectManager?: ProjectManagerContact | null;
  files: SharedEstimateFile[];
};

export type SharedEstimateFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
};

export type SharedInvoicePayload = {
  customer: string;
  company: SharedCompany;
  invoice: {
    id: string;
    number: string;
    name: string;
    clientId: string | null;
    jobId: string | null;
    estimateId: string | null;
    status: "draft" | "sent" | "partial" | "paid" | "overdue" | "void";
    issuedAt: string;
    dueAt: string | null;
    notes: string;
    terms: string;
    shareToken: string;
    qbStatus: "not_in_qb" | "entered";
  };
  lines: Array<{
    id: string;
    invoiceId: string;
    description: string;
    quantity: number;
    unit: string;
    unitCost: number;
    sortOrder: number;
  }>;
  payments: Array<{
    id: string;
    invoiceId: string | null;
    jobId: string | null;
    amount: number;
    method: string;
    paidAt: string;
    reference: string;
    receiptUrl: string;
    receiptStoragePath: string | null;
    qbStatus: "not_in_qb" | "entered";
    createdBy: string;
    postingStatus?: "pending" | "posted" | "rejected";
    estimateId?: string | null;
  }>;
  /** Homeowners on the job, primary first. Printed under Bill to. */
  homeowners?: Array<{ name: string; phone: string; email: string }>;
  projectManager?: ProjectManagerContact | null;
};

function parseSharedHomeowners(raw: unknown): SharedInvoicePayload["homeowners"] {
  if (!Array.isArray(raw)) return undefined;
  const people = raw
    .filter(isRecord)
    .map((person) => ({
      name: asString(person.name),
      phone: asString(person.phone),
      email: asString(person.email),
    }))
    .filter((person) => person.name.trim());
  return people.length ? people : undefined;
}

function parseCompany(raw: unknown): SharedCompany {
  const data = isRecord(raw) ? raw : {};
  return {
    name: asString(data.name, "Contractor"),
    slug: asString(data.slug),
    phone: asString(data.phone),
    email: asString(data.email),
    website: asString(data.website),
    street: asString(data.street),
    city: asString(data.city),
    state: asString(data.state),
    postalCode: asString(data.postalCode),
    licenseNumber: asString(data.licenseNumber),
    logoUrl: asString(data.logoUrl),
    paymentVenmo: asString(data.paymentVenmo),
    paymentZelle: asString(data.paymentZelle),
    paymentCashapp: asString(data.paymentCashapp),
    paymentPaypal: asString(data.paymentPaypal),
    paymentNote: asString(data.paymentNote),
    defaultEstimateTerms: asNullable(data.defaultEstimateTerms ?? data.default_estimate_terms),
    defaultInvoiceTerms: asNullable(data.defaultInvoiceTerms ?? data.default_invoice_terms),
    contractTypes: parseContractTypes(data.contractTypes ?? data.contract_types),
  };
}

function parseProjectManager(raw: unknown): ProjectManagerContact | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name);
  if (!name) return null;
  return {
    name,
    title: asString(raw.title, "Project Manager"),
    email: asString(raw.email),
    phone: asString(raw.phone),
  };
}

const ESTIMATE_STATUSES = new Set(["draft", "sent", "viewed", "accepted", "declined"]);
const INVOICE_STATUSES = new Set(["draft", "sent", "partial", "paid", "overdue", "void"]);

export function parseSharedEstimate(raw: unknown): SharedEstimatePayload | null {
  if (!isRecord(raw) || !isRecord(raw.estimate)) return null;
  const estimate = raw.estimate;
  const status = asString(estimate.status, "sent");
  if (!asString(estimate.id) || !asString(estimate.number)) return null;
  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  const viewerRaw = asString(raw.viewerSigner).toLowerCase();
  return {
    customer: asString(raw.customer, "Homeowner"),
    customerPhone: asString(raw.customerPhone),
    customerEmail: asString(raw.customerEmail),
    primaryCustomer: asString(raw.primaryCustomer) || undefined,
    secondCustomer: asNullable(raw.secondCustomer),
    secondCustomerPhone: asString(raw.secondCustomerPhone),
    secondCustomerEmail: asString(raw.secondCustomerEmail),
    viewerSigner: viewerRaw === "second" ? "second" : "primary",
    company: parseCompany(raw.company),
    market: asString(raw.market) === "commercial" ? "commercial" : asString(raw.market) === "residential" ? "residential" : undefined,
    estimate: {
      id: asString(estimate.id),
      number: asString(estimate.number),
      name: asString(estimate.name, "Proposal"),
      clientId: asNullable(estimate.clientId),
      opportunityId: asNullable(estimate.opportunityId),
      jobId: asNullable(estimate.jobId),
      contactId: asNullable(estimate.contactId),
      secondContactId: asNullable(estimate.secondContactId),
      status: (ESTIMATE_STATUSES.has(status) ? status : "sent") as SharedEstimatePayload["estimate"]["status"],
      notes: asString(estimate.notes),
      validUntil: asNullable(estimate.validUntil),
      sentAt: asNullable(estimate.sentAt),
      acceptedAt: asNullable(estimate.acceptedAt),
      secondAcceptedAt: asNullable(estimate.secondAcceptedAt),
      ownerSignedAt: asNullable(estimate.ownerSignedAt),
      ownerSignedName: asString(estimate.ownerSignedName),
      ownerSignedImage: asString(estimate.ownerSignedImage),
      ownerSignedStaffId: asNullable(estimate.ownerSignedStaffId),
      ownerSignedTitle: asString(estimate.ownerSignedTitle),
      createdAt: asString(estimate.createdAt),
      taxRate: asString(raw.market) === "residential" ? 0 : asNumber(estimate.taxRate),
      discountKind: estimate.discountKind === "amount" ? "amount" : "percent",
      discountValue: asNumber(estimate.discountValue),
      discountDescription: asString(estimate.discountDescription),
      depositKind: estimate.depositKind === "amount" ? "amount" : "percent",
      depositValue: asNumber(estimate.depositValue),
      intro: asString(estimate.intro),
      terms: asString(estimate.terms),
      street: asString(estimate.street),
      city: asString(estimate.city),
      state: asString(estimate.state),
      postalCode: asString(estimate.postalCode),
      shareToken: asString(estimate.shareToken),
      secondShareToken: asString(estimate.secondShareToken),
      signatureName: asString(estimate.signatureName),
      signatureImage: asString(estimate.signatureImage),
      secondSignatureName: asString(estimate.secondSignatureName),
      secondSignatureImage: asString(estimate.secondSignatureImage),
      packageMode: parseEstimatePackageMode(asString(estimate.packageMode)),
      selectedPackage: parseEstimatePackage(asString(estimate.selectedPackage)),
      marginPercent: Math.max(0, asNumber(estimate.marginPercent) || 0),
      subtotalOverride:
        estimate.subtotalOverride == null || estimate.subtotalOverride === undefined
          ? null
          : asNumber(estimate.subtotalOverride),
      hideLinePrices: asBool(estimate.hideLinePrices),
      contractTypeId: asString(estimate.contractTypeId) || asString(estimate.contract_type_id) || null,
      signedContractFileId:
        asNullable(estimate.signedContractFileId) || asNullable(estimate.signed_contract_file_id),
      signedContractFileName: asString(estimate.signedContractFileName) || asString(estimate.signed_contract_file_name),
    },
    lines: linesRaw.filter(isRecord).map((line, index) => {
      const photos = Array.isArray(line.photos)
        ? line.photos.filter(isRecord).flatMap((photo) => {
            const id = asString(photo.id);
            const storagePath =
              asString(photo.storagePath) || asString(photo.storage_path) || null;
            const imageUrl = resolveEstimateLinePhotoUrl({
              imageUrl: asString(photo.imageUrl),
              storagePath,
            });
            if (!id || !imageUrl) return [];
            return [{ id, imageUrl, caption: asString(photo.caption), storagePath }];
          })
        : [];
      const photoIds = normalizeLinePhotoIds([
        ...(Array.isArray(line.photoIds) ? line.photoIds.map((id) => asString(id)) : []),
        ...photos.map((photo) => photo.id),
      ]);
      return {
      id: asString(line.id, `line-${index}`),
      estimateId: asString(line.estimateId, asString(estimate.id)),
      catalogItemId: asNullable(line.catalogItemId),
      title: asString(line.title) || asString(line.description),
      description: asString(line.description),
      quantity: asNumber(line.quantity),
      unit: asString(line.unit, "ea"),
      unitCost: asNumber(line.unitCost),
      sortOrder: asNumber(line.sortOrder, index),
      groupName: asString(line.groupName),
      optional: asBool(line.optional),
      selected: asBool(line.selected, true),
      taxable: asBool(line.taxable, true),
      package: parseLinePackage(asString(line.package)),
      photoIds,
      photos,
    };
    }),
    payments: parseSharedPayments(raw.payments, ""),
    projectManager: parseProjectManager(raw.projectManager),
    files: parseSharedEstimateFiles(raw.files),
  };
}

function shareQueryParam(url: string) {
  const raw = url.trim();
  if (!raw) return "";
  try {
    const parsed =
      raw.startsWith("http://") || raw.startsWith("https://")
        ? new URL(raw)
        : new URL(raw, "http://local.invalid");
    return parsed.searchParams.get("share")?.trim() || "";
  } catch {
    return "";
  }
}

/** Keep a guest share token if this payload is parsed again after the proxy URL was stamped. */
function withPreservedShare(resolved: string, sourceUrl: string) {
  const share = shareQueryParam(sourceUrl);
  if (!resolved || !share) return resolved;
  try {
    const absolute = resolved.startsWith("http://") || resolved.startsWith("https://");
    const parsed = absolute ? new URL(resolved) : new URL(resolved, "http://local.invalid");
    if (!parsed.searchParams.get("share")) parsed.searchParams.set("share", share);
    if (absolute) return parsed.toString();
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return resolved;
  }
}

function parseSharedEstimateFiles(raw: unknown): SharedEstimateFile[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord).flatMap((file) => {
    const id = asString(file.id);
    const name = asString(file.name).trim();
    const sourceUrl = asString(file.url);
    const storagePath = asString(file.storagePath) || asString(file.storage_path);
    const url = withPreservedShare(
      resolveStoredFileUrl({
        storagePath,
        url: sourceUrl,
        kind: "estimate-files",
      }),
      sourceUrl,
    );
    if (!id || !name || !url) return [];
    return [
      {
        id,
        name,
        mimeType: asString(file.mimeType) || asString(file.mime_type),
        sizeBytes: Math.max(0, asNumber(file.sizeBytes ?? file.size_bytes)),
        url,
        createdAt: asString(file.createdAt) || asString(file.created_at),
      },
    ];
  });
}

export function parseSharedInvoice(raw: unknown): SharedInvoicePayload | null {
  if (!isRecord(raw) || !isRecord(raw.invoice)) return null;
  const invoice = raw.invoice;
  const status = asString(invoice.status, "sent");
  if (!asString(invoice.id) || !asString(invoice.number)) return null;
  const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
  return {
    customer: asString(raw.customer, "Homeowner"),
    company: parseCompany(raw.company),
    invoice: {
      id: asString(invoice.id),
      number: asString(invoice.number),
      name: asString(invoice.name, "Invoice"),
      clientId: asNullable(invoice.clientId),
      jobId: asNullable(invoice.jobId),
      estimateId: asNullable(invoice.estimateId),
      status: (INVOICE_STATUSES.has(status) ? status : "sent") as SharedInvoicePayload["invoice"]["status"],
      issuedAt: asString(invoice.issuedAt),
      dueAt: asNullable(invoice.dueAt),
      notes: asString(invoice.notes),
      terms: asString(invoice.terms),
      shareToken: asString(invoice.shareToken),
      qbStatus: "not_in_qb",
    },
    lines: linesRaw.filter(isRecord).map((line, index) => ({
      id: asString(line.id, `line-${index}`),
      invoiceId: asString(line.invoiceId, asString(invoice.id)),
      description: asString(line.description),
      quantity: asNumber(line.quantity),
      unit: asString(line.unit, "ea"),
      unitCost: asNumber(line.unitCost),
      sortOrder: asNumber(line.sortOrder, index),
    })),
    payments: parseSharedPayments(raw.payments, asString(invoice.id)),
    homeowners: parseSharedHomeowners(raw.homeowners),
    projectManager: parseProjectManager(raw.projectManager),
  };
}

function parseSharedPayments(raw: unknown, fallbackInvoiceId: string): SharedInvoicePayload["payments"] {
  const payments = Array.isArray(raw) ? raw.filter(isRecord) : [];
  return payments.map((payment, index) => ({
    id: asString(payment.id, `pay-${index}`),
    invoiceId: asNullable(payment.invoiceId) ?? (fallbackInvoiceId || null),
    jobId: asNullable(payment.jobId),
    amount: asNumber(payment.amount),
    method: asString(payment.method, "check"),
    paidAt: asString(payment.paidAt),
    reference: asString(payment.reference),
    receiptUrl: asString(payment.receiptUrl),
    receiptStoragePath: asNullable(payment.receiptStoragePath),
    qbStatus: "not_in_qb",
    createdBy: "",
    postingStatus:
      asString(payment.postingStatus) === "pending" || asString(payment.postingStatus) === "rejected"
        ? (asString(payment.postingStatus) as "pending" | "rejected")
        : "posted",
    estimateId: asNullable(payment.estimateId),
  }));
}

export type SharedPagePayload = {
  customer: string;
  company: SharedCompany;
  report: PhotoReport;
  job: Job;
  photos: JobPhoto[];
  contacts: Array<{
    id: string;
    name: string;
    title: string;
    phone: string;
  }>;
  staff: Array<{
    id: string;
    name: string;
    title: string;
  }>;
};

export function companySettingsFromShared(company: SharedCompany): CompanySettings {
  return {
    name: company.name,
    slug: "",
    phone: company.phone,
    email: company.email,
    website: company.website,
    street: company.street,
    city: company.city,
    state: company.state,
    postalCode: company.postalCode,
    licenseNumber: company.licenseNumber,
    logoUrl: company.logoUrl,
    paymentVenmo: company.paymentVenmo,
    paymentZelle: company.paymentZelle,
    paymentCashapp: company.paymentCashapp,
    paymentPaypal: company.paymentPaypal,
    paymentNote: company.paymentNote,
    defaultEstimateTerms: company.defaultEstimateTerms ?? null,
    defaultInvoiceTerms: company.defaultInvoiceTerms ?? null,
    contractTypes: company.contractTypes ?? [],
    minimumMarginPercent: 0,
  };
}

export function parseSharedPage(raw: unknown): SharedPagePayload | null {
  if (!isRecord(raw) || !isRecord(raw.report) || !isRecord(raw.job)) return null;
  const report = raw.report;
  const id = asString(report.id);
  const jobId = asString(report.jobId) || asString(raw.job.id);
  if (!id || !jobId) return null;

  const jobRaw = raw.job;
  const photosRaw = Array.isArray(raw.photos) ? raw.photos.filter(isRecord) : [];
  const contactsRaw = Array.isArray(raw.contacts) ? raw.contacts.filter(isRecord) : [];
  const staffRaw = Array.isArray(raw.staff) ? raw.staff.filter(isRecord) : [];
  const photoCategories = new Set(["before", "progress", "after", "issue"]);
  const projectType = asString(jobRaw.projectType) as Job["projectType"];

  return {
    customer: asString(raw.customer, "Homeowner"),
    company: parseCompany(raw.company),
    report: {
      id,
      jobId,
      title: asString(report.title, "Page"),
      pages: parsePhotoReportPages(report.pages),
      template: parsePageTemplate(report.template),
      shareToken: asString(report.shareToken),
      createdAt: asString(report.createdAt),
      updatedAt: asString(report.updatedAt),
      createdBy: asString(report.createdBy),
    },
    job: fillJobRecord({
      id: asString(jobRaw.id, jobId),
      opportunityId: asNullable(jobRaw.opportunityId),
      name: asString(jobRaw.name, "Job"),
      clientId: asNullable(jobRaw.clientId),
      primaryContactId: asNullable(jobRaw.primaryContactId),
      status: "in_progress",
      contractValue: 0,
      startDate: "",
      substantialCompletion: null,
      superintendent: "",
      projectManager: asString(jobRaw.projectManager),
      location: asString(jobRaw.location),
      ownerStaffId: asString(jobRaw.ownerStaffId),
      code: asString(jobRaw.code),
      street: asString(jobRaw.street),
      city: asString(jobRaw.city),
      state: asString(jobRaw.state),
      postalCode: asString(jobRaw.postalCode),
      relatedContactIds: Array.isArray(jobRaw.relatedContactIds)
        ? jobRaw.relatedContactIds.filter((item): item is string => typeof item === "string")
        : [],
      customFields: parseCustomFields(jobRaw.customFields),
      projectType,
    }),
    photos: photosRaw.flatMap((photo, index) => {
      const photoId = asString(photo.id, `photo-${index}`);
      const url = asString(photo.imageUrl);
      if (!photoId || !url) return [];
      const category = asString(photo.category, "progress");
      const row: JobPhoto = {
        id: photoId,
        jobId: asString(photo.jobId, jobId),
        caption: asString(photo.caption),
        category: (photoCategories.has(category) ? category : "progress") as JobPhoto["category"],
        takenAt: asString(photo.takenAt),
        imageUrl: url,
        storagePath: asNullable(photo.storagePath),
        createdBy: asString(photo.createdBy),
      };
      return [row];
    }),
    contacts: contactsRaw
      .map((contact, index) => ({
        id: asString(contact.id, `contact-${index}`),
        name: asString(contact.name),
        title: asString(contact.title),
        phone: asString(contact.phone),
      }))
      .filter((contact) => contact.name),
    staff: staffRaw
      .map((member, index) => ({
        id: asString(member.id, `staff-${index}`),
        name: asString(member.name),
        title: asString(member.title),
      }))
      .filter((member) => member.name),
  };
}
