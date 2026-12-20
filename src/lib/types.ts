import type { CompanyEmailTemplates } from "@/lib/email-templates";
import type { LeadSource } from "@/lib/lead-sources";

export const PIPELINE_STAGES = [
  "pursuing",
  "estimating",
  "inspection",
  "bid_submitted",
  "interview",
  "supplementing",
  "awarded",
  "lost",
  "unqualified",
] as const;

export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const JOB_STATUSES = [
  "precon",
  "in_progress",
  "punch",
  "complete",
  "on_hold",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export const PROJECT_TYPES = [
  "restoration",
  "remodel",
  "roofing",
  "exterior",
  "addition",
  "commercial",
  "multifamily",
  "healthcare",
  "education",
  "industrial",
  "hospitality",
  "civic",
  "tenant_improvement",
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];

export const JOB_MARKETS = ["residential", "commercial"] as const;

export type JobMarket = (typeof JOB_MARKETS)[number];

export const TRADES = ["fencing", "roofing", "gutters", "siding", "flooring", "other"] as const;

export type Trade = (typeof TRADES)[number];

/** Order shown in the job-header trades menu. */
export const TRADE_MENU_ORDER: Trade[] = ["roofing", "gutters", "siding", "fencing", "flooring", "other"];

export const TRADE_LABELS: Record<Trade, string> = {
  fencing: "Fencing",
  roofing: "Roofing",
  gutters: "Gutters",
  siding: "Siding",
  flooring: "Interior",
  other: "Other",
};

/** Stored in `jobs.trades` beside the `other` key when Other has a custom name. */
export const OTHER_TRADE_PREFIX = "other:";

const OTHER_TRADE_NAME_MAX = 48;

export function cleanOtherTradeName(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, OTHER_TRADE_NAME_MAX);
}

export function otherTradeNameFrom(value: unknown) {
  if (!Array.isArray(value)) return "";
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed.toLowerCase().startsWith(OTHER_TRADE_PREFIX)) {
      return cleanOtherTradeName(trimmed.slice(OTHER_TRADE_PREFIX.length));
    }
  }
  return "";
}

export function parseTrades(value: unknown): Trade[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(TRADES);
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const key = item.trim().toLowerCase();
    if (key.startsWith(OTHER_TRADE_PREFIX)) {
      seen.add("other");
      continue;
    }
    if (!allowed.has(key) || seen.has(key)) continue;
    seen.add(key);
  }
  return TRADES.filter((trade) => seen.has(trade));
}

export function tradeLabel(trade: Trade, otherName?: string) {
  const name = cleanOtherTradeName(otherName);
  if (trade === "other" && name) return name;
  return TRADE_LABELS[trade];
}

export function tradeSummary(value: unknown, otherName?: string) {
  const name = cleanOtherTradeName(otherName ?? otherTradeNameFrom(value));
  const labels = parseTrades(value).map((trade) => tradeLabel(trade, name));
  return labels.length ? labels.join(", ") : "Trades involved";
}

/** Trade keys plus `other:Name` when Other is selected and named. */
export function encodeStoredTrades(trades: readonly string[] | undefined, otherName?: string) {
  const selected = parseTrades(trades ?? []);
  const name = selected.includes("other")
    ? cleanOtherTradeName(otherName ?? otherTradeNameFrom(trades))
    : "";
  return name ? [...selected, `${OTHER_TRADE_PREFIX}${name}`] : [...selected];
}

export function normalizeTradePatch(
  before: { trades?: readonly string[]; otherTradeName?: string } | null | undefined,
  patch: Partial<Job>,
): Partial<Job> {
  if (patch.trades === undefined && patch.otherTradeName === undefined) return patch;
  const trades = parseTrades(patch.trades ?? before?.trades ?? []);
  const otherTradeName = trades.includes("other")
    ? cleanOtherTradeName(
        patch.otherTradeName !== undefined
          ? patch.otherTradeName
          : (before?.otherTradeName ?? otherTradeNameFrom(before?.trades)),
      )
    : "";
  return { ...patch, trades, otherTradeName };
}

export const DELIVERY_METHODS = [
  "insurance_claim",
  "fixed_price",
  "time_and_materials",
  "design_bid_build",
  "cm_at_risk",
  "design_build",
  "gc_mp",
] as const;

export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

// Seeds (lead sources) live in src/lib/lead-sources.ts — edit that file to add or hide one.
export { LEAD_SOURCES, LEAD_SOURCE_LABELS, type LeadSource } from "@/lib/lead-sources";

export const CLIENT_TYPES = [
  "owner",
  "developer",
  "public",
  "healthcare_system",
  "architect",
  "insurance",
  "realtor",
  "trade_partner",
] as const;

export type ClientType = (typeof CLIENT_TYPES)[number];

