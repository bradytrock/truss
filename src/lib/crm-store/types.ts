import { type JobDraft } from "@/lib/job-record";
import { type CatalogImportDraft } from "@/lib/catalog-csv";
import {
  type HubSpotDealDraft,
  type HubSpotImportResult
} from "@/lib/hubspot-import";
import {
  type HubSpotContactDraft,
  type HubSpotContactsImportResult
} from "@/lib/hubspot-contacts-import";
import {
  type ChangeOrder,
  type ChangeOrderLine
} from "@/lib/change-orders";
import {
  type HomeownerSigner
} from "@/lib/estimate-signers";
import {
  type WorkColumn
} from "@/lib/work-board";
import { type Automation } from "@/lib/automations";
import type { CategoryDraft, ChartDraft } from "@/lib/expense-categories";
import type { CompanyChartAccount, ExpenseCategory } from "@/lib/types";
import {
  type JobInsurance
} from "@/lib/insurance";
import {
  type JobPayAtClose
} from "@/lib/pay-at-close";
import {
  type JobLien,
  type LienWaiver
} from "@/lib/liens";
import {
  type CloseoutReviewPatch,
  type CommissionCloseout,
  type VentCloseoutInput
} from "@/lib/commission-closeout";
import {
  type RefundDestination,
  type RefundRequest
} from "@/lib/refunds";
import {
  type ActivityType, type Client,
  type CatalogItem,
  type CatalogKind,
  type CompanySettings, type Contact,
  type CrmState,
  type CurrentUser,
  type Estimate,
  type EstimateLine, type EstimateTemplate,
  type EstimateTemplateLine,
  type Invoice,
  type Job,
  type JobPhoto,
  type JobFile,
  type EstimateFile,
  type InvoiceFile,
  type CompanyFile,
  type CompanyFileCategory,
  type CompanyAuditAction,
  type CompanyAuditEntityType,
  type CompanyAuditEvent,
  type Opportunity,
  type PhotoCategory,
  type PhotoReport,
  type PipelineStage,
  type PriceList,
  type ScheduleEvent,
  type SeatRole,
  type StaffMember,
  type Task,
  type TaskDraft,
  type GoogleLocation,
  type Team, type TrainingProgress,
  type Expense,
  type ForecastedExpense,
  type ExpenseMethod,
  type MaterialOrder,
  type MaterialOrderLine,
  type MaterialOrderTemplate,
  type MaterialOrderTemplateLine,
  type InvoiceLine,
  type Payment,
  type QbReviewComment,
  type VendorFeedback,
  type VendorPrice,
  type VendorProfile,
  type QbReviewIntent,
  type QbReviewKind,
  type QbSyncStatus, type GmailMessage
} from "@/lib/types";
import {
  type QuizKind
} from "@/lib/training/engine";
import {
  type ReturningClientMatch
} from "@/lib/returning-client";
import { type CustomerRecord } from "@/lib/parties";

export type LiveStatus = "offline" | "connecting" | "live";

/** Which company image an upload replaces: paperwork, the card logo, or the card header. */
export type CompanyLogoSlot = "document" | "card" | "header";