export const ACTIVITY_TYPES = [
  "note",
  "call",
  "email",
  "meeting",
  "site_walk",
  "stage_change",
  "audit",
  "text",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const SEAT_ROLES = [
  "company_admin",
  "director",
  "business_development",
  "team_lead",
  "team_admin",
  "project_manager",
  "estimator",
  "superintendent",
  "accountant",
] as const;

export type SeatRole = (typeof SEAT_ROLES)[number];

export const SEAT_ROLE_LABELS: Record<SeatRole, string> = {
  company_admin: "Company admin",
  director: "Director",
  business_development: "Business development",
  team_lead: "Team lead",
  team_admin: "Team administrator",
  project_manager: "Project manager",
  estimator: "Estimator",
  superintendent: "Superintendent",
  accountant: "Accounting",
};

export interface CurrentUser {
  id: string;
  companyId: string;
  staffId: string;
  name: string;
  title: string;
  company: string;
  initials: string;
  role: SeatRole;
  teamId: string | null;
  teamIds?: string[];
}

export interface CompanyContractType {
  id: string;
  name: string;
  body: string;
  isDefault: boolean;
}

export interface CompanySettings {
  name: string;
  /** Hyphenated public URL segment. Unique across Truss. */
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
  logoStoragePath?: string;
  /** Wide logo for the top of a digital card. Blank falls back to logoUrl. */
  cardLogoUrl?: string;
  cardLogoStoragePath?: string;
  /** Photo across the top of every digital card. Blank paints the brand red. */
  cardHeaderUrl?: string;
  cardHeaderStoragePath?: string;
  /** Handles or profile links homeowners can pay through. */
  paymentVenmo?: string;
  paymentZelle?: string;
  paymentCashapp?: string;
  paymentPaypal?: string;
  /** Check payable line, or another note, on the digital card. */
  paymentNote?: string;
  /** Handles or profile links for the pages a homeowner can follow. */
  socialFacebook?: string;
  socialInstagram?: string;
  socialYoutube?: string;
  socialLinkedin?: string;
  socialTiktok?: string;
  /** Null or blank means the app fallback is still in use. */
  defaultEstimateTerms?: string | null;
  defaultInvoiceTerms?: string | null;
  /** Named proposal contracts. The default one stays in sync with defaultEstimateTerms. */
  contractTypes?: CompanyContractType[];
  /** Named invoice contracts (IAF, Final Invoice, and so on). The default stays in sync with defaultInvoiceTerms. */
  invoiceContractTypes?: CompanyContractType[];
  /** Floor applied when a catalog item is added to a proposal. 20 means 20%. */
  minimumMarginPercent?: number;
  /** Plain-text email sign-off used when a seat has no signature of their own. */
  defaultEmailSignature?: string;
  /** Per-email copy overrides. Blank fields keep the built-in wording. */
  emailTemplates?: CompanyEmailTemplates;
  /** Default monthly signed-contract goal (USD) for seats without their own quota. */
  defaultMonthlySalesQuota?: number;
}

export const NORTHLINE_COMPANY: CompanySettings = {
  name: "Northline Construction",
  slug: "northline-construction",
  phone: "(303) 555-0140",
  email: "office@northlineco.com",
  website: "northlineco.com",
  street: "2840 Larimer Street",
  city: "Denver",
  state: "CO",
  postalCode: "80205",
  licenseNumber: "CO-GC-44821",
  cardLogoUrl: "",
  cardLogoStoragePath: "",
  cardHeaderUrl: "",
  cardHeaderStoragePath: "",
  paymentVenmo: "",
  paymentZelle: "",
  paymentCashapp: "",
  paymentPaypal: "",
  paymentNote: "",
  socialFacebook: "",
  socialInstagram: "",
  socialYoutube: "",
  socialLinkedin: "",
  socialTiktok: "",
  defaultEstimateTerms: null,
  defaultInvoiceTerms: null,
  contractTypes: [],
  invoiceContractTypes: [],
  minimumMarginPercent: 0,
  defaultEmailSignature: "",
  emailTemplates: {},
  defaultMonthlySalesQuota: 80000,
};

export interface StaffMember {
  id: string;
  name: string;
  title: string;
  role: SeatRole;
  /** Primary team. Null when the person is on no team. */
  teamId: string | null;
  /** Every team this person belongs to. Omitted means "use teamId". */
  teamIds?: string[];
  /**
   * Closeouts and Permits mailing lists. Only Accounting, Company admin,
   * and Director seats keep these. Separate from teams.
   */
  notificationGroups?: string[];
  initials: string;
  email: string;
  phone: string;
  /** first.last, unique per company. Sticky on rename. */
  cardSlug: string;
  /** Older card URLs that still open this card, comma-separated in the database. */
  cardSlugAliases?: string[];
  /** Headshot on the digital card. Blank falls back to initials. */
  photoUrl?: string;
  photoStoragePath?: string;
  /** This person's header art. Blank uses the company header. */
  cardHeaderUrl?: string;
  cardHeaderStoragePath?: string;
  /** Which office listing their reviews go to. Null uses the default location. */
  googleLocationId?: string | null;
  /** Own sign-off. Empty means use the company default. */
  emailSignature: string;
  /** Monthly signed-contract goal (USD). Null/undefined inherits the company default. */
  monthlySalesQuota?: number | null;
  locked: boolean;
  restricted: boolean;
  manageAutomations?: boolean;
  inviteExpiresAt: string | null;
  inviteToken: string | null;
  /** Set when this seat already has a login profile. */
  signedIn?: boolean;
  /** account_invites.used_at — they finished signup with this invite. */
  inviteUsedAt?: string | null;
  /** account_invites.accepted_at — they reserved the link and have not joined. */
  inviteAcceptedAt?: string | null;
  /** account_invites.declined_at — they turned the link down. */
  inviteDeclinedAt?: string | null;
}

export interface Team {
  id: string;
  name: string;
  leadStaffId: string;
}

/** A Google Business Profile listing. Multi-office companies keep one per office. */
export interface GoogleLocation {
  id: string;
  name: string;
  reviewUrl: string;
  /** Used by seats with no location of their own. One per company. */
  isDefault: boolean;
}

export interface Client {
  id: string;
  name: string;
  type: ClientType;
  city: string;
  state: string;
  notes: string;
  /**
   * The parent brand this company rolls up under, e.g. "Keller Williams Realty"
   * sits under "Keller Williams", so ROI can be read for the whole business.
   */
  parentClientId?: string | null;
}

export interface Contact {
  id: string;
  clientId: string | null;
  name: string;
  title: string;
  email: string;
  phone: string;
  ownerStaffId: string;
  isReferralPartner: boolean;
  listingWatchUrl: string;
  listingWatchEnabled: boolean;
  /** Set when this person came in through a CRM import (HubSpot). */
  importedAt?: string | null;
  externalSource?: string;
  /** The other CRM's record id, so a second upload updates instead of duplicating. */
  externalId?: string;
}

export interface Opportunity {
  id: string;
  code: string;
  name: string;
  clientId: string | null;
  primaryContactId: string;
  stage: PipelineStage;
  value: number;
  bidDueAt: string | null;
  preBidWalkAt: string | null;
  location: string;
  projectType: ProjectType;
  market?: JobMarket;
  deliveryMethod: DeliveryMethod;
  estimator: string;
  winProbability: number;
  nextStep: string;
  createdAt: string;
  lostReason?: string;
  ownerStaffId: string;
  originatorStaffId?: string;
  assignedTo?: string;
  createdBy?: string;
  leadSource?: LeadSource | "";
  referralContactId?: string | null;
  /** Typed referral when the sender is not a contact — a person or a group. */
  referralName?: string;
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  notes?: string;
  /** Set when this lead came in through a CRM import (HubSpot). Automations leave it alone. */
  importedAt?: string | null;
  externalSource?: string;
  /** The other CRM's record id, so a second upload updates instead of duplicating. */
  externalId?: string;
}

export interface JobCustomField {
  id: string;
  label: string;
  value: string;
}

export interface Job {
  id: string;
  code: string;
  opportunityId: string | null;
  name: string;
  clientId: string | null;
  primaryContactId: string | null;
  status: JobStatus;
  contractValue: number;
  startDate: string;
  substantialCompletion: string | null;
  superintendent: string;
  projectManager: string;
  location: string;
  ownerStaffId: string;
  description: string;
  tags: string[];
  street: string;
  city: string;
  state: string;
  postalCode: string;
  /** Geocoded job site. Null until the desk map (or a save) looks it up. */
  lat?: number | null;
  lng?: number | null;
  geocodedAt?: string | null;
  geocodeQuery?: string;
  salesRep: string;
  assigned: string[];
  subcontractorIds: string[];
  relatedContactIds: string[];
  customFields: JobCustomField[];
  projectType: ProjectType | "";
  market: JobMarket;
  /** Work on this job: fencing, roofing, gutters, siding, flooring (Interior), or other. */
  trades: Trade[];
  /**
   * Custom name for the Other trade. Persisted in `trades` as `other:Name`
   * and stripped back out when a job is loaded.
   */
  otherTradeName?: string;
  leadSource: LeadSource | "";
  /** Stable cover photo for the job header / front of the project page. */
  primaryPhotoId: string | null;
  /**
   * When set, projected profit is this net margin percent of projected income.
   * Null keeps the estimate-cost and forecasted-expense projection.
   */
  projectedMarginPercent?: number | null;
  deletedAt: string | null;
  deletedReason: string;
  deletedBy: string;
  /** Set when this job came in through a CRM import (HubSpot). */
  importedAt?: string | null;
  externalSource?: string;
  externalId?: string;
}

export interface Activity {
  id: string;
  entityType: "opportunity" | "job" | "client";
  entityId: string;
  type: ActivityType;
  body: string;
  createdAt: string;
  author: string;
  /** Seat that logged the note. Blank on older rows. */
  authorStaffId?: string | null;
  /** Staff tagged with @ in the note body. */
  mentionedStaffIds?: string[];
  /** Resend email id, when this activity is an outbound email we can track. */
  resendId?: string;
  /** queued, sent, delivered, bounced, and the other Resend last_event values. */
  emailStatus?: string;
}

export interface Task {
  id: string;
  title: string;
  dueAt: string;
  completed: boolean;
  relatedType: "opportunity" | "job" | "client" | null;
  relatedId: string | null;
  /** First person. Kept so older reads still have a single name. */
  assignee: string;
  /** Everyone on the task. One task can be shared instead of copied per person. */
  assignees?: string[];
  notes?: string;
  remindedAt?: string | null;
}

export type TaskDraft = {
  title: string;
  dueAt: string;
  relatedType: Task["relatedType"];
  relatedId: string | null;
  assignee: string;
  assignees?: string[];
  notes?: string;
  /** Write the task already finished. The desk uses this so a cleared reminder stays gone. */
  completed?: boolean;
};

export const CATALOG_KINDS = [
  "labor",
  "material",
  "equipment",
  "allowance",
  "subcontract",
] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export const ESTIMATE_STATUSES = [
  "draft",
  "sent",
  "viewed",
  "accepted",
  "declined",
] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

export const INVOICE_STATUSES = [
  "draft",
  "sent",
  "partial",
  "paid",
  "overdue",
  "void",
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const EVENT_KINDS = [
  "site_walk",
  "pre_bid",
  "inspection",
  "production",
  "repair",
  "meeting",
  "punch",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const PHOTO_CATEGORIES = ["before", "progress", "after", "issue"] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];

export const QB_SYNC_STATUSES = ["not_in_qb", "queued", "entered", "error", "returned"] as const;
export type QbSyncStatus = (typeof QB_SYNC_STATUSES)[number];

export function parseQbStatus(value: string | null | undefined): QbSyncStatus {
  if (
    value === "entered" ||
    value === "error" ||
    value === "queued" ||
    value === "returned"
  ) {
    return value;
  }
  return "not_in_qb";
}

export const QB_REVIEW_KINDS = ["invoice", "expense", "payment"] as const;
export type QbReviewKind = (typeof QB_REVIEW_KINDS)[number];

export const QB_REVIEW_INTENTS = ["comment", "return", "approve", "resubmit"] as const;
export type QbReviewIntent = (typeof QB_REVIEW_INTENTS)[number];

export interface QbReviewComment {
  id: string;
  kind: QbReviewKind;
  recordId: string;
  body: string;
  intent: QbReviewIntent;
  authorStaffId: string;
  authorName: string;
  mentionedStaffIds: string[];
  createdAt: string;
}

export interface PriceList {
  id: string;
  name: string;
  /** Supplier this book is ordered from. Blank is the company book. */
  vendor: string;
  /** Date this book takes effect. YYYY-MM-DD. */
  effectiveOn: string;
  /** Set when a newer list for the same supplier replaces this one. Null means the list is still live. */
  outdatedAt: string | null;
  createdAt: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  /** Proposal line text copied onto estimates. Blank until someone writes one. */
  description: string;
  kind: CatalogKind;
  unit: string;
  unitCost: number;
  /** Markup over unit cost when this item is added to a proposal. 20 means 20%. */
  marginPercent: number;
  costCode: string;
  /** Dated price list this row belongs to. Null until the SQL backfill runs. */
  priceListId?: string | null;
}

export interface Estimate {
  id: string;
  number: string;
  name: string;
  clientId: string | null;
  opportunityId: string | null;
  jobId: string | null;
  contactId: string | null;
  secondContactId: string | null;
  status: EstimateStatus;
  notes: string;
  validUntil: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  secondAcceptedAt: string | null;
  ownerSignedAt: string | null;
  ownerSignedName: string;
  /** Drawn signature from someone assigned to the job, collected before send. */
  ownerSignedImage: string;
  ownerSignedStaffId: string | null;
  /** Seat title printed under that signature. */
  ownerSignedTitle: string;
  createdAt: string;
  taxRate: number;
  discountKind: "percent" | "amount";
  discountValue: number;
  /** Optional label for the document discount line. Blank falls back to "Discount". */
  discountDescription: string;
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
  /** `gbb` offers mutually exclusive options. Empty is a single-scope proposal. */
  packageMode: "" | "gbb";
  /** Which option is selected for preview, signing, and convert-to-invoice. */
  selectedPackage: string;
  /** Markup % on the included line sum before discount and tax. Ignored when subtotalOverride is set. */
  marginPercent: number;
  /** When set, customer/contract subtotal before discount and tax. Customer-facing proposals then hide unit prices and line amounts. Null uses the line sum (plus margin). */
  subtotalOverride: number | null;
  /** Hide unit prices and line amounts on customer-facing proposals, share links, and PDFs. A lump-sum subtotal hides them even when this is off. */
  hideLinePrices: boolean;
  /** Company contract used for locked terms. Null means the company default. */
  contractTypeId: string | null;
  /** Set when this proposal is archived off the job Paper list. */
  archivedAt?: string | null;
  /** Job file that is the signed paper contract. Once set, that file cannot be deleted. */
  signedContractFileId?: string | null;
  /** Display name for the paper contract. Filled from the job file or a share payload. */
  signedContractFileName?: string;
}

export const SIGNATURE_EVENT_KINDS = ["sent", "opened", "signed", "declined"] as const;
export type SignatureEventKind = (typeof SIGNATURE_EVENT_KINDS)[number];

export const SIGNATURE_EVENT_ROLES = ["", "primary", "second", "contractor"] as const;
export type SignatureEventRole = (typeof SIGNATURE_EVENT_ROLES)[number];

export interface EstimateSignatureEvent {
  id: string;
  companyId?: string;
  estimateId: string;
  kind: SignatureEventKind;
  signerRole: SignatureEventRole;
  contactId: string | null;
  signerName: string;
  tokenSuffix: string;
  tokenSha256: string;
  ipAddress: string;
  forwardedFor: string;
  userAgent: string;
  acceptLanguage: string;
  timeZone: string;
  deliveryChannel: string;
  deliveryTo: string;
  consentText: string;
  consentVersion: string;
  documentSha256: string;
  capturedInOffice: boolean;
  staffId: string | null;
  createdAt: string;
}

export interface EstimateLinePhoto {
  id: string;
  imageUrl: string;
  caption: string;
  storagePath?: string | null;
}

export interface EstimateLine {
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
  /** EagleView quantity formula, e.g. `squares` or `ridges + hips`. Empty = title heuristic. */
  quantityFormula?: string;
  /** EagleView measurements to map (e.g. ridges + hips). Empty = none. */
  measurementKeys?: string[];
  /** How much one unit of this line covers of the mapped measurement. */
  coverageAmount?: number;
  /** Unit for coverageAmount: squares | sqft | ft | each. */
  coverageUnit?: string;
  /** Empty = shared / in every option. Any other key is only that option. */
  package: string;
  photoIds: string[];
  photos?: EstimateLinePhoto[];
}

export interface EstimateTemplate {
  id: string;
  name: string;
  description: string;
  market: JobMarket;
  intro: string;
  terms: string;
  notes: string;
  taxRate: number;
  discountKind: "percent" | "amount";
  discountValue: number;
  /** Optional label for the document discount line. Blank falls back to "Discount". */
  discountDescription: string;
  depositKind: "percent" | "amount";
  depositValue: number;
  /** `gbb` offers mutually exclusive Good / Better / Best options. Empty is a single-scope template. */
  packageMode: "" | "gbb";
  /** Which option is selected for totals preview when the template is Good / Better / Best. */
  selectedPackage: string;
  createdAt: string;
  updatedAt: string;
}

export interface EstimateTemplateLine {
  id: string;
  templateId: string;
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
  /** EagleView quantity formula, e.g. `squares` or `ceil(eaves / 10)`. Empty = title heuristic. */
  quantityFormula?: string;
  /** EagleView measurements to map (e.g. ridges + hips). Empty = none. */
  measurementKeys?: string[];
  /** How much one unit of this line covers of the mapped measurement. */
  coverageAmount?: number;
  /** Unit for coverageAmount: squares | sqft | ft | each. */
  coverageUnit?: string;
  /** Empty = shared / in every option. Any other key is only that option. */
  package: string;
}

export interface Invoice {
  id: string;
  number: string;
  name: string;
  clientId: string | null;
  jobId: string | null;
  estimateId: string | null;
  status: InvoiceStatus;
  issuedAt: string;
  dueAt: string | null;
  notes: string;
  terms: string;
  shareToken: string;
  qbStatus: QbSyncStatus;
  /** Set when this invoice is archived off the job Paper list. */
  archivedAt?: string | null;
  /** deposit | progress | final when created via create_invoice_draw; empty otherwise. */
  drawKind?: string;
  /** Server-assigned sequence among draws on the estimate. */
  drawIndex?: number | null;
  /** Client UUID used for idempotent draw creation. */
  clientRequestId?: string | null;
  /** Company invoice contract copied onto this invoice. Blank follows the company default. */
  contractTypeId?: string | null;
}

export interface InvoiceLine {
  id: string;
  invoiceId: string;
  description: string;
  quantity: number;
  unit: string;
  /** Homeowner price. Negative is a credit. */
  unitCost: number;
  sortOrder: number;
}

export const EXPENSE_ACCOUNTS = [
  "materials",
  "subcontractors",
  "equipment_rental",
  "dumpsters",
  "permits",
  "labor",
  "fuel",
  "office",
  "insurance",
  "other",
] as const;
export type ExpenseAccount = (typeof EXPENSE_ACCOUNTS)[number];

/** Where a category lands on the profit and loss. */
export const EXPENSE_CATEGORY_SECTIONS = ["cost_of_sales", "operating", "other"] as const;
export type ExpenseCategorySection = (typeof EXPENSE_CATEGORY_SECTIONS)[number];

export const EXPENSE_CATEGORY_SECTION_LABELS: Record<ExpenseCategorySection, string> = {
  cost_of_sales: "Cost of sales",
  operating: "Operating expense",
  other: "Other expense",
};

/** A receipt category and the QuickBooks chart account it posts to. */
export interface ExpenseCategory {
  id: string;
  key: string;
  label: string;
  chartAccountId: string | null;
  qbAccountNumber: string;
  qbAccountName: string;
  section: ExpenseCategorySection;
  requiresJob: boolean;
  sortOrder: number;
  active: boolean;
}

/** One account from the company chart of accounts. */
export interface CompanyChartAccount {
  id: string;
  accountNumber: string;
  name: string;
  active: boolean;
}

export const EXPENSE_METHODS = [
  "charge_account",
  "receipt",
  "reimbursement",
  "credit_card",
  "debit",
  "check",
  "ach",
  "cash",
] as const;
export type ExpenseMethod = (typeof EXPENSE_METHODS)[number];

export type PaymentPostingStatus = "pending" | "posted" | "rejected";

export interface Payment {
  id: string;
  invoiceId: string | null;
  jobId: string | null;
  estimateId?: string | null;
  amount: number;
  method: string;
  paidAt: string;
  reference: string;
  receiptUrl: string;
  receiptStoragePath: string | null;
  qbStatus: QbSyncStatus;
  createdBy: string;
  /** Card charges start pending until accounting matches Stripe. Missing means posted. */
  postingStatus?: PaymentPostingStatus;
  postedAt?: string | null;
  postedBy?: string;
  stripePaymentIntentId?: string;
  stripeCheckoutSessionId?: string;
}

export interface Expense {
  id: string;
  number: string;
  /** Vendor invoice or receipt number. Empty when the slip has none. */
  invoiceNumber: string;
  jobId: string | null;
  vendor: string;
  /** Category key. Built-in keys live on EXPENSE_ACCOUNTS; companies can add more. */
  account: string;
  amount: number;
  incurredAt: string;
  method: ExpenseMethod;
  memo: string;
  receiptUrl: string;
  receiptStoragePath: string | null;
  qbStatus: QbSyncStatus;
  /** QuickBooks transaction id once the bill is posted. Empty until then. */
  qbTxnId?: string;
  qbTxnKind?: string;
  extractedByAi: boolean;
  createdAt: string;
  createdBy: string;
}

/** Expected job cost that has not been incurred. Not a receipt and not a QuickBooks transaction. */
export interface ForecastedExpense {
  id: string;
  number: string;
  jobId: string | null;
  vendor: string;
  /** Category key. Built-in keys live on EXPENSE_ACCOUNTS; companies can add more. */
  account: string;
  amount: number;
  expectedAt: string;
  memo: string;
  createdAt: string;
  createdBy: string;
}

export const MATERIAL_ORDER_STATUSES = ["draft", "sent", "confirmed", "delivered", "returned"] as const;
export type MaterialOrderStatus = (typeof MATERIAL_ORDER_STATUSES)[number];

export const MATERIAL_ORDER_FULFILLMENTS = ["delivery", "pickup"] as const;
export type MaterialOrderFulfillment = (typeof MATERIAL_ORDER_FULFILLMENTS)[number];

export const MATERIAL_ORDER_WINDOWS = ["morning", "afternoon", "anytime"] as const;
export type MaterialOrderWindow = (typeof MATERIAL_ORDER_WINDOWS)[number];

export interface MaterialOrder {
  id: string;
  number: string;
  jobId: string;
  /** When set, this order was seeded from that proposal's material lines. */
  estimateId: string | null;
  vendor: string;
  notes: string;
  neededBy: string | null;
  createdBy: string;
  createdAt: string;
  /** Set when this order is archived off the job Paper list. */
  archivedAt?: string | null;
  status: MaterialOrderStatus;
  /** Delivery to the job, or the supplier holds it for will-call. */
  fulfillment: MaterialOrderFulfillment;
  window: MaterialOrderWindow;
  /** When false, a delivery date does not create a production calendar event. */
  onCalendar: boolean;
  /** Short supplier instructions. These print above the line items on the PDF. */
  quickNotes: string[];
  sentAt: string | null;
  confirmedAt: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  branch: string;
  accountNumber: string;
}

export interface MaterialOrderLine {
  id: string;
  materialOrderId: string;
  catalogItemId: string | null;
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
  sortOrder: number;
}

export interface MaterialOrderTemplate {
  id: string;
  name: string;
  description: string;
  vendor: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialOrderTemplateLine {
  id: string;
  templateId: string;
  catalogItemId: string | null;
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
  sortOrder: number;
}

export interface QbVendor {
  id: string;
  listId: string;
  name: string;
  isActive: boolean;
  syncedAt: string;
  companyName: string;
  firstName: string;
  lastName: string;
  street: string;
  street2: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  altPhone: string;
  fax: string;
  email: string;
  contact: string;
  accountNumber: string;
  vendorType: string;
  terms: string;
  taxId: string;
  creditLimit: string;
  balance: string;
  notes: string;
}

export interface VendorProfile {
  id: string;
  name: string;
  nameKey: string;
  notes: string;
  updatedBy: string;
  updatedAt: string;
  createdAt: string;
}

export interface VendorFeedback {
  id: string;
  profileId: string;
  body: string;
  createdBy: string;
  createdAt: string;
}

export interface VendorPrice {
  id: string;
  profileId: string;
  name: string;
  unit: string;
  unitCost: number;
  notes: string;
  sortOrder: number;
}

export interface ScheduleEvent {
  id: string;
  title: string;
  kind: EventKind;
  startsAt: string;
  endsAt: string;
  location: string;
  assignee: string;
  /** Seat assigned to the visit when known (preferred over free-text assignee). */
  assigneeStaffId?: string | null;
  /** Crew / team lane for the dispatch board. */
  teamId?: string | null;
  opportunityId: string | null;
  jobId: string | null;
  clientId: string | null;
  notes: string;
  /** Emails invited onto this event. People outside the company get a Google Calendar invite. */
  guestEmails?: string[];
  /** Google Calendar event id once an outside guest has been invited. */
  googleEventId?: string;
  /** Seat whose linked Google Calendar owns that invite. */
  googleOrganizerStaffId?: string | null;
  /** Hours before start to text/email the customer. 0 disables. */
  reminderHoursBefore?: number;
  /** When the customer reminder actually went out. */
  customerRemindedAt?: string | null;
  /** Push this Truss event onto the organizer's linked Google Calendar. */
  syncToGoogle?: boolean;
}

export interface CalendarAccount {
  staffId: string;
  googleEmail: string;
  calendarId: string;
  linked: boolean;
  linkedAt: string | null;
  shareWithTeam: boolean;
  source: "google" | "demo";
}

export interface CalendarShare {
  ownerStaffId: string;
  viewerStaffId: string;
}

export interface GmailAccount {
  id: string;
  staffId: string;
  googleEmail: string;
  linked: boolean;
  linkedAt: string | null;
  source: "google" | "demo";
}

export interface GmailMessage {
  id: string;
  accountId: string;
  gmailId: string;
  threadId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  snippet: string;
  bodyText: string;
  receivedAt: string;
  direction: "inbound" | "outbound";
  jobId: string | null;
  contactId: string | null;
  ccEmail: string;
  relatedContactIds: string[];
}

export interface JobPhoto {
  id: string;
  jobId: string;
  caption: string;
  /** Crew note shown beside the photo. Separate from the caption. */
  notes?: string;
  category: PhotoCategory;
  takenAt: string;
  imageUrl: string;
  storagePath: string | null;
  createdBy?: string;
  /** Set when the shot was ingested from CompanyCam. */
  companycamPhotoId?: string;
  /** Soft-delete timestamp. Null means the photo is live on the job. */
  deletedAt?: string | null;
  deletedBy?: string;
}

export type PhotoAuditAction = "deleted" | "restored";

/** Append-only log of photo trash / restore events. B2 objects are never removed. */
export interface PhotoAuditEvent {
  id: string;
  jobId: string | null;
  photoId: string;
  action: PhotoAuditAction;
  actor: string;
  actorStaffId: string | null;
  caption: string;
  category: string;
  imageUrl: string;
  storagePath: string;
  detail: string;
  createdAt: string;
}

export type CompanyAuditEntityType =
  | "job"
  | "contact"
  | "opportunity"
  | "photo"
  | "job_file"
  | "estimate"
  | "estimate_file"
  | "invoice"
  | "invoice_file"
  | "company_file"
  | "payment"
  | "expense"
  | "forecasted_expense"
  | "task"
  | "schedule_event"
  | "message"
  | "company_settings"
  | "staff"
  | "team"
  | "session"
  | "photo_report";

export type CompanyAuditAction =
  | "created"
  | "updated"
  | "deleted"
  | "restored"
  | "status_changed"
  | "reverted"
  | "moved"
  | "viewed"
  | "opened"
  | "uploaded"
  | "downloaded"
  | "shared"
  | "assigned"
  | "login"
  | "logout"
  | "seat_switched"
  | "impersonated";

/** Company-wide before/after audit trail for CRM mutations. */
export interface CompanyAuditEvent {
  id: string;
  entityType: CompanyAuditEntityType;
  entityId: string;
  action: CompanyAuditAction;
  actor: string;
  actorStaffId: string | null;
  summary: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  changedFields: string[];
  relatedJobId: string | null;
  relatedOpportunityId: string | null;
  revertedAt: string | null;
  revertedBy: string;
  revertOfEventId: string | null;
  createdAt: string;
}

export interface JobFile {
  id: string;
  jobId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  storagePath: string;
  createdBy: string;
  createdAt: string;
  bucket?: string;
  /** Unguessable public share token; blank means no public link. */
  shareToken?: string;
  /** When this job file was copied from the company file directory. */
  sourceCompanyFileId?: string | null;
}

/** File attached to an estimate (specs, insurance docs, sketches, etc.). */
export interface EstimateFile {
  id: string;
  estimateId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  storagePath: string;
  createdBy: string;
  createdAt: string;
  bucket?: string;
}

/** File attached to an invoice (specs, insurance docs, copies from the company directory). */
export interface InvoiceFile {
  id: string;
  invoiceId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  storagePath: string;
  createdBy: string;
  createdAt: string;
  bucket?: string;
}

export const COMPANY_FILE_CATEGORIES = [
  "warranty",
  "product",
  "template",
  "insurance",
  "other",
] as const;

export type CompanyFileCategory = (typeof COMPANY_FILE_CATEGORIES)[number];

export const COMPANY_FILE_CATEGORY_LABELS: Record<CompanyFileCategory, string> = {
  warranty: "Warranty",
  product: "Product info",
  template: "Template",
  insurance: "Insurance",
  other: "Other",
};

export interface CompanyFile {
  id: string;
  name: string;
  category: CompanyFileCategory;
  mimeType: string;
  sizeBytes: number;
  url: string;
  storagePath: string;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  bucket?: string;
}

export const PHOTO_PAGE_LAYOUTS = ["one", "two", "four"] as const;
export type PhotoPageLayout = (typeof PHOTO_PAGE_LAYOUTS)[number];

export const PHOTO_PAGE_LAYOUT_LABELS: Record<PhotoPageLayout, string> = {
  one: "1 photo",
  two: "2 photos",
  four: "4 photos",
};

/** Tags that print under a photo caption. Order is the chip order in the editor. */
export const PHOTO_CAPTION_TAGS = [
  "hail",
  "wind",
  "missing",
  "lifted",
  "granule_loss",
  "wear",
  "overview",
] as const;

export type PhotoCaptionTag = (typeof PHOTO_CAPTION_TAGS)[number];

export const PHOTO_CAPTION_TAG_LABELS: Record<PhotoCaptionTag, string> = {
  hail: "Hail",
  wind: "Wind",
  missing: "Missing",
  lifted: "Lifted",
  granule_loss: "Granule loss",
  wear: "Wear",
  overview: "Overview",
};

export const PHOTO_PAGE_FRAMES = ["grid", "before_after"] as const;
export type PhotoPageFrame = (typeof PHOTO_PAGE_FRAMES)[number];

export const LETTERHEAD_KINDS = [
  "blank",
  "introduction",
  "findings",
  "scope",
  "next_steps",
  "materials",
  "punch",
] as const;
export type LetterheadKind = (typeof LETTERHEAD_KINDS)[number];

export const LETTERHEAD_KIND_LABELS: Record<LetterheadKind, string> = {
  blank: "Letterhead",
  introduction: "Introduction",
  findings: "Findings",
  scope: "Scope of work",
  next_steps: "Next steps",
  materials: "Materials",
  punch: "Punch list",
};

export interface PhotoReportCoverPage {
  id: string;
  type: "cover";
  title: string;
  subtitle: string;
  notes: string;
  showAddress: boolean;
  showDate: boolean;
  showDateOfLoss: boolean;
  showClaimNumber: boolean;
  heroPhotoId: string | null;
  dateOfLoss: string;
  claimNumber: string;
}

export interface PhotoReportPhotoItem {
  photoId: string;
  caption: string;
  /** Damage and view tags that print under the caption. */
  tags?: PhotoCaptionTag[];
}

export interface PhotoReportPhotosPage {
  id: string;
  type: "photos";
  heading: string;
  notes: string;
  layout: PhotoPageLayout;
  /** Photo grid, or a before/after pair. Missing means photo grid. */
  frame?: PhotoPageFrame;
  showCaptions: boolean;
  showTakenAt: boolean;
  showCategory: boolean;
  items: PhotoReportPhotoItem[];
}

export interface PhotoReportTextPage {
  id: string;
  type: "text";
  kind: LetterheadKind;
  heading: string;
  body: string;
}

export const WORK_ORDER_FIELD_KEYS = ["crew", "startDate", "property", "custom"] as const;
export type WorkOrderFieldKey = (typeof WORK_ORDER_FIELD_KEYS)[number];

export interface WorkOrderField {
  id: string;
  key: WorkOrderFieldKey;
  label: string;
  value: string;
  locked: boolean;
}

export interface WorkOrderChecklistItem {
  id: string;
  text: string;
  done: boolean;
  locked: boolean;
}

export interface PhotoReportWorkOrderPage {
  id: string;
  type: "work_order";
  heading: string;
  fields: WorkOrderField[];
  tasksHeading: string;
  items: WorkOrderChecklistItem[];
}

export type PhotoReportPage =
  | PhotoReportCoverPage
  | PhotoReportPhotosPage
  | PhotoReportTextPage
  | PhotoReportWorkOrderPage;

export const PAGE_TEMPLATES = ["work_order", "photos", "inspection", "completion", "claim", "blank"] as const;
export type PageTemplateId = (typeof PAGE_TEMPLATES)[number];

export interface PhotoReport {
  id: string;
  jobId: string;
  title: string;
  pages: PhotoReportPage[];
  template: PageTemplateId;
  shareToken: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface TrainingAttempt {
  id: string;
  staffId: string;
  kind: "chapter" | "practice" | "exam";
  chapterId: string | null;
  score: number;
  correct: number;
  total: number;
  passed: boolean;
  createdAt: string;
}

export interface TrainingProgress {
  staffId: string;
  read: Record<string, string>;
  badges: Record<string, string>;
  attempts: TrainingAttempt[];
}

export interface TrainingBulletin {
  id: string;
  title: string;
  body: string;
  author: string;
  createdAt: string;
}

export interface TextMessage {
  id: string;
  contactId: string | null;
  jobId: string | null;
  opportunityId: string | null;
  direction: "inbound" | "outbound";
  phone: string;
  fromNumber?: string;
  toNumber?: string;
  body: string;
  handle: string;
  status: string;
  mediaUrl: string;
  kind: string;
  detail: string;
  createdAt: string;
  createdBy: string;
}

export interface CompanyProfile {
  id: string;
  staffId: string | null;
  name: string;
  title: string;
  role: SeatRole;
}

export interface MessageThreadMember {
  id: string;
  companyId: string;
  threadKey: string;
  profileId: string;
  addedBy: string;
}

export interface MessageThreadOpen {
  id: string;
  companyId: string;
  profileId: string;
  threadKey: string;
  openedAt: string;
}

export interface ThreadViewer {
  profileId: string;
  staffId: string;
  name: string;
  role: SeatRole;
  profileRole?: SeatRole | null;
  teamId: string | null;
  teamIds?: string[];
}

export type ReturningClientLeadStatus =
  | "assigned"
  | "offered"
  | "pending"
  | "notified"
  | "reassigned"
  | "kept"
  | "dismissed";

import type {
  EagleviewOrder,
  EagleviewOrderStatus,
  EagleviewProductId,
} from "@/lib/eagleview";

export type { EagleviewOrder, EagleviewOrderStatus, EagleviewProductId };

export interface ReturningClientLead {
  id: string;
  opportunityId: string;
  jobId: string | null;
  contactId: string | null;
  previousJobId: string | null;
  previousStaffId: string;
  previousStaffName: string;
  previousJobCode: string;
  completedAt: string | null;
  openedByStaffId: string;
  openedByName: string;
  status: ReturningClientLeadStatus;
  decidedByStaffId: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface CrmState {
  staff: StaffMember[];
  teams: Team[];
  googleLocations: GoogleLocation[];
  clients: Client[];
  contacts: Contact[];
  opportunities: Opportunity[];
  jobs: Job[];
  activities: Activity[];
  tasks: Task[];
  priceLists: PriceList[];
  catalog: CatalogItem[];
  estimates: Estimate[];
  estimateLines: EstimateLine[];
  estimateSignatureEvents: EstimateSignatureEvent[];
  estimateTemplates: EstimateTemplate[];
  estimateTemplateLines: EstimateTemplateLine[];
  invoices: Invoice[];
  invoiceLines: InvoiceLine[];
  payments: Payment[];
  expenses: Expense[];
  forecastedExpenses: ForecastedExpense[];
  /** Receipt categories and the QuickBooks account each one posts to. */
  expenseCategories: ExpenseCategory[];
  /** Chart of accounts the categories can post to. */
  chartAccounts: CompanyChartAccount[];
  /** One insurance claim per job: carrier, supplements, and checks. */
  jobInsurance: import("@/lib/insurance").JobInsurance[];
  /** One pay-at-close underwriting file per job: property record, liens, checklist, and risk report. */
  jobPayAtClose: import("@/lib/pay-at-close").JobPayAtClose[];
  /** One mechanic's / materialman's lien file per job. */
  jobLiens: import("@/lib/liens").JobLien[];
  /** Lien waivers received or given on a job. */
  lienWaivers: import("@/lib/liens").LienWaiver[];
  /** One commission closeout per job. */
  commissionCloseouts: import("@/lib/commission-closeout").CommissionCloseout[];
  /** Refunds requested from a job and processed in Accounting. */
  refundRequests: import("@/lib/refunds").RefundRequest[];
  /** Signed amendments to the original estimate. The sold proposal stays put. */
  changeOrders: import("@/lib/change-orders").ChangeOrder[];
  changeOrderLines: import("@/lib/change-orders").ChangeOrderLine[];
  materialOrders: MaterialOrder[];
  materialOrderLines: MaterialOrderLine[];
  materialOrderTemplates: MaterialOrderTemplate[];
  materialOrderTemplateLines: MaterialOrderTemplateLine[];
  qbVendors: QbVendor[];
  vendorProfiles: VendorProfile[];
  vendorFeedback: VendorFeedback[];
  vendorPrices: VendorPrice[];
  qbReviewComments: QbReviewComment[];
  events: ScheduleEvent[];
  photos: JobPhoto[];
  photoAuditEvents: PhotoAuditEvent[];
  companyAuditEvents: CompanyAuditEvent[];
  jobFiles: JobFile[];
  estimateFiles: EstimateFile[];
  invoiceFiles: InvoiceFile[];
  companyFiles: CompanyFile[];
  photoReports: PhotoReport[];
  calendarAccounts: CalendarAccount[];
  calendarShares: CalendarShare[];
  gmailAccounts: GmailAccount[];
  gmailMessages: GmailMessage[];
  trainingProgress: TrainingProgress[];
  trainingBulletins: TrainingBulletin[];
  messages: TextMessage[];
  companyProfiles: CompanyProfile[];
  messageThreadMembers: MessageThreadMember[];
  messageThreadOpens: MessageThreadOpen[];
  returningClientLeads: ReturningClientLead[];
  eagleviewOrders: EagleviewOrder[];
  automations: import("@/lib/automations").Automation[];
  automationRuns: import("@/lib/automations").AutomationRun[];
  automationTemplates: import("@/lib/automations").AutomationTemplate[];
}

export const STAGE_LABELS: Record<PipelineStage, string> = {
  pursuing: "Lead",
  estimating: "Supplementing",
  inspection: "Inspection",
  bid_submitted: "Proposal sent",
  interview: "Follow-up",
  supplementing: "Supplementing",
  awarded: "Job Sold",
  lost: "Lost",
  unqualified: "Unqualified",
};

/** Pursuit stages shown in pickers. Older `estimating` rows display as Supplementing. */
export const SELECTABLE_PIPELINE_STAGES = PIPELINE_STAGES.filter(
  (stage) => stage !== "estimating",
);

export const STAGE_PROBABILITY: Record<PipelineStage, number> = {
  pursuing: 15,
  estimating: 30,
  inspection: 30,
  bid_submitted: 45,
  interview: 65,
  supplementing: 80,
  awarded: 100,
  lost: 0,
  unqualified: 0,
};

/** Lost or unqualified: off the open pipeline. Delete is a separate trash action. */
export function isShelvedStage(stage: string | null | undefined) {
  return stage === "lost" || stage === "unqualified";
}

/**
 * Close rate is won ÷ (won + lost).
 * Callers must leave unqualified leads out of both counts so they do not lower the percentage.
 */
export function closingRate(won: number, lost: number) {
  const decided = won + lost;
  return decided > 0 ? won / decided : 0;
}

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  precon: "Preconstruction",
  in_progress: "In progress",
  punch: "Punch list",
  complete: "Complete",
  on_hold: "On hold",
};

export const JOB_MARKET_LABELS: Record<JobMarket, string> = {
  residential: "Residential",
  commercial: "Commercial",
};

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  restoration: "Restoration",
  remodel: "Remodel",
  roofing: "Roofing",
  exterior: "Exterior / windows",
  addition: "Addition",
  commercial: "Commercial",
  multifamily: "Multifamily",
  healthcare: "Healthcare",
  education: "Education",
  industrial: "Industrial",
  hospitality: "Hospitality",
  civic: "Civic",
  tenant_improvement: "Tenant improvement",
};

export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  insurance_claim: "Insurance claim",
  fixed_price: "Fixed price",
  time_and_materials: "Time & materials",
  design_bid_build: "Design-bid-build",
  cm_at_risk: "CM at risk",
  design_build: "Design-build",
  gc_mp: "GC / MP",
};

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  owner: "Owner / company",
  developer: "Developer",
  public: "Public agency",
  healthcare_system: "Health system",
  architect: "Architect",
  insurance: "Insurance / adjuster",
  realtor: "Realtor",
  trade_partner: "Trade partner",
};

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  note: "Note",
  call: "Call",
  email: "Email",
  meeting: "Meeting",
  site_walk: "Site walk",
  stage_change: "Stage change",
  audit: "Audit",
  text: "Text",
};

export const CATALOG_KIND_LABELS: Record<CatalogKind, string> = {
  labor: "Labor",
  material: "Material",
  equipment: "Equipment",
  allowance: "Allowance",
  subcontract: "Subcontract",
};

export const ESTIMATE_STATUS_LABELS: Record<EstimateStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  viewed: "Viewed",
  accepted: "Accepted",
  declined: "Declined",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  partial: "Partial",
  paid: "Paid",
  overdue: "Overdue",
  void: "Void",
};

export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  site_walk: "Site walk",
  pre_bid: "Pre-bid",
  inspection: "Inspection",
  production: "Install",
  repair: "Repair",
  meeting: "Meeting",
  punch: "Punch",
};

export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  before: "Before",
  progress: "Progress",
  after: "After",
  issue: "Issue",
};

export const QB_SYNC_STATUS_LABELS: Record<QbSyncStatus, string> = {
  not_in_qb: "Needs review",
  queued: "Queued for QuickBooks",
  entered: "Entered in QuickBooks",
  error: "QuickBooks rejected",
  returned: "Returned to PM",
};

export const EXPENSE_ACCOUNT_LABELS: Record<ExpenseAccount, string> = {
  materials: "Job materials",
  subcontractors: "Subcontractors",
  equipment_rental: "Equipment rental",
  dumpsters: "Dumpsters / disposal",
  permits: "Permits & fees",
  labor: "Direct labor",
  fuel: "Fuel",
  office: "Office / overhead",
  insurance: "Insurance",
  other: "Other",
};