export type CrmContextValue = CrmState & {
  user: CurrentUser;
  viewer: StaffMember | undefined;
  effectiveStaff: StaffMember | undefined;
  impersonatedStaff: StaffMember | undefined;
  loginAsOptions: StaffMember[];
  scopeLabel: string;
  teamMembers: string[];
  book: CrmState;
  configured: boolean;
  hydrated: boolean;
  hydrateError: string | null;
  messagesReady: boolean;
  messagesError: string | null;
  liveStatus: LiveStatus;
  switchSeat: (staffId: string) => void;
  loginAs: (staffId: string) => void;
  stopLoginAs: () => void;
  getClient: (id: string | null | undefined) => Client | undefined;
  getContact: (id: string | null | undefined) => Contact | undefined;
  customerName: (record: CustomerRecord) => string;
  getOpportunity: (id: string) => Opportunity | undefined;
  getJob: (id: string) => Job | undefined;
  getEstimate: (id: string) => Estimate | undefined;
  getInvoice: (id: string) => Invoice | undefined;
  getMaterialOrder: (id: string) => MaterialOrder | undefined;
  getMaterialOrderTemplate: (id: string) => MaterialOrderTemplate | undefined;
  jobForOpportunity: (opportunityId: string) => Job | undefined;
  company: CompanySettings;
  canEditCompany: boolean;
  updateCompany: (settings: CompanySettings) => Promise<boolean>;
  uploadCompanyLogo: (file: File, slot?: CompanyLogoSlot) => Promise<CompanySettings | null>;
  removeCompanyLogo: (slot?: CompanyLogoSlot) => Promise<boolean>;
  inviteStaff: (input: {
    name: string;
    email: string;
    role: SeatRole;
    title?: string;
    phone?: string;
    teamId?: string | null;
  }) => Promise<{ member: StaffMember; inviteUrl: string | null } | null>;
  inviteStaffMany: (
    rows: Array<{
      name: string;
      email: string;
      role: SeatRole;
      title?: string;
      teamId?: string | null;
    }>,
  ) => Promise<Array<{ member: StaffMember; inviteUrl: string | null }>>;
  updateStaffAccount: (
    id: string,
    patch: Partial<
      Pick<
        StaffMember,
        | "name"
        | "title"
        | "role"
        | "email"
        | "phone"
        | "emailSignature"
        | "monthlySalesQuota"
          | "photoUrl"
        | "photoStoragePath"
        | "cardHeaderUrl"
        | "cardHeaderStoragePath"
        | "googleLocationId"
        | "locked"
        | "restricted"
        | "manageAutomations"
          | "teamId"
          | "teamIds"
          | "cardSlug"
          | "cardSlugAliases"
          | "notificationGroups"
        >
      >,
    ) => Promise<boolean>;
  saveAutomation: (input: Partial<Automation> & Pick<Automation, "name" | "triggerKind" | "actions">) => Promise<Automation | null>;
  setAutomationEnabled: (id: string, enabled: boolean) => Promise<boolean>;
  confirmAutomationRun: (id: string) => Promise<boolean>;
  skipAutomationRun: (id: string) => Promise<boolean>;
  testAutomation: (id: string, jobId: string) => Promise<string | null>;
  uploadStaffPhoto: (staffId: string, file: File) => Promise<boolean>;
  removeStaffPhoto: (staffId: string) => Promise<boolean>;
  uploadStaffCardHeader: (staffId: string, file: File) => Promise<boolean>;
  removeStaffCardHeader: (staffId: string) => Promise<boolean>;
  addGoogleLocation: (input: { name: string; reviewUrl: string }) => Promise<GoogleLocation | null>;
  updateGoogleLocation: (
    id: string,
    patch: { name?: string; reviewUrl?: string; isDefault?: boolean },
  ) => Promise<boolean>;
  removeGoogleLocation: (id: string) => Promise<boolean>;
  addTeam: (input: { name: string; leadStaffId?: string | null }) => Promise<Team | null>;
  updateTeam: (id: string, patch: { name?: string; leadStaffId?: string | null }) => Promise<boolean>;
  removeTeam: (id: string) => Promise<boolean>;
  refreshStaffInvite: (id: string) => Promise<string | null>;
  removeStaff: (id: string, reassignTo?: string | null) => Promise<boolean>;
  revokeStaffInvite: (id: string) => Promise<boolean>;
  moveOpportunity: (
    id: string,
    stage: PipelineStage,
    lostReason?: string,
    extras?: { contractValue?: number; street?: string; city?: string; state?: string; postalCode?: string }
  ) => Promise<Job | null>;
  moveWork: (jobId: string, column: WorkColumn) => Promise<void>;
  updateOpportunity: (id: string, patch: Partial<Opportunity>) => Promise<boolean>;
  assignOpportunityOwner: (id: string, staffId: string) => Promise<boolean>;
  fileReturningClientNotice: (input: {
    opportunityId: string;
    jobId: string | null;
    contactId: string | null;
    previous: ReturningClientMatch;
    assigneeId?: string | null;
  }) => Promise<void>;
  decideReturningClientLead: (
    noticeId: string,
    decision: "take" | "decline" | "reassigned" | "kept" | "dismiss",
  ) => Promise<void>;
  decideJobCodeReview: (
    jobId: string,
    decision: "redo" | "keep" | "change",
    code?: string,
  ) => Promise<boolean>;
  updateJob: (id: string, patch: Partial<Job>, options?: { skipAudit?: boolean }) => Promise<boolean>;
  deleteJob: (id: string, reason: string) => Promise<boolean>;
  restoreJob: (id: string) => Promise<boolean>;
  addOpportunity: (
    input: Omit<Opportunity, "id" | "code" | "createdAt" | "winProbability" | "ownerStaffId" | "market"> & {
      ownerStaffId?: string;
      market?: Opportunity["market"];
    }
  ) => Promise<Opportunity & { costingJob?: Job | null }>;
  addClient: (
    input: Omit<Client, "id"> & {
      contactName?: string;
      contactTitle?: string;
      email?: string;
      phone?: string;
      isReferralPartner?: boolean;
    }
  ) => Promise<Client>;
  /** Edit a company on file, including the parent brand it rolls up under. */
  updateClient: (id: string, patch: Partial<Omit<Client, "id">>) => Promise<boolean>;
  addContact: (input: Omit<Contact, "id">) => Promise<Contact>;
  updateContact: (id: string, patch: Partial<Omit<Contact, "id">>) => Promise<boolean>;
  addJob: (input: Omit<JobDraft, "id" | "ownerStaffId"> & { ownerStaffId?: string }) => Promise<Job>;
  addActivity: (input: {
    entityType: "opportunity" | "job" | "client";
    entityId: string;
    type: ActivityType;
    body: string;
    mentionedStaffIds?: string[];
    resendId?: string;
    emailStatus?: string;
  }) => Promise<boolean>;
  sendTextMessage: (input: {
    to: string;
    content: string;
    jobId?: string | null;
    contactId?: string | null;
    opportunityId?: string | null;
    name?: string;
    effect?: string;
    replyToHandle?: string;
  }) => Promise<boolean>;
  reactToText: (input: {
    to: string;
    handle: string;
    emoji: string;
    preview: string;
    jobId?: string | null;
    contactId?: string | null;
    opportunityId?: string | null;
    name?: string;
  }) => Promise<boolean>;
  unsendText: (input: { to: string; handle: string }) => Promise<boolean>;
  logOutboundText: (input: {
    to: string;
    content: string;
    jobId?: string | null;
    contactId?: string | null;
    opportunityId?: string | null;
    name?: string;
    handle?: string;
    kind?: string;
    detail?: string;
  }) => Promise<void>;
  logOutboundEmail: (input: {
    to: string;
    subject: string;
    url: string;
    jobId?: string | null;
    contactId?: string | null;
    opportunityId?: string | null;
    name?: string;
    resendId?: string;
    emailStatus?: string;
    error?: string;
  }) => Promise<void>;
  refreshEmailStatuses: (activityIds: string[]) => Promise<boolean>;
  markThreadOpened: (threadKey: string) => Promise<void>;
  addThreadMember: (threadKey: string, profileId: string) => Promise<boolean>;
  removeThreadMember: (threadKey: string, profileId: string) => Promise<boolean>;
  toggleTask: (id: string) => Promise<void>;
  addTask: (input: TaskDraft) => Promise<Task | null>;
  updateTask: (id: string, patch: Partial<Omit<Task, "id">>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  addEstimate: (input: {
    name: string;
    clientId: string | null;
    opportunityId: string | null;
    jobId: string | null;
    contactId?: string | null;
    notes?: string;
    validUntil?: string | null;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    intro?: string;
    terms?: string;
    market?: Opportunity["market"];
    templateId?: string | null;
    contractTypeId?: string | null;
  }) => Promise<Estimate>;
  updateEstimate: (id: string, patch: Partial<Estimate>) => Promise<void>;
  sendEstimate: (id: string, options?: { contractTypeId?: string | null }) => Promise<boolean | void>;
  signEstimateAsAssignee: (
    id: string,
    input: { image: string; consentText?: string },
  ) => Promise<boolean>;
  acceptEstimate: (
    id: string,
    signature?: { name: string; image: string },
    signer?: HomeownerSigner,
  ) => Promise<Estimate["status"] | null>;
  recordSignedContract: (input: {
    estimateId: string;
    jobFileId: string;
    signerName: string;
    coversBoth: boolean;
  }) => Promise<Estimate["status"] | null>;
  declineEstimate: (id: string) => Promise<void>;
  reopenEstimate: (id: string) => Promise<void>;
  markEstimateViewed: (id: string) => Promise<void>;
  ensureEstimateShareToken: (id: string) => Promise<{
    shareToken: string;
    secondShareToken: string;
    secondContactId: string | null;
  }>;
  ensureInvoiceShareToken: (id: string) => Promise<string>;
  createPortalInvite: (input: {
    contactId: string;
    jobId?: string | null;
  }) => Promise<{ url: string; token: string } | null>;
  createRealtorPortalInvite: (input: {
    contactId: string;
  }) => Promise<{ url: string; token: string } | null>;
  duplicateEstimate: (id: string) => Promise<Estimate>;
  addEstimateTemplate: (input?: {
    name?: string;
    market?: EstimateTemplate["market"];
    packageMode?: EstimateTemplate["packageMode"];
  }) => Promise<EstimateTemplate>;
  updateEstimateTemplate: (id: string, patch: Partial<EstimateTemplate>) => Promise<void>;
  removeEstimateTemplate: (id: string) => Promise<void>;
  saveEstimateAsTemplate: (estimateId: string, name: string) => Promise<EstimateTemplate>;
  addCatalogItem: (input: {
    name: string;
    description?: string;
    kind: CatalogKind;
    unit: string;
    unitCost: number;
    marginPercent?: number;
    costCode?: string;
    priceListId?: string | null;
  }) => Promise<CatalogItem>;
  updateCatalogItem: (id: string, patch: Partial<CatalogItem>) => Promise<void>;
  removeCatalogItem: (id: string) => Promise<void>;
  importCatalogItems: (
    rows: CatalogImportDraft[],
    priceListId?: string | null,
  ) => Promise<{ added: number; updated: number }>;
  /**
   * Bring HubSpot deals in as contacts, leads, and jobs. Silent on purpose: no
   * lead-assigned email, no automation events, no returning-client notices, no
   * texts. Every record lands on the seat the Verify step chose.
   */
  importHubSpotDeals: (
    drafts: HubSpotDealDraft[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<HubSpotImportResult>;
  /**
   * Bring HubSpot contacts in as people (and the companies they work for).
   * Every row carries the Referral partner toggle the Verify step chose, so
   * the relationship is tracked in the owning seat's business development
   * book. Silent: no emails, texts, tasks, or automations.
   */
  importHubSpotContacts: (
    drafts: HubSpotContactDraft[],
    options?: { onProgress?: (done: number, total: number) => void },
  ) => Promise<HubSpotContactsImportResult>;
  addPriceList: (input: {
    name: string;
    vendor?: string;
    effectiveOn: string;
    copyItems?: boolean;
    copyFromId?: string | null;
  }) => Promise<PriceList>;
  updatePriceList: (
    id: string,
    patch: Partial<Pick<PriceList, "name" | "vendor" | "effectiveOn">>,
  ) => Promise<void>;
  outdatePriceList: (id: string) => Promise<void>;
  addTemplateLineFromCatalog: (
    templateId: string,
    catalogItemId: string,
    groupName?: string,
    fields?: Partial<Pick<EstimateTemplateLine, "package">>,
  ) => Promise<void>;
  addTemplateLinesFromCatalog: (
    templateId: string,
    catalogItemIds: string[],
    groupName?: string,
    fields?: Partial<Pick<EstimateTemplateLine, "package">>,
  ) => Promise<void>;
  addCustomTemplateLine: (
    templateId: string,
    groupName?: string,
    fields?: Partial<Pick<EstimateTemplateLine, "package" | "title" | "description" | "quantity" | "unit" | "unitCost">>,
  ) => Promise<void>;
  updateTemplateLine: (id: string, patch: Partial<EstimateTemplateLine>) => Promise<void>;
  removeTemplateLine: (id: string) => Promise<void>;
  reorderTemplateLine: (id: string, direction: "up" | "down") => Promise<void>;
  getEstimateTemplate: (id: string) => EstimateTemplate | undefined;
  addEstimateLineFromCatalog: (
    estimateId: string,
    catalogItemId: string,
    groupName?: string,
    fields?: Partial<Pick<EstimateLine, "package" | "sortOrder">>
  ) => Promise<EstimateLine | undefined>;
  addEstimateLinesFromCatalog: (
    estimateId: string,
    catalogItemIds: string[],
    groupName?: string,
    fields?: Partial<Pick<EstimateLine, "package">>
  ) => Promise<EstimateLine[]>;
  addCustomEstimateLine: (
    estimateId: string,
    groupName?: string,
    fields?: Partial<
      Pick<
        EstimateLine,
        | "package"
        | "title"
        | "description"
        | "quantity"
        | "unit"
        | "unitCost"
        | "optional"
        | "selected"
        | "taxable"
        | "catalogItemId"
      >
    >,
  ) => Promise<EstimateLine | undefined>;
  updateEstimateLine: (id: string, patch: Partial<EstimateLine>) => Promise<void>;
  removeEstimateLine: (id: string) => Promise<void>;
  reorderEstimateLine: (id: string, direction: "up" | "down") => Promise<void>;
  convertEstimateToInvoice: (estimateId: string) => Promise<Invoice>;
  createInvoiceDraw: (input: {
    estimateId: string;
    kind: "deposit" | "progress" | "final";
    amount: number;
    title?: string;
    description?: string;
    name?: string;
    dueAt?: string | null;
    percent?: number | null;
    clientRequestId?: string;
  }) => Promise<Invoice>;
  getChangeOrder: (id: string) => ChangeOrder | undefined;
  addChangeOrder: (jobId: string) => Promise<ChangeOrder>;
  updateChangeOrder: (id: string, patch: Partial<ChangeOrder>) => Promise<void>;
  addChangeOrderLine: (
    changeOrderId: string,
    input?: Partial<Pick<ChangeOrderLine, "title" | "description" | "quantity" | "unit" | "unitCost" | "taxable" | "catalogItemId">>,
  ) => Promise<ChangeOrderLine | null>;
  addChangeOrderLineFromCatalog: (changeOrderId: string, catalogItemId: string) => Promise<ChangeOrderLine | null>;
  updateChangeOrderLine: (id: string, patch: Partial<ChangeOrderLine>) => Promise<void>;
  removeChangeOrderLine: (id: string) => Promise<void>;
  sendChangeOrder: (id: string) => Promise<string | null>;
  acceptChangeOrder: (id: string, signature: { name: string; image: string }) => Promise<boolean>;
  declineChangeOrder: (id: string) => Promise<void>;
  voidChangeOrder: (id: string) => Promise<void>;
  reopenChangeOrder: (id: string) => Promise<void>;
  convertChangeOrderToInvoice: (id: string) => Promise<Invoice | null>;
  addInvoice: (input: {
    name: string;
    clientId: string | null;
    jobId: string | null;
    dueAt: string | null;
    notes?: string;
    terms?: string;
  }) => Promise<Invoice>;
  updateInvoice: (id: string, patch: Partial<Invoice>) => Promise<void>;
  sendInvoice: (id: string, options?: { contractTypeId?: string | null }) => Promise<void>;
  voidInvoice: (id: string) => Promise<void>;
  recordPayment: (input: {
    invoiceId?: string | null;
    jobId?: string | null;
    amount: number;
    method: string;
    paidAt: string;
    reference: string;
    receiptUrl?: string;
    file?: File;
  }) => Promise<boolean>;
  addExpense: (input: {
    jobId: string | null;
    vendor: string;
    invoiceNumber?: string;
    account: string;
    amount: number;
    incurredAt: string;
    method: ExpenseMethod;
    memo: string;
    receiptUrl?: string;
    file?: File;
    extractedByAi?: boolean;
  }) => Promise<Expense | null>;
  addForecastedExpense: (input: {
    jobId: string;
    vendor: string;
    account: string;
    amount: number;
    expectedAt: string;
    memo: string;
  }) => Promise<ForecastedExpense | null>;
  removeForecastedExpense: (id: string) => Promise<boolean>;
  saveExpenseCategory: (draft: CategoryDraft) => Promise<ExpenseCategory | null>;
  removeExpenseCategory: (id: string) => Promise<boolean>;
  saveChartAccount: (draft: ChartDraft) => Promise<CompanyChartAccount | null>;
  removeChartAccount: (id: string) => Promise<boolean>;
  saveJobInsurance: (claim: JobInsurance) => Promise<JobInsurance | null>;
  saveJobPayAtClose: (record: JobPayAtClose) => Promise<JobPayAtClose | null>;
  saveJobLien: (record: JobLien) => Promise<JobLien | null>;
  saveLienWaiver: (waiver: LienWaiver, file?: File | null) => Promise<LienWaiver | null>;
  deleteLienWaiver: (id: string) => Promise<boolean>;
  submitCommissionCloseout: (
    jobId: string,
    notes?: string,
    vents?: VentCloseoutInput,
  ) => Promise<CommissionCloseout | null>;
  saveCommissionCloseoutReview: (id: string, patch: CloseoutReviewPatch) => Promise<CommissionCloseout | null>;
  returnCommissionCloseout: (id: string, note: string) => Promise<CommissionCloseout | null>;
  releaseCommissionCloseout: (
    id: string,
    staffId: string,
    review?: CloseoutReviewPatch,
  ) => Promise<CommissionCloseout | null>;
  markCommissionPayout: (id: string) => Promise<CommissionCloseout | null>;
  requestRefund: (input: {
    jobId: string;
    paymentId: string;
    amount: number;
    reason: string;
    note: string;
    destination: RefundDestination;
    feeCoveredByCompany: boolean;
    attachmentName?: string;
    attachmentUrl?: string;
  }) => Promise<RefundRequest | null>;
  withdrawRefund: (id: string) => Promise<RefundRequest | null>;
  decideRefund: (
    id: string,
    decision: "approve" | "deny",
    denyReason?: string,
  ) => Promise<RefundRequest | null>;
  advanceRefund: (id: string, step: "processing" | "refunded") => Promise<RefundRequest | null>;
  askRefundQuestion: (id: string, body: string) => Promise<RefundRequest | null>;
  addMaterialOrder: (input: {
    jobId: string;
    /** Client UUID for idempotent create retries (web and mobile). */
    id?: string;
    vendor?: string;
    notes?: string;
    neededBy?: string | null;
    templateId?: string | null;
    estimateId?: string | null;
  }) => Promise<MaterialOrder>;
  updateMaterialOrder: (id: string, patch: Partial<MaterialOrder>) => Promise<boolean>;
  applyMaterialOrderTemplate: (orderId: string, templateId: string) => Promise<MaterialOrderLine[]>;
  addMaterialOrderLineFromCatalog: (orderId: string, catalogItemId: string) => Promise<MaterialOrderLine | undefined>;
  addCustomMaterialOrderLine: (orderId: string) => Promise<MaterialOrderLine | undefined>;
  updateMaterialOrderLine: (id: string, patch: Partial<MaterialOrderLine>) => Promise<void>;
  removeMaterialOrderLine: (id: string) => Promise<void>;
  addMaterialOrderTemplate: (input?: { name?: string }) => Promise<MaterialOrderTemplate>;
  updateMaterialOrderTemplate: (id: string, patch: Partial<MaterialOrderTemplate>) => Promise<void>;
  removeMaterialOrderTemplate: (id: string) => Promise<void>;
  saveMaterialOrderAsTemplate: (orderId: string, name: string) => Promise<MaterialOrderTemplate>;
  addMaterialOrderTemplateLineFromCatalog: (templateId: string, catalogItemId: string) => Promise<MaterialOrderTemplateLine | undefined>;
  addCustomMaterialOrderTemplateLine: (templateId: string) => Promise<MaterialOrderTemplateLine | undefined>;
  updateMaterialOrderTemplateLine: (id: string, patch: Partial<MaterialOrderTemplateLine>) => Promise<void>;
  removeMaterialOrderTemplateLine: (id: string) => Promise<void>;
  updateExpense: (id: string, patch: Partial<Expense>) => Promise<boolean>;
  updatePayment: (id: string, patch: Partial<Payment>) => Promise<boolean>;
  settlePendingPayment: (id: string, next: "posted" | "rejected") => Promise<boolean>;
  updateInvoiceLine: (id: string, patch: Partial<InvoiceLine>) => Promise<boolean>;
  addInvoiceLineFromCatalog: (
    invoiceId: string,
    catalogItemId: string,
    fields?: { sortOrder?: number },
  ) => Promise<InvoiceLine | undefined>;
  addInvoiceLinesFromCatalog: (invoiceId: string, catalogItemIds: string[]) => Promise<InvoiceLine[]>;
  addCustomInvoiceLine: (
    invoiceId: string,
    fields?: Partial<Pick<InvoiceLine, "quantity" | "unit" | "unitCost">> & {
      title?: string;
      description?: string;
    },
  ) => Promise<InvoiceLine | undefined>;
  removeInvoiceLine: (id: string) => Promise<void>;
  reorderInvoiceLine: (id: string, direction: "up" | "down") => Promise<void>;
  setQbStatus: (
    kind: "invoice" | "payment" | "expense",
    id: string,
    status: QbSyncStatus,
  ) => Promise<boolean>;
  addQbReviewComment: (input: {
    kind: QbReviewKind;
    recordId: string;
    body: string;
    intent?: QbReviewIntent;
    mentionedStaffIds?: string[];
  }) => Promise<QbReviewComment | null>;
  ensureVendorProfile: (name: string) => Promise<VendorProfile | null>;
  updateVendorProfileNotes: (name: string, notes: string) => Promise<VendorProfile | null>;
  addVendorFeedback: (name: string, body: string) => Promise<VendorFeedback | null>;
  removeVendorFeedback: (id: string) => Promise<void>;
  addVendorPrice: (name: string, input: { name: string; unit?: string; unitCost?: number; notes?: string }) => Promise<VendorPrice | undefined>;
  updateVendorPrice: (id: string, patch: Partial<VendorPrice>) => Promise<void>;
  removeVendorPrice: (id: string) => Promise<void>;
  addScheduleEvent: (input: Omit<ScheduleEvent, "id">) => Promise<ScheduleEvent>;
  updateScheduleEvent: (id: string, patch: Partial<Omit<ScheduleEvent, "id">>) => Promise<ScheduleEvent>;
  deleteScheduleEvent: (id: string) => Promise<void>;
  linkDemoCalendar: () => Promise<void>;
  markCalendarLinked: (staffId: string, googleEmail: string, source: "google" | "demo") => Promise<void>;
  disconnectCalendar: () => Promise<void>;
  setShareWithTeam: (shareWithTeam: boolean) => Promise<void>;
  setCalendarShare: (viewerStaffId: string, shared: boolean) => Promise<void>;
  loadSampleInbox: () => Promise<void>;
  markGmailLinked: (staffId: string, googleEmail: string, source: "google" | "demo") => Promise<void>;
  disconnectGmail: () => Promise<void>;
  mergeGmailMessages: (messages: GmailMessage[]) => void;
  tagGmailThread: (threadId: string, jobId: string | null) => Promise<void>;
  tagGmailPeople: (
    threadId: string,
    input: { contactId?: string | null; relatedContactIds?: string[] },
  ) => Promise<void>;
  sendGmailMessage: (input: {
    to: string;
    subject: string;
    body: string;
    threadId?: string | null;
    jobId?: string | null;
    contactId?: string | null;
  }) => Promise<{ ok: boolean; threadId?: string }>;
  progressFor: (staffId: string) => TrainingProgress;
  markLessonRead: (chapterId: string, index: number) => Promise<void>;
  submitQuiz: (input: {
    kind: QuizKind;
    chapterId: string | null;
    score: number;
    correct: number;
    total: number;
  }) => Promise<TrainingProgress>;
  addTrainingBulletin: (title: string, body: string) => Promise<void>;
  addJobPhoto: (input: {
    jobId: string;
    caption: string;
    category: PhotoCategory;
    takenAt: string;
    imageUrl?: string;
    file?: File;
  }) => Promise<JobPhoto | null>;
  /** Replace the visible image after markup. Keeps the original Backblaze object. */
  updateJobPhoto: (id: string, input: { file: File }) => Promise<boolean>;
  /** Save caption, tag, or crew notes without replacing the file. */
  patchJobPhoto: (
    id: string,
    input: { caption?: string; category?: PhotoCategory; notes?: string },
  ) => Promise<boolean>;
  /** Soft-delete a job photo from the UI. Never removes the Backblaze object. */
  deleteJobPhoto: (id: string) => Promise<boolean>;
  /** Restore a soft-deleted job photo from the Project Trashcan. */
  restoreJobPhoto: (id: string) => Promise<boolean>;
  /** Undo a company audit event when the change is reversible. */
  revertCompanyAudit: (eventId: string) => Promise<boolean>;
  /** Record a company audit event (mutations, opens, views, uploads, shares, auth). */
  logAudit: (input: {
    entityType: CompanyAuditEntityType;
    entityId: string;
    action: CompanyAuditAction;
    before?: unknown;
    after?: unknown;
    summary?: string;
    label?: string;
    detail?: string;
    relatedJobId?: string | null;
    relatedOpportunityId?: string | null;
    revertOfEventId?: string | null;
  }) => Promise<CompanyAuditEvent | null>;
  addJobFiles: (jobId: string, files: File[]) => Promise<JobFile[]>;
  deleteJobFile: (id: string) => Promise<boolean>;
  /** Mint or return an existing public share link for one job file. */
  shareJobFile: (id: string) => Promise<string | null>;
  revokeJobFileShare: (id: string) => Promise<boolean>;
  addEstimateFiles: (estimateId: string, files: File[]) => Promise<EstimateFile[]>;
  deleteEstimateFile: (id: string) => Promise<boolean>;
  attachCompanyFileToEstimate: (
    estimateId: string,
    companyFileId: string,
  ) => Promise<EstimateFile | null>;
  addInvoiceFiles: (invoiceId: string, files: File[]) => Promise<InvoiceFile[]>;
  deleteInvoiceFile: (id: string) => Promise<boolean>;
  attachCompanyFileToInvoice: (
    invoiceId: string,
    companyFileId: string,
  ) => Promise<InvoiceFile | null>;
  addCompanyFiles: (
    files: File[],
    options?: { category?: CompanyFileCategory; notes?: string },
  ) => Promise<CompanyFile[]>;
  updateCompanyFile: (
    id: string,
    patch: { name?: string; category?: CompanyFileCategory; notes?: string },
  ) => Promise<boolean>;
  deleteCompanyFile: (id: string) => Promise<boolean>;
  /** Copy a company directory file onto a job as a new job_file. */
  attachCompanyFileToJob: (jobId: string, companyFileId: string) => Promise<JobFile | null>;
  addPhotoReport: (report: PhotoReport) => Promise<PhotoReport>;
  updatePhotoReport: (id: string, patch: Partial<Omit<PhotoReport, "id" | "jobId" | "createdAt">>) => Promise<boolean>;
  deletePhotoReport: (id: string) => Promise<boolean>;
  ensurePageShareToken: (id: string) => Promise<string>;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
};