export const EXPENSE_METHOD_LABELS: Record<ExpenseMethod, string> = {
  charge_account: "Charge account",
  receipt: "Receipt",
  reimbursement: "Reimbursement",
  credit_card: "Credit card",
  debit: "Debit card",
  check: "Check",
  ach: "ACH",
  cash: "Cash",
};

export const NORTHLINE_TEAMS: Team[] = [
  { id: "team_field", name: "Field operations", leadStaffId: "staff_luis" },
  { id: "team_pursuits", name: "Healthcare & interiors", leadStaffId: "staff_maya" },
];

export const NORTHLINE_STAFF: StaffMember[] = [
  {
    id: "staff_jordan",
    name: "Jordan Hale",
    title: "Company admin",
    role: "company_admin",
    teamId: null,
    initials: "JH",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "jordan.hale",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_priya",
    name: "Priya Shah",
    title: "Director of Business Development",
    role: "business_development",
    teamId: null,
    initials: "PS",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "priya.shah",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_claire",
    name: "Claire Duvall",
    title: "Business development",
    role: "business_development",
    teamId: null,
    initials: "CD",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "claire.duvall",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_luis",
    name: "Luis Ortega",
    title: "Team lead, Field operations",
    role: "team_lead",
    teamId: "team_field",
    initials: "LO",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "luis.ortega",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_maya",
    name: "Maya Chen",
    title: "Team administrator, Healthcare & interiors",
    role: "team_admin",
    teamId: "team_pursuits",
    initials: "MC",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "maya.chen",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_elena",
    name: "Elena Voss",
    title: "Project manager",
    role: "project_manager",
    teamId: "team_field",
    initials: "EV",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "elena.voss",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_tom",
    name: "Tom Brennan",
    title: "Superintendent",
    role: "superintendent",
    teamId: "team_field",
    initials: "TB",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "tom.brennan",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
  {
    id: "staff_nora",
    name: "Nora Keene",
    title: "Controller",
    role: "accountant",
    teamId: null,
    initials: "NK",
    email: "",
    phone: "",
    emailSignature: "",
    cardSlug: "nora.keene",
    locked: false,
    restricted: false,
    manageAutomations: false,
    inviteExpiresAt: null,
    inviteToken: null,
  },
];

export const TEAM = NORTHLINE_STAFF.map((member) => member.name);

export function isNorthlineDemoName(name: string) {
  const needle = name.trim().toLowerCase();
  if (!needle) return false;
  return NORTHLINE_STAFF.some((member) => member.name.toLowerCase() === needle);
}

export function staffByName(name: string, roster: StaffMember[] = NORTHLINE_STAFF) {
  return roster.find((member) => member.name === name);
}

export function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "TR";
}
