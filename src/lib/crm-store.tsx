"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  allocateEstimateNumber,
  claimEstimateNumber,
  isDuplicateEstimateNumber,
} from "@/lib/document-numbers";
import { isMissingEmailDeliveryColumn, outboundEmailActivityBody } from "@/lib/email-status";
import { derivedInvoiceStatus, nextNumber } from "@/lib/money";
import { isPendingPayment, roundCents } from "@/lib/payment-posting";
import {
  applyDeferredBook,
  fetchCompanyBook,
  isTransientRequestError,
  loadCompanyBook,
  TEXTS_UNAVAILABLE,
} from "@/lib/supabase/load-book";
import { changedRowId, liveRefreshDecision } from "@/lib/supabase/local-writes";
import {
  asAuditState,
  canRevertCompanyAudit,
  changedAuditFields,
  mapCompanyAuditEvent,
  pickAuditFields,
  summarizeAuditChange,
} from "@/lib/company-audit";
import type { Database, Json } from "@/lib/supabase/database.types";
import { retireDemoStaff, scrubNorthlineCrewFromJobs } from "@/lib/supabase/retire-demo-staff";
import { isRequiredClientId, requiredClientIdMessage, isMissingEstimateWriter, missingEstimateWriterMessage, isMissingEstimateLinePhotos, missingEstimateLinePhotosMessage, isMissingEstimatePackages, missingEstimatePackagesMessage, isMissingEstimateTemplatePackages, missingEstimateTemplatePackagesMessage, isRestrictedEstimatePackage, restrictedEstimatePackageMessage, isMissingEstimateLumpSum, missingEstimateLumpSumMessage, isMissingEstimateMargin, missingEstimateMarginMessage, isMissingDiscountDescription, missingDiscountDescriptionMessage, isMissingShareToken, isInvalidEnumValue, missingResidentialEnumsMessage, legacyDeliveryMethod, legacyProjectType, isMissingFinancials, missingFinancialsMessage, isMissingOriginator, missingOriginatorMessage, isMissingPrimaryContactColumn, missingPrimaryContactMessage, missingJobOverviewMessage, isMissingMarketColumn, missingMarketMessage, isMissingPrimaryPhotoColumn, missingPrimaryPhotoMessage, isMissingLogoColumn, missingLogoMessage, isMissingCompanyDocumentTermsColumns, isMissingInvoiceTermsColumn, missingDocumentTermsMessage, isMissingSignatureColumn, missingSignatureMessage, isMissingSignedContractColumn, missingSignedContractMessage, isSignedContractFileMissing, isAmbiguousSignJobId, ambiguousSignJobIdMessage, isMissingStaffPhoneColumn, missingStaffPhoneMessage, isMissingSecondSigner, missingSecondSignerMessage, isMissingOwnerSignature, missingOwnerSignatureMessage, isMissingAssigneeSignature, missingAssigneeSignatureMessage, isMissingDeletedColumn, missingDeletedColumnMessage, isMissingPhotoCreatedBy, missingPhotoCreatedByMessage, isMissingPhotoNotes, missingPhotoNotesMessage, isMissingPhotoTrashcan, missingPhotoTrashcanMessage, isMissingCompanyAudit, missingCompanyAuditMessage, isUuidSyntaxError, looksLikeUuid, actorUuid, isMissingMessages, missingMessagesMessage, isMissingThreadMembers, isMissingThreadOpens, isMissingGmail, missingGmailMessage, isMissingJobFiles, missingJobFilesMessage, isMissingEstimateFiles, missingEstimateFilesMessage, isMissingInvoiceFiles, missingInvoiceFilesMessage, isMissingCompanyFiles, missingCompanyFilesMessage, isMissingSignerLinks, missingSignerLinksMessage, isMissingQbReview, missingQbReviewMessage, isMissingQbReviewMentions, missingQbReviewMentionsMessage, isMissingActivityMentions, missingActivityMentionsMessage, isMissingMaterialOrders, missingMaterialOrdersMessage, isMissingMaterialOrderWorkflow, missingMaterialOrderWorkflowMessage, isMissingMaterialOrderLifecycle, missingMaterialOrderLifecycleMessage, isMissingMaterialOrderNumberTrigger, missingMaterialOrderNumberTriggerMessage, isMaterialOrderIdConflict, isMissingCatalogMargin, missingCatalogMarginMessage, isMissingCatalogDescription, missingCatalogDescriptionMessage, isMissingEmailSignatureColumns, missingEmailSignatureMessage, isMissingEmailTemplates, missingEmailTemplatesMessage, isMissingPriceLists, missingPriceListsMessage, missingSignatureAuditMessage, isMissingReturningClientLeads, missingReturningClientLeadsMessage, isMissingCompanySlug, isMissingCardSlug, isReservedCompanySlugError, isDuplicateCardSlug, missingBusinessCardsMessage, isMissingCardPhotoColumns, missingCardPhotoMessage, isMissingCardHeaderColumns, missingCardHeaderMessage, isMissingPaymentReviewColumns, missingPaymentReviewMessage, isCardSlugPrivilegeError, cardSlugPrivilegeMessage, isMissingClientPortal, missingClientPortalMessage, isMissingRealtorPortal, missingRealtorPortalMessage, isMissingTaskDeskColumns, missingTaskDeskMessage, isMissingTaskAssigneesColumn, missingTaskAssigneesMessage, isMissingCompanyContractTypes, isMissingEstimateContractType, isMissingInvoiceContractType, isMissingInvoiceContractTypes, missingContractTypesMessage, missingInvoiceContractTypesMessage, isMissingPaperArchive, missingPaperArchiveMessage, isMissingJobCoords, missingStormMapMessage, isMissingVendorProfiles, missingVendorProfilesMessage, isMissingForecastedExpenses, missingForecastedExpensesMessage, isMissingExpenseCategories, missingExpenseCategoriesMessage, isMissingProjectedMargin, missingProjectedMarginMessage, isMissingJobInsurance, missingJobInsuranceMessage, isMissingJobPayAtClose, missingJobPayAtCloseMessage, isMissingCommissionCloseouts, missingCommissionCloseoutsMessage, isMissingRefundRequests, missingRefundRequestsMessage, isMissingTradesColumn, missingTradesMessage, isMissingCrmImport, missingCrmImportMessage, isMissingContactImportId, missingContactImportMessage, isMissingClientParent, missingClientParentMessage } from "@/lib/supabase/schema-errors";
import {
  eventTimesAreInvitable,
  externalInvitees,
  inviteSentCopy,
  MAX_EXTERNAL_INVITEES,
  postExternalCalendarInvite,
} from "@/lib/calendar-invite";
import {
  isMissingJobLiens,
  isMissingPriceListSupplier,
  isMissingScheduleDispatch,
  isMissingScheduleGuestInvites,
  missingJobLiensMessage,
  missingPriceListSupplierMessage,
  missingScheduleDispatchMessage,
  missingScheduleGuestInvitesMessage,
} from "@/lib/supabase/schema-errors";
import { shouldPushEventToGoogle } from "@/lib/google-calendar-sync";
import { distinctMessageHandle, isDuplicateMessageHandle, outboundMessageHandle } from "@/lib/message-handle";
import { outboundSendKey, withOutboundSendGuard } from "@/lib/outbound-send-guard";
import { companySlugIsReserved, mintCompanySlug, mintPersonCardSlug, normalizeCompanySlug, normalizePersonCardSlug } from "@/lib/card-slug";
import { serializeCardSlugAliases, takenCardSlugs } from "@/lib/profile-editor";
import { insertJobRowsWithFallbacks, insertJobWithFallbacks, jobInsertError, omitPrimaryContact } from "@/lib/supabase/job-insert";
import { newPortalToken, portalInviteExpiry, portalUrl } from "@/lib/portal";
import {
  newRealtorPortalToken,
  realtorPortalInviteExpiry,
  realtorPortalUrl,
} from "@/lib/realtor-portal";
import { newShareToken, shareUrl } from "@/lib/share";
import { claimEstimatesForJob } from "@/lib/estimate-job";
import { fillJobRecord, jobAddress, jobDraftFromOpportunity, jobForLead, jobsFromOpenLeads, parseLocation, type JobDraft, dedupeJobsByOpportunity, duplicateLeadJobs, remapDroppedJobId, jobInsertPayload, jobsFilledFromLeads, jobPatchFromLead, leadOverviewBackfill, uniqueNames } from "@/lib/job-record";
import { addressFieldsChanged, queueSatelliteMeasurement } from "@/lib/solar-measure-client";
import { livePhotos } from "@/lib/photo-trash";
import {
  amountForEstimate,
  contractValueForOpportunity,
  estimateTotals,
  fillEstimate,
  fillEstimateLine,
  invoiceLinesFromEstimate,
  linesForEstimate,
  pricedEstimatePipelineValue,
} from "@/lib/estimate-totals";
import {
  applyCompanyTermsToOpenDocuments,
  DEFAULT_INVOICE_TERMS,
  invoiceFollowsCompanyTerms,
  lockedTermsChanged,
  liveEstimateTerms,
  liveInvoiceTerms,
  mergePaymentTerms,
  resolveEstimateTerms,
  resolveInvoiceTerms,
} from "@/lib/document-terms";
import {
  companyEstimateTermsFor,
  companyInvoiceTermsFor,
  contractTypesFromCompany,
  defaultContractType,
  invoiceContractTypesFromCompany,
  suggestInvoiceContract,
  withSyncedDefaultEstimateTerms,
  withSyncedDefaultInvoiceTerms,
} from "@/lib/contract-types";
import { matchCatalogItem, type CatalogImportDraft } from "@/lib/catalog-csv";
import {
  HUBSPOT_SOURCE,
  hubspotDealExternalId,
  isReadyHubSpotDraft,
  type HubSpotDealDraft,
  type HubSpotImportResult,
} from "@/lib/hubspot-import";
import {
  isReadyHubSpotContactDraft,
  type HubSpotContactDraft,
  type HubSpotContactsImportResult,
} from "@/lib/hubspot-contacts-import";
import {
  catalogItemDescription,
  catalogProposalUnitPrice,
  clampMarginPercent,
  fillCatalogItem,
} from "@/lib/catalog-margin";
import { invoiceLineDescription } from "@/lib/line-format";
import {
  baseTotalForJob,
  changeOrderSellPrice,
  changeOrderTotals,
  invoiceLinesFromChangeOrder,
  linesForChangeOrder,
  nextChangeOrderNumber,
  revisedContractTotal,
  signedEstimateForJob,
  type ChangeOrder,
  type ChangeOrderLine,
} from "@/lib/change-orders";
import {
  dueDatePlusDays,
  invoiceDrawDefaults,
  invoiceLinesPayloadForConvert,
  parseConvertEstimateToInvoiceResult,
  parseCreateInvoiceDrawResult,
  type InvoiceDrawKind,
} from "@/lib/invoice-draw";
import { nextExpenseNumber } from "@/lib/expense-number";
import { isMissingChangeOrders, missingChangeOrdersMessage } from "@/lib/supabase/schema-errors";
import { nextLineSortOrders, selectedCatalogItems } from "@/lib/catalog-pick";
import {
  catalogForList,
  copyCatalogItemToList,
  currentPriceList,
  isLivePriceList,
  listsReplacedByNewBook,
  priceListSupplierName,
  priceListsForSupplier,
} from "@/lib/price-lists";
import {
  fillMaterialOrder,
  fillMaterialOrderLine,
  lineFromCatalogItem,
  materialOrderStatusPatch,
} from "@/lib/material-orders";
import { nextMaterialOrderNumber } from "@/lib/material-order-number";
import { applyMaterialOrderDeliverySync } from "@/lib/material-order-calendar";
import { materialOrderLinesFromEstimate } from "@/lib/material-order-from-estimate";
import { fillVendorFeedback, fillVendorPrice, fillVendorProfile, findVendorProfile, vendorProfileName } from "@/lib/vendor-profile";
import {
  fillMaterialOrderTemplate,
  fillMaterialOrderTemplateLine,
  isMissingMaterialOrderTemplates,
  materialOrderLinesFromTemplate,
  missingMaterialOrderTemplatesMessage,
  templateFromMaterialOrder,
  templateLineFromCatalogItem,
} from "@/lib/material-order-templates";
import {
  ASSIGNEE_SIGN_CONSENT_VERSION,
  assigneeSignConsentText,
  CONVERT_TO_INVOICE_BLOCK,
  estimateAssigneeNames,
  estimateNeedsSecondSignature,
  estimateReadyToInvoice,
  mintEstimateSignerTokens,
  nextEstimateSignature,
  signatureFieldsForRole,
  signingRoleForName,
  staffCanSignEstimate,
  type HomeownerSigner,
} from "@/lib/estimate-signers";
import { isSignaturePng, parseEstimateSignature } from "@/lib/estimate-signature";
import {
  PAPER_CONTRACT_CONSENT_VERSION,
  isContractScan,
  paperContractConsentText,
  paperContractPatch,
  sha256OfFileUrl,
  signedContractForFile,
} from "@/lib/signed-contract";
import {
  browserTimeZone,
  ESIGN_CONSENT_TEXT,
  ESIGN_CONSENT_VERSION,
  fillSignatureEvent,
} from "@/lib/estimate-signature-audit";
import {
  estimateFieldsFromTemplate,
  estimateLinesFromTemplate,
  fillEstimateTemplate,
  fillEstimateTemplateLine,
  isMissingEstimateTemplates,
  missingEstimateTemplatesMessage,
  templateFromEstimate,
} from "@/lib/estimate-templates";
import { serializeMeasurementKeys } from "@/lib/eagleview-formulas";
import {
  defaultTitleForRole,
  inviteExpiry,
  inviteSignupUrl,
  isDuplicateStaffEmail,
  isMissingAccountManagement,
  missingAccountManagementMessage,
  newInviteToken,
  normalizeSeatEmail,
  wouldLeaveNoAdmin,
} from "@/lib/accounts";
import { isPublicAppPath } from "@/lib/auth-paths";
import { DEMO_SCHEDULE_URL, companySubscriptionActive } from "@/lib/subscription";
import { billingEstimate, defaultTaxRateForMarket, isResidentialMarket, marketForEstimate, parseMarket, projectTypeForMarket, workMarket } from "@/lib/market";
import { logoExtension, validateLogoFile } from "@/lib/company-logo";
import { deleteViaApi, uploadViaApi } from "@/lib/storage/client-upload";
import { copyCompanyFileViaApi, documentFileRelativePath } from "@/lib/document-file-copy";
import {
  readFileDataUrl,
  withJobFileField,
  withoutJobFileId,
} from "@/lib/job-files";
import {
  columnAfterCloseoutSubmitted,
  columnAfterInspectionScheduled,
  patchForWorkColumn,
  workColumnFor,
  WORK_COLUMN_LABELS,
  type WorkColumn,
} from "@/lib/work-board";
import {
  clerkBrowserEnabled,
  clerkBrowserSignedIn,
  readBrowserSessionUser,
  signOutBrowserSession,
  waitForClerkBrowser,
} from "@/lib/clerk-browser";
import { CLERK_UNLINKED_PROFILE } from "@/lib/clerk-profile";
import { railwayDatabaseEnabled } from "@/lib/railway-rest";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { reportPermitCloseoutBlock } from "@/lib/permits";
import { readJobPermitCloseoutBlock } from "@/lib/permits-guard";
import { findStaffForProfile, isUnsignedDemo, namesMatch, staffMemberFromProfile } from "@/lib/seats";
import {
  jobPatch,
  clientPatch,
  contactPatch,
  estimatePatch,
  estimateLinePatch,
  invoicePatch,
  mapActivity,
  mapClient,
  mapCatalogItem,
  catalogPatch,
  mapPriceList,
  priceListPatch,
  mapCompany,
  mapContact,
  mapEstimate,
  mapEstimateLine,
  mapEstimateTemplate,
  estimateTemplatePatch,
  estimateTemplateLinePatch,
  mapInvoice,
  mapInvoiceLine,
  mapJob,
  mapJobPhoto,
  mapJobFile,
  mapEstimateFile,
  mapInvoiceFile,
  mapCompanyFile,
  mapPhotoReport,
  mapOpportunity,
  mapPayment,
  mapExpense,
  mapExpenseCategory,
  mapCompanyChartAccount,
  mapForecastedExpense,
  mapCommissionCloseout,
  mapRefundRequest,
  mapChangeOrder,
  mapChangeOrderLine,
  changeOrderPatch,
  changeOrderLinePatch,
  mapJobInsurance,
  mapJobPayAtClose,
  mapJobLien,
  mapLienWaiver,
  expensePatch,
  mapMaterialOrder,
  mapMaterialOrderLine,
  materialOrderPatch,
  materialOrderLegacyPatch,
  materialOrderWorkflowPatch,
  materialOrderInsert,
  materialOrderLegacyInsert,
  materialOrderWorkflowInsert,
  materialOrderLinePatch,
  mapMaterialOrderTemplate,
  mapMaterialOrderTemplateLine,
  materialOrderTemplatePatch,
  materialOrderTemplateLinePatch,
  paymentPatch,
  invoiceLinePatch,
  mapQbReviewComment,
  mapVendorFeedback,
  mapVendorPrice,
  mapVendorProfile,
  mapScheduleEvent,
  mapStaff,
  mapTask,
  taskPatch,
  mapTrainingBulletin,
  mapMessage,
  mapMessageThreadMember,
  mapMessageThreadOpen,
  mapGmailAccount,
  mapGmailMessage,
  mapReturningClientLead,
  mapAutomation,
  mapAutomationRun,
  automationInsertPayload,
  automationRunInsertPayload,
  opportunityPatch,
} from "@/lib/supabase/mappers";
import { plannedRunsForEvent, previewAutomation } from "@/lib/automations/queue";
import { validateAutomationDraft, type Automation, type AutomationEvent } from "@/lib/automations";
import { expenseRequiresJob } from "@/lib/qbwc/work";
import {
  applyCategoryEdit,
  applyChartAccountEdit,
  chartAccountsOrDefaults,
  expenseCategoriesOrDefaults,
  expenseCategoryInUse,
  installCategory,
  installChartAccount,
  isPersistedId,
  removeCategoryEdit,
  removeChartAccountEdit,
  retargetChartAccount,
  storedCategoryRows,
} from "@/lib/expense-categories";
import type { CategoryDraft, ChartDraft } from "@/lib/expense-categories";
import type { CompanyChartAccount, ExpenseCategory } from "@/lib/types";
import {
  insuranceActivityNote,
  jobInsurancePayload,
  parseDocuments,
  parseLineItems,
  parseSupplements,
  suggestClaimStatus,
  type JobInsurance,
} from "@/lib/insurance";
import {
  jobPayAtClosePayload,
  payAtCloseActivityNote,
  payAtCloseApprovalBlockers,
  type JobPayAtClose,
} from "@/lib/pay-at-close";
import {
  jobLienPayload,
  lienActivityNote,
  lienWaiverPayload,
  waiverTitle,
  withLienDeadlines,
  type JobLien,
  type LienWaiver,
} from "@/lib/liens";
import {
  buildCommissionSheet,
  canMarkCommissionPayout,
  canReviewCloseout,
  canSubmitProjectCloseout,
  CLOSEOUT_PAYOUT_TASK,
  CLOSEOUT_REVIEW_TASK,
  LEGACY_CLOSEOUT_PAYOUT_TASK,
  closeoutHasVentRecord,
  closeoutReleaseBlock,
  closeoutTaskTitle,
  commissionCloseoutPayload,
  newCommissionCloseout,
  ventComplianceBlock,
  ventSubmitBlock,
  type CloseoutReviewPatch,
  type CommissionCloseout,
  type VentCloseoutInput,
} from "@/lib/commission-closeout";
import { requestCloseoutEmail } from "@/lib/closeout-notify";
import { normalizeNotificationGroups } from "@/lib/notification-groups";
import {
  canProcessRefunds,
  cardFeeForRefund,
  isOpenRefund,
  nextRefundNumber,
  paymentHeading,
  refundApprovalChecks,
  refundDestinationLabel,
  refundDraftError,
  refundPayout,
  refundRequestPayload,
  refundableRemaining,
  type RefundDestination,
  type RefundRequest,
} from "@/lib/refunds";
import { isBusinessDevelopment } from "@/lib/bd";
import { companyFamily, companyNameKey } from "@/lib/company-groups";
import {
  NORTHLINE_COMPANY,
  isNorthlineDemoName,
  normalizeTradePatch,
  STAGE_LABELS,
  STAGE_PROBABILITY,
  isShelvedStage,
  initialsFromName,
  staffByName,
  type ActivityType,
  type CalendarAccount,
  type CalendarShare,
  type Client,
  type CatalogItem,
  type CatalogKind,
  type CompanySettings,
  type Activity,
  type Contact,
  type CrmState,
  type CurrentUser,
  type Estimate,
  type EstimateLine,
  type EstimateSignatureEvent,
  type EstimateTemplate,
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
  type Team,
  type TrainingBulletin,
  type TrainingProgress,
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
  type QbSyncStatus,
  type TextMessage,
  type GmailAccount,
  type GmailMessage,
  type ReturningClientLead,
} from "@/lib/types";
import {
  accountForStaff,
  clearLocalCalendar,
  demoGoogleEmail,
  readLocalCalendar,
  writeLocalCalendar,
} from "@/lib/calendar";
import {
  clearLocalTraining,
  readLocalTraining,
  writeLocalTraining,
} from "@/lib/training/persist";
import {
  lessonKey,
  recordAttempt,
  staffProgress,
  type QuizKind,
} from "@/lib/training/engine";
import {
  backfillRecordCodes,
  canReviewJobCodes,
  codeInsertError,
  existingRecordCodes,
  isJobCodeReviewTask,
  isJobReassigned,
  isMissingCodeColumn,
  jobCodeOwnerName,
  jobCodeReviewNotes,
  jobCodeReviewSms,
  jobCodeReviewTitle,
  missingCodeColumnMessage,
  nextJobCode,
  parseJobCodeReviewNotes,
  payloadWithoutCode,
  suggestedJobCode,
  codeReviewAudience,
} from "@/lib/job-code";
import {
  collapseSharedReviewTasks,
  encodeTaskAssignees,
  normalizeTaskAssignees,
  sharedReviewGroupId,
  taskAssignees,
} from "@/lib/task-desk";
import { formatJobSite, leadSourceLabel } from "@/lib/leads";
import { requestActivityMentionEmail } from "@/lib/activity-mention-email";
import { requestFileMentionEmail } from "@/lib/file-mention-email";
import { leadAssignNeedsEmail, requestLeadAssignNotification } from "@/lib/lead-assign-email";
import { NOTIFICATIONS_REFRESH } from "@/lib/notification-inbox";
import { channelOpen } from "@/lib/notification-prefs-api";
import { defaultEstimateValidUntil, localYmd } from "@/lib/format";
import { expensesForJob, fillPayment, fileToDataUrl, forecastedExpensesForJob, paymentsForJob } from "@/lib/job-financials";
import {
  contactForPhone,
  jobForContact,
  opportunityForContact,
  outboundActivityBody,
} from "@/lib/job-messages";
import { emailActivityBody, tagsFromAddresses } from "@/lib/job-emails";
import { appendEmailSignature, resolveEmailSignature } from "@/lib/email-signature";
import { sampleGmailMessages } from "@/lib/demo-emails";
import {
  companyAdminsForNotice,
  isOpenReturningClientStatus,
  isReturningClientTask,
  returningClientBookNotice,
  returningClientNoticeKind,
  returningClientSms,
  returningClientSmsAudience,
  returningClientTaskAssignees,
  returningClientTaskTitle,
  returningClientWhen,
  type ReturningClientMatch,
  type ReturningClientNoticeKind,
} from "@/lib/returning-client";
import { imessageEffectId, imessageEffectLabel, imessageReactionText } from "@/lib/imessage";
import { looksLikePhone, storedPhone, toE164 } from "@/lib/phone";
import { resolveCustomerName, applyCoOwnerToEstimate, coOwnerContact, withCoOwnerSigner, type CustomerRecord } from "@/lib/parties";
import { isMissingPhotoReports, missingPhotoReportsMessage, missingPageShareMessage, isMissingPageShare, parsePageTemplate } from "@/lib/photo-report";
import { canDecidePayAtClose, canDeleteJobs, canLeadCompany, canLoginAs, canManageAutomations, canManageSettings, canViewProjectFinancials, loginAsTargets, scopeBook, scopeDescription } from "@/lib/visibility";
import {
  addTeamMembership,
  memberTeamIds,
  normalizeTeamIds,
  sameTeamIds,
  staffWithTeams,
  teamsAfterLeavingLead,
  teamsLedAfterMembershipChange,
} from "@/lib/teams";

export type LiveStatus = "offline" | "connecting" | "live";

/** Which company image an upload replaces: paperwork, the card logo, or the card header. */
export type CompanyLogoSlot = "document" | "card" | "header";

function loadErrorMessage(error: unknown) {
  const raw =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string"
        ? (error as { message: string }).message
        : "";
  if (raw.trim() && !isTransientRequestError({ message: raw })) return raw;
  return "Could not load the book of work. Check the connection and try again.";
}

function uiBook(state: CrmState): CrmState {
  return {
    ...state,
    photoReports: state.photoReports.map((report) => ({
      ...report,
      template: parsePageTemplate(report.template),
      shareToken: report.shareToken ?? "",
    })),
  };
}

const emptyState: CrmState = {
  staff: [],
  teams: [],
  googleLocations: [],
  clients: [],
  contacts: [],
  opportunities: [],
  jobs: [],
  activities: [],
  tasks: [],
  priceLists: [],
  catalog: [],
  estimates: [],
  estimateLines: [],
  estimateSignatureEvents: [],
  estimateTemplates: [],
  estimateTemplateLines: [],
  invoices: [],
  invoiceLines: [],
  payments: [],
  events: [],
  photos: [],
  photoAuditEvents: [],
  companyAuditEvents: [],
  jobFiles: [],
  estimateFiles: [],
  invoiceFiles: [],
  companyFiles: [],
  photoReports: [],
  expenses: [],
  forecastedExpenses: [],
  expenseCategories: [],
  chartAccounts: [],
  jobInsurance: [],
  jobPayAtClose: [],
  jobLiens: [],
  lienWaivers: [],
  commissionCloseouts: [],
  refundRequests: [],
  changeOrders: [],
  changeOrderLines: [],
  materialOrders: [],
  materialOrderLines: [],
  materialOrderTemplates: [],
  materialOrderTemplateLines: [],
  qbVendors: [],
  vendorProfiles: [],
  vendorFeedback: [],
  vendorPrices: [],
  qbReviewComments: [],
  calendarAccounts: [],
  calendarShares: [],
  gmailAccounts: [],
  gmailMessages: [],
  trainingProgress: [],
  trainingBulletins: [],
  messages: [],
  companyProfiles: [],
  messageThreadMembers: [],
  messageThreadOpens: [],
  returningClientLeads: [],
  eagleviewOrders: [],
  automations: [],
  automationRuns: [],
  automationTemplates: [],
};

function userFromStaff(
  staff: StaffMember,
  extras: { id: string; companyId: string; company: string }
): CurrentUser {
  return {
    id: extras.id,
    companyId: extras.companyId,
    staffId: staff.id,
    name: staff.name,
    title: staff.title,
    company: extras.company,
    initials: staff.initials || initialsFromName(staff.name),
    role: staff.role,
    teamId: staff.teamId,
    teamIds: memberTeamIds(staff),
  };
}

const guestUser: CurrentUser = {
  id: "",
  companyId: "",
  staffId: "",
  name: "Guest",
  title: "",
  company: "Truss",
  initials: "TR",
  role: "project_manager",
  teamId: null,
};

const DEMO_STAFF_KEY = "truss.demoStaffId";
const COMPANY_SETTINGS_KEY = "truss.companySettings";

function allocateCode(
  creatorName: string,
  jobs: Job[],
  opportunities: Opportunity[],
  inherit?: string,
) {
  if (inherit) return inherit;
  return nextJobCode(creatorName, new Date(), existingRecordCodes([...jobs, ...opportunities]));
}

function readLocalCompany(): CompanySettings {
  try {
    const raw = window.localStorage.getItem(COMPANY_SETTINGS_KEY);
    if (!raw) return structuredClone(NORTHLINE_COMPANY);
    const parsed = JSON.parse(raw) as Partial<CompanySettings>;
    return {
      ...NORTHLINE_COMPANY,
      ...parsed,
      name: parsed.name?.trim() || NORTHLINE_COMPANY.name,
    };
  } catch {
    return structuredClone(NORTHLINE_COMPANY);
  }
}

function writeLocalCompany(settings: CompanySettings) {
  try {
    window.localStorage.setItem(COMPANY_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota / private mode
  }
}

function requireClient() {
  if (!isSupabaseConfigured()) {
    toast.message("Connect a Supabase project first, then sign in.");
    return null;
  }
  return createClient();
}

function scheduleEventWrite(event: Omit<ScheduleEvent, "id">) {
  return {
    title: event.title,
    kind: event.kind,
    starts_at: event.startsAt,
    ends_at: event.endsAt,
    location: event.location,
    assignee: event.assignee,
    assignee_staff_id: event.assigneeStaffId ?? null,
    team_id: event.teamId ?? null,
    opportunity_id: event.opportunityId,
    job_id: event.jobId,
    client_id: event.clientId,
    notes: event.notes,
    guest_emails: event.guestEmails ?? [],
    google_event_id: event.googleEventId ?? "",
    google_organizer_staff_id: event.googleOrganizerStaffId ?? null,
    reminder_hours_before: event.reminderHoursBefore ?? 24,
    customer_reminded_at: event.customerRemindedAt ?? null,
    sync_to_google: event.syncToGoogle ?? false,
  };
}

function withGuestFields(mapped: ScheduleEvent, source: Omit<ScheduleEvent, "id">): ScheduleEvent {
  return {
    ...mapped,
    guestEmails: mapped.guestEmails?.length ? mapped.guestEmails : (source.guestEmails ?? []),
    googleEventId: mapped.googleEventId || source.googleEventId || "",
    googleOrganizerStaffId: mapped.googleOrganizerStaffId ?? source.googleOrganizerStaffId ?? null,
  };
}

function scheduleEventWriteWithoutGuests(event: Omit<ScheduleEvent, "id">) {
  const row = scheduleEventWrite(event);
  return {
    title: row.title,
    kind: row.kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    location: row.location,
    assignee: row.assignee,
    opportunity_id: row.opportunity_id,
    job_id: row.job_id,
    client_id: row.client_id,
    notes: row.notes,
  };
}

function scheduleEventWriteCore(event: Omit<ScheduleEvent, "id">) {
  const row = scheduleEventWrite(event);
  return {
    title: row.title,
    kind: row.kind,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    location: row.location,
    assignee: row.assignee,
    opportunity_id: row.opportunity_id,
    job_id: row.job_id,
    client_id: row.client_id,
    notes: row.notes,
    guest_emails: row.guest_emails,
    google_event_id: row.google_event_id,
    google_organizer_staff_id: row.google_organizer_staff_id,
  };
}

function withoutAssigneeSignatureColumns(row: Database["public"]["Tables"]["estimates"]["Update"]) {
  const rest = { ...row };
  delete rest.owner_signed_image;
  delete rest.owner_signed_staff_id;
  delete rest.owner_signed_title;
  return rest;
}

function maybeClient() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

type EstimateInsert = Database["public"]["Tables"]["estimates"]["Insert"];

/** Insert an estimate, dropping columns a database that is behind the app does not have yet. */
async function insertEstimateRow(supabase: ReturnType<typeof createClient>, payload: EstimateInsert) {
  let { data, error } = await supabase.from("estimates").insert(payload).select("*").single();
  if (error && (isMissingSecondSigner(error) || isMissingSignerLinks(error))) {
    const {
      second_contact_id: _secondContact,
      second_share_token: _secondShare,
      ...withoutSecond
    } = payload;
    const retry = await supabase.from("estimates").insert(withoutSecond).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingSecondSignerMessage());
  }
  if (error && isMissingEstimatePackages(error)) {
    const { package_mode: _mode, selected_package: _pkg, ...withoutPackages } = payload;
    const retry = await supabase.from("estimates").insert(withoutPackages).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimatePackagesMessage());
  }
  if (error && isMissingEstimateMargin(error)) {
    const { margin_percent: _margin, ...withoutMargin } = payload;
    const retry = await supabase.from("estimates").insert(withoutMargin).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateMarginMessage());
  }
  if (error && isMissingDiscountDescription(error)) {
    const { discount_description: _desc, ...withoutDesc } = payload;
    const retry = await supabase.from("estimates").insert(withoutDesc).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingDiscountDescriptionMessage());
  }
  if (error && isMissingEstimateLumpSum(error)) {
    const { subtotal_override: _override, hide_line_prices: _hide, ...withoutLump } = payload;
    const retry = await supabase.from("estimates").insert(withoutLump).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateLumpSumMessage());
  }
  if (error && isMissingEstimateContractType(error)) {
    const { contract_type_id: _contractType, ...withoutContract } = payload;
    const retry = await supabase.from("estimates").insert(withoutContract).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingContractTypesMessage());
  }
  if (error && isMissingEstimateWriter(error)) {
    const retry = await supabase
      .from("estimates")
      .insert({
        company_id: payload.company_id,
        number: payload.number,
        name: payload.name,
        client_id: payload.client_id,
        opportunity_id: payload.opportunity_id,
        job_id: payload.job_id,
        notes: payload.notes,
        valid_until: payload.valid_until,
      })
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
    if (!error && data) toast.message(missingEstimateWriterMessage());
  }
  return { data, error };
}

type CatalogInsertRow = Database["public"]["Tables"]["catalog_items"]["Insert"];

async function insertCatalogRows(
  supabase: ReturnType<typeof createClient>,
  rows: CatalogInsertRow[],
) {
  if (rows.length === 0) return [] as CatalogItem[];
  const attempts: Array<{
    rows: CatalogInsertRow[];
    missingMargin?: boolean;
    missingLists?: boolean;
    missingDescription?: boolean;
  }> = [
    { rows },
    {
      rows: rows.map(({ description: _description, ...row }) => row),
      missingDescription: true,
    },
    {
      rows: rows.map(({ margin_percent: _margin, ...row }) => row),
      missingMargin: true,
    },
    {
      rows: rows.map(({ description: _description, margin_percent: _margin, ...row }) => row),
      missingDescription: true,
      missingMargin: true,
    },
    {
      rows: rows.map(({ price_list_id: _list, ...row }) => row),
      missingLists: true,
    },
    {
      rows: rows.map(({ description: _description, price_list_id: _list, ...row }) => row),
      missingDescription: true,
      missingLists: true,
    },
    {
      rows: rows.map(({ margin_percent: _margin, price_list_id: _list, ...row }) => row),
      missingMargin: true,
      missingLists: true,
    },
    {
      rows: rows.map(({ description: _description, margin_percent: _margin, price_list_id: _list, ...row }) => row),
      missingDescription: true,
      missingMargin: true,
      missingLists: true,
    },
  ];
  let lastError: { message?: string; code?: string } | null = null;
  for (const attempt of attempts) {
    const { data, error } = await supabase.from("catalog_items").insert(attempt.rows).select("*");
    if (!error) {
      if (attempt.missingDescription) toast.message(missingCatalogDescriptionMessage());
      if (attempt.missingMargin) toast.message(missingCatalogMarginMessage());
      if (attempt.missingLists) toast.message(missingPriceListsMessage());
      return (data ?? []).map(mapCatalogItem);
    }
    lastError = error;
    if (!isMissingCatalogDescription(error) && !isMissingCatalogMargin(error) && !isMissingPriceLists(error)) break;
  }
  throw lastError ?? new Error("Could not save catalog items.");
}

function applyPaymentOnlyTerms<T extends object>(
  patch: T,
  existingTerms: string | undefined,
): T | null {
  if (!("terms" in patch) || (patch as { terms?: unknown }).terms === undefined) return patch;
  const proposed = String((patch as { terms?: unknown }).terms ?? "");
  const existing = existingTerms ?? "";
  const merged = mergePaymentTerms(existing, proposed);
  if (merged === existing) {
    if (proposed !== existing && lockedTermsChanged(existing, proposed)) {
      toast.error("Company terms stay locked. Only the payment sections on this document can change.");
    }
    const next = { ...patch };
    delete (next as { terms?: unknown }).terms;
    return Object.keys(next).length > 0 ? next : null;
  }
  if (proposed !== merged && lockedTermsChanged(existing, proposed)) {
    toast.error("Company terms stay locked. Only the payment sections on this document can change.");
  }
  return { ...patch, terms: merged };
}

type InvoiceInsert = Database["public"]["Tables"]["invoices"]["Insert"];

async function insertInvoiceRow(
  supabase: NonNullable<ReturnType<typeof maybeClient>>,
  payload: InvoiceInsert,
) {
  let { data, error } = await supabase.from("invoices").insert(payload).select("*").single();
  if (error && isMissingInvoiceContractType(error)) {
    const { contract_type_id: _contractTypeId, ...rest } = payload;
    const retry = await supabase.from("invoices").insert(rest).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error) toast.message(missingInvoiceContractTypesMessage());
  }
  if (error && isMissingInvoiceTermsColumn(error)) {
    const { terms: _terms, ...rest } = payload;
    const retry = await supabase.from("invoices").insert(rest).select("*").single();
    data = retry.data;
    error = retry.error;
    if (!error) toast.message(missingDocumentTermsMessage());
  }
  if (error && isMissingShareToken(error)) {
    const retry = await supabase
      .from("invoices")
      .insert({
        company_id: payload.company_id,
        number: payload.number,
        name: payload.name,
        client_id: payload.client_id,
        job_id: payload.job_id,
        estimate_id: payload.estimate_id,
        status: payload.status,
        issued_at: payload.issued_at,
        due_at: payload.due_at,
        notes: payload.notes,
      })
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
  }
  return { data, error };
}

function invoiceContractStamp(company: CompanySettings, drawKind?: string | null) {
  const types = invoiceContractTypesFromCompany(company, DEFAULT_INVOICE_TERMS);
  const chosen = suggestInvoiceContract(types, drawKind);
  return {
    contractTypeId: chosen.id,
    terms: resolveInvoiceTerms({ companyDefault: chosen.body || company.defaultInvoiceTerms }),
  };
}

async function persistInvoiceContract(
  supabase: NonNullable<ReturnType<typeof maybeClient>>,
  id: string,
  stamp: { contractTypeId: string; terms: string },
) {
  const { error } = await supabase
    .from("invoices")
    .update({ contract_type_id: stamp.contractTypeId, terms: stamp.terms })
    .eq("id", id);
  if (!error) return;
  if (!isMissingInvoiceContractType(error) && !isMissingInvoiceContractTypes(error)) return;
  const retry = await supabase.from("invoices").update({ terms: stamp.terms }).eq("id", id);
  if (!retry.error) toast.message(missingInvoiceContractTypesMessage());
}

function withCreatedByRetry<T extends { created_by?: string | null }>(
  payload: T,
  user: Pick<CurrentUser, "id" | "staffId">,
  error: { message?: string; code?: string } | null | undefined,
): T | null {
  if (!error || !isUuidSyntaxError(error)) return null;
  const uuid = actorUuid(user);
  if (uuid) return { ...payload, created_by: uuid };
  const { created_by: _createdBy, ...rest } = payload;
  return rest as T;
}

function siteFromLinked(
  jobId: string | null | undefined,
  opportunityId: string | null | undefined,
  jobs: Job[],
  opportunities: Opportunity[],
) {
  const job = jobId ? jobs.find((item) => item.id === jobId) : undefined;
  if (job && (job.street.trim() || job.city.trim() || job.location.trim())) {
    if (job.street.trim() || job.city.trim()) {
      return {
        street: job.street,
        city: job.city,
        state: job.state,
        postalCode: job.postalCode,
      };
    }
    return parseLocation(job.location);
  }
  const opportunity = opportunityId
    ? opportunities.find((item) => item.id === opportunityId)
    : undefined;
  if (opportunity) {
    if (opportunity.street?.trim() || opportunity.city?.trim()) {
      return {
        street: opportunity.street ?? "",
        city: opportunity.city ?? "",
        state: opportunity.state ?? "",
        postalCode: opportunity.postalCode ?? "",
      };
    }
    return parseLocation(opportunity.location);
  }
  return { street: "", city: "", state: "", postalCode: "" };
}

async function claimOpenEstimates(
  supabase: ReturnType<typeof createClient>,
  job: { id: string; opportunityId?: string | null },
) {
  if (!job.id || !job.opportunityId) return;
  await supabase
    .from("estimates")
    .update({ job_id: job.id })
    .eq("opportunity_id", job.opportunityId)
    .is("job_id", null);
}

async function persistOpenLeadJobs(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  opportunities: Opportunity[],
  jobs: Job[],
) {
  const { data: existingRows } = await supabase
    .from("jobs")
    .select("opportunity_id")
    .eq("company_id", companyId);
  const known = [
    ...jobs,
    ...(existingRows ?? [])
      .filter((row) => row.opportunity_id)
      .map((row) => ({ opportunityId: row.opportunity_id as string })),
  ];
  const missing = jobsFromOpenLeads(opportunities, known);
  for (const job of missing) {
    const payload = jobInsertPayload(job, companyId);
    // Unique on opportunity_id (23505) means this lead already has a costing job.
    const inserted = await insertJobWithFallbacks(payload, async (row) => {
      const result = await supabase.from("jobs").insert(row as never).select("id, opportunity_id").single();
      return { data: result.data, error: result.error };
    });
    if (!inserted.error && inserted.data?.id) {
      await claimOpenEstimates(supabase, {
        id: inserted.data.id,
        opportunityId: inserted.data.opportunity_id ?? job.opportunityId,
      });
      continue;
    }
    if (inserted.error?.code === "23505" && job.opportunityId) {
      const existing = await supabase
        .from("jobs")
        .select("id")
        .eq("company_id", companyId)
        .eq("opportunity_id", job.opportunityId)
        .limit(1);
      const existingId = existing.data?.[0]?.id;
      if (existingId) {
        await claimOpenEstimates(supabase, { id: existingId, opportunityId: job.opportunityId });
      }
    }
  }
  return missing.length;
}

async function persistLeadFieldsOnJobs(
  supabase: ReturnType<typeof createClient>,
  jobs: Job[],
  opportunities: Opportunity[],
) {
  const byId = new Map(opportunities.map((item) => [item.id, item]));
  let updated = 0;
  const nextJobs = [...jobs];
  for (let index = 0; index < nextJobs.length; index += 1) {
    const job = nextJobs[index];
    const opportunity = job.opportunityId ? byId.get(job.opportunityId) : undefined;
    if (!opportunity) continue;
    const patch = leadOverviewBackfill(job, opportunity);
    if (!patch) continue;
    const { error } = await supabase.from("jobs").update(jobPatch(patch)).eq("id", job.id);
    if (error) continue;
    nextJobs[index] = fillJobRecord({ ...job, ...patch }, opportunity);
    updated += 1;
  }
  return { jobs: nextJobs, updated };
}

async function pruneDuplicateLeadJobs(supabase: ReturnType<typeof createClient>, jobs: Job[]) {
  const groups = duplicateLeadJobs(jobs);
  if (groups.length === 0) return { jobs, dropped: new Map<string, string>() };
  const dropped = new Map<string, string>();
  for (const { keep, drop } of groups) {
    for (const extra of drop) {
      dropped.set(extra.id, keep.id);
      const tables = [
        "estimates",
        "invoices",
        "payments",
        "expenses",
        "forecasted_expenses",
        "job_insurance",
        "job_pay_at_close",
        "job_liens",
        "lien_waivers",
        "commission_closeouts",
        "schedule_events",
        "job_photos",
        "job_files",
        "photo_reports",
        "material_orders",
      ] as const;
      for (const table of tables) {
        const { error } = await supabase.from(table).update({ job_id: keep.id }).eq("job_id", extra.id);
        if (error && error.code !== "PGRST205" && !error.message.includes("Could not find the")) {
          // Keep going so the extra row can still be removed.
        }
      }
      await supabase
        .from("tasks")
        .update({ related_id: keep.id })
        .eq("related_type", "job")
        .eq("related_id", extra.id);
      await supabase.from("jobs").delete().eq("id", extra.id);
    }
  }
  return { jobs: jobs.filter((job) => !dropped.has(job.id)), dropped };
}

function isMissingJobOverview(error: { message?: string; code?: string }) {
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("custom_fields") ||
    message.includes("related_contact_ids") ||
    message.includes("postal_code") ||
    message.includes("Could not find the")
  );
}

function isMissingLeadIntake(error: { message?: string; code?: string }) {
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("lead_source") ||
    message.includes("referral_contact_id") ||
    message.includes("Could not find the")
  );
}

function isMissingReferralName(error: { message?: string; code?: string } | null | undefined) {
  return /referral_name/i.test(error?.message ?? "");
}

function isMissingStaffLink(error: { message?: string; code?: string } | null) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("staff_id") ||
    message.includes("schema cache") ||
    message.includes("Could not find the")
  );
}

async function linkProfileStaff(
  supabase: ReturnType<typeof createClient>,
  profileId: string,
  staffId: string,
) {
  const { error } = await supabase.from("profiles").update({ staff_id: staffId }).eq("id", profileId);
  if (error && !isMissingStaffLink(error) && !isTransientRequestError(error)) {
    toast.error(error.message);
  }
}

async function ensureSignedInStaff(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  profile: {
    id: string;
    full_name: string;
    title: string;
    initials: string;
    role: SeatRole;
    staff_id?: string | null;
  },
  roster: StaffMember[],
  authEmail?: string,
) {
  const matched = findStaffForProfile(roster, profile);
  const loginEmail = normalizeSeatEmail(authEmail || "");
  if (matched) {
    if (profile.staff_id !== matched.id) {
      await linkProfileStaff(supabase, profile.id, matched.id);
    }
    // Seats created at signup often have no email; backfill from the login address.
    if (loginEmail && !normalizeSeatEmail(matched.email)) {
      const { error } = await supabase
        .from("team_members")
        .update({ email: loginEmail })
        .eq("id", matched.id)
        .eq("company_id", companyId);
      if (!error) {
        const updated = { ...matched, email: loginEmail };
        return {
          roster: roster.map((member) => (member.id === matched.id ? updated : member)),
          matched: updated,
        };
      }
    }
    return { roster, matched };
  }

  const { data, error } = await supabase
    .from("team_members")
    .insert({
      company_id: companyId,
      name: profile.full_name,
      title: profile.title || "Company admin",
      role: profile.role || "company_admin",
      team_id: null,
      initials: profile.initials || initialsFromName(profile.full_name),
      ...(loginEmail ? { email: loginEmail } : {}),
    })
    .select("*")
    .single();
  if (error || !data) {
    if (error && !isMissingStaffLink(error) && !isTransientRequestError(error)) {
      toast.error(error.message);
    }
    return { roster, matched: undefined };
  }

  const inserted = mapStaff(data);
  await linkProfileStaff(supabase, profile.id, inserted.id);
  return { roster: [...roster, inserted], matched: inserted };
}

type CrmContextValue = CrmState & {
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

const CrmContext = createContext<CrmContextValue | null>(null);

function removeMirroredCompanyCamPhoto(photoId: string) {
  void fetch("/api/companycam/photo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ photoId, action: "remove" }),
  }).catch(() => undefined);
}

function missingTeamMemberships(error: { message?: string; code?: string } | null) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toUpperCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST204" ||
    (message.includes("team_memberships") &&
      (message.includes("schema cache") ||
        message.includes("does not exist") ||
        message.includes("could not find")))
  );
}

async function persistTeamMemberships(
  supabase: ReturnType<typeof createClient>,
  companyId: string,
  member: StaffMember,
) {
  const ids = memberTeamIds(member).filter((id) => looksLikeUuid(id));
  const replaceAll = Array.isArray(member.teamIds);
  const existing = await supabase.from("team_memberships").select("team_id").eq("staff_id", member.id);
  if (existing.error) {
    if (missingTeamMemberships(existing.error)) return true;
    toast.error("Could not save teams", { description: existing.error.message });
    return false;
  }
  const have = new Set((existing.data ?? []).map((row) => row.team_id));
  const want = new Set(ids);
  const missing = ids.filter((id) => !have.has(id));
  const extra = replaceAll ? [...have].filter((id) => !want.has(id)) : [];
  if (missing.length > 0) {
    const inserted = await supabase.from("team_memberships").insert(
      missing.map((teamId) => ({
        company_id: companyId,
        staff_id: member.id,
        team_id: teamId,
      })),
    );
    if (inserted.error) {
      if (missingTeamMemberships(inserted.error)) return true;
      toast.error("Could not save teams", { description: inserted.error.message });
      return false;
    }
  }
  if (extra.length > 0) {
    const removed = await supabase
      .from("team_memberships")
      .delete()
      .eq("staff_id", member.id)
      .in("team_id", extra);
    if (removed.error) {
      if (missingTeamMemberships(removed.error)) return true;
      toast.error("Could not save teams", { description: removed.error.message });
      return false;
    }
  }
  return true;
}

function inviteTeamIds(
  input: { teamId?: string | null; teamIds?: readonly (string | null)[] | null },
  teams: { id: string }[],
) {
  const requested = normalizeTeamIds(input.teamIds != null ? input.teamIds : [input.teamId]);
  if (requested.some((id) => !teams.some((team) => team.id === id))) return null;
  return requested;
}

const FOCUS_REFRESH_MIN_MS = 30_000;

export function CrmProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [state, setState] = useState<CrmState>(emptyState);
  const [user, setUser] = useState<CurrentUser>(guestUser);
  const [companySettings, setCompanySettings] = useState<CompanySettings>(NORTHLINE_COMPANY);
  const [impersonatedStaffId, setImpersonatedStaffId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [hydrateError, setHydrateError] = useState<string | null>(null);
  const [messagesReady, setMessagesReady] = useState(() => !isSupabaseConfigured());
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>("offline");
  const seeding = useRef(false);
  const bookEpoch = useRef(0);
  const bookRef = useRef(state);
  bookRef.current = state;
  const threadOpenWrites = useRef(new Map<string, number>());
  const guestInviteColumnWarned = useRef(false);
  const enqueueAutomationEventRef = useRef<(event: AutomationEvent) => void>(() => undefined);
  const syncMaterialOrderDeliveryRef = useRef<(order: MaterialOrder) => void>(() => undefined);
  const materialOrderEventIdsRef = useRef(new Map<string, string>());
  const materialOrderSyncsRef = useRef(new Map<string, Promise<void>>());
  const fileJobCodeReviewRef = useRef<(job: Job, fromName: string, toName: string) => void>(() => undefined);
  const filingJobCodeReviews = useRef(new Set<string>());
  const mergingSharedTasks = useRef(false);

  useEffect(() => {
    if (!hydrated || mergingSharedTasks.current) return;
    const current = state.tasks;
    const collapsed = collapseSharedReviewTasks(current);
    if (!collapsed.changed) return;
    mergingSharedTasks.current = true;
    const before = current;
    const after = collapsed.tasks;
    void (async () => {
      try {
        const supabase = maybeClient();
        if (supabase) {
          const removed = before.filter((task) => !after.some((item) => item.id === task.id));
          const updated = after.filter((task) => {
            const previous = before.find((item) => item.id === task.id);
            if (!previous) return false;
            return encodeTaskAssignees(taskAssignees(previous)) !== encodeTaskAssignees(taskAssignees(task));
          });
          let warnedAssignees = false;
          for (const task of updated) {
            const people = taskAssignees(task);
            let result = await supabase
              .from("tasks")
              .update({ assignee: people[0] ?? "", assignees: people })
              .eq("id", task.id);
            if (result.error && isMissingTaskAssigneesColumn(result.error)) {
              if (!warnedAssignees) {
                toast.message(missingTaskAssigneesMessage());
                warnedAssignees = true;
              }
              result = await supabase
                .from("tasks")
                .update({ assignee: encodeTaskAssignees(people) })
                .eq("id", task.id);
            }
            if (result.error) return;
          }
          if (removed.length) {
            const { error } = await supabase.from("tasks").delete().in(
              "id",
              removed.map((task) => task.id),
            );
            if (error) return;
          }
        }
        setState((prev) => {
          const next = collapseSharedReviewTasks(prev.tasks);
          return next.changed ? { ...prev, tasks: next.tasks } : prev;
        });
      } finally {
        mergingSharedTasks.current = false;
      }
    })();
  }, [hydrated, state.tasks]);
  const auditRef = useRef<
    | ((input: {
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
      }) => Promise<CompanyAuditEvent | null>)
    | null
  >(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setHydrated(true);
      setMessagesReady(true);
      setMessagesError(null);
      setLiveStatus("offline");
      return;
    }
    const epoch = ++bookEpoch.current;
    await waitForClerkBrowser();
    const supabase = createClient();
    const authUser = await readBrowserSessionUser(supabase);
    if (!authUser) {
      if (clerkBrowserSignedIn()) {
        if (epoch !== bookEpoch.current) return;
        setCompanySettings(NORTHLINE_COMPANY);
        setState(emptyState);
        setUser(guestUser);
        setHydrateError(CLERK_UNLINKED_PROFILE);
        setHydrated(true);
        setMessagesReady(true);
        setMessagesError(null);
        setLiveStatus("offline");
        return;
      }
      if (epoch !== bookEpoch.current) return;
      setCompanySettings(NORTHLINE_COMPANY);
      setState(emptyState);
      setUser(guestUser);
      setHydrateError(null);
      setHydrated(true);
      setMessagesReady(true);
      setMessagesError(null);
      setLiveStatus("offline");
      const here = `${window.location.pathname}${window.location.search}`;
      if (!isPublicAppPath(window.location.pathname)) {
        router.replace(here && here !== "/" ? `/login?next=${encodeURIComponent(here)}` : "/login");
      }
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authUser.id)
      .maybeSingle();
    if (profileError || !profile) {
      const local = readLocalCompany();
      const metaName =
        (typeof authUser.user_metadata?.full_name === "string" && authUser.user_metadata.full_name.trim()) ||
        authUser.email ||
        "Signed in";
      setCompanySettings(local);
      setState(emptyState);
      setUser({
        id: authUser.id,
        companyId: "",
        staffId: "",
        name: metaName,
        title:
          (typeof authUser.user_metadata?.title === "string" && authUser.user_metadata.title.trim()) ||
          "Company admin",
        company: local.name,
        initials: initialsFromName(metaName),
        role: "company_admin",
        teamId: null,
      });
      const missingSchema =
        profileError?.message?.includes("schema cache") ||
        profileError?.code === "PGRST205" ||
        profileError?.message?.includes("Could not find the table");
      if (epoch !== bookEpoch.current) return;
      setHydrateError(
        missingSchema
          ? "Signed in, but this project is missing the Truss tables. Run the files in supabase/migrations in the SQL editor (in order), then sign out and back in."
          : profileError && isTransientRequestError(profileError)
            ? "Could not load the book of work. Check the connection and try again."
            : profileError?.message ??
              "No profile yet. Create an account after the migrations have been applied."
      );
      setHydrated(true);
      setMessagesReady(true);
      setLiveStatus("offline");
      return;
    }

    // The company row and the book only need the company id, so read them together instead of
    // waiting on the company before the book's first query goes out. A lapsed subscription
    // throws the book away below.
    const bookLoad = loadCompanyBook(supabase, profile.company_id);
    bookLoad.core.catch(() => {});
    bookLoad.full.catch(() => {});
    const { data: companyRow, error: companyError } = await supabase
      .from("companies")
      .select("*")
      .eq("id", profile.company_id)
      .maybeSingle();
    if (!companyError && companyRow && !companySubscriptionActive(companyRow)) {
      await signOutBrowserSession();
      if (epoch !== bookEpoch.current) return;
      if (isPublicAppPath(window.location.pathname)) {
        setCompanySettings(NORTHLINE_COMPANY);
        setState(emptyState);
        setUser(guestUser);
        setHydrateError(null);
        setHydrated(true);
        setLiveStatus("offline");
        return;
      }
      window.location.replace(DEMO_SCHEDULE_URL);
      return;
    }
    const settings = companyRow
      ? mapCompany(companyRow)
      : companyError
        ? NORTHLINE_COMPANY
        : { ...NORTHLINE_COMPANY, name: "Truss" };

    const companyId = profile.company_id;
    try {
      let book = await bookLoad.core;
      let loadedFullBook = false;
      let ensured = await ensureSignedInStaff(
        supabase,
        companyId,
        {
          id: profile.id,
          full_name: profile.full_name,
          title: profile.title,
          initials: profile.initials,
          role: (profile.role as SeatRole | undefined) ?? "company_admin",
          staff_id: profile.staff_id,
        },
        book.state.staff,
        authUser.email ?? "",
      );
      // Cleanup re-reads the roster, so only pay for it when a sample (Northline) seat is loaded.
      if (ensured.matched && book.state.staff.some((member) => isNorthlineDemoName(member.name))) {
        try {
          const removed = await retireDemoStaff(supabase, companyId, {
            staffId: ensured.matched.id,
            name: profile.full_name,
          });
          if (removed) {
            book = await fetchCompanyBook(supabase, companyId);
            loadedFullBook = true;
            ensured = await ensureSignedInStaff(
              supabase,
              companyId,
              {
                id: profile.id,
                full_name: profile.full_name,
                title: profile.title,
                initials: profile.initials,
                role: (profile.role as SeatRole | undefined) ?? "company_admin",
                staff_id: profile.staff_id,
              },
              book.state.staff,
              authUser.email ?? "",
            );
          }
        } catch {
          // Demo roster cleanup must not blank the book.
        }
      }
      const matched = ensured.matched;
      const roster = ensured.roster;
      if (matched?.locked) {
        await signOutBrowserSession();
        setHydrateError(null);
        setHydrated(true);
        setMessagesReady(true);
        if (isPublicAppPath(window.location.pathname)) {
          setCompanySettings(NORTHLINE_COMPANY);
          setState(emptyState);
          setUser(guestUser);
          setLiveStatus("offline");
          return;
        }
        toast.error("This account is locked. Ask a company admin to unlock it.");
        router.replace("/login?error=" + encodeURIComponent("This account is locked. Ask a company admin to unlock it."));
        return;
      }
      const role = (profile.role as SeatRole | undefined) ?? matched?.role ?? "company_admin";
      setCompanySettings(settings);
      setUser({
        id: profile.id,
        companyId,
        staffId: matched?.id ?? "",
        name: profile.full_name,
        title: profile.title,
        company: settings.name,
        initials: profile.initials || initialsFromName(profile.full_name),
        role,
        teamId: matched?.teamId ?? null,
        teamIds: matched ? memberTeamIds(matched) : [],
      });
      const stamped = backfillRecordCodes(
        book.state.opportunities,
        book.state.jobs,
        roster,
      );
      let opportunities = stamped.opportunities;
      let jobs = stamped.jobs;
      if (jobsFromOpenLeads(opportunities, jobs).length > 0 && !seeding.current) {
        seeding.current = true;
        try {
          const added = await persistOpenLeadJobs(supabase, companyId, opportunities, jobs);
          if (added) {
            book = await fetchCompanyBook(supabase, companyId);
            loadedFullBook = true;
            const restamped = backfillRecordCodes(
              book.state.opportunities,
              book.state.jobs,
              roster,
            );
            opportunities = restamped.opportunities;
            jobs = restamped.jobs;
          }
        } finally {
          seeding.current = false;
        }
      }
      const pruned = await pruneDuplicateLeadJobs(supabase, jobs);
      jobs = await scrubNorthlineCrewFromJobs(supabase, pruned.jobs, profile.full_name);
      const backfilled = await persistLeadFieldsOnJobs(supabase, jobs, opportunities);
      jobs = jobsFilledFromLeads(backfilled.jobs, opportunities);
      const remapJob = (jobId: string | null) => remapDroppedJobId(jobId, pruned.dropped);
      if (epoch !== bookEpoch.current) return;
      const keptMessages =
        (!loadedFullBook || book.messagesError) && bookRef.current.messages.length
          ? bookRef.current.messages
          : book.state.messages;
      setState((prev) => {
        const next = {
          ...book.state,
          staff: roster,
          opportunities,
          jobs,
          estimates: book.state.estimates.map((estimate) => ({
            ...estimate,
            jobId: remapJob(estimate.jobId),
          })),
          invoices: book.state.invoices.map((invoice) => ({
            ...invoice,
            jobId: remapJob(invoice.jobId),
          })),
          expenses: book.state.expenses.map((expense) => ({
            ...expense,
            jobId: remapJob(expense.jobId),
          })),
          payments: book.state.payments.map((payment) => ({
            ...payment,
            jobId: remapJob(payment.jobId),
          })),
          events: book.state.events.map((event) => ({
            ...event,
            jobId: remapJob(event.jobId),
          })),
          photos: book.state.photos.map((photo) => ({
            ...photo,
            jobId: remapDroppedJobId(photo.jobId, pruned.dropped) ?? photo.jobId,
          })),
          jobFiles: (book.state.jobFiles ?? []).map((file) => ({
            ...file,
            jobId: remapDroppedJobId(file.jobId, pruned.dropped) ?? file.jobId,
          })),
          photoReports: book.state.photoReports.map((report) => ({
            ...report,
            jobId: remapDroppedJobId(report.jobId, pruned.dropped) ?? report.jobId,
            template: parsePageTemplate(report.template),
            shareToken: report.shareToken ?? "",
          })),
          materialOrders: (book.state.materialOrders ?? []).map((order) => ({
            ...order,
            jobId: remapDroppedJobId(order.jobId, pruned.dropped) ?? order.jobId,
          })),
          jobInsurance: (book.state.jobInsurance ?? []).map((claim) => ({
            ...claim,
            jobId: remapDroppedJobId(claim.jobId, pruned.dropped) ?? claim.jobId,
          })),
          jobPayAtClose: (book.state.jobPayAtClose ?? []).map((record) => ({
            ...record,
            jobId: remapDroppedJobId(record.jobId, pruned.dropped) ?? record.jobId,
          })),
          jobLiens: (book.state.jobLiens ?? []).map((record) => ({
            ...record,
            jobId: remapDroppedJobId(record.jobId, pruned.dropped) ?? record.jobId,
          })),
          lienWaivers: (book.state.lienWaivers ?? []).map((waiver) => ({
            ...waiver,
            jobId: remapDroppedJobId(waiver.jobId, pruned.dropped) ?? waiver.jobId,
          })),
          commissionCloseouts: (book.state.commissionCloseouts ?? []).map((closeout) => ({
            ...closeout,
            jobId: remapDroppedJobId(closeout.jobId, pruned.dropped) ?? closeout.jobId,
          })),
          refundRequests: (book.state.refundRequests ?? []).map((refund) => ({
            ...refund,
            jobId: remapDroppedJobId(refund.jobId, pruned.dropped) ?? refund.jobId,
          })),
          changeOrders: (book.state.changeOrders ?? []).map((order) => ({
            ...order,
            jobId: remapDroppedJobId(order.jobId, pruned.dropped) ?? order.jobId,
          })),
          changeOrderLines: book.state.changeOrderLines ?? [],
          materialOrderLines: book.state.materialOrderLines ?? [],
        };
        if (!loadedFullBook || book.messagesError) {
          next.messages = prev.messages.length ? prev.messages : next.messages;
        }
        return next;
      });
      setHydrateError(null);
      setHydrated(true);
      setMessagesReady(loadedFullBook);
      setMessagesError(loadedFullBook && book.messagesError && keptMessages.length === 0 ? TEXTS_UNAVAILABLE : null);
      if (!loadedFullBook) {
        try {
          const full = await bookLoad.full;
          if (epoch !== bookEpoch.current) return;
          setState((prev) => {
            const merged = applyDeferredBook(prev, full.state);
            const dropped = pruned.dropped;
            const messages = full.messagesError ? prev.messages : merged.messages;
            return {
              ...merged,
              messages,
              photos: merged.photos.map((photo) => ({
                ...photo,
                jobId: remapDroppedJobId(photo.jobId, dropped) ?? photo.jobId,
              })),
              jobFiles: merged.jobFiles.map((file) => ({
                ...file,
                jobId: remapDroppedJobId(file.jobId, dropped) ?? file.jobId,
              })),
              photoReports: merged.photoReports.map((report) => ({
                ...report,
                jobId: remapDroppedJobId(report.jobId, dropped) ?? report.jobId,
              })),
              materialOrders: merged.materialOrders.map((order) => ({
                ...order,
                jobId: remapDroppedJobId(order.jobId, dropped) ?? order.jobId,
              })),
              jobInsurance: merged.jobInsurance.map((claim) => ({
                ...claim,
                jobId: remapDroppedJobId(claim.jobId, dropped) ?? claim.jobId,
              })),
              jobPayAtClose: (merged.jobPayAtClose ?? []).map((record) => ({
                ...record,
                jobId: remapDroppedJobId(record.jobId, dropped) ?? record.jobId,
              })),
              jobLiens: (merged.jobLiens ?? []).map((record) => ({
                ...record,
                jobId: remapDroppedJobId(record.jobId, dropped) ?? record.jobId,
              })),
              lienWaivers: (merged.lienWaivers ?? []).map((waiver) => ({
                ...waiver,
                jobId: remapDroppedJobId(waiver.jobId, dropped) ?? waiver.jobId,
              })),
              commissionCloseouts: (merged.commissionCloseouts ?? []).map((closeout) => ({
                ...closeout,
                jobId: remapDroppedJobId(closeout.jobId, dropped) ?? closeout.jobId,
              })),
              refundRequests: (merged.refundRequests ?? []).map((refund) => ({
                ...refund,
                jobId: remapDroppedJobId(refund.jobId, dropped) ?? refund.jobId,
              })),
              changeOrders: (merged.changeOrders ?? []).map((order) => ({
                ...order,
                jobId: remapDroppedJobId(order.jobId, dropped) ?? order.jobId,
              })),
            };
          });
          if (epoch !== bookEpoch.current) return;
          const stillEmpty = bookRef.current.messages.length === 0 && full.state.messages.length === 0;
          setMessagesError(full.messagesError && stillEmpty ? TEXTS_UNAVAILABLE : null);
        } catch {
          if (bookRef.current.messages.length === 0) setMessagesError(TEXTS_UNAVAILABLE);
        } finally {
          if (epoch === bookEpoch.current) setMessagesReady(true);
        }
      }
    } catch (error) {
      if (epoch !== bookEpoch.current) return;
      setHydrateError(loadErrorMessage(error));
      setHydrated(true);
      setMessagesReady(true);
    }
  }, [router]);

  useEffect(() => {
    if (!configured) {
      setHydrated(true);
      return;
    }
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [configured, load]);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void (async () => {
      await waitForClerkBrowser();
      if (cancelled || clerkBrowserSignedIn()) return;
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
          void load();
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    })();
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [configured, load]);

  const liveRefresh = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const companyId = user.companyId;
    if (!companyId) return;
    const epoch = ++bookEpoch.current;
    const supabase = createClient();
    try {
      const [{ data: companyRow }, book] = await Promise.all([
        supabase.from("companies").select("*").eq("id", companyId).maybeSingle(),
        fetchCompanyBook(supabase, companyId),
      ]);
      if (epoch !== bookEpoch.current) return;
      if (companyRow) {
        const settings = mapCompany(companyRow);
        setCompanySettings(settings);
        setUser((current) =>
          current.companyId === companyId ? { ...current, company: settings.name } : current,
        );
      }
      setState((current) => {
        const next = uiBook(book.state);
        if (book.messagesError) next.messages = current.messages;
        return next;
      });
      setMessagesError(
        book.messagesError && bookRef.current.messages.length === 0 ? TEXTS_UNAVAILABLE : null,
      );
      setMessagesReady(true);
    } catch {
      // Keep the current book; the next event, focus, or reconnect will try again.
    }
  }, [user.companyId]);

  useEffect(() => {
    if (!configured || !hydrated || !user.companyId) {
      if (!user.companyId) setLiveStatus("offline");
      return;
    }
    const supabase = createClient();
    let timer: number | undefined;
    let cancelled = false;
    const pendingIds: string[] = [];
    setLiveStatus("connecting");

    const drain = (grace: number) => {
      if (cancelled) return;
      const decision = liveRefreshDecision(pendingIds, grace);
      if (decision === "skip") {
        pendingIds.length = 0;
        return;
      }
      if (decision === "wait") {
        timer = window.setTimeout(() => drain(grace + 1), 700);
        return;
      }
      pendingIds.length = 0;
      void liveRefresh();
    };

    // Returning to the tab fires both focus and visibilitychange, and each used to reload every
    // table in the company. Live changes already arrive over realtime (or the poll), so a
    // focus only needs to catch up now and then.
    let lastFocusRefresh = Date.now();
    const refreshOnFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh < FOCUS_REFRESH_MIN_MS) return;
      lastFocusRefresh = now;
      void liveRefresh();
    };

    const kick = (payload: { table?: string; new?: unknown; old?: unknown }) => {
      // A read receipt is already applied locally. Reloading the book here
      // turned one inbox click into a full company fetch.
      if (payload.table === "message_thread_opens") return;
      pendingIds.push(changedRowId(payload));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => drain(0), 350);
    };

    if (railwayDatabaseEnabled()) {
      setLiveStatus("live");
      const poll = window.setInterval(() => {
        if (document.visibilityState === "visible") void liveRefresh();
      }, 15000);
      const onVisible = () => {
        if (document.visibilityState === "visible") refreshOnFocus();
      };
      const onOnline = () => {
        void liveRefresh();
      };
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("focus", onVisible);
      window.addEventListener("online", onOnline);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
        window.clearInterval(poll);
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("focus", onVisible);
        window.removeEventListener("online", onOnline);
      };
    }

    const channel = supabase
      .channel(`truss-live-${user.companyId}`)
      .on("postgres_changes", { event: "*", schema: "public" }, kick)
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") {
          setLiveStatus("live");
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setLiveStatus("offline");
          return;
        }
        setLiveStatus("connecting");
      });

    const onVisible = () => {
      if (document.visibilityState === "visible") refreshOnFocus();
    };
    const onOnline = () => {
      void liveRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onOnline);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [configured, hydrated, liveRefresh, user.companyId]);

  const viewer = useMemo(() => {
    const byId = user.staffId ? state.staff.find((member) => member.id === user.staffId) : undefined;
    // The linked seat is the source of truth, even when the profile name drifted.
    if (byId) return byId;
    const byName = user.name.trim()
      ? state.staff.find((member) => namesMatch(member.name, user.name))
      : undefined;
    if (byName) return byName;
    if (!isUnsignedDemo(user) && user.name.trim()) {
      return staffMemberFromProfile({
        id: user.staffId || user.id,
        name: user.name,
        title: user.title || "Company admin",
        role: user.role,
        initials: user.initials,
      });
    }
    return state.staff[0];
  }, [state.staff, user]);
  const impersonatedStaff = useMemo(
    () => state.staff.find((member) => member.id === impersonatedStaffId),
    [impersonatedStaffId, state.staff]
  );
  const effectiveStaff = impersonatedStaff ?? viewer;
  const scoped = useMemo(() => scopeBook(state, effectiveStaff), [effectiveStaff, state]);
  const loginAsOptions = useMemo(
    () => (viewer ? loginAsTargets(viewer, state.staff) : []),
    [state.staff, viewer]
  );
  const teamMembers = useMemo(() => state.staff.map((member) => member.name), [state.staff]);
  const displayUser = useMemo(() => {
    if (!effectiveStaff) return user;
    return {
      ...user,
      staffId: effectiveStaff.id,
      name: effectiveStaff.name,
      title: impersonatedStaff
        ? `${effectiveStaff.title} · via ${viewer?.name ?? user.name}`
        : effectiveStaff.title,
      initials: effectiveStaff.initials,
      role: effectiveStaff.role,
      teamId: effectiveStaff.teamId,
      teamIds: memberTeamIds(effectiveStaff),
    };
  }, [effectiveStaff, impersonatedStaff, user, viewer]);

  const switchSeat = useCallback(
    (staffId: string) => {
      if (!isUnsignedDemo(user)) return;
      const member = state.staff.find((item) => item.id === staffId);
      if (!member) return;
      setImpersonatedStaffId(null);
      setUser(
        userFromStaff(member, {
          id: user.id || "local",
          companyId: user.companyId || "local",
          company: user.company || "Northline Construction",
        })
      );
      try {
        window.localStorage.setItem(DEMO_STAFF_KEY, member.id);
      } catch {
        // ignore
      }
      void auditRef.current?.({
        entityType: "session",
        entityId: member.id,
        action: "seat_switched",
        after: { staffId: member.id, staffName: member.name },
        label: member.name,
        detail: `Switched seat to ${member.name}`,
      });
      toast.success(`Viewing as ${member.name}`);
    },
    [state.staff, user]
  );

  const loginAs = useCallback(
    (staffId: string) => {
      if (!viewer || !canLoginAs(viewer)) {
        toast.error("Your seat cannot log in as another user.");
        return;
      }
      const allowed = loginAsTargets(viewer, state.staff).some((member) => member.id === staffId);
      if (!allowed) {
        toast.error("You can only log in as someone on your team.");
        return;
      }
      const member = state.staff.find((item) => item.id === staffId);
      if (!member) return;
      setImpersonatedStaffId(member.id);
      void auditRef.current?.({
        entityType: "session",
        entityId: member.id,
        action: "impersonated",
        after: { staffId: member.id, staffName: member.name },
        label: member.name,
        detail: `Logged in as ${member.name}`,
      });
      toast.success(`Logged in as ${member.name}`);
    },
    [state.staff, viewer]
  );

  const stopLoginAs = useCallback(() => {
    const previousId = impersonatedStaffId;
    setImpersonatedStaffId(null);
    if (previousId) {
      void auditRef.current?.({
        entityType: "session",
        entityId: previousId,
        action: "impersonated",
        before: { staffId: previousId },
        after: { staffId: null },
        detail: "Stopped login-as session",
      });
    }
  }, [impersonatedStaffId]);

  const getClient = useCallback(
    (id: string | null | undefined) =>
      id ? scoped.clients.find((client) => client.id === id) : undefined,
    [scoped.clients]
  );
  const getContact = useCallback(
    (id: string | null | undefined) =>
      id ? scoped.contacts.find((contact) => contact.id === id) : undefined,
    [scoped.contacts]
  );
  const customerName = useCallback(
    (record: CustomerRecord) => resolveCustomerName(record, scoped),
    [scoped]
  );
  const getOpportunity = useCallback(
    (id: string) => scoped.opportunities.find((opportunity) => opportunity.id === id),
    [scoped.opportunities]
  );
  const getJob = useCallback(
    (id: string) => scoped.jobs.find((job) => job.id === id),
    [scoped.jobs]
  );
  const getEstimate = useCallback(
    (id: string) => scoped.estimates.find((estimate) => estimate.id === id),
    [scoped.estimates]
  );
  const getEstimateTemplate = useCallback(
    (id: string) => scoped.estimateTemplates.find((template) => template.id === id),
    [scoped.estimateTemplates]
  );
  const getInvoice = useCallback(
    (id: string) => scoped.invoices.find((invoice) => invoice.id === id),
    [scoped.invoices]
  );
  const getChangeOrder = useCallback(
    (id: string) => (scoped.changeOrders ?? []).find((order) => order.id === id),
    [scoped.changeOrders],
  );
  const getMaterialOrder = useCallback(
    (id: string) => (scoped.materialOrders ?? []).find((order) => order.id === id),
    [scoped.materialOrders]
  );
  const getMaterialOrderTemplate = useCallback(
    (id: string) => (scoped.materialOrderTemplates ?? []).find((template) => template.id === id),
    [scoped.materialOrderTemplates]
  );
  const jobForOpportunity = useCallback(
    (opportunityId: string) =>
      scoped.jobs.find((job) => job.opportunityId === opportunityId),
    [scoped.jobs]
  );

  const addActivity = useCallback(
    async (input: {
      entityType: "opportunity" | "job" | "client";
      entityId: string;
      type: ActivityType;
      body: string;
      mentionedStaffIds?: string[];
      resendId?: string;
      emailStatus?: string;
    }) => {
      const mentionedStaffIds = [
        ...new Set((input.mentionedStaffIds ?? []).filter((id) => id && id !== user.staffId)),
      ];
      const authorStaffId = user.staffId || null;
      const notifyTagged = (saved: Activity) => {
        const tagged = state.staff.filter((member) => (saved.mentionedStaffIds ?? []).includes(member.id));
        if (tagged.length === 0) return;
        toast.message(
          tagged.length === 1
            ? `${tagged[0].name} will see this on Home.`
            : `Tagged ${tagged.map((member) => member.name.split(" ")[0]).join(", ")}.`,
        );
        void requestActivityMentionEmail({
          activityId: saved.id,
          mentionedStaffIds: saved.mentionedStaffIds ?? mentionedStaffIds,
        });
        if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH));
      };
      const supabase = maybeClient();
      const resendId = input.resendId?.trim() ?? "";
      const emailStatus = input.emailStatus?.trim() ?? "";
      if (!supabase) {
        const local: Activity = {
          id: crypto.randomUUID(),
          entityType: input.entityType,
          entityId: input.entityId,
          type: input.type,
          body: input.body,
          createdAt: new Date().toISOString(),
          author: user.name,
          authorStaffId,
          mentionedStaffIds,
          resendId,
          emailStatus,
        };
        setState((prev) => ({
          ...prev,
          activities: [local, ...prev.activities],
        }));
        notifyTagged(local);
        return true;
      }
      const basePayload: Database["public"]["Tables"]["activities"]["Insert"] = {
        company_id: user.companyId,
        entity_type: input.entityType,
        entity_id: input.entityId,
        type: input.type,
        body: input.body,
        author: user.name,
        author_staff_id: authorStaffId,
        mentioned_staff_ids: mentionedStaffIds,
      };
      if (resendId || emailStatus) {
        basePayload.resend_id = resendId;
        basePayload.email_status = emailStatus;
      }
      let { data, error } = await supabase.from("activities").insert(basePayload).select("*").single();
      if (error && isMissingEmailDeliveryColumn(error) && (resendId || emailStatus)) {
        const withoutDelivery = await supabase
          .from("activities")
          .insert({
            company_id: user.companyId,
            entity_type: input.entityType,
            entity_id: input.entityId,
            type: input.type,
            body: input.body,
            author: user.name,
            author_staff_id: authorStaffId,
            mentioned_staff_ids: mentionedStaffIds,
          })
          .select("*")
          .single();
        data = withoutDelivery.data;
        error = withoutDelivery.error;
      }
      if (error && isMissingActivityMentions(error)) {
        toast.message(missingActivityMentionsMessage());
        const retry = await supabase
          .from("activities")
          .insert({
            company_id: user.companyId,
            entity_type: input.entityType,
            entity_id: input.entityId,
            type: input.type,
            body: input.body,
            author: user.name,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error && (input.type === "audit" || input.type === "text") && isInvalidEnumValue(error)) {
        const retry = await supabase
          .from("activities")
          .insert({
            company_id: user.companyId,
            entity_type: input.entityType,
            entity_id: input.entityId,
            type: input.type === "text" ? "call" : "stage_change",
            body: input.body,
            author: user.name,
            author_staff_id: authorStaffId,
            mentioned_staff_ids: mentionedStaffIds,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (error && isMissingActivityMentions(error)) {
          const fallback = await supabase
            .from("activities")
            .insert({
              company_id: user.companyId,
              entity_type: input.entityType,
              entity_id: input.entityId,
              type: input.type === "text" ? "call" : "stage_change",
              body: input.body,
              author: user.name,
            })
            .select("*")
            .single();
          data = fallback.data;
          error = fallback.error;
        }
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not log activity.");
        return false;
      }
      const saved = mapActivity(data);
      const kept = {
        ...saved,
        authorStaffId: saved.authorStaffId || authorStaffId,
        mentionedStaffIds: saved.mentionedStaffIds?.length ? saved.mentionedStaffIds : mentionedStaffIds,
      };
      setState((prev) => ({
        ...prev,
        activities: [kept, ...prev.activities],
      }));
      notifyTagged(kept);
      return true;
    },
    [state.staff, user.companyId, user.name, user.staffId]
  );

  const recordCompanyAudit = useCallback(
    async (input: {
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
    }) => {
      const beforeState = asAuditState(input.before);
      const afterState = asAuditState(input.after);
      const changedFields =
        input.action === "updated" ||
        input.action === "status_changed" ||
        input.action === "moved" ||
        input.action === "assigned"
          ? changedAuditFields(beforeState, afterState)
          : input.action === "reverted"
            ? Object.keys(afterState).sort()
            : [];
      if (
        (input.action === "updated" || input.action === "status_changed") &&
        changedFields.length === 0 &&
        !input.summary?.trim() &&
        !input.detail?.trim()
      ) {
        return null;
      }
      const actor = (effectiveStaff?.name || user.name).trim();
      const summary =
        input.summary?.trim() ||
        summarizeAuditChange({
          entityType: input.entityType,
          action: input.action,
          label: input.label,
          changedFields,
          detail: input.detail,
        });
      const event: CompanyAuditEvent = {
        id: crypto.randomUUID(),
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        actor,
        actorStaffId: looksLikeUuid(effectiveStaff?.id || user.staffId)
          ? (effectiveStaff?.id || user.staffId)
          : null,
        summary,
        beforeState,
        afterState,
        changedFields,
        relatedJobId: input.relatedJobId ?? null,
        relatedOpportunityId: input.relatedOpportunityId ?? null,
        revertedAt: null,
        revertedBy: "",
        revertOfEventId: input.revertOfEventId ?? null,
        createdAt: new Date().toISOString(),
      };

      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        const { data, error } = await supabase
          .from("company_audit_events")
          .insert({
            id: event.id,
            company_id: user.companyId,
            entity_type: event.entityType,
            entity_id: event.entityId,
            action: event.action,
            actor: event.actor,
            actor_staff_id: event.actorStaffId,
            summary: event.summary,
            before_state: event.beforeState as Json,
            after_state: event.afterState as Json,
            changed_fields: event.changedFields,
            related_job_id: event.relatedJobId,
            related_opportunity_id: event.relatedOpportunityId,
            revert_of_event_id: event.revertOfEventId,
            created_at: event.createdAt,
          })
          .select("*")
          .single();
        if (error) {
          if (isMissingCompanyAudit(error)) toast.message(missingCompanyAuditMessage());
          else console.error("[company-audit]", error.message);
        } else if (data) {
          const mapped = mapCompanyAuditEvent(data);
          setState((prev) => ({
            ...prev,
            companyAuditEvents: [mapped, ...(prev.companyAuditEvents ?? [])],
          }));
          return mapped;
        }
      }

      setState((prev) => ({
        ...prev,
        companyAuditEvents: [event, ...(prev.companyAuditEvents ?? [])],
      }));
      return event;
    },
    [effectiveStaff?.id, effectiveStaff?.name, user.companyId, user.name, user.staffId],
  );

  /** Public audit logger for UI events (opens, views, downloads) and store mutations. */
  const logAudit = recordCompanyAudit;
  auditRef.current = recordCompanyAudit;

  const recordEstimateSignatureEvent = useCallback(
    async (input: {
      estimateId: string;
      kind: EstimateSignatureEvent["kind"];
      signerRole?: EstimateSignatureEvent["signerRole"];
      contactId?: string | null;
      signerName?: string;
      token?: string;
      consented?: boolean;
      deliveryChannel?: string;
      deliveryTo?: string;
      capturedInOffice?: boolean;
      consentText?: string;
      consentVersion?: string;
      documentSha256?: string;
    }) => {
      const consentText =
        input.kind === "signed" ? input.consentText?.trim() || ESIGN_CONSENT_TEXT : "";
      const consentVersion =
        input.kind === "signed" ? input.consentVersion?.trim() || ESIGN_CONSENT_VERSION : "";
      const event = fillSignatureEvent({
        id: crypto.randomUUID(),
        estimateId: input.estimateId,
        kind: input.kind,
        signerRole: input.signerRole ?? "",
        contactId: input.contactId ?? null,
        signerName: input.signerName ?? "",
        tokenSuffix: (input.token ?? "").slice(-8),
        ipAddress: "",
        userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
        timeZone: browserTimeZone(),
        deliveryChannel: input.deliveryChannel ?? "",
        deliveryTo: input.deliveryTo ?? "",
        consentText,
        consentVersion,
        documentSha256: input.documentSha256 ?? "",
        capturedInOffice: Boolean(input.capturedInOffice),
        staffId: input.capturedInOffice ? user.staffId || null : null,
        createdAt: new Date().toISOString(),
      });
      setState((prev) => ({
        ...prev,
        estimateSignatureEvents: [event, ...(prev.estimateSignatureEvents ?? [])],
      }));
      try {
        const response = await fetch("/api/estimates/signature-audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            estimateId: input.estimateId,
            kind: input.kind,
            signerRole: input.signerRole ?? "",
            contactId: input.contactId ?? null,
            signerName: input.signerName ?? "",
            token: input.token ?? "",
            consented: input.consented ?? input.kind === "signed",
            consentText,
            consentVersion,
            timeZone: browserTimeZone(),
            deliveryChannel: input.deliveryChannel ?? "",
            deliveryTo: input.deliveryTo ?? "",
            capturedInOffice: Boolean(input.capturedInOffice),
            documentSha256: input.documentSha256 ?? "",
            staffId: input.capturedInOffice ? user.staffId || null : null,
          }),
        });
        const data = (await response.json().catch(() => null)) as { warning?: string } | null;
        if (data?.warning) toast.message(data.warning);
        else if (!response.ok && response.status !== 401) {
          toast.message(missingSignatureAuditMessage());
        }
      } catch {
        toast.message(missingSignatureAuditMessage());
      }
    },
    [user.staffId],
  );

  const logOutboundText = useCallback(
    async (input: {
      to: string;
      content: string;
      jobId?: string | null;
      contactId?: string | null;
      opportunityId?: string | null;
      name?: string;
      handle?: string;
      kind?: string;
      detail?: string;
    }) => {
      const phone = toE164(input.to) || input.to.trim();
      const content = input.content.trim();
      if (!phone || !content) return;
      const kind = input.kind?.trim() || "text";
      const detail = input.detail?.trim() || "";
      const contact =
        (input.contactId ? state.contacts.find((item) => item.id === input.contactId) : undefined) ??
        contactForPhone(state.contacts, phone);
      const job =
        (input.jobId ? state.jobs.find((item) => item.id === input.jobId) : undefined) ??
        (contact ? jobForContact(state.jobs, state.opportunities, contact.id) : undefined);
      const opportunityId =
        input.opportunityId ||
        job?.opportunityId ||
        (contact ? opportunityForContact(state.opportunities, contact.id)?.id : null) ||
        null;
      const who = input.name?.trim() || contact?.name || "homeowner";
      const message: TextMessage = {
        id: crypto.randomUUID(),
        contactId: contact?.id ?? null,
        jobId: job?.id ?? null,
        opportunityId,
        direction: "outbound",
        phone,
        body: content,
        handle: input.handle?.trim() ?? "",
        status: "sent",
        mediaUrl: "",
        kind,
        detail,
        createdAt: new Date().toISOString(),
        createdBy: user.name,
      };
      const supabase = maybeClient();
      const insertLogged = (row: TextMessage) =>
        supabase!.from("messages").insert({
          id: row.id,
          company_id: user.companyId,
          contact_id: row.contactId,
          job_id: row.jobId,
          opportunity_id: row.opportunityId,
          direction: row.direction,
          phone: row.phone,
          body: row.body,
          handle: row.handle,
          status: row.status,
          media_url: row.mediaUrl,
          imessage_kind: row.kind,
          imessage_detail: row.detail,
          created_by: row.createdBy,
        }).select("*").single();
      let logged = message;
      if (!supabase) {
        setState((prev) => ({ ...prev, messages: [logged, ...prev.messages] }));
      } else {
        let { data, error } = await insertLogged(logged);
        if (error && isDuplicateMessageHandle(error) && logged.handle) {
          const existing = await supabase
            .from("messages")
            .select("*")
            .eq("company_id", user.companyId)
            .eq("handle", logged.handle)
            .maybeSingle();
          if (existing.data && existing.data.body === logged.body) {
            const mapped = mapMessage(existing.data);
            setState((prev) =>
              prev.messages.some((item) => item.id === mapped.id)
                ? prev
                : { ...prev, messages: [mapped, ...prev.messages] },
            );
            return;
          }
          logged = {
            ...logged,
            id: crypto.randomUUID(),
            handle: distinctMessageHandle(logged.handle, logged.kind),
          };
          const retry = await insertLogged(logged);
          data = retry.data;
          error = retry.error;
        }
        if (error) {
          if (isMissingMessages(error)) toast.message(missingMessagesMessage());
          else if (isDuplicateMessageHandle(error)) toast.error("That text is already in the thread.");
          else toast.error(error.message);
          setState((prev) => ({ ...prev, messages: [logged, ...prev.messages] }));
        } else if (data) {
          setState((prev) => ({ ...prev, messages: [mapMessage(data), ...prev.messages] }));
        }
      }
      const activityBody = outboundActivityBody(who, phone, content);
      if (job) {
        await addActivity({ entityType: "job", entityId: job.id, type: "text", body: activityBody });
      } else if (opportunityId) {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "text",
          body: activityBody,
        });
      }
      const shareMatch = content.match(/\/share\/e\/([A-Za-z0-9_-]+)/);
      const shareToken = shareMatch?.[1] ?? "";
      if (shareToken) {
        const estimate = state.estimates.find(
          (item) =>
            item.shareToken === shareToken ||
            (Boolean(item.secondShareToken) && item.secondShareToken === shareToken),
        );
        if (estimate) {
          const second = Boolean(estimate.secondShareToken && estimate.secondShareToken === shareToken);
          await recordEstimateSignatureEvent({
            estimateId: estimate.id,
            kind: "sent",
            signerRole: second ? "second" : "primary",
            contactId: second ? estimate.secondContactId : input.contactId || estimate.contactId,
            signerName: who,
            token: shareToken,
            deliveryChannel: "sms",
            deliveryTo: phone,
          });
        }
      }
      void recordCompanyAudit({
        entityType: "message",
        entityId: message.id,
        action: "created",
        after: message,
        label: who,
        detail: `Text to ${phone}`,
        relatedJobId: message.jobId,
        relatedOpportunityId: message.opportunityId,
      });
    },
    [addActivity, recordCompanyAudit, recordEstimateSignatureEvent, state.contacts, state.estimates, state.jobs, state.opportunities, user.companyId, user.name],
  );

  const logOutboundEmail = useCallback(
    async (input: {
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
    }) => {
      const email = input.to.trim();
      const subject = input.subject.replace(/[\r\n]+/g, " ").trim();
      const url = input.url.trim();
      if (!email || !subject) return;
      const contact =
        (input.contactId ? state.contacts.find((item) => item.id === input.contactId) : undefined) ??
        state.contacts.find((item) => item.email.trim().toLowerCase() === email.toLowerCase());
      const job =
        (input.jobId ? state.jobs.find((item) => item.id === input.jobId) : undefined) ??
        (contact ? jobForContact(state.jobs, state.opportunities, contact.id) : undefined);
      const opportunityId =
        input.opportunityId ||
        job?.opportunityId ||
        (contact ? opportunityForContact(state.opportunities, contact.id)?.id : null) ||
        null;
      const who = input.name?.trim() || contact?.name || "homeowner";
      const failed = input.emailStatus === "failed";
      const activityBody = outboundEmailActivityBody({
        name: who,
        to: email,
        subject,
        url,
        error: input.error,
        failed,
      });
      const delivery = {
        resendId: input.resendId,
        emailStatus: input.emailStatus,
      };
      if (job) {
        await addActivity({ entityType: "job", entityId: job.id, type: "email", body: activityBody, ...delivery });
      } else if (opportunityId) {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "email",
          body: activityBody,
          ...delivery,
        });
      }
      const shareMatch = url.match(/\/share\/e\/([A-Za-z0-9_-]+)/);
      const shareToken = shareMatch?.[1] ?? "";
      if (shareToken && !failed) {
        const estimate = state.estimates.find(
          (item) =>
            item.shareToken === shareToken ||
            (Boolean(item.secondShareToken) && item.secondShareToken === shareToken),
        );
        if (estimate) {
          const second = Boolean(estimate.secondShareToken && estimate.secondShareToken === shareToken);
          await recordEstimateSignatureEvent({
            estimateId: estimate.id,
            kind: "sent",
            signerRole: second ? "second" : "primary",
            contactId: second ? estimate.secondContactId : input.contactId || estimate.contactId,
            signerName: who,
            token: shareToken,
            deliveryChannel: "email",
            deliveryTo: email,
          });
        }
      }
      void recordCompanyAudit({
        entityType: "message",
        entityId: crypto.randomUUID(),
        action: "created",
        after: { to: email, subject, url, contactId: contact?.id ?? null, jobId: job?.id ?? null, opportunityId },
        label: subject,
        detail: failed ? `Email to ${email} failed` : `Email to ${email}`,
        relatedJobId: job?.id ?? null,
        relatedOpportunityId: opportunityId,
      });
    },
    [addActivity, recordCompanyAudit, recordEstimateSignatureEvent, state.contacts, state.estimates, state.jobs, state.opportunities],
  );

  const refreshEmailStatuses = useCallback(async (activityIds: string[]) => {
    const ids = activityIds.filter((id) => looksLikeUuid(id));
    if (!ids.length) return false;
    try {
      const response = await fetch("/api/email-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityIds: ids }),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as {
        updates?: { id: string; emailStatus: string }[];
        pending?: boolean;
      };
      const updates = data.updates ?? [];
      if (updates.length) {
        const byId = new Map(updates.map((row) => [row.id, row.emailStatus]));
        setState((prev) => ({
          ...prev,
          activities: prev.activities.map((activity) =>
            byId.has(activity.id) ? { ...activity, emailStatus: byId.get(activity.id) } : activity,
          ),
        }));
      }
      return Boolean(data.pending);
    } catch {
      return false;
    }
  }, []);

  const sendTextMessage = useCallback(
    async (input: {
      to: string;
      content: string;
      jobId?: string | null;
      contactId?: string | null;
      opportunityId?: string | null;
      name?: string;
      effect?: string;
      replyToHandle?: string;
    }) => {
      const content = input.content.trim();
      if (!content) return false;
      return withOutboundSendGuard(outboundSendKey(input.to, content), async () => {
        const effectId = input.effect?.trim() ? imessageEffectId(input.effect) : "";
        const replyToHandle = input.replyToHandle?.trim() ?? "";
        const response = await fetch("/api/messages/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: input.to,
            content,
            effect: effectId,
            replyToHandle,
          }),
        });
        const data = (await response.json().catch(() => null)) as
          | { ok?: boolean; mocked?: boolean; error?: string; handle?: string; to?: string }
          | null;
        if (!response.ok || !data?.ok) {
          toast.error(data?.error || "Could not send that text.");
          return false;
        }
        const detail = [effectId ? imessageEffectLabel(effectId) : "", replyToHandle ? "Reply" : ""]
          .filter(Boolean)
          .join(" · ");
        const kind = effectId ? "effect" : replyToHandle ? "reply" : "text";
        await logOutboundText({
          ...input,
          content,
          to: data.to || input.to,
          handle: outboundMessageHandle({ returned: data.handle, occupied: replyToHandle, kind }),
          kind,
          detail,
        });
        if (data.mocked) {
          toast.message(
            "Photon is not connected for this company. The text is logged on the job. Add this office's Photon project under Settings → Photon.",
          );
        } else {
          toast.success("Text sent.");
        }
        return true;
      });
    },
    [logOutboundText],
  );

  const reactToText = useCallback(
    async (input: {
      to: string;
      handle: string;
      emoji: string;
      preview: string;
      jobId?: string | null;
      contactId?: string | null;
      opportunityId?: string | null;
      name?: string;
    }) => {
      const response = await fetch("/api/messages/react", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: input.to, handle: input.handle, emoji: input.emoji }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; mocked?: boolean; error?: string; handle?: string; to?: string }
        | null;
      if (!response.ok || !data?.ok) {
        toast.error(data?.error || "Could not send that reaction.");
        return false;
      }
      const reaction = imessageReactionText(input.emoji, input.preview);
      await logOutboundText({
        to: data.to || input.to,
        content: reaction.body,
        jobId: input.jobId,
        contactId: input.contactId,
        opportunityId: input.opportunityId,
        name: input.name,
        handle: outboundMessageHandle({ returned: data.handle, occupied: input.handle, kind: "reaction" }),
        kind: "reaction",
        detail: reaction.detail,
      });
      toast.success(data.mocked ? "Reaction logged. Connect Photon to send it." : "Reaction sent.");
      return true;
    },
    [logOutboundText],
  );

  const unsendText = useCallback(
    async (input: { to: string; handle: string }) => {
      const handle = input.handle.trim();
      if (!handle) return false;
      const response = await fetch("/api/messages/unsend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: input.to, handle }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; mocked?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        toast.error(data?.error || "Could not unsend that text.");
        return false;
      }
      const patch = { body: "Message unsent", status: "unsent", kind: "unsend", detail: "Unsent" };
      setState((prev) => ({
        ...prev,
        messages: prev.messages.map((message) => (message.handle === handle ? { ...message, ...patch } : message)),
      }));
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("messages")
          .update({
            body: patch.body,
            status: patch.status,
            imessage_kind: patch.kind,
            imessage_detail: patch.detail,
          })
          .eq("company_id", user.companyId)
          .eq("handle", handle);
        if (error && !isMissingMessages(error)) toast.error(error.message);
      }
      toast.success(data.mocked ? "Marked unsent here. Connect Photon to remove it from the phone." : "Message unsent.");
      return true;
    },
    [user.companyId],
  );

  const markThreadOpened = useCallback(
    async (threadKey: string) => {
      const key = threadKey.trim();
      if (!key || !looksLikeUuid(user.id) || !user.companyId) return;
      const writeKey = `${user.id}:${key}`;
      const nowMs = Date.now();
      const lastWrite = threadOpenWrites.current.get(writeKey) ?? 0;
      // The inbox effect used to call this on every book update. One write per open is enough.
      if (nowMs - lastWrite < 2000) return;
      threadOpenWrites.current.set(writeKey, nowMs);
      const openedAt = new Date(nowMs).toISOString();
      setState((prev) => {
        const opens = Array.isArray(prev.messageThreadOpens) ? prev.messageThreadOpens : [];
        const existing = opens.find(
          (row) => row.profileId === user.id && row.threadKey === key,
        );
        if (existing && existing.openedAt >= openedAt) return prev;
        return {
          ...prev,
          messageThreadOpens: existing
            ? opens.map((row) =>
                row.id === existing.id ? { ...row, openedAt } : row,
              )
            : [
                {
                  id: crypto.randomUUID(),
                  companyId: user.companyId,
                  profileId: user.id,
                  threadKey: key,
                  openedAt,
                },
                ...opens,
              ],
        };
      });
      const supabase = maybeClient();
      if (!supabase) return;
      let error: { message?: string; code?: string } | null = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
        const result = await supabase.from("message_thread_opens").upsert(
          {
            company_id: user.companyId,
            profile_id: user.id,
            thread_key: key,
            opened_at: openedAt,
          },
          { onConflict: "company_id,profile_id,thread_key" },
        );
        error = result.error;
        if (!error || !isTransientRequestError(error)) break;
      }
      // A dropped read-receipt must not toast "TypeError: Failed to fetch" over the inbox.
      if (error && !isMissingThreadOpens(error) && !isTransientRequestError(error)) toast.error(error.message);
    },
    [user.companyId, user.id],
  );

  const addThreadMember = useCallback(
    async (threadKey: string, profileId: string) => {
      const key = threadKey.trim();
      if (!key || !looksLikeUuid(profileId) || !user.companyId) return false;
      if (
        state.messageThreadMembers.some(
          (row) => row.threadKey === key && row.profileId === profileId,
        )
      ) {
        return true;
      }
      const row = {
        id: crypto.randomUUID(),
        companyId: user.companyId,
        threadKey: key,
        profileId,
        addedBy: looksLikeUuid(user.id) ? user.id : "",
      };
      setState((prev) => ({
        ...prev,
        messageThreadMembers: [row, ...prev.messageThreadMembers],
      }));
      const supabase = maybeClient();
      if (!supabase) return true;
      const { data, error } = await supabase
        .from("message_thread_members")
        .insert({
          id: row.id,
          company_id: row.companyId,
          thread_key: row.threadKey,
          profile_id: row.profileId,
          added_by: looksLikeUuid(user.id) ? user.id : null,
        })
        .select("*")
        .single();
      if (error) {
        if (!isMissingThreadMembers(error)) toast.error(error.message);
        return isMissingThreadMembers(error);
      }
      if (data) {
        setState((prev) => ({
          ...prev,
          messageThreadMembers: [
            mapMessageThreadMember(data),
            ...prev.messageThreadMembers.filter((item) => item.id !== row.id),
          ],
        }));
      }
      return true;
    },
    [state.messageThreadMembers, user.companyId, user.id],
  );

  const removeThreadMember = useCallback(
    async (threadKey: string, profileId: string) => {
      const key = threadKey.trim();
      if (!key || !profileId) return false;
      setState((prev) => ({
        ...prev,
        messageThreadMembers: prev.messageThreadMembers.filter(
          (row) => !(row.threadKey === key && row.profileId === profileId),
        ),
      }));
      const supabase = maybeClient();
      if (!supabase || !user.companyId) return true;
      const { error } = await supabase
        .from("message_thread_members")
        .delete()
        .eq("company_id", user.companyId)
        .eq("thread_key", key)
        .eq("profile_id", profileId);
      if (error && !isMissingThreadMembers(error)) {
        toast.error(error.message);
        return false;
      }
      return true;
    },
    [user.companyId],
  );

  const notifyStaffByText = useCallback(async (member: StaffMember | undefined, content: string) => {
    const to = member?.phone?.trim() ?? "";
    if (!member || !looksLikePhone(to) || !content.trim()) return;
    try {
      await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, content }),
      });
    } catch {
      // Lead still saved if Photon is down.
    }
  }, []);

  const notifyReturningClientByText = useCallback(
    async (members: StaffMember[], content: string) => {
      const supabase = isSupabaseConfigured() ? createClient() : null;
      for (const member of members) {
        if (supabase && !(await channelOpen(supabase, member.id, "returning_client", "text"))) continue;
        await notifyStaffByText(member, content);
      }
    },
    [notifyStaffByText],
  );

  const moveOpportunity = useCallback(
    async (
      id: string,
      stage: PipelineStage,
      lostReason?: string,
      extras?: { contractValue?: number; street?: string; city?: string; state?: string; postalCode?: string }
    ) => {
      let createdJob: Job | null = null;
      const current = state.opportunities.find((opportunity) => opportunity.id === id);
      if (!current) {
        return state.jobs.find((job) => job.opportunityId === id) ?? null;
      }
      const contractValue =
        extras?.contractValue ??
        contractValueForOpportunity(
          id,
          state.estimates,
          state.estimateLines,
          current.value,
          parseMarket(current.market, current.projectType),
        );
      const existingJob = state.jobs.find((job) => job.opportunityId === id) ?? null;
      if (current.stage === stage) {
        if (stage === "awarded" && extras?.contractValue != null) {
          const supabaseClient = maybeClient();
          if (!supabaseClient) {
            setState((prev) => ({
              ...prev,
              opportunities: prev.opportunities.map((opportunity) =>
                opportunity.id === id ? { ...opportunity, value: contractValue } : opportunity,
              ),
              jobs: prev.jobs.map((job) =>
                job.opportunityId === id ? { ...job, contractValue } : job,
              ),
            }));
            return existingJob ? { ...existingJob, contractValue } : null;
          }
          const { error: valueError } = await supabaseClient
            .from("opportunities")
            .update({ value: contractValue })
            .eq("id", id);
          if (valueError) toast.error(valueError.message);
          if (existingJob) {
            const { error: jobValueError } = await supabaseClient
              .from("jobs")
              .update({ contract_value: contractValue })
              .eq("id", existingJob.id);
            if (jobValueError) toast.error(jobValueError.message);
          }
          setState((prev) => ({
            ...prev,
            opportunities: prev.opportunities.map((opportunity) =>
              opportunity.id === id ? { ...opportunity, value: contractValue } : opportunity,
            ),
            jobs: prev.jobs.map((job) =>
              job.opportunityId === id ? { ...job, contractValue } : job,
            ),
          }));
          return existingJob ? { ...existingJob, contractValue } : null;
        }
        return existingJob;
      }
      const street = extras?.street ?? current.street ?? "";
      const city = extras?.city ?? current.city ?? "";
      const stateCode = extras?.state ?? current.state ?? "";
      const postalCode = extras?.postalCode ?? current.postalCode ?? "";
      const location =
        formatJobSite({ street, city, state: stateCode, postalCode }) || current.location;

      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => {
          const jobs = [...prev.jobs];
          let nextJobs = jobs;
          if (!isShelvedStage(stage) && !jobs.some((job) => job.opportunityId === id)) {
            nextJobs = [
              fillJobRecord(
                jobDraftFromOpportunity(current, {
                  id: crypto.randomUUID(),
                  ownerStaffId: staffByName(current.estimator, state.staff)?.id || user.staffId,
                  projectManager: current.estimator || user.name,
                }),
                current
              ),
              ...jobs,
            ];
            createdJob = nextJobs[0];
          } else {
            createdJob = jobs.find((job) => job.opportunityId === id) ?? null;
            nextJobs = jobs.map((job) => {
              if (job.opportunityId !== id) return job;
              if (isShelvedStage(stage)) return { ...job, status: "on_hold" as const };
              if (stage === "awarded") return { ...job, contractValue, street, city, state: stateCode, postalCode, location };
              return job;
            });
          }
          return {
            ...prev,
            opportunities: prev.opportunities.map((opportunity) =>
              opportunity.id === id
                ? {
                    ...opportunity,
                    stage,
                    value: stage === "awarded" ? contractValue : opportunity.value,
                    winProbability: STAGE_PROBABILITY[stage],
                    lostReason: stage === "lost" ? lostReason ?? opportunity.lostReason : opportunity.lostReason,
                    street: street || opportunity.street,
                    city: city || opportunity.city,
                    state: stateCode || opportunity.state,
                    postalCode: postalCode || opportunity.postalCode,
                    location,
                  }
                : opportunity
            ),
            jobs: nextJobs,
            activities: [
              {
                id: crypto.randomUUID(),
                entityType: "opportunity" as const,
                entityId: id,
                type: "stage_change" as const,
                body: `Moved from ${STAGE_LABELS[current.stage]} to ${STAGE_LABELS[stage]}.${
                  stage === "lost" && lostReason ? ` ${lostReason}` : ""
                }`,
                createdAt: new Date().toISOString(),
                author: user.name,
              },
              ...prev.activities,
            ],
          };
        });
        void recordCompanyAudit({
          entityType: "opportunity",
          entityId: id,
          action: "moved",
          before: current,
          after: {
            ...current,
            stage,
            lostReason: stage === "lost" ? (lostReason ?? current.lostReason) : current.lostReason,
            value: stage === "awarded" ? contractValue : current.value,
          },
          label: current.name || current.code,
          detail: `Moved opportunity from ${STAGE_LABELS[current.stage]} to ${STAGE_LABELS[stage]}${stage === "lost" && lostReason ? ` (${lostReason})` : ""}`,
          relatedOpportunityId: id,
          relatedJobId: state.jobs.find((job) => job.opportunityId === id)?.id ?? null,
        });
        return createdJob;
      }
      const { error } = await supabase
        .from("opportunities")
        .update({
          stage,
          win_probability: STAGE_PROBABILITY[stage],
          value: stage === "awarded" ? contractValue : current.value,
          lost_reason: stage === "lost" ? lostReason ?? current.lostReason ?? null : null,
        })
        .eq("id", id);
      if (error) {
        toast.error(
          isInvalidEnumValue(error)
            ? stage === "unqualified"
              ? "Cannot mark this unqualified yet. Run supabase/migrations/20261010170000_pipeline_unqualified.sql in the SQL editor."
              : stage === "inspection"
                ? "Cannot move to Inspection yet. Run supabase/migrations/20261215180000_pipeline_inspection_stage.sql in the SQL editor."
                : `Cannot move to ${STAGE_LABELS[stage]}. Run the pipeline supplementing migration in the SQL editor.`
            : error.message,
        );
        return null;
      }

      await addActivity({
        entityType: "opportunity",
        entityId: id,
        type: "stage_change",
        body: `Moved from ${STAGE_LABELS[current.stage]} to ${STAGE_LABELS[stage]}.${
          stage === "lost" && lostReason ? ` ${lostReason}` : ""
        }`,
      });
      await recordCompanyAudit({
        entityType: "opportunity",
        entityId: id,
        action: "moved",
        before: current,
        after: { ...current, stage, lostReason: stage === "lost" ? (lostReason ?? current.lostReason) : current.lostReason, value: contractValue },
        label: current.name || current.code,
        detail: `Moved opportunity from ${STAGE_LABELS[current.stage]} to ${STAGE_LABELS[stage]}${stage === "lost" && lostReason ? ` (${lostReason})` : ""}`,
        relatedOpportunityId: id,
        relatedJobId: state.jobs.find((job) => job.opportunityId === id)?.id ?? null,
      });

      if (!isShelvedStage(stage)) {
        const already = state.jobs.find((job) => job.opportunityId === id);
        if (already) {
          createdJob = already;
          if (stage === "awarded") {
            const { error: jobValueError } = await supabase
              .from("jobs")
              .update({
                contract_value: contractValue,
                street,
                city,
                state: stateCode,
                postal_code: postalCode,
                location,
              })
              .eq("id", already.id);
            if (jobValueError) toast.error(jobValueError.message);
            const awardedJob = {
              ...already,
              contractValue,
              street,
              city,
              state: stateCode,
              postalCode,
              location,
            };
            createdJob = awardedJob;
            setState((prev) => ({
              ...prev,
              opportunities: prev.opportunities.map((opportunity) =>
                opportunity.id === id ? { ...opportunity, value: contractValue, stage } : opportunity,
              ),
              jobs: prev.jobs.map((job) => (job.id === already.id ? awardedJob : job)),
            }));
          }
        } else {
          const awarded = fillJobRecord(
            jobDraftFromOpportunity(
              { ...current, value: stage === "awarded" ? contractValue : current.value, street, city, state: stateCode, postalCode, location },
              {
                id: crypto.randomUUID(),
                ownerStaffId: staffByName(current.estimator, state.staff)?.id || user.staffId,
                projectManager: current.estimator || user.name,
              },
            ),
            current
          );
          const payload = jobInsertPayload(awarded, user.companyId, {
            code: allocateCode(
              jobCodeOwnerName({
                projectManager: current.estimator || user.name,
                estimator: current.estimator,
                ownerStaffId: awarded.ownerStaffId,
                staff: state.staff,
                fallback: user.name,
              }),
              state.jobs,
              state.opportunities,
              current.code,
            ),
          });
          const inserted = await insertJobWithFallbacks(payload, async (row) => {
            const result = await supabase.from("jobs").insert(row as never).select("*").single();
            return { data: result.data, error: result.error };
          });
          if (inserted.hint) toast.message(inserted.hint);
          const data = inserted.data;
          const jobError = inserted.error;
          if (jobError) {
            toast.error(jobInsertError(jobError, "Could not open the job."));
          } else if (data) {
            createdJob = fillJobRecord(
              { ...mapJob(data), code: data.code || payload.code },
              current,
            );
            await claimOpenEstimates(supabase, {
              id: createdJob.id,
              opportunityId: createdJob.opportunityId,
            });
            await addActivity({
              entityType: "job",
              entityId: data.id,
              type: "note",
              body: "Job opened from the pipeline. Costs and receipts post to this job.",
            });
            queueSatelliteMeasurement(createdJob.id, createdJob);
          }
        }
      }

      if (isShelvedStage(stage)) {
        const existing = state.jobs.find((job) => job.opportunityId === id);
        if (existing) {
          await supabase.from("jobs").update({ status: "on_hold" }).eq("id", existing.id);
        }
      }

      await load();
      return createdJob;
    },
    [addActivity, load, recordCompanyAudit, state.estimateLines, state.estimates, state.jobs, state.opportunities, state.staff, user.companyId, user.name, user.staffId]
  );

  const updateOpportunity = useCallback(
    async (id: string, patch: Partial<Opportunity>, options?: { skipAudit?: boolean }) => {
      const before = state.opportunities.find((opportunity) => opportunity.id === id);
      const linked = state.jobs.find((job) => job.opportunityId === id);
      const jobUpdates = jobPatchFromLead(patch, linked);
      const apply = () =>
        setState((prev) => ({
          ...prev,
          opportunities: prev.opportunities.map((opportunity) =>
            opportunity.id === id ? { ...opportunity, ...patch } : opportunity
          ),
          jobs:
            linked && Object.keys(jobUpdates).length
              ? prev.jobs.map((job) =>
                  job.id === linked.id ? fillJobRecord({ ...job, ...jobUpdates }) : job,
                )
              : prev.jobs,
        }));
      const supabase = requireClient();
      if (!supabase) {
        apply();
        if (
          linked &&
          jobUpdates.projectManager !== undefined &&
          isJobReassigned(linked.projectManager, jobUpdates.projectManager)
        ) {
          fileJobCodeReviewRef.current(
            fillJobRecord({ ...linked, ...jobUpdates }),
            linked.projectManager,
            jobUpdates.projectManager,
          );
        }
        if (!options?.skipAudit && before) {
          await recordCompanyAudit({
            entityType: "opportunity",
            entityId: id,
            action: "updated",
            before,
            after: { ...before, ...patch },
            label: before.name || before.code,
            relatedJobId: linked?.id ?? null,
            relatedOpportunityId: id,
          });
        }
        return true;
      }
      let opportunityRow = opportunityPatch(patch);
      let { error } = await supabase.from("opportunities").update(opportunityRow).eq("id", id);
      if (error && isMissingReferralName(error) && opportunityRow.referral_name !== undefined) {
        const { referral_name: _referralName, ...withoutReferralName } = opportunityRow;
        opportunityRow = withoutReferralName;
        const retry = await supabase.from("opportunities").update(opportunityRow).eq("id", id);
        error = retry.error;
      }
      if (error) {
        if (isMissingMarketColumn(error)) {
          apply();
          toast.message(missingMarketMessage());
          return true;
        }
        toast.error(error.message);
        return false;
      }
      if (linked && Object.keys(jobUpdates).length) {
        const jobError = (await supabase.from("jobs").update(jobPatch(jobUpdates)).eq("id", linked.id)).error;
        if (jobError && !isMissingJobOverview(jobError) && !isMissingMarketColumn(jobError)) {
          toast.error(jobError.message);
        } else if (!jobError && addressFieldsChanged(linked, jobUpdates)) {
          queueSatelliteMeasurement(linked.id, { ...linked, ...jobUpdates });
        }
      }
      apply();
      if (
        linked &&
        jobUpdates.projectManager !== undefined &&
        isJobReassigned(linked.projectManager, jobUpdates.projectManager)
      ) {
        fileJobCodeReviewRef.current(
          fillJobRecord({ ...linked, ...jobUpdates }),
          linked.projectManager,
          jobUpdates.projectManager,
        );
      }
      if (!options?.skipAudit && before) {
        await recordCompanyAudit({
          entityType: "opportunity",
          entityId: id,
          action: "updated",
          before,
          after: { ...before, ...patch },
          label: before.name || before.code,
          relatedJobId: linked?.id ?? null,
          relatedOpportunityId: id,
        });
      }
      return true;
    },
    [recordCompanyAudit, state.jobs, state.opportunities]
  );

  async function blockOpenPermits(jobId: string) {
    if (!isSupabaseConfigured()) return false;
    const block = await readJobPermitCloseoutBlock(createClient(), jobId);
    if (!block) return false;
    reportPermitCloseoutBlock(block);
    return true;
  }

  const updateJob = useCallback(async (id: string, input: Partial<Job>, options?: { skipAudit?: boolean }) => {
    const before = state.jobs.find((job) => job.id === id);
    const patch = normalizeTradePatch(before, input);
    if (patch.status === "complete" && before && before.status !== "complete") {
      if (await blockOpenPermits(id)) return false;
    }
    const apply = () =>
      setState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => (job.id === id ? fillJobRecord({ ...job, ...patch }) : job)),
      }));
    const finish = async (ok: boolean) => {
      if (ok && before && patch.projectManager !== undefined && isJobReassigned(before.projectManager, patch.projectManager)) {
        fileJobCodeReviewRef.current(
          fillJobRecord({ ...before, ...patch }),
          before.projectManager,
          patch.projectManager,
        );
      }
      if (ok && !options?.skipAudit && before) {
        await recordCompanyAudit({
          entityType: "job",
          entityId: id,
          action: "updated",
          before,
          after: fillJobRecord({ ...before, ...patch }),
          label: before.name || before.code,
          relatedJobId: id,
          relatedOpportunityId: before.opportunityId,
        });
      }
      return ok;
    };
    const supabase = requireClient();
    if (!supabase) {
      apply();
      return finish(true);
    }
    let { error } = await supabase.from("jobs").update(jobPatch(patch)).eq("id", id);
    if (error && isMissingDeletedColumn(error)) {
      apply();
      toast.message(missingDeletedColumnMessage());
      return finish(true);
    }
    if (error && isMissingMarketColumn(error)) {
      apply();
      toast.message(missingMarketMessage());
      return finish(true);
    }
    if (error && isMissingTradesColumn(error)) {
      apply();
      toast.message(missingTradesMessage());
      return finish(true);
    }
    if (error && isMissingPrimaryPhotoColumn(error)) {
      apply();
      toast.message(missingPrimaryPhotoMessage());
      return finish(true);
    }
    if (error && isMissingJobCoords(error)) {
      apply();
      toast.message(missingStormMapMessage());
      return finish(true);
    }
    if (error && isMissingProjectedMargin(error)) {
      apply();
      toast.message(missingProjectedMarginMessage());
      return finish(true);
    }
    if (error && isMissingPrimaryContactColumn(error)) {
      error = (await supabase.from("jobs").update(omitPrimaryContact(jobPatch(patch)) as never).eq("id", id)).error;
      if (!error) {
        apply();
        toast.message(missingPrimaryContactMessage());
        return finish(true);
      }
    }
    if (error) {
      if (isMissingJobOverview(error)) {
        apply();
        toast.message(missingJobOverviewMessage());
        return finish(true);
      }
      toast.error(error.message);
      return false;
    }
    apply();
    if (before && addressFieldsChanged(before, patch)) {
      queueSatelliteMeasurement(id, { ...before, ...patch });
    }
    return finish(true);
  }, [recordCompanyAudit, state.jobs]);

  /** Push a priced estimate onto the lead/job. Leaves BD estimated value alone until there is a total. */
  const syncPipelineValueFromEstimate = useCallback(
    async (
      estimateId: string,
      book?: {
        estimates?: typeof state.estimates;
        estimateLines?: typeof state.estimateLines;
        jobs?: typeof state.jobs;
        opportunities?: typeof state.opportunities;
      },
    ) => {
      const estimates = book?.estimates ?? state.estimates;
      const estimateLines = book?.estimateLines ?? state.estimateLines;
      const jobs = book?.jobs ?? state.jobs;
      const opportunities = book?.opportunities ?? state.opportunities;
      const estimate = estimates.find((item) => item.id === estimateId);
      if (!estimate) return;
      const market = marketForEstimate(estimate, jobs, opportunities);
      const total = pricedEstimatePipelineValue(estimateId, estimates, estimateLines, market);
      if (total <= 0) return;
      if (estimate.opportunityId) {
        const opportunity = opportunities.find((item) => item.id === estimate.opportunityId);
        if (opportunity && opportunity.value !== total) {
          await updateOpportunity(estimate.opportunityId, { value: total }, { skipAudit: true });
        }
        return;
      }
      if (estimate.jobId) {
        const job = jobs.find((item) => item.id === estimate.jobId);
        if (job && job.contractValue !== total) {
          await updateJob(estimate.jobId, { contractValue: total }, { skipAudit: true });
        }
      }
    },
    [state.estimateLines, state.estimates, state.jobs, state.opportunities, updateJob, updateOpportunity],
  );

  const deleteJob = useCallback(
    async (id: string, reason: string) => {
      const trimmed = reason.trim();
      if (!trimmed) {
        toast.error("Write why this job is being deleted.");
        return false;
      }
      if (!canDeleteJobs(viewer) || impersonatedStaff) {
        toast.error("Only a company admin or director can delete a job.");
        return false;
      }
      const job = state.jobs.find((item) => item.id === id);
      if (!job) return false;
      if (job.deletedAt) {
        toast.message("This job is already in Deleted.");
        return false;
      }
      const after = {
        ...job,
        deletedAt: new Date().toISOString(),
        deletedReason: trimmed,
        deletedBy: user.name,
      };
      const ok = await updateJob(
        id,
        {
          deletedAt: after.deletedAt,
          deletedReason: trimmed,
          deletedBy: user.name,
        },
        { skipAudit: true },
      );
      if (!ok) return false;
      await recordCompanyAudit({
        entityType: "job",
        entityId: id,
        action: "deleted",
        before: job,
        after,
        label: job.name || job.code,
        detail: trimmed,
        relatedJobId: id,
        relatedOpportunityId: job.opportunityId,
      });
      await addActivity({
        entityType: "job",
        entityId: id,
        type: "audit",
        body: `Deleted this job. Reason: ${trimmed}`,
      });
      return true;
    },
    [addActivity, impersonatedStaff, recordCompanyAudit, state.jobs, updateJob, user.name, viewer],
  );

  const restoreJob = useCallback(
    async (id: string, options?: { skipAudit?: boolean }) => {
      if (!canDeleteJobs(viewer) || impersonatedStaff) {
        toast.error("Only a company admin or director can restore a job.");
        return false;
      }
      const job = state.jobs.find((item) => item.id === id);
      if (!job?.deletedAt) return false;
      const ok = await updateJob(
        id,
        {
          deletedAt: null,
          deletedReason: "",
          deletedBy: "",
        },
        { skipAudit: true },
      );
      if (!ok) return false;
      if (!options?.skipAudit) {
        await recordCompanyAudit({
          entityType: "job",
          entityId: id,
          action: "restored",
          before: job,
          after: { ...job, deletedAt: null, deletedReason: "", deletedBy: "" },
          label: job.name || job.code,
          relatedJobId: id,
          relatedOpportunityId: job.opportunityId,
        });
      }
      await addActivity({
        entityType: "job",
        entityId: id,
        type: "audit",
        body: "Restored this job to the board.",
      });
      return true;
    },
    [addActivity, impersonatedStaff, recordCompanyAudit, state.jobs, updateJob, viewer],
  );

  const moveWork = useCallback(
    async (jobId: string, column: WorkColumn) => {
      const job = state.jobs.find((item) => item.id === jobId);
      if (!job) return;
      if (column === "deleted") return;
      if (job.deletedAt) {
        const restored = await restoreJob(jobId);
        if (!restored) return;
      }
      const opportunity = job.opportunityId
        ? state.opportunities.find((item) => item.id === job.opportunityId)
        : undefined;
      const next = patchForWorkColumn(column);
      const displayed = workColumnFor({ ...job, deletedAt: null }, opportunity);
      const stageMatches = !next.stage || !opportunity || opportunity.stage === next.stage;
      // A sold job still in precon already sits in In progress. Starting production
      // still has to write the status, so a matching column is not enough to stop.
      if (displayed === column && stageMatches && job.status === next.status) return;
      if (opportunity && next.stage && opportunity.stage !== next.stage) {
        await moveOpportunity(opportunity.id, next.stage);
      }
      if (job.status !== next.status) {
        await updateJob(jobId, { status: next.status });
      }
      enqueueAutomationEventRef.current({ kind: "job_stage_changed", jobId, stage: column });
    },
    [moveOpportunity, restoreJob, state.jobs, state.opportunities, updateJob],
  );

  const moveScheduledInspection = useCallback(
    async (event: { kind: string; jobId: string | null; opportunityId: string | null }) => {
      if (event.kind !== "inspection") return;
      const book = bookRef.current;
      const job =
        (event.jobId ? book.jobs.find((item) => item.id === event.jobId) : undefined) ??
        (event.opportunityId
          ? book.jobs.find((item) => item.opportunityId === event.opportunityId)
          : undefined);
      const opportunity = job?.opportunityId
        ? book.opportunities.find((item) => item.id === job.opportunityId)
        : event.opportunityId
          ? book.opportunities.find((item) => item.id === event.opportunityId)
          : undefined;
      const column = job
        ? workColumnFor(job, opportunity)
        : opportunity
          ? workColumnFor({ status: "precon", opportunityId: opportunity.id, deletedAt: null }, opportunity)
          : null;
      if (!column || !columnAfterInspectionScheduled(column)) return;
      if (job) {
        await moveWork(job.id, "inspection");
        return;
      }
      if (opportunity) await moveOpportunity(opportunity.id, "inspection");
    },
    [moveOpportunity, moveWork],
  );

  function queueLeadCreated(opportunity: Opportunity, pipelineJob: Job | null) {
    bookRef.current = {
      ...bookRef.current,
      opportunities: [opportunity, ...bookRef.current.opportunities.filter((item) => item.id !== opportunity.id)],
      jobs: pipelineJob
        ? dedupeJobsByOpportunity([pipelineJob, ...bookRef.current.jobs])
        : bookRef.current.jobs,
    };
    if (!pipelineJob) return;
    enqueueAutomationEventRef.current({ kind: "lead_created", jobId: pipelineJob.id });
  }

  function queueAppointmentScheduled(event: { id: string; jobId: string | null; opportunityId: string | null }) {
    const jobId =
      event.jobId ||
      (event.opportunityId
        ? bookRef.current.jobs.find((job) => job.opportunityId === event.opportunityId)?.id
        : undefined);
    if (!jobId) return;
    enqueueAutomationEventRef.current({
      kind: "appointment_scheduled",
      jobId,
      eventId: event.id,
    });
  }

  const addOpportunity = useCallback(
    async (
      input: Omit<Opportunity, "id" | "code" | "createdAt" | "winProbability" | "ownerStaffId" | "market"> & {
        ownerStaffId?: string;
        market?: Opportunity["market"];
      }
    ) => {
      const ownerStaffId =
        input.ownerStaffId ||
        staffByName(input.estimator, state.staff)?.id ||
        user.staffId;
      const ownerName =
        state.staff.find((member) => member.id === ownerStaffId)?.name?.trim() || input.estimator;
      const originatorStaffId = input.originatorStaffId || user.staffId;
      const code = allocateCode(
        jobCodeOwnerName({
          estimator: input.estimator,
          ownerStaffId,
          staff: state.staff,
          fallback: user.name,
        }),
        state.jobs,
        state.opportunities,
      );
      const supabase = maybeClient();
      if (!supabase) {
        const opportunity: Opportunity = {
          ...input,
          id: crypto.randomUUID(),
          code,
          createdAt: new Date().toISOString(),
          winProbability: STAGE_PROBABILITY[input.stage],
          ownerStaffId,
          originatorStaffId,
          leadSource: input.leadSource ?? "",
          market: parseMarket(input.market, input.projectType),
          referralContactId: input.referralContactId ?? null,
          referralName: input.referralName?.trim() ?? "",
          street: input.street ?? "",
          city: input.city ?? "",
          state: input.state ?? "",
          postalCode: input.postalCode ?? "",
          notes: input.notes ?? "",
        };
        const pipelineJob =
          isShelvedStage(input.stage)
            ? null
            : fillJobRecord(
                jobDraftFromOpportunity(opportunity, {
                  ownerStaffId,
                  projectManager: ownerName,
                }),
                opportunity,
              );
        setState((prev) => ({
          ...prev,
          opportunities: [opportunity, ...prev.opportunities],
          jobs: pipelineJob ? dedupeJobsByOpportunity([pipelineJob, ...prev.jobs]) : prev.jobs,
        }));
        void recordCompanyAudit({
          entityType: "opportunity",
          entityId: opportunity.id,
          action: "created",
          after: opportunity,
          label: opportunity.name || opportunity.code,
          relatedOpportunityId: opportunity.id,
          relatedJobId: pipelineJob?.id ?? null,
        });
        if (leadAssignNeedsEmail(opportunity)) void requestLeadAssignNotification(opportunity.id);
        queueLeadCreated(opportunity, pipelineJob);
        return Object.assign(opportunity, { costingJob: pipelineJob });
      }
      const built = {
        company_id: user.companyId,
        name: input.name,
        client_id: input.clientId || null,
        primary_contact_id: input.primaryContactId || null,
        stage: input.stage,
        value: input.value,
        bid_due_at: input.bidDueAt,
        pre_bid_walk_at: input.preBidWalkAt,
        location: input.location,
        project_type: input.projectType,
        market: parseMarket(input.market, input.projectType),
        delivery_method: input.deliveryMethod,
        estimator: input.estimator,
        owner_staff_id: ownerStaffId || null,
        originator_staff_id: originatorStaffId || null,
        win_probability: STAGE_PROBABILITY[input.stage],
        next_step: input.nextStep,
        code,
        lead_source: input.leadSource ?? "",
        referral_contact_id: input.referralContactId || null,
        referral_name: input.referralName?.trim() ?? "",
        street: input.street ?? "",
        city: input.city ?? "",
        state: input.state ?? "",
        postal_code: input.postalCode ?? "",
        notes: input.notes ?? "",
      };
      let base: typeof built | Omit<typeof built, "referral_name"> = built;
      let { data, error } = await supabase.from("opportunities").insert(base).select("*").single();
      if (error && isMissingReferralName(error)) {
        const { referral_name: _referralName, ...withoutReferralName } = built;
        base = withoutReferralName;
        const retry = await supabase.from("opportunities").insert(base).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) {
          toast.message(
            "Saved. Run supabase/migrations/20261108180000_opportunity_referral_name.sql in the SQL editor so the referral name stays on the lead.",
          );
        }
      }
      if (error && isInvalidEnumValue(error)) {
        const retry = await supabase
          .from("opportunities")
          .insert({
            ...base,
            project_type: legacyProjectType(base.project_type),
            delivery_method: legacyDeliveryMethod(base.delivery_method),
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error && data) {
          toast.message(missingResidentialEnumsMessage());
        }
      }
      if (error && isMissingCodeColumn(error)) {
        const retry = await supabase.from("opportunities").insert(payloadWithoutCode(base)).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingCodeColumnMessage());
      }
      if (error && isMissingOriginator(error)) {
        const { originator_staff_id: _originator, ...withoutOriginator } = base;
        const retry = await supabase.from("opportunities").insert(withoutOriginator).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingOriginatorMessage());
      }
      if (error && isMissingMarketColumn(error)) {
        const { market: _market, ...withoutMarket } = base;
        const retry = await supabase.from("opportunities").insert(withoutMarket).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingMarketMessage());
      }
      if (error && isMissingLeadIntake(error)) {
        const slim = {
          company_id: base.company_id,
          name: base.name,
          client_id: base.client_id,
          primary_contact_id: base.primary_contact_id,
          stage: base.stage,
          value: base.value,
          bid_due_at: base.bid_due_at,
          pre_bid_walk_at: base.pre_bid_walk_at,
          location: base.location,
          project_type: isInvalidEnumValue(error)
            ? legacyProjectType(base.project_type)
            : base.project_type,
          delivery_method: isInvalidEnumValue(error)
            ? legacyDeliveryMethod(base.delivery_method)
            : base.delivery_method,
          estimator: base.estimator,
          owner_staff_id: base.owner_staff_id,
          win_probability: base.win_probability,
          next_step: base.next_step,
          code: base.code,
        };
        const retry = await supabase.from("opportunities").insert(slim).select("*").single();
        data = retry.data;
        error = retry.error;
        if (error && isInvalidEnumValue(error)) {
          const enumRetry = await supabase
            .from("opportunities")
            .insert({
              ...slim,
              project_type: legacyProjectType(base.project_type),
              delivery_method: legacyDeliveryMethod(base.delivery_method),
            })
            .select("*")
            .single();
          data = enumRetry.data;
          error = enumRetry.error;
          if (!error && data) toast.message(missingResidentialEnumsMessage());
        }
        if (error && isMissingCodeColumn(error)) {
          const withoutCode = await supabase
            .from("opportunities")
            .insert(payloadWithoutCode(slim))
            .select("*")
            .single();
          data = withoutCode.data;
          error = withoutCode.error;
          if (!error) toast.message(missingCodeColumnMessage());
        }
        if (error) {
          toast.error(
            isInvalidEnumValue(error)
              ? missingResidentialEnumsMessage()
              : "Run supabase/migrations/20260819250000_lead_intake.sql in the SQL editor, then try again.",
          );
          throw error;
        }
      }
      if (error || !data) {
        toast.error(
          isInvalidEnumValue(error)
            ? missingResidentialEnumsMessage()
            : codeInsertError(error, "Could not open the pursuit.")
        );
        throw error ?? new Error("Could not open the pursuit.");
      }
      const opportunity = {
        ...mapOpportunity(data),
        code: data.code || code,
        originatorStaffId: data.originator_staff_id || originatorStaffId,
        referralName: data.referral_name ?? input.referralName?.trim() ?? "",
      };
      const pipelineJob =
        isShelvedStage(opportunity.stage)
          ? null
          : fillJobRecord(
              jobDraftFromOpportunity(opportunity, {
                id: crypto.randomUUID(),
                ownerStaffId,
                projectManager: ownerName,
              }),
              opportunity,
            );
      let leadJobPersisted = false;
      if (pipelineJob) {
        const jobPayload = jobInsertPayload(pipelineJob, user.companyId, { id: pipelineJob.id });
        const inserted = await insertJobWithFallbacks(jobPayload, async (row) => {
          const result = await supabase.from("jobs").insert(row as never).select("*").single();
          return { data: result.data, error: result.error };
        });
        if (inserted.hint) toast.message(inserted.hint);
        const jobRow = inserted.data;
        const jobError = inserted.error;
        if (!jobError && jobRow) {
          Object.assign(
            pipelineJob,
            fillJobRecord({ ...mapJob(jobRow), code: jobRow.code || pipelineJob.code }, opportunity),
          );
          leadJobPersisted = true;
        } else if (jobError?.code === "23505") {
          const existing = await supabase
            .from("jobs")
            .select("*")
            .eq("opportunity_id", opportunity.id)
            .maybeSingle();
          if (existing.data) {
            Object.assign(
              pipelineJob,
              fillJobRecord(
                { ...mapJob(existing.data), code: existing.data.code || pipelineJob.code },
                opportunity,
              ),
            );
            leadJobPersisted = true;
          }
        } else if (jobError) {
          toast.error(jobInsertError(jobError, "Lead opened. Could not open the job for costing."));
        }
      }
      if (leadJobPersisted && pipelineJob) {
        await claimOpenEstimates(supabase, {
          id: pipelineJob.id,
          opportunityId: pipelineJob.opportunityId ?? opportunity.id,
        });
      }
      setState((prev) => ({
        ...prev,
        opportunities: [opportunity, ...prev.opportunities],
        jobs: pipelineJob ? dedupeJobsByOpportunity([pipelineJob, ...prev.jobs]) : prev.jobs,
        estimates:
          leadJobPersisted && pipelineJob
            ? claimEstimatesForJob(prev.estimates, pipelineJob)
            : prev.estimates,
      }));
      void addActivity({
        entityType: "opportunity",
        entityId: opportunity.id,
        type: "note",
        body: `Opened pursuit. Next step: ${opportunity.nextStep || "qualify the bid."}`,
      });
      void recordCompanyAudit({
        entityType: "opportunity",
        entityId: opportunity.id,
        action: "created",
        after: opportunity,
        label: opportunity.name || opportunity.code,
        relatedOpportunityId: opportunity.id,
        relatedJobId: pipelineJob?.id ?? null,
      });
      if (leadAssignNeedsEmail(opportunity)) void requestLeadAssignNotification(opportunity.id);
      if (leadJobPersisted && pipelineJob) queueSatelliteMeasurement(pipelineJob.id, pipelineJob);
      queueLeadCreated(opportunity, leadJobPersisted ? pipelineJob : null);
      return Object.assign(opportunity, { costingJob: pipelineJob });
    },
    [addActivity, recordCompanyAudit, state.jobs, state.opportunities, state.staff, user.companyId, user.name, user.staffId]
  );

  const ensureLeadForEstimate = useCallback(
    async (input: {
      name: string;
      clientId: string | null;
      opportunityId: string | null;
      jobId: string | null;
      contactId?: string | null;
      street?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      market?: Opportunity["market"];
    }) => {
      if (input.opportunityId) return input.opportunityId;
      const job = input.jobId ? state.jobs.find((item) => item.id === input.jobId) : undefined;
      if (job?.opportunityId) return job.opportunityId;
      const site =
        formatJobSite({
          street: input.street,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
        }) ||
        job?.location ||
        "";
      if (input.contactId) {
        const sameSite = state.opportunities.find(
          (opportunity) =>
            !isShelvedStage(opportunity.stage) &&
            opportunity.primaryContactId === input.contactId &&
            Boolean(site) &&
            (formatJobSite(opportunity) === site || opportunity.location === site),
        );
        if (sameSite) return sameSite.id;
        const openLead = state.opportunities.find(
          (opportunity) =>
            !isShelvedStage(opportunity.stage) && opportunity.primaryContactId === input.contactId,
        );
        if (openLead) return openLead.id;
        const openJob = state.jobs.find(
          (item) =>
            item.primaryContactId === input.contactId &&
            item.status !== "complete" &&
            item.opportunityId,
        );
        if (openJob?.opportunityId) return openJob.opportunityId;
      }
      const opportunity = await addOpportunity({
        name: input.name,
        clientId: input.clientId ?? job?.clientId ?? null,
        primaryContactId: input.contactId || job?.primaryContactId || "",
        stage: "pursuing",
        value: 0,
        bidDueAt: null,
        preBidWalkAt: null,
        location: site || "Address TBD",
        projectType: job?.projectType || projectTypeForMarket(input.market ?? job?.market ?? "residential"),
        market: input.market ?? workMarket(job, undefined),
        deliveryMethod: "fixed_price",
        estimator: user.name,
        nextStep: "Write and send the proposal.",
        leadSource: job?.leadSource || "",
        referralContactId: null,
        street: input.street ?? job?.street ?? "",
        city: input.city ?? job?.city ?? "",
        state: input.state ?? job?.state ?? "",
        postalCode: input.postalCode ?? job?.postalCode ?? "",
        notes: "",
      });
      return opportunity.id;
    },
    [addOpportunity, state.jobs, state.opportunities, user.name]
  );

  const addClient = useCallback(
    async (input: Omit<Client, "id"> & {
      contactName?: string;
      contactTitle?: string;
      email?: string;
      phone?: string;
      isReferralPartner?: boolean;
    }) => {
      const { contactName, contactTitle, email, phone, isReferralPartner, parentClientId, ...clientInput } = input;
      const contactEmail = email?.trim() ?? "";
      const contactPhone = storedPhone(phone ?? "");
      const supabase = requireClient();
      if (!supabase) {
        const client: Client = { ...clientInput, id: crypto.randomUUID(), parentClientId: parentClientId ?? null };
        const contacts = contactName
          ? [
              {
                id: crypto.randomUUID(),
                clientId: client.id,
                name: contactName,
                title: contactTitle || "Primary contact",
                email: contactEmail,
                phone: contactPhone,
                ownerStaffId: user.staffId,
                isReferralPartner: Boolean(isReferralPartner),
                listingWatchUrl: "",
                listingWatchEnabled: false,
              } satisfies Contact,
            ]
          : [];
        setState((prev) => ({
          ...prev,
          clients: [client, ...prev.clients],
          contacts: [...contacts, ...prev.contacts],
        }));
        return client;
      }
      const { data, error } = await supabase
        .from("clients")
        .insert({
          company_id: user.companyId,
          ...clientInput,
          // Only sent when set, so books without the parent column still add companies.
          ...(parentClientId ? { parent_client_id: parentClientId } : {}),
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(
          isMissingClientParent(error) ? missingClientParentMessage() : (error?.message ?? "Could not add the client."),
        );
        throw error ?? new Error("Could not add the client.");
      }
      const client = mapClient(data);
      setState((prev) => ({ ...prev, clients: [client, ...prev.clients] }));
      if (contactName) {
        const { data: contact, error: contactError } = await supabase
          .from("contacts")
          .insert({
            company_id: user.companyId,
            client_id: client.id,
            name: contactName,
            title: contactTitle || "Primary contact",
            email: contactEmail,
            phone: contactPhone,
            owner_staff_id: user.staffId || null,
            is_referral_partner: Boolean(isReferralPartner),
          })
          .select("*")
          .single();
        if (contactError) toast.error(contactError.message);
        else if (contact) {
          setState((prev) => ({ ...prev, contacts: [mapContact(contact), ...prev.contacts] }));
        }
      }
      return client;
    },
    [user.companyId, user.staffId]
  );

  const updateClient = useCallback(
    async (id: string, patch: Partial<Omit<Client, "id">>) => {
      const before = state.clients.find((client) => client.id === id);
      if (!before) return false;
      if (patch.parentClientId) {
        // A company cannot sit under itself or under one of its own offices.
        const loop = companyFamily(state.clients, id).some((client) => client.id === patch.parentClientId);
        if (loop) {
          toast.error("That company already rolls up under this one.");
          return false;
        }
      }
      const apply = () =>
        setState((prev) => ({
          ...prev,
          clients: prev.clients.map((client) => (client.id === id ? { ...client, ...patch } : client)),
        }));
      const supabase = requireClient();
      if (!supabase) {
        apply();
        return true;
      }
      const { error } = await supabase.from("clients").update(clientPatch(patch)).eq("id", id);
      if (error) {
        toast.error(
          isMissingClientParent(error) ? missingClientParentMessage() : error.message || "Could not save the company.",
        );
        return false;
      }
      apply();
      return true;
    },
    [state.clients],
  );

  const addContact = useCallback(
    async (input: Omit<Contact, "id">) => {
      const contact: Contact = {
        id: "",
        ...input,
        phone: storedPhone(input.phone),
        listingWatchUrl: input.listingWatchUrl ?? "",
        listingWatchEnabled: Boolean(input.listingWatchEnabled),
        ownerStaffId: input.ownerStaffId || user.staffId,
      };
      const supabase = requireClient();
      if (!supabase) {
        const created = { ...contact, id: crypto.randomUUID() };
        setState((prev) => ({ ...prev, contacts: [created, ...prev.contacts] }));
        void recordCompanyAudit({
          entityType: "contact",
          entityId: created.id,
          action: "created",
          after: created,
          label: created.name,
        });
        return created;
      }
      const { data, error } = await supabase
        .from("contacts")
        .insert({
          company_id: user.companyId,
          client_id: contact.clientId || null,
          name: contact.name,
          title: contact.title,
          email: contact.email,
          phone: contact.phone,
          owner_staff_id: contact.ownerStaffId || null,
          is_referral_partner: contact.isReferralPartner,
          listing_watch_url: contact.listingWatchUrl || "",
          listing_watch_enabled: Boolean(contact.listingWatchEnabled),
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(
          isRequiredClientId(error) ? requiredClientIdMessage() : error?.message ?? "Could not add the contact."
        );
        throw error ?? new Error("Could not add the contact.");
      }
      const mapped = mapContact(data);
      setState((prev) => ({ ...prev, contacts: [mapped, ...prev.contacts] }));
      void recordCompanyAudit({
        entityType: "contact",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.name,
      });
      return mapped;
    },
    [recordCompanyAudit, user.companyId, user.staffId]
  );

  const updateContact = useCallback(
    async (id: string, patch: Partial<Omit<Contact, "id">>, options?: { skipAudit?: boolean }) => {
      const before = state.contacts.find((contact) => contact.id === id);
      const nextPatch = patch.phone !== undefined ? { ...patch, phone: storedPhone(patch.phone) } : patch;
      const apply = () =>
        setState((prev) => ({
          ...prev,
          contacts: prev.contacts.map((contact) =>
            contact.id === id ? { ...contact, ...nextPatch } : contact
          ),
        }));
      const finish = async (ok: boolean) => {
        if (ok && !options?.skipAudit && before) {
          await recordCompanyAudit({
            entityType: "contact",
            entityId: id,
            action: "updated",
            before,
            after: { ...before, ...nextPatch },
            label: before.name,
          });
        }
        return ok;
      };
      const supabase = requireClient();
      if (!supabase) {
        apply();
        return finish(true);
      }
      const { error } = await supabase.from("contacts").update(contactPatch(nextPatch)).eq("id", id);
      if (error) {
        toast.error(
          isRequiredClientId(error) ? requiredClientIdMessage() : error.message || "Could not save the contact."
        );
        return false;
      }
      apply();
      return finish(true);
    },
    [recordCompanyAudit, state.contacts]
  );

  const assignOpportunityOwner = useCallback(
    async (id: string, staffId: string) => {
      const member = state.staff.find((item) => item.id === staffId);
      if (!member || member.locked) {
        toast.error("Pick someone with an active seat.");
        return false;
      }
      const opportunity = state.opportunities.find((item) => item.id === id);
      if (!opportunity) return false;
      const previousOwnerId = opportunity.ownerStaffId;
      const ok = await updateOpportunity(id, { ownerStaffId: staffId, estimator: member.name }, { skipAudit: true });
      if (!ok) return false;
      void recordCompanyAudit({
        entityType: "opportunity",
        entityId: id,
        action: "assigned",
        before: opportunity,
        after: { ...opportunity, ownerStaffId: staffId, estimator: member.name },
        label: opportunity.name || opportunity.code,
        detail: `Assigned opportunity to ${member.name}`,
        relatedOpportunityId: id,
        relatedJobId: state.jobs.find((item) => item.opportunityId === id)?.id ?? null,
      });
      const job = state.jobs.find((item) => item.opportunityId === id);
      if (job) {
        await updateJob(job.id, { ownerStaffId: staffId, projectManager: member.name });
      }
      const contact = opportunity.primaryContactId
        ? state.contacts.find((item) => item.id === opportunity.primaryContactId)
        : undefined;
      if (
        contact &&
        !contact.isReferralPartner &&
        (!contact.ownerStaffId || contact.ownerStaffId === previousOwnerId)
      ) {
        await updateContact(contact.id, { ownerStaffId: staffId });
      }
      if (leadAssignNeedsEmail({ ownerStaffId: staffId, originatorStaffId: opportunity.originatorStaffId })) {
        void requestLeadAssignNotification(id);
      }
      if (previousOwnerId !== staffId && job) {
        bookRef.current = {
          ...bookRef.current,
          jobs: bookRef.current.jobs.map((item) =>
            item.id === job.id ? { ...item, ownerStaffId: staffId, projectManager: member.name } : item,
          ),
          opportunities: bookRef.current.opportunities.map((item) =>
            item.id === id ? { ...item, ownerStaffId: staffId, estimator: member.name } : item,
          ),
        };
        enqueueAutomationEventRef.current({ kind: "lead_assigned", jobId: job.id });
      }
      if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH));
      return true;
    },
    [state.contacts, state.jobs, state.opportunities, state.staff, updateContact, updateJob, updateOpportunity, recordCompanyAudit]
  );

  const addJob = useCallback(
    async (input: Omit<JobDraft, "id" | "ownerStaffId"> & { ownerStaffId?: string }) => {
      const ownerStaffId =
        input.ownerStaffId ||
        staffByName(input.projectManager, state.staff)?.id ||
        user.staffId;
      const linked = input.opportunityId
        ? state.opportunities.find((opportunity) => opportunity.id === input.opportunityId)
        : undefined;
      const code = allocateCode(
        jobCodeOwnerName({
          projectManager: input.projectManager,
          estimator: linked?.estimator,
          ownerStaffId,
          staff: state.staff,
          fallback: user.name,
        }),
        state.jobs,
        state.opportunities,
        linked?.code,
      );
      const job = fillJobRecord({ ...input, id: crypto.randomUUID(), ownerStaffId, code }, linked);
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          jobs: [job, ...prev.jobs],
          estimates: claimEstimatesForJob(prev.estimates, job),
        }));
        void recordCompanyAudit({
          entityType: "job",
          entityId: job.id,
          action: "created",
          after: job,
          label: job.name || job.code,
          relatedJobId: job.id,
          relatedOpportunityId: job.opportunityId,
        });
        enqueueAutomationEventRef.current({ kind: "job_created", jobId: job.id });
        return job;
      }
      const payload = jobInsertPayload(job, user.companyId, { code });
      const inserted = await insertJobWithFallbacks(payload, async (row) => {
        const result = await supabase.from("jobs").insert(row as never).select("*").single();
        return { data: result.data, error: result.error };
      });
      if (inserted.hint) toast.message(inserted.hint);
      const data = inserted.data;
      const error = inserted.error;
      if (error || !data) {
        toast.error(jobInsertError(error, "Could not log the job."));
        throw error ?? new Error("Could not log the job.");
      }
      const mapped = fillJobRecord({ ...job, id: data.id, code: data.code || code }, linked);
      await claimOpenEstimates(supabase, { id: mapped.id, opportunityId: mapped.opportunityId });
      setState((prev) => ({
        ...prev,
        jobs: [mapped, ...prev.jobs],
        estimates: claimEstimatesForJob(prev.estimates, mapped),
      }));
      void addActivity({
        entityType: "job",
        entityId: mapped.id,
        type: "note",
        body: "Job logged. Set the field team and confirm contract value.",
      });
      void recordCompanyAudit({
        entityType: "job",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.name || mapped.code,
        relatedJobId: mapped.id,
        relatedOpportunityId: mapped.opportunityId,
      });
      enqueueAutomationEventRef.current({ kind: "job_created", jobId: mapped.id });
      queueSatelliteMeasurement(mapped.id, mapped);
      return mapped;
    },
    [addActivity, recordCompanyAudit, state.jobs, state.opportunities, state.staff, user.companyId, user.name, user.staffId]
  );

  const toggleTask = useCallback(async (id: string) => {
    const current = state.tasks.find((task) => task.id === id);
    if (!current) return;
    const completing = !current.completed;
    const groupKey = completing ? sharedReviewGroupId(current) : null;
    const group = groupKey
      ? state.tasks.filter((task) => sharedReviewGroupId(task) === groupKey)
      : [current];
    const ids = new Set(group.map((task) => task.id));
    const apply = (tasks: Task[]) =>
      tasks.map((task) => (ids.has(task.id) ? { ...task, completed: completing } : task));
    const supabase = requireClient();
    if (!supabase) {
      setState((prev) => ({ ...prev, tasks: apply(prev.tasks) }));
      for (const task of group) {
        const after = { ...task, completed: completing };
        void recordCompanyAudit({
          entityType: "task",
          entityId: task.id,
          action: "status_changed",
          before: task,
          after,
          label: task.title,
          detail: completing ? "Marked task complete" : "Reopened task",
        });
      }
      return;
    }
    const { error } = await supabase.from("tasks").update({ completed: completing }).in("id", [...ids]);
    if (error) {
      toast.error(error.message);
      return;
    }
    setState((prev) => ({ ...prev, tasks: apply(prev.tasks) }));
    for (const task of group) {
      const after = { ...task, completed: completing };
      void recordCompanyAudit({
        entityType: "task",
        entityId: task.id,
        action: "status_changed",
        before: task,
        after,
        label: task.title,
        detail: completing ? "Marked task complete" : "Reopened task",
      });
    }
  }, [recordCompanyAudit, state.tasks]);

  const addTask = useCallback(
    async (input: TaskDraft) => {
      const notes = input.notes?.trim() ?? "";
      const people = taskAssignees({ assignee: input.assignee, assignees: input.assignees });
      const localTask: Task = {
        id: crypto.randomUUID(),
        title: input.title.trim(),
        dueAt: input.dueAt,
        completed: input.completed === true,
        relatedType: input.relatedType,
        relatedId: input.relatedId,
        assignee: people[0] ?? "",
        assignees: people,
        notes,
        remindedAt: null,
      };
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, tasks: [localTask, ...prev.tasks] }));
        void recordCompanyAudit({
          entityType: "task",
          entityId: localTask.id,
          action: "created",
          after: localTask,
          label: localTask.title,
        });
        return localTask;
      }
      let payload: Database["public"]["Tables"]["tasks"]["Insert"] = {
        company_id: user.companyId,
        title: localTask.title,
        due_at: localTask.dueAt,
        completed: localTask.completed,
        related_type: localTask.relatedType,
        related_id: localTask.relatedId,
        assignee: people[0] ?? "",
        assignees: people,
        notes,
      };
      let inserted = await supabase.from("tasks").insert(payload).select("*").single();
      if (inserted.error && isMissingTaskAssigneesColumn(inserted.error)) {
        toast.message(missingTaskAssigneesMessage());
        const { assignees: _assignees, ...rest } = payload;
        payload = { ...rest, assignee: encodeTaskAssignees(people) };
        inserted = await supabase.from("tasks").insert(payload).select("*").single();
      }
      if (inserted.error && isMissingTaskDeskColumns(inserted.error)) {
        toast.message(missingTaskDeskMessage());
        const { notes: _notes, ...rest } = payload;
        inserted = await supabase.from("tasks").insert(rest).select("*").single();
      }
      if (inserted.error || !inserted.data) {
        toast.error(inserted.error?.message ?? "Could not add the task.");
        return null;
      }
      const mappedTask = mapTask(inserted.data);
      setState((prev) => ({ ...prev, tasks: [mappedTask, ...prev.tasks] }));
      void recordCompanyAudit({
        entityType: "task",
        entityId: mappedTask.id,
        action: "created",
        after: mappedTask,
        label: mappedTask.title,
      });
      return mappedTask;
    },
    [recordCompanyAudit, user.companyId]
  );

  const fileJobCodeReview = useCallback(
    async (job: Job, fromName: string, toName: string) => {
      const alreadyOpen = state.tasks.some(
        (task) =>
          !task.completed &&
          task.relatedId === job.id &&
          isJobCodeReviewTask(task),
      );
      if (alreadyOpen || filingJobCodeReviews.current.has(job.id)) return;
      filingJobCodeReviews.current.add(job.id);
      const suggested = suggestedJobCode(
        toName,
        job.code,
        existingRecordCodes([...state.jobs, ...state.opportunities]),
      );
      const title = jobCodeReviewTitle(job.code);
      const notes = jobCodeReviewNotes({
        fromName,
        toName,
        fromCode: job.code,
        suggestedCode: suggested,
      });
      try {
        const audience = codeReviewAudience(state.staff);
        const people = normalizeTaskAssignees(audience.map((member) => member.name));
        const sms = jobCodeReviewSms({
          jobCode: job.code,
          fromName,
          toName,
          suggestedCode: suggested,
        });
        if (people.length) {
          try {
            await addTask({
              title,
              dueAt: localYmd(new Date()),
              relatedType: "job",
              relatedId: job.id,
              assignee: people[0] ?? "",
              assignees: people,
              notes,
            });
          } catch {
            // Local book or missing tasks table — notice still stands.
          }
        }
        for (const member of audience) {
          await notifyStaffByText(member, sms);
        }
        await addActivity({
          entityType: "job",
          entityId: job.id,
          type: "note",
          body: `${fromName} handed this job to ${toName}. Company admins and accounting can redo ${job.code} as ${suggested} or keep it.`,
        });
        toast.message("Company admins and accounting can redo or change the job code.");
      } catch {
        filingJobCodeReviews.current.delete(job.id);
      }
    },
    [addActivity, addTask, notifyStaffByText, state.jobs, state.opportunities, state.staff, state.tasks],
  );
  fileJobCodeReviewRef.current = (job, fromName, toName) => {
    void fileJobCodeReview(job, fromName, toName);
  };

  const updateTask = useCallback(
    async (id: string, patch: Partial<Omit<Task, "id">>) => {
      const current = state.tasks.find((task) => task.id === id);
      if (!current) return;
      const people =
        patch.assignees !== undefined
          ? taskAssignees({ assignees: patch.assignees, assignee: patch.assignee ?? current.assignee })
          : patch.assignee !== undefined
            ? taskAssignees({ assignee: patch.assignee })
            : taskAssignees(current);
      const after: Task = {
        ...current,
        ...patch,
        id,
        assignee: people[0] ?? "",
        assignees: people,
        notes: patch.notes !== undefined ? patch.notes : current.notes,
        remindedAt: patch.dueAt !== undefined && patch.dueAt !== current.dueAt ? null : (patch.remindedAt ?? current.remindedAt),
      };
      const groupKey = patch.assignees !== undefined ? sharedReviewGroupId(after) : null;
      const siblingIds = groupKey
        ? state.tasks.filter((task) => task.id !== id && sharedReviewGroupId(task) === groupKey).map((task) => task.id)
        : [];
      const apply = (tasks: Task[]) =>
        tasks
          .filter((task) => !siblingIds.includes(task.id))
          .map((task) => (task.id === id ? after : task));
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, tasks: apply(prev.tasks) }));
        void recordCompanyAudit({
          entityType: "task",
          entityId: id,
          action: "updated",
          before: current,
          after,
          label: after.title,
        });
        return;
      }
      let nextPatch = taskPatch(
        patch.assignees !== undefined || patch.assignee !== undefined
          ? { ...patch, assignee: after.assignee, assignees: after.assignees }
          : patch,
      );
      let { error } = await supabase.from("tasks").update(nextPatch).eq("id", id);
      if (error && isMissingTaskAssigneesColumn(error)) {
        toast.message(missingTaskAssigneesMessage());
        const { assignees: _assignees, ...rest } = nextPatch;
        nextPatch = { ...rest, assignee: encodeTaskAssignees(people) };
        ({ error } = await supabase.from("tasks").update(nextPatch).eq("id", id));
      }
      if (error && isMissingTaskDeskColumns(error)) {
        toast.message(missingTaskDeskMessage());
        const { notes: _notes, reminded_at: _reminded, ...rest } = nextPatch;
        nextPatch = rest;
        ({ error } = await supabase.from("tasks").update(nextPatch).eq("id", id));
      }
      if (error) {
        toast.error(error.message);
        return;
      }
      if (siblingIds.length) {
        const removed = await supabase.from("tasks").delete().in("id", siblingIds);
        if (removed.error) toast.error(removed.error.message);
      }
      setState((prev) => ({ ...prev, tasks: apply(prev.tasks) }));
      void recordCompanyAudit({
        entityType: "task",
        entityId: id,
        action: "updated",
        before: current,
        after,
        label: after.title,
      });
    },
    [recordCompanyAudit, state.tasks]
  );

  const decideJobCodeReview = useCallback(
    async (jobId: string, decision: "redo" | "keep" | "change", code?: string) => {
      if (!canReviewJobCodes(effectiveStaff?.role)) {
        toast.error("Company admins and accounting change the job code after a reassignment.");
        return false;
      }
      const job = state.jobs.find((item) => item.id === jobId);
      if (!job) return false;
      const open = state.tasks.filter(
        (task) => !task.completed && task.relatedId === jobId && isJobCodeReviewTask(task),
      );
      const parsed = parseJobCodeReviewNotes(open[0]?.notes);
      const nextCode =
        decision === "keep"
          ? job.code
          : (code?.trim() || parsed.suggestedCode || suggestedJobCode(
              job.projectManager || parsed.toName,
              job.code,
              existingRecordCodes([...state.jobs, ...state.opportunities]),
            ));
      if (decision !== "keep" && nextCode && nextCode !== job.code) {
        const ok = await updateJob(job.id, { code: nextCode }, { skipAudit: true });
        if (!ok) return false;
        if (job.opportunityId) {
          await updateOpportunity(job.opportunityId, { code: nextCode }, { skipAudit: true });
        }
        void recordCompanyAudit({
          entityType: "job",
          entityId: job.id,
          action: "updated",
          before: job,
          after: { ...job, code: nextCode },
          label: nextCode,
          detail: decision === "redo" ? `Redid job code as ${nextCode}` : `Changed job code to ${nextCode}`,
          relatedJobId: job.id,
          relatedOpportunityId: job.opportunityId,
        });
        await addActivity({
          entityType: "job",
          entityId: job.id,
          type: "note",
          body:
            decision === "redo"
              ? `Job code redone as ${nextCode} for ${job.projectManager || parsed.toName}.`
              : `Job code changed from ${job.code} to ${nextCode}.`,
        });
        toast.success(`Job code is now ${nextCode}.`);
      } else {
        toast.message(`Kept ${job.code}.`);
      }
      for (const task of open) {
        await updateTask(task.id, { completed: true });
      }
      filingJobCodeReviews.current.delete(jobId);
      return true;
    },
    [addActivity, effectiveStaff?.role, recordCompanyAudit, state.jobs, state.opportunities, state.tasks, updateJob, updateOpportunity, updateTask],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const current = state.tasks.find((task) => task.id === id);
      if (!current) return;
      const groupKey = sharedReviewGroupId(current);
      const group = groupKey ? state.tasks.filter((task) => sharedReviewGroupId(task) === groupKey) : [current];
      const ids = new Set(group.map((task) => task.id));
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, tasks: prev.tasks.filter((task) => !ids.has(task.id)) }));
        for (const task of group) {
          void recordCompanyAudit({
            entityType: "task",
            entityId: task.id,
            action: "deleted",
            before: task,
            label: task.title,
          });
        }
        return;
      }
      const { error } = await supabase.from("tasks").delete().in("id", [...ids]);
      if (error) {
        toast.error(error.message);
        return;
      }
      setState((prev) => ({ ...prev, tasks: prev.tasks.filter((task) => !ids.has(task.id)) }));
      for (const task of group) {
        void recordCompanyAudit({
          entityType: "task",
          entityId: task.id,
          action: "deleted",
          before: task,
          label: task.title,
        });
      }
    },
    [recordCompanyAudit, state.tasks]
  );

  const enqueueAutomationEvent = useCallback(
    async (event: AutomationEvent) => {
      const book = bookRef.current;
      if (!book.automations.length) return;
      const planned = plannedRunsForEvent({ event, book, company: companySettings });
      if (planned.length === 0) return;
      setState((prev) => {
        const next = { ...prev, automationRuns: [...planned, ...prev.automationRuns] };
        bookRef.current = next;
        return next;
      });
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        for (const run of planned) {
          const { error } = await supabase.from("automation_runs").insert(automationRunInsertPayload(run));
          if (error) console.error("[automations] queue", error.message);
        }
      }
      for (const run of planned) {
        if (run.status === "confirmed") {
          void fetch("/api/automations/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ runId: run.id }),
          }).catch(() => undefined);
        }
      }
    },
    [companySettings, user.companyId],
  );
  enqueueAutomationEventRef.current = (event) => {
    void enqueueAutomationEvent(event);
  };

  const saveAutomation = useCallback(
    async (input: Partial<Automation> & Pick<Automation, "name" | "triggerKind" | "actions">) => {
      if (!canManageAutomations(viewer?.role ?? "project_manager", viewer)) {
        toast.error("Only a company admin, a director, or a seat granted manage automations, can save these.");
        return null;
      }
      const current = input.id ? state.automations.find((item) => item.id === input.id) : undefined;
      let smsConfigured: boolean | undefined;
      try {
        const response = await fetch("/api/messages/send");
        const payload = (await response.json().catch(() => ({}))) as { configured?: boolean };
        smsConfigured = Boolean(payload.configured);
      } catch {
        smsConfigured = undefined;
      }
      const check = validateAutomationDraft(
        {
          name: input.name,
          triggerKind: input.triggerKind,
          triggerConfig: input.triggerConfig ?? current?.triggerConfig ?? {},
          conditions: input.conditions ?? current?.conditions ?? [],
          actions: input.actions,
        },
        { smsConfigured },
      );
      if (!check.ok) {
        toast.error(check.errors[0] ?? "Fix the highlighted fields.");
        return null;
      }
      const now = new Date().toISOString();
      const row: Automation = {
        id: current?.id ?? crypto.randomUUID(),
        companyId: user.companyId,
        name: input.name.trim(),
        description: input.description ?? current?.description ?? "",
        triggerKind: input.triggerKind,
        triggerConfig: input.triggerConfig ?? current?.triggerConfig ?? {},
        conditions: input.conditions ?? current?.conditions ?? [],
        actions: input.actions,
        requiresConfirmation: input.requiresConfirmation ?? current?.requiresConfirmation ?? true,
        oncePerJob: input.oncePerJob ?? current?.oncePerJob ?? true,
        enabled: input.enabled ?? current?.enabled ?? true,
        createdByStaffId: current?.createdByStaffId ?? viewer?.id ?? null,
        lastFiredAt: current?.lastFiredAt ?? null,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        const { data, error } = await supabase
          .from("automations")
          .upsert(automationInsertPayload(row, user.companyId))
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message ?? "Could not save that automation.");
          return null;
        }
        const mapped = mapAutomation(data);
        setState((prev) => ({
          ...prev,
          automations: [mapped, ...prev.automations.filter((item) => item.id !== mapped.id)],
        }));
        return mapped;
      }
      setState((prev) => ({
        ...prev,
        automations: [row, ...prev.automations.filter((item) => item.id !== row.id)],
      }));
      return row;
    },
    [state.automations, user.companyId, viewer],
  );

  const setAutomationEnabled = useCallback(
    async (id: string, enabled: boolean) => {
      if (!canManageAutomations(viewer?.role ?? "project_manager", viewer)) {
        toast.error("Only a company admin, a director, or a seat granted manage automations, can pause these.");
        return false;
      }
      const current = state.automations.find((item) => item.id === id);
      if (!current) return false;
      setState((prev) => ({
        ...prev,
        automations: prev.automations.map((item) => (item.id === id ? { ...item, enabled } : item)),
      }));
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase.from("automations").update({ enabled, updated_at: new Date().toISOString() }).eq("id", id);
        if (error) {
          toast.error(error.message);
          return false;
        }
      }
      return true;
    },
    [state.automations, viewer],
  );

  const confirmAutomationRun = useCallback(
    async (id: string) => {
      const run = state.automationRuns.find((item) => item.id === id);
      if (!run) return false;
      const decidedAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        automationRuns: prev.automationRuns.map((item) =>
          item.id === id
            ? {
                ...item,
                status: "confirmed",
                confirmedByStaffId: viewer?.id ?? null,
                confirmedByName: viewer?.name ?? user.name,
                decidedAt,
              }
            : item,
        ),
      }));
      const supabase = maybeClient();
      if (supabase) {
        await supabase
          .from("automation_runs")
          .update({
            status: "confirmed",
            confirmed_by_staff_id: viewer?.id ?? null,
            confirmed_by_name: viewer?.name ?? user.name,
            decided_at: decidedAt,
            updated_at: decidedAt,
          })
          .eq("id", id);
      }
      const response = await fetch("/api/automations/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: id }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error(payload.error || "Could not send that automation.");
        return false;
      }
      toast.success("Sent.");
      return true;
    },
    [state.automationRuns, user.name, viewer],
  );

  const skipAutomationRun = useCallback(
    async (id: string) => {
      const decidedAt = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        automationRuns: prev.automationRuns.map((item) =>
          item.id === id
            ? {
                ...item,
                status: "skipped",
                confirmedByStaffId: viewer?.id ?? null,
                confirmedByName: viewer?.name ?? user.name,
                decidedAt,
              }
            : item,
        ),
      }));
      const supabase = maybeClient();
      if (supabase) {
        await supabase
          .from("automation_runs")
          .update({
            status: "skipped",
            confirmed_by_staff_id: viewer?.id ?? null,
            confirmed_by_name: viewer?.name ?? user.name,
            decided_at: decidedAt,
            updated_at: decidedAt,
          })
          .eq("id", id);
      }
      return true;
    },
    [user.name, viewer],
  );

  const testAutomation = useCallback(
    async (id: string, jobId: string) => {
      const automation = state.automations.find((item) => item.id === id);
      const job = state.jobs.find((item) => item.id === jobId);
      if (!automation || !job) return null;
      const preview = previewAutomation({
        automation,
        book: state,
        company: companySettings,
        job,
      });
      return preview
        ? `Dry run on ${job.code}: nothing sent.\n\n${preview}`
        : `Dry run on ${job.code}: this rule would not send a message.`;
    },
    [companySettings, state],
  );

  const fileReturningClientNotice = useCallback(
    async (input: {
      opportunityId: string;
      jobId: string | null;
      contactId: string | null;
      previous: ReturningClientMatch;
      assigneeId?: string | null;
    }) => {
      const openerId = effectiveStaff?.id || user.staffId;
      const openerName = effectiveStaff?.name || user.name;
      const kind = returningClientNoticeKind(input.previous, input.assigneeId, openerId);
      if (!kind) return;
      if (
        state.returningClientLeads.some(
          (notice) => notice.opportunityId === input.opportunityId && isOpenReturningClientStatus(notice.status),
        )
      ) {
        return;
      }
      const notice: ReturningClientLead = {
        id: crypto.randomUUID(),
        opportunityId: input.opportunityId,
        jobId: input.jobId,
        contactId: input.contactId,
        previousJobId: input.previous.job?.id ?? null,
        previousStaffId: input.previous.previousStaffId,
        previousStaffName: input.previous.previousStaffName,
        previousJobCode: input.previous.job?.code ?? "",
        completedAt: input.previous.completedAt,
        openedByStaffId: openerId,
        openedByName: openerName,
        status: kind,
        decidedByStaffId: null,
        decidedAt: null,
        createdAt: new Date().toISOString(),
      };
      const apply = (row: ReturningClientLead) => {
        setState((prev) => {
          if (
            prev.returningClientLeads.some(
              (item) =>
                item.id === row.id ||
                (item.opportunityId === row.opportunityId && isOpenReturningClientStatus(item.status)),
            )
          ) {
            return prev;
          }
          return { ...prev, returningClientLeads: [row, ...prev.returningClientLeads] };
        });
      };
      const supabase = maybeClient();
      if (!supabase) {
        apply(notice);
      } else {
        const { data, error } = await supabase
          .from("returning_client_leads")
          .insert({
            id: notice.id,
            company_id: user.companyId,
            opportunity_id: notice.opportunityId,
            job_id: looksLikeUuid(notice.jobId) ? notice.jobId : null,
            contact_id: looksLikeUuid(notice.contactId) ? notice.contactId : null,
            previous_job_id: looksLikeUuid(notice.previousJobId) ? notice.previousJobId : null,
            previous_staff_id: looksLikeUuid(notice.previousStaffId) ? notice.previousStaffId : null,
            previous_staff_name: notice.previousStaffName,
            previous_job_code: notice.previousJobCode,
            completed_at: notice.completedAt,
            opened_by_staff_id: looksLikeUuid(notice.openedByStaffId) ? notice.openedByStaffId : null,
            opened_by_name: notice.openedByName,
            status: kind,
          })
          .select("*")
          .single();
        if (error) {
          if (isMissingReturningClientLeads(error)) toast.message(missingReturningClientLeadsMessage());
          else toast.error(error.message);
          apply(notice);
        } else if (data) {
          apply(mapReturningClientLead(data));
        }
      }
      const pm = input.previous.previousStaffName || "the previous project manager";
      const job = input.previous.job?.code || "the last job";
      const toastByKind: Record<ReturningClientNoticeKind, string> = {
        assigned: `We told ${pm} their past client called back.`,
        offered: `We asked ${pm} to take this lead. Company admins and directors decide only if they decline.`,
        pending: input.previous.assignable
          ? `Company admins and directors will confirm this assignment. ${pm} ran ${job}.`
          : `${pm} no longer has an unlocked seat. Company admins and directors were notified.`,
        notified: `Company admins and directors were notified. ${returningClientBookNotice({
          openerName,
          previousStaffName: pm,
          jobCode: input.previous.job?.code,
        })}`,
      };
      toast.message(toastByKind[kind]);
      const activityByKind: Record<ReturningClientNoticeKind, string> = {
        assigned: `${openerName} assigned this returning-client lead to ${pm}, who ran ${job}. ${returningClientWhen(input.previous)}`,
        offered: `${openerName} opened this returning-client lead and kept another assignee. ${pm} was asked to take it. ${returningClientWhen(input.previous)}`,
        pending: `${openerName} opened this returning-client lead without assigning ${pm}. Company admins and directors decide. ${returningClientWhen(input.previous)}`,
        notified: `${returningClientBookNotice({
          openerName,
          previousStaffName: pm,
          jobCode: input.previous.job?.code,
        })} ${returningClientWhen(input.previous)}`,
      };
      void addActivity({
        entityType: "opportunity",
        entityId: input.opportunityId,
        type: "note",
        body: activityByKind[kind],
      });
      const contactName =
        (input.contactId ? state.contacts.find((item) => item.id === input.contactId)?.name : "") ||
        input.previous.contact.name;
      const sms = returningClientSms(kind, {
        openerName,
        contactName,
        previousStaffName: pm,
        jobCode: input.previous.job?.code ?? "",
        when: returningClientWhen(input.previous),
      });
      const title = returningClientTaskTitle(kind, contactName);
      const smsAudience = returningClientSmsAudience(
        kind,
        state.staff,
        input.previous.previousStaffId,
        kind === "notified"
          ? [openerId].filter(Boolean)
          : [openerId, input.previous.previousStaffId].filter(Boolean),
      );
      const taskAssignees = returningClientTaskAssignees(
        kind,
        state.staff,
        input.previous.previousStaffId,
      );
      await Promise.all([
        ...taskAssignees.map(async (member) => {
          try {
            await addTask({
              title,
              dueAt: localYmd(new Date()),
              relatedType: "opportunity",
              relatedId: input.opportunityId,
              assignee: member.name,
            });
          } catch {
            // Local book or missing tasks table — notice still stands.
          }
        }),
        notifyReturningClientByText(smsAudience, sms),
      ]);
    },
    [
      addActivity,
      addTask,
      effectiveStaff,
      notifyReturningClientByText,
      state.contacts,
      state.returningClientLeads,
      state.staff,
      user.companyId,
      user.staffId,
    ],
  );

  const decideReturningClientLead = useCallback(
    async (noticeId: string, decision: "take" | "decline" | "reassigned" | "kept" | "dismiss") => {
      const notice = state.returningClientLeads.find((item) => item.id === noticeId);
      if (!notice) return;
      const actor = effectiveStaff ?? viewer;
      if (!actor) return;
      const isPm = Boolean(notice.previousStaffId && notice.previousStaffId === actor.id);
      const isAdmin = canLeadCompany(actor.role, actor);

      if (decision === "take" || decision === "decline") {
        if (notice.status !== "offered" || !isPm) {
          toast.error("Only that project manager can take or decline this lead.");
          return;
        }
      } else if (decision === "dismiss") {
        if (notice.status === "notified") {
          if (!isAdmin) {
            toast.error("Only a company admin or director can dismiss this notice.");
            return;
          }
        } else if (notice.status !== "assigned" || !isPm) {
          toast.error("Only that project manager can dismiss this notice.");
          return;
        }
      } else if (decision === "reassigned" || decision === "kept") {
        if (notice.status !== "pending" || !isAdmin) {
          toast.error("Only a company admin or director can decide this.");
          return;
        }
      }

      if (decision === "take" || decision === "reassigned") {
        if (!notice.previousStaffId) {
          toast.error("That project manager no longer has a seat to assign.");
          return;
        }
        const ok = await assignOpportunityOwner(notice.opportunityId, notice.previousStaffId);
        if (!ok) return;
      }

      const nextStatus =
        decision === "take" || decision === "reassigned"
          ? "reassigned"
          : decision === "decline"
            ? "pending"
            : decision === "dismiss"
              ? "dismissed"
              : "kept";
      const decidedAt = new Date().toISOString();
      const closerId = decision === "decline" ? null : actor.id;
      const apply = () => {
        setState((prev) => ({
          ...prev,
          returningClientLeads: prev.returningClientLeads.map((item) =>
            item.id === noticeId
              ? {
                  ...item,
                  status: nextStatus,
                  decidedByStaffId: closerId,
                  decidedAt: decision === "decline" ? null : decidedAt,
                }
              : item,
          ),
        }));
      };
      const supabase = maybeClient();
      if (!supabase) {
        apply();
      } else {
        const { error } = await supabase
          .from("returning_client_leads")
          .update({
            status: nextStatus,
            decided_by_staff_id: closerId && looksLikeUuid(closerId) ? closerId : null,
            decided_at: decision === "decline" ? null : decidedAt,
          })
          .eq("id", noticeId);
        if (error) {
          if (isMissingReturningClientLeads(error)) toast.message(missingReturningClientLeadsMessage());
          else {
            toast.error(error.message);
            return;
          }
        }
        apply();
      }

      const activity =
        decision === "take"
          ? `${actor.name} took this returning-client lead.`
          : decision === "decline"
            ? `${actor.name} declined this returning-client lead. Company admins and directors decide next.`
            : decision === "dismiss"
              ? `${actor.name} dismissed the returning-client notice.`
              : decision === "reassigned"
                ? `${actor.name} sent this returning-client lead back to ${notice.previousStaffName}.`
                : `${actor.name} kept ${notice.openedByName}'s assignment on this returning-client lead.`;
      await addActivity({
        entityType: "opportunity",
        entityId: notice.opportunityId,
        type: "note",
        body: activity,
      });
      toast.success(
        decision === "take"
          ? "This lead is yours."
          : decision === "decline"
            ? "Company admins and directors will decide."
            : decision === "dismiss"
              ? "Notice dismissed."
              : decision === "reassigned"
                ? `Lead reassigned to ${notice.previousStaffName}.`
                : "Assignment kept.",
      );

      if (decision === "decline") {
        const contactName =
          (notice.contactId ? state.contacts.find((item) => item.id === notice.contactId)?.name : "") ||
          "past client";
        const previousJob = notice.previousJobId
          ? state.jobs.find((job) => job.id === notice.previousJobId) ?? null
          : null;
        const sms = returningClientSms("pending", {
          openerName: notice.openedByName,
          contactName,
          previousStaffName: notice.previousStaffName,
          jobCode: notice.previousJobCode,
          when: returningClientWhen({
            job: previousJob,
            completedAt: notice.completedAt,
            opportunity: previousJob?.opportunityId
              ? state.opportunities.find((item) => item.id === previousJob.opportunityId) ?? null
              : null,
          }),
        });
        const audience = companyAdminsForNotice(state.staff, [actor.id, notice.previousStaffId].filter(Boolean));
        await notifyReturningClientByText(audience, sms);
      }
      for (const task of state.tasks) {
        if (task.completed || task.relatedId !== notice.opportunityId || !isReturningClientTask(task)) continue;
        await updateTask(task.id, { completed: true });
      }
    },
    [
      addActivity,
      assignOpportunityOwner,
      effectiveStaff,
      notifyReturningClientByText,
      state.contacts,
      state.jobs,
      state.returningClientLeads,
      state.staff,
      state.tasks,
      updateTask,
      viewer,
    ],
  );

  const addEstimate = useCallback(
    async (input: {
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
      market?: import("@/lib/types").JobMarket;
      templateId?: string | null;
      contractTypeId?: string | null;
    }) => {
      const claim = claimEstimateNumber(
        user.companyId,
        bookRef.current.estimates.map((estimate) => estimate.number),
      );
      let number = claim.number;
      let saved = false;
      try {
      const opportunityId = await ensureLeadForEstimate(input);
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        number = claim.replace(
          await allocateEstimateNumber(
            supabase,
            user.companyId,
            claim.number,
            bookRef.current.estimates.map((estimate) => estimate.number),
          ),
        );
      }
      let pipelineJobId =
        input.jobId ||
        state.jobs.find((job) => job.opportunityId === opportunityId)?.id ||
        null;
      if (!pipelineJobId && opportunityId && supabase) {
        const { data: leadJob } = await supabase
          .from("jobs")
          .select("id")
          .eq("company_id", user.companyId)
          .eq("opportunity_id", opportunityId)
          .is("deleted_at", null)
          .limit(1)
          .maybeSingle();
        pipelineJobId = leadJob?.id ?? null;
      }
      const linked = siteFromLinked(pipelineJobId, opportunityId, state.jobs, state.opportunities);
      const template = input.templateId
        ? state.estimateTemplates.find((item) => item.id === input.templateId)
        : undefined;
      const templateFields = template ? estimateFieldsFromTemplate(template) : null;
      const pipelineJob = pipelineJobId ? state.jobs.find((item) => item.id === pipelineJobId) : undefined;
      const contactId = input.contactId || pipelineJob?.primaryContactId || null;
      const secondContactId = coOwnerContact(pipelineJob, state.contacts, contactId)?.id ?? null;
      const market =
        input.market ??
        templateFields?.market ??
        workMarket(
          pipelineJob,
          state.opportunities.find((item) => item.id === opportunityId),
        );
      const estimate = fillEstimate({
        id: crypto.randomUUID(),
        number,
        name: input.name,
        clientId: input.clientId,
        opportunityId,
        jobId: pipelineJobId,
        contactId,
        secondContactId,
        status: "draft",
        notes: input.notes || templateFields?.notes || "",
        validUntil: input.validUntil || defaultEstimateValidUntil(),
        sentAt: null,
        acceptedAt: null,
        createdAt: new Date().toISOString(),
        intro: input.intro || templateFields?.intro || "",
        terms: resolveEstimateTerms({
          explicit: input.terms,
          templateTerms: templateFields?.terms,
          companyDefault: companyEstimateTermsFor(companySettings, input.contractTypeId),
        }),
        contractTypeId:
          input.contractTypeId?.trim() ||
          defaultContractType(contractTypesFromCompany(companySettings)).id,
        street: input.street ?? linked.street,
        city: input.city ?? linked.city,
        state: input.state ?? linked.state,
        postalCode: input.postalCode ?? linked.postalCode,
        shareToken: newShareToken(),
        taxRate: defaultTaxRateForMarket(market) === 0 ? 0 : templateFields?.taxRate ?? defaultTaxRateForMarket(market),
        discountKind: templateFields?.discountKind,
        discountValue: templateFields?.discountValue,
        discountDescription: templateFields?.discountDescription,
        depositKind: templateFields?.depositKind,
        depositValue: templateFields?.depositValue,
        packageMode: templateFields?.packageMode,
        selectedPackage: templateFields?.selectedPackage,
      });
      const signerTokens = mintEstimateSignerTokens(estimate);
      estimate.shareToken = signerTokens.shareToken;
      estimate.secondShareToken = signerTokens.secondShareToken;
      const copiedLines = template
        ? estimateLinesFromTemplate(template.id, estimate.id, state.estimateTemplateLines)
        : [];
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          estimates: [estimate, ...prev.estimates],
          estimateLines: [...prev.estimateLines, ...copiedLines],
        }));
        void recordCompanyAudit({
          entityType: "estimate",
          entityId: estimate.id,
          action: "created",
          after: estimate,
          label: estimate.number || estimate.name,
          relatedJobId: estimate.jobId,
          relatedOpportunityId: estimate.opportunityId,
        });
        if (copiedLines.length) {
          void syncPipelineValueFromEstimate(estimate.id, {
            estimates: [estimate, ...state.estimates],
            estimateLines: [...state.estimateLines, ...copiedLines],
          });
        }
        saved = true;
        return estimate;
      }
      let payload: EstimateInsert = {
        company_id: user.companyId,
        number,
        name: estimate.name,
        client_id: estimate.clientId || null,
        opportunity_id: estimate.opportunityId || null,
        job_id: estimate.jobId || null,
        contact_id: estimate.contactId || null,
        second_contact_id: estimate.secondContactId || null,
        notes: estimate.notes,
        valid_until: estimate.validUntil,
        tax_rate: estimate.taxRate,
        discount_kind: estimate.discountKind,
        discount_value: estimate.discountValue,
        discount_description: estimate.discountDescription,
        deposit_kind: estimate.depositKind,
        deposit_value: estimate.depositValue,
        intro: estimate.intro,
        terms: estimate.terms,
        street: estimate.street,
        city: estimate.city,
        state: estimate.state,
        postal_code: estimate.postalCode,
        share_token: estimate.shareToken,
        second_share_token: estimate.secondShareToken || undefined,
        package_mode: estimate.packageMode,
        selected_package: estimate.selectedPackage,
        margin_percent: estimate.marginPercent ?? 0,
        subtotal_override: estimate.subtotalOverride,
        hide_line_prices: estimate.hideLinePrices,
        contract_type_id: estimate.contractTypeId,
      };
      let data: Awaited<ReturnType<typeof insertEstimateRow>>["data"] = null;
      let error: Awaited<ReturnType<typeof insertEstimateRow>>["error"] = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const inserted = await insertEstimateRow(supabase, payload);
        data = inserted.data;
        error = inserted.error;
        if (!error && data) break;
        if (!isDuplicateEstimateNumber(error) || attempt === 4) break;
        number = claim.replace(
          await allocateEstimateNumber(supabase, user.companyId, claim.number, [
            payload.number,
            ...bookRef.current.estimates.map((item) => item.number),
          ]),
        );
        estimate.number = number;
        payload = { ...payload, number };
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not create the estimate.");
        throw error ?? new Error("Could not create the estimate.");
      }
      saved = true;
      const mapped = fillEstimate({ ...estimate, ...mapEstimate(data), id: data.id, number: data.number || number });
      const lines = copiedLines.map((line) => ({ ...line, estimateId: mapped.id }));
      if (lines.length) {
        const linePayload = lines.map((line) => ({
          id: line.id,
          company_id: user.companyId,
          estimate_id: mapped.id,
          catalog_item_id: line.catalogItemId,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: line.sortOrder,
          group_name: line.groupName,
          optional: line.optional,
          selected: line.selected,
          taxable: line.taxable,
          photo_ids: line.photoIds,
          package: line.package,
          quantity_formula: line.quantityFormula || "",
          measurement_key: serializeMeasurementKeys(line.measurementKeys),
          coverage_amount: line.coverageAmount ?? 1,
          coverage_unit: line.coverageUnit || "squares",
        }));
        const inserted = await supabase.from("estimate_lines").insert(linePayload);
        if (inserted.error && isMissingEstimatePackages(inserted.error)) {
          const retry = await supabase.from("estimate_lines").insert(
            linePayload.map(({ package: _pkg, ...row }) => row),
          );
          if (!retry.error) toast.message(missingEstimatePackagesMessage());
          else if (retry.error && isMissingEstimateLinePhotos(retry.error)) {
            toast.message(missingEstimateLinePhotosMessage());
          } else if (retry.error && !isMissingEstimateWriter(retry.error)) {
            toast.error(retry.error.message);
          }
        } else if (inserted.error && isMissingEstimateLinePhotos(inserted.error)) {
          toast.message(missingEstimateLinePhotosMessage());
        } else if (inserted.error && !isMissingEstimateWriter(inserted.error)) {
          toast.error(inserted.error.message);
        }
      }
      setState((prev) => ({
        ...prev,
        estimates: [mapped, ...prev.estimates],
        estimateLines: [...prev.estimateLines, ...lines],
      }));
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.number || mapped.name,
        relatedJobId: mapped.jobId,
        relatedOpportunityId: mapped.opportunityId,
      });
      if (lines.length) {
        void syncPipelineValueFromEstimate(mapped.id, {
          estimates: [mapped, ...state.estimates],
          estimateLines: [...state.estimateLines, ...lines],
        });
      }
      return mapped;
      } catch (error) {
        if (!saved) claim.release();
        throw error;
      }
    },
    [
      ensureLeadForEstimate,
      recordCompanyAudit,
      state.contacts,
      state.estimateTemplateLines,
      state.estimateTemplates,
      state.estimates,
      state.estimateLines,
      state.jobs,
      state.opportunities,
      syncPipelineValueFromEstimate,
      user.companyId,
      companySettings.defaultEstimateTerms,
    ]
  );

  const updateEstimate = useCallback(async (id: string, patch: Partial<Estimate>, options?: { skipAudit?: boolean }) => {
    if (patch.signedContractFileId !== undefined) {
      const { signedContractFileId: _locked, ...rest } = patch;
      patch = rest;
    }
    const current = state.estimates.find((estimate) => estimate.id === id);
    const switchingContract =
      Boolean(current) &&
      patch.contractTypeId !== undefined &&
      patch.contractTypeId !== current?.contractTypeId;
    if (switchingContract && current) {
      const body = companyEstimateTermsFor(companySettings, patch.contractTypeId);
      patch = { ...patch, terms: mergePaymentTerms(body, current.terms) };
    } else {
      const allowed = applyPaymentOnlyTerms(
        patch,
        current
          ? liveEstimateTerms({
              estimate: current,
              companyDefault: companyEstimateTermsFor(companySettings, current.contractTypeId),
            })
          : undefined,
      );
      if (!allowed) return;
      patch = allowed;
    }
    const apply = () =>
      setState((prev) => {
        const next = {
          ...prev,
          estimates: prev.estimates.map((estimate) =>
            estimate.id === id ? fillEstimate({ ...estimate, ...patch }) : estimate
          ),
        };
        bookRef.current = next;
        return next;
      });
    const finish = async () => {
      if (!options?.skipAudit && current) {
        const action = patch.status !== undefined && patch.status !== current.status ? "status_changed" : "updated";
        await recordCompanyAudit({
          entityType: "estimate",
          entityId: id,
          action,
          before: current,
          after: fillEstimate({ ...current, ...patch }),
          label: current.number || "Estimate",
          detail: action === "status_changed" ? `${current.status} → ${patch.status}` : undefined,
          relatedJobId: current.jobId,
          relatedOpportunityId: current.opportunityId,
        });
      }
    };
    const touchesValue =
      patch.taxRate !== undefined ||
      patch.discountKind !== undefined ||
      patch.discountValue !== undefined ||
      patch.discountDescription !== undefined ||
      patch.depositKind !== undefined ||
      patch.depositValue !== undefined ||
      patch.subtotalOverride !== undefined ||
      patch.marginPercent !== undefined ||
      patch.packageMode !== undefined ||
      patch.selectedPackage !== undefined ||
      patch.hideLinePrices !== undefined;
    const pushPipelineValue = () => {
      if (!touchesValue) return;
      void syncPipelineValueFromEstimate(id, {
        estimates: state.estimates.map((estimate) =>
          estimate.id === id ? fillEstimate({ ...estimate, ...patch }) : estimate,
        ),
      });
    };
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      await finish();
      pushPipelineValue();
      return;
    }
    const { error } = await supabase.from("estimates").update(estimatePatch(patch)).eq("id", id);
    if (error) {
      if (isRestrictedEstimatePackage(error)) {
        toast.error(restrictedEstimatePackageMessage());
        return;
      }
      if (isMissingEstimatePackages(error)) {
        apply();
        toast.message(missingEstimatePackagesMessage());
        await finish();
        pushPipelineValue();
        return;
      }
      if (isMissingEstimateMargin(error)) {
        apply();
        toast.message(missingEstimateMarginMessage());
        await finish();
        pushPipelineValue();
        return;
      }
      if (isMissingDiscountDescription(error) && patch.discountDescription !== undefined) {
        apply();
        toast.message(missingDiscountDescriptionMessage());
        await finish();
        return;
      }
      if (isMissingEstimateLumpSum(error)) {
        apply();
        toast.message(missingEstimateLumpSumMessage());
        await finish();
        pushPipelineValue();
        return;
      }
      if (isMissingSignerLinks(error)) {
        apply();
        toast.message(missingSignerLinksMessage());
        await finish();
        return;
      }
      if (isMissingSignatureColumn(error) && (patch.signatureName !== undefined || patch.signatureImage !== undefined)) {
        apply();
        toast.message(missingSignatureMessage());
        await finish();
        return;
      }
      if (isMissingEstimateWriter(error)) {
        apply();
        toast.message(missingEstimateWriterMessage());
        await finish();
        pushPipelineValue();
        return;
      }
      if (isMissingEstimateContractType(error) && patch.contractTypeId !== undefined) {
        apply();
        toast.message(missingContractTypesMessage());
        await finish();
        return;
      }
      if (isMissingPaperArchive(error) && patch.archivedAt !== undefined) {
        apply();
        toast.message(missingPaperArchiveMessage());
        await finish();
        return;
      }
      if (
        isMissingAssigneeSignature(error) &&
        (patch.ownerSignedImage !== undefined ||
          patch.ownerSignedStaffId !== undefined ||
          patch.ownerSignedTitle !== undefined)
      ) {
        const retry = await supabase
          .from("estimates")
          .update(withoutAssigneeSignatureColumns(estimatePatch(patch)))
          .eq("id", id);
        if (!retry.error) {
          apply();
          toast.message(missingAssigneeSignatureMessage());
          await finish();
          pushPipelineValue();
          return;
        }
      }
      toast.error(error.message);
      return;
    }
    apply();
    await finish();
    pushPipelineValue();
  }, [companySettings, recordCompanyAudit, state.estimates, syncPipelineValueFromEstimate]);

  const signEstimateAsAssignee = useCallback(
    async (id: string, input: { image: string; consentText?: string }) => {
      const book = bookRef.current;
      const current = book.estimates.find((estimate) => estimate.id === id);
      if (!current) return false;
      const name = (effectiveStaff?.name || user.name).trim();
      const title =
        (effectiveStaff?.title || user.title || "Prepared by").replace(/ · via .*$/, "").trim() || "Prepared by";
      const names = estimateAssigneeNames({
        job: current.jobId ? book.jobs.find((job) => job.id === current.jobId) : undefined,
        opportunity: current.opportunityId
          ? book.opportunities.find((item) => item.id === current.opportunityId)
          : undefined,
        staff: book.staff,
      });
      if (!staffCanSignEstimate({ name }, names)) {
        toast.error(
          names.length
            ? "Someone assigned to this job has to sign the estimate before it can be sent."
            : "Assign someone to this job before sending the estimate.",
        );
        return false;
      }
      const parsed = parseEstimateSignature({ name, image: input.image });
      if (!parsed.ok) {
        toast.error(parsed.error);
        return false;
      }
      const patch = {
        ownerSignedAt: new Date().toISOString(),
        ownerSignedName: name,
        ownerSignedImage: parsed.signature.image,
        ownerSignedStaffId: looksLikeUuid(effectiveStaff?.id || user.staffId)
          ? effectiveStaff?.id || user.staffId
          : null,
        ownerSignedTitle: title,
      };
      const stamp = (estimates: typeof book.estimates) =>
        estimates.map((estimate) => (estimate.id === id ? fillEstimate({ ...estimate, ...patch }) : estimate));
      const apply = () => {
        bookRef.current = { ...bookRef.current, estimates: stamp(bookRef.current.estimates) };
        setState((prev) => {
          const next = { ...prev, estimates: stamp(prev.estimates) };
          bookRef.current = next;
          return next;
        });
      };
      const supabase = maybeClient();
      if (supabase) {
        let { error } = await supabase.from("estimates").update(estimatePatch(patch)).eq("id", id);
        if (error && isMissingAssigneeSignature(error)) {
          const retry = await supabase
            .from("estimates")
            .update(withoutAssigneeSignatureColumns(estimatePatch(patch)))
            .eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingAssigneeSignatureMessage());
        }
        if (error) {
          toast.error(error.message);
          return false;
        }
      }
      apply();
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "updated",
        before: current,
        after: fillEstimate({ ...current, ...patch }),
        label: current.number || current.name,
        detail: `${name} signed the estimate`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      void recordEstimateSignatureEvent({
        estimateId: id,
        kind: "signed",
        signerRole: "contractor",
        signerName: name,
        consented: true,
        consentText: input.consentText?.trim() || assigneeSignConsentText(current.number),
        consentVersion: ASSIGNEE_SIGN_CONSENT_VERSION,
        capturedInOffice: true,
      });
      return true;
    },
    [effectiveStaff?.id, effectiveStaff?.name, effectiveStaff?.title, recordCompanyAudit, recordEstimateSignatureEvent, user.name, user.staffId, user.title],
  );

  const sendEstimate = useCallback(
    async (id: string, options?: { contractTypeId?: string | null }) => {
      const book = bookRef.current;
      const current = book.estimates.find((estimate) => estimate.id === id);
      if (!current) return false;
      if (!isSignaturePng(current.ownerSignedImage)) {
        toast.error("Someone assigned to this job has to sign the estimate before it can be sent.");
        return false;
      }
      const sentAt = new Date().toISOString();
      const signing = applyCoOwnerToEstimate(current, book.jobs, book.contacts);
      const tokens = mintEstimateSignerTokens(signing);
      const contractTypeId = options?.contractTypeId?.trim() || current.contractTypeId || null;
      const terms = liveEstimateTerms({
        estimate: current,
        companyDefault: companyEstimateTermsFor(companySettings, contractTypeId),
      });
      const apply = () =>
        setState((prev) => {
          const next = {
            ...prev,
            estimates: prev.estimates.map((estimate) =>
              estimate.id === id
                ? {
                    ...current,
                    status: "sent" as const,
                    sentAt,
                    secondContactId: signing.secondContactId,
                    shareToken: tokens.shareToken,
                    secondShareToken: tokens.secondShareToken,
                    contractTypeId,
                    terms,
                  }
                : estimate
            ),
          };
          bookRef.current = next;
          return next;
        });
      const supabase = maybeClient();
      if (supabase) {
        const payload: {
          status: "sent";
          sent_at: string;
          share_token?: string;
          second_share_token?: string;
          second_contact_id?: string | null;
          terms?: string;
          contract_type_id?: string | null;
        } = {
          status: "sent",
          sent_at: sentAt,
          share_token: tokens.shareToken,
          second_share_token: tokens.secondShareToken,
          second_contact_id: signing.secondContactId,
          terms,
          contract_type_id: contractTypeId,
        };
        let { error } = await supabase.from("estimates").update(payload).eq("id", id);
        if (error && isMissingEstimateContractType(error)) {
          const { contract_type_id: _contractTypeId, ...rest } = payload;
          const retry = await supabase.from("estimates").update(rest).eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingContractTypesMessage());
        }
        if (error && isMissingSignerLinks(error)) {
          const retry = await supabase.from("estimates").update({
            status: "sent",
            sent_at: sentAt,
            share_token: tokens.shareToken,
          }).eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingSignerLinksMessage());
        }
        if (error && isMissingOwnerSignature(error)) {
          const retry = await supabase.from("estimates").update({
            status: "sent",
            sent_at: sentAt,
            share_token: tokens.shareToken,
          }).eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingOwnerSignatureMessage());
        }
        if (error && isMissingShareToken(error)) {
          const retry = await supabase
            .from("estimates")
            .update({ status: "sent", sent_at: sentAt })
            .eq("id", id);
          error = retry.error;
        }
        if (error) {
          toast.error(error.message);
          return;
        }
      }
      apply();
      void syncPipelineValueFromEstimate(id, {
        estimates: book.estimates.map((estimate) =>
          estimate.id === id
            ? {
                ...estimate,
                status: "sent" as const,
                sentAt,
                secondContactId: signing.secondContactId,
                shareToken: tokens.shareToken,
                secondShareToken: tokens.secondShareToken,
                contractTypeId,
                terms,
              }
            : estimate,
        ),
        estimateLines: book.estimateLines,
        jobs: book.jobs,
        opportunities: book.opportunities,
      });
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "status_changed",
        before: current,
        after: {
          ...current,
          status: "sent",
          sentAt,
          secondContactId: signing.secondContactId,
          shareToken: tokens.shareToken,
          secondShareToken: tokens.secondShareToken,
          contractTypeId,
          terms,
        },
        label: current.number || current.name,
        detail: `${current.status} → sent`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      void recordEstimateSignatureEvent({
        estimateId: id,
        kind: "sent",
        signerRole: "primary",
        contactId: signing.contactId,
        token: tokens.shareToken,
        deliveryChannel: "link",
      });
      if (tokens.secondShareToken && tokens.secondShareToken !== tokens.shareToken) {
        void recordEstimateSignatureEvent({
          estimateId: id,
          kind: "sent",
          signerRole: "second",
          contactId: signing.secondContactId,
          token: tokens.secondShareToken,
          deliveryChannel: "link",
        });
      }
      const opportunityId = current.opportunityId || (await ensureLeadForEstimate(current));
      if (opportunityId && opportunityId !== current.opportunityId) {
        await updateEstimate(id, { opportunityId });
      }
      if (opportunityId) {
        const opportunity = bookRef.current.opportunities.find((item) => item.id === opportunityId);
        if (
          opportunity &&
          (opportunity.stage === "pursuing" ||
            opportunity.stage === "estimating" ||
            opportunity.stage === "inspection")
        ) {
          await moveOpportunity(opportunityId, "bid_submitted");
        }
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "email",
          body: `Sent proposal ${current.number} — ${current.name}.`,
        });
      }
      const jobId = current.jobId || bookRef.current.jobs.find((job) => job.opportunityId && job.opportunityId === opportunityId)?.id;
      enqueueAutomationEventRef.current({
        kind: "estimate_sent",
        estimateId: id,
        jobId: jobId || undefined,
      });
      return true;
    },
    [
      addActivity,
      companySettings,
      ensureLeadForEstimate,
      moveOpportunity,
      recordCompanyAudit,
      syncPipelineValueFromEstimate,
      updateEstimate,
      recordEstimateSignatureEvent,
    ]
  );

  const acceptEstimate = useCallback(
    async (
      id: string,
      signature?: { name: string; image: string },
      signer: HomeownerSigner = "primary",
    ) => {
      const current = state.estimates.find((estimate) => estimate.id === id);
      if (!current) return null;
      const primaryContact = current.contactId
        ? state.contacts.find((contact) => contact.id === current.contactId)
        : undefined;
      const secondContact = current.secondContactId
        ? state.contacts.find((contact) => contact.id === current.secondContactId)
        : undefined;
      const signatureName =
        signature?.name.trim() ||
        (signer === "second" ? current.secondSignatureName : current.signatureName);
      const signatureImage =
        signature?.image || (signer === "second" ? current.secondSignatureImage : current.signatureImage);
      const role = signingRoleForName(current, signer, signatureName, {
        primary: primaryContact?.name,
        second: secondContact?.name,
      });
      const now = new Date().toISOString();
      const next = nextEstimateSignature(current, role, now);
      const signedFields = signatureFieldsForRole(current, {
        role,
        name: signatureName,
        image: signatureImage,
        secondName: secondContact?.name,
      });
      const terms = liveEstimateTerms({
        estimate: current,
        companyDefault: companyEstimateTermsFor(companySettings, current.contractTypeId),
      });
      const patch = {
        ...next,
        ...signedFields,
        terms,
      };
      const apply = () =>
        setState((prev) => ({
          ...prev,
          estimates: prev.estimates.map((estimate) =>
            estimate.id === id ? fillEstimate({ ...estimate, ...patch }) : estimate,
          ),
        }));
      const supabase = maybeClient();
      if (supabase) {
        let { error } = await supabase.from("estimates").update(estimatePatch(patch)).eq("id", id);
        if (error && isMissingSignerLinks(error) && role === "second") {
          apply();
          toast.message(missingSignerLinksMessage());
          return patch.status ?? current.status;
        }
        if (error && isMissingSignatureColumn(error)) {
          const retry = await supabase
            .from("estimates")
            .update({
              status: patch.status,
              accepted_at: patch.acceptedAt,
            })
            .eq("id", id);
          error = retry.error;
          if (!retry.error) toast.message(missingSignatureMessage());
        }
        if (error) {
          toast.error(isAmbiguousSignJobId(error) ? ambiguousSignJobIdMessage() : error.message);
          return null;
        }
      }
      apply();
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "status_changed",
        before: current,
        after: fillEstimate({ ...current, ...patch }),
        label: current.number || current.name,
        detail: `${current.status} → ${patch.status ?? current.status}`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      if (signature?.name) {
        const events =
          role === "both"
            ? [
                {
                  signerRole: "primary" as const,
                  contactId: current.contactId,
                  signerName: signedFields.signatureName || signatureName,
                  token: current.shareToken,
                },
                {
                  signerRole: "second" as const,
                  contactId: current.secondContactId,
                  signerName: signedFields.secondSignatureName || secondContact?.name || signatureName,
                  token: current.secondShareToken,
                },
              ]
            : [
                {
                  signerRole: role,
                  contactId: role === "second" ? current.secondContactId : current.contactId,
                  signerName: signatureName,
                  token: role === "second" ? current.secondShareToken : current.shareToken,
                },
              ];
        for (const event of events) {
          void recordEstimateSignatureEvent({
            estimateId: id,
            kind: "signed",
            signerRole: event.signerRole,
            contactId: event.contactId,
            signerName: event.signerName,
            token: event.token,
            consented: true,
            capturedInOffice: true,
          });
        }
      }
      const opportunityId = current.opportunityId || (await ensureLeadForEstimate(current));
      if (opportunityId && opportunityId !== current.opportunityId) {
        await updateEstimate(id, { opportunityId });
      }
      if (opportunityId && next.status !== "accepted") {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "note",
          body: signatureName
            ? `${signatureName} signed proposal ${current.number}. Waiting on the other homeowner.`
            : `A homeowner signed proposal ${current.number}. Waiting on the other homeowner.`,
        });
        return next.status ?? current.status;
      }
      if (current.status === "accepted" || next.status !== "accepted") {
        return next.status ?? current.status;
      }
      const total = amountForEstimate(
        current,
        state.estimateLines,
        marketForEstimate(current, state.jobs, state.opportunities),
      );
      if (opportunityId) {
        await updateOpportunity(opportunityId, { value: total });
      }
      const linkedJob =
        state.jobs.find((job) => job.id === current.jobId) ??
        state.jobs.find((job) => Boolean(opportunityId && job.opportunityId === opportunityId)) ??
        null;
      if (linkedJob) {
        await updateJob(linkedJob.id, { contractValue: total });
      }
      const job = opportunityId
        ? await moveOpportunity(opportunityId, "awarded", undefined, {
            contractValue: total,
            street: current.street,
            city: current.city,
            state: current.state,
            postalCode: current.postalCode,
          })
        : linkedJob;
      const opened = job ?? linkedJob;
      if (opened && opened.id !== current.jobId) {
        await updateEstimate(id, { jobId: opened.id, opportunityId });
      }
      if (opportunityId) {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "note",
          body: signatureName
            ? `${signatureName} signed proposal ${current.number}. Job value updated from the signed estimate.`
            : `Proposal ${current.number} is signed. Job value updated from the signed estimate.`,
        });
      }
      enqueueAutomationEventRef.current({
        kind: "estimate_won",
        estimateId: id,
        jobId: (opened ?? linkedJob)?.id || current.jobId || undefined,
      });
      return "accepted";
    },
    [
      addActivity,
      companySettings.defaultEstimateTerms,
      ensureLeadForEstimate,
      moveOpportunity,
      state.contacts,
      state.estimateLines,
      state.estimates,
      state.jobs,
      state.opportunities,
      updateEstimate,
      updateJob,
      updateOpportunity,
      recordEstimateSignatureEvent,
    ]
  );

  const recordSignedContract = useCallback(
    async (input: {
      estimateId: string;
      jobFileId: string;
      signerName: string;
      coversBoth: boolean;
    }) => {
      const current = state.estimates.find((estimate) => estimate.id === input.estimateId);
      if (!current) return null;
      const file = (state.jobFiles ?? []).find((item) => item.id === input.jobFileId);
      if (!file || file.jobId !== current.jobId) {
        toast.error("Choose a file on this job.");
        return null;
      }
      if (!isContractScan(file)) {
        toast.error("The signed contract needs to be a PDF or a photo.");
        return null;
      }
      const secondContact = current.secondContactId
        ? state.contacts.find((contact) => contact.id === current.secondContactId)
        : undefined;
      const terms = liveEstimateTerms({
        estimate: current,
        companyDefault: companyEstimateTermsFor(companySettings, current.contractTypeId),
      });
      const built = paperContractPatch({
        estimate: current,
        fileId: file.id,
        signerName: input.signerName,
        coversBoth: input.coversBoth,
        secondName: secondContact?.name,
        now: new Date().toISOString(),
        terms,
      });
      if (!built.ok) {
        toast.error(built.error);
        return null;
      }
      if (
        !built.attachOnly &&
        estimateTotals(current, linesForEstimate(state.estimateLines, current.id)).includedCount === 0
      ) {
        toast.error("Add at least one included line before accepting.");
        return null;
      }
      const patch = built.patch;
      const apply = () =>
        setState((prev) => ({
          ...prev,
          estimates: prev.estimates.map((estimate) =>
            estimate.id === current.id ? fillEstimate({ ...estimate, ...patch }) : estimate,
          ),
        }));
      const supabase = maybeClient();
      if (supabase) {
        const row = estimatePatch(patch);
        let { error } = await supabase.from("estimates").update(row).eq("id", current.id);
        if (error && isMissingSignedContractColumn(error)) {
          const { signed_contract_file_id: _drop, ...rest } = row;
          const retry = await supabase.from("estimates").update(rest).eq("id", current.id);
          error = retry.error;
          if (!error) toast.message(missingSignedContractMessage());
        }
        if (error && isSignedContractFileMissing(error)) {
          toast.error("That file is not saved on the job. Upload it again, then record the contract.");
          return null;
        }
        if (error) {
          toast.error(error.message);
          return null;
        }
      }
      apply();
      const nextEstimate = fillEstimate({ ...current, ...patch });
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: current.id,
        action: built.attachOnly ? "updated" : "status_changed",
        before: current,
        after: nextEstimate,
        label: current.number || current.name,
        detail: built.attachOnly
          ? `Signed contract ${file.name}`
          : `${current.status} → ${patch.status ?? current.status}`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      const documentSha256 = await sha256OfFileUrl(file.url);
      const consentText = paperContractConsentText(file.name);
      for (const event of built.events) {
        void recordEstimateSignatureEvent({
          estimateId: current.id,
          kind: "signed",
          signerRole: event.signerRole,
          contactId: event.contactId,
          signerName: event.signerName,
          token: event.signerRole === "second" ? current.secondShareToken : current.shareToken,
          consented: true,
          capturedInOffice: true,
          deliveryChannel: "paper",
          consentText,
          consentVersion: PAPER_CONTRACT_CONSENT_VERSION,
          documentSha256,
        });
      }
      const signerName = input.signerName.trim();
      if (built.attachOnly) {
        if (current.opportunityId) {
          await addActivity({
            entityType: "opportunity",
            entityId: current.opportunityId,
            type: "note",
            body: `Attached ${file.name} as the signed contract on ${current.number}.`,
          });
        }
        return current.status;
      }
      const opportunityId = current.opportunityId || (await ensureLeadForEstimate(current));
      if (opportunityId && opportunityId !== current.opportunityId) {
        await updateEstimate(current.id, { opportunityId });
      }
      const nextStatus = patch.status ?? current.status;
      if (opportunityId && nextStatus !== "accepted") {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "note",
          body: `${signerName} signed proposal ${current.number} on paper. Waiting on the other homeowner.`,
        });
        return nextStatus;
      }
      if (current.status === "accepted" || nextStatus !== "accepted") {
        return nextStatus;
      }
      const total = amountForEstimate(
        current,
        state.estimateLines,
        marketForEstimate(current, state.jobs, state.opportunities),
      );
      if (opportunityId) {
        await updateOpportunity(opportunityId, { value: total });
      }
      const linkedJob =
        state.jobs.find((job) => job.id === current.jobId) ??
        state.jobs.find((job) => Boolean(opportunityId && job.opportunityId === opportunityId)) ??
        null;
      if (linkedJob) {
        await updateJob(linkedJob.id, { contractValue: total });
      }
      const job = opportunityId
        ? await moveOpportunity(opportunityId, "awarded", undefined, {
            contractValue: total,
            street: current.street,
            city: current.city,
            state: current.state,
            postalCode: current.postalCode,
          })
        : linkedJob;
      const opened = job ?? linkedJob;
      if (opened && opened.id !== current.jobId) {
        await updateEstimate(current.id, { jobId: opened.id, opportunityId });
      }
      if (opportunityId) {
        await addActivity({
          entityType: "opportunity",
          entityId: opportunityId,
          type: "note",
          body: `${signerName} signed proposal ${current.number} on paper (${file.name}). Job value updated from the signed estimate.`,
        });
      }
      enqueueAutomationEventRef.current({
        kind: "estimate_won",
        estimateId: current.id,
        jobId: (opened ?? linkedJob)?.id || current.jobId || undefined,
      });
      return "accepted";
    },
    [
      addActivity,
      companySettings,
      ensureLeadForEstimate,
      moveOpportunity,
      recordCompanyAudit,
      recordEstimateSignatureEvent,
      state.contacts,
      state.estimateLines,
      state.estimates,
      state.jobFiles,
      state.jobs,
      state.opportunities,
      updateEstimate,
      updateJob,
      updateOpportunity,
    ],
  );

  const declineEstimate = useCallback(async (id: string) => {
    const current = state.estimates.find((estimate) => estimate.id === id);
    const apply = () =>
      setState((prev) => ({
        ...prev,
        estimates: prev.estimates.map((estimate) =>
          estimate.id === id ? { ...estimate, status: "declined" as const } : estimate
        ),
      }));
    const supabase = maybeClient();
    const fireLost = () => {
      if (!current) return;
      const jobId =
        current.jobId ||
        bookRef.current.jobs.find((job) => job.opportunityId && job.opportunityId === current.opportunityId)?.id;
      enqueueAutomationEventRef.current({
        kind: "estimate_lost",
        estimateId: id,
        jobId: jobId || undefined,
      });
    };
    if (!supabase) {
      apply();
      if (current) {
        void recordCompanyAudit({
          entityType: "estimate",
          entityId: id,
          action: "status_changed",
          before: current,
          after: { ...current, status: "declined" },
          label: current.number || current.name,
          detail: `${current.status} → declined`,
          relatedJobId: current.jobId,
          relatedOpportunityId: current.opportunityId,
        });
        void recordEstimateSignatureEvent({ estimateId: id, kind: "declined" });
        fireLost();
      }
      return;
    }
    const { error } = await supabase.from("estimates").update({ status: "declined" }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
    if (current) {
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "status_changed",
        before: current,
        after: { ...current, status: "declined" },
        label: current.number || current.name,
        detail: `${current.status} → declined`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      void recordEstimateSignatureEvent({ estimateId: id, kind: "declined" });
      fireLost();
    }
  }, [recordCompanyAudit, recordEstimateSignatureEvent, state.estimates]);

  const reopenEstimate = useCallback(
    async (id: string) => {
      const current = state.estimates.find((estimate) => estimate.id === id);
      if (!current) throw new Error("Estimate not found.");
      if (current.status !== "declined") {
        toast.error("Only a declined proposal can be reopened.");
        throw new Error("Estimate is not declined.");
      }
      if (state.invoices.some((invoice) => invoice.estimateId === id)) {
        toast.error("This proposal already has an invoice and cannot be reopened.");
        throw new Error("Estimate has a related invoice.");
      }
      const patch = {
        status: "draft" as const,
        sentAt: null,
        acceptedAt: null,
        secondAcceptedAt: null,
        ownerSignedAt: null,
        ownerSignedName: "",
        ownerSignedImage: "",
        ownerSignedStaffId: null,
        ownerSignedTitle: "",
        signatureName: "",
        signatureImage: "",
        secondSignatureName: "",
        secondSignatureImage: "",
      };
      const apply = () =>
        setState((prev) => {
          const next = {
            ...prev,
            estimates: prev.estimates.map((estimate) =>
              estimate.id === id ? fillEstimate({ ...estimate, ...patch }) : estimate
            ),
          };
          bookRef.current = next;
          return next;
        });
      const supabase = maybeClient();
      if (supabase) {
        let { error } = await supabase.from("estimates").update(estimatePatch(patch)).eq("id", id);
        if (error && isMissingSecondSigner(error)) {
          const retry = await supabase
            .from("estimates")
            .update({
              status: "draft",
              sent_at: null,
              accepted_at: null,
              owner_signed_at: null,
              signature_name: "",
              signature_image: "",
            })
            .eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingSecondSignerMessage());
        }
        if (error && isMissingOwnerSignature(error)) {
          const retry = await supabase
            .from("estimates")
            .update({
              status: "draft",
              sent_at: null,
              accepted_at: null,
              signature_name: "",
              signature_image: "",
            })
            .eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingOwnerSignatureMessage());
        }
        if (error && isMissingSignatureColumn(error)) {
          const retry = await supabase
            .from("estimates")
            .update({ status: "draft", sent_at: null, accepted_at: null })
            .eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingSignatureMessage());
        }
        if (error && isMissingAssigneeSignature(error)) {
          const retry = await supabase
            .from("estimates")
            .update(withoutAssigneeSignatureColumns(estimatePatch(patch)))
            .eq("id", id);
          error = retry.error;
          if (!error) toast.message(missingAssigneeSignatureMessage());
        }
        if (error) {
          toast.error(error.message);
          throw error;
        }
      }
      apply();
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "status_changed",
        before: current,
        after: fillEstimate({ ...current, ...patch }),
        label: current.number || current.name,
        detail: `${current.status} → draft`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      if (current.opportunityId) {
        await addActivity({
          entityType: "opportunity",
          entityId: current.opportunityId,
          type: "note",
          body: `Reopened declined proposal ${current.number} as a draft.`,
        });
      }
    },
    [addActivity, recordCompanyAudit, state.estimates, state.invoices]
  );

  const markEstimateViewed = useCallback(async (id: string) => {
    const current = state.estimates.find((estimate) => estimate.id === id);
    if (!current || current.status !== "sent") return;
    const apply = () =>
      setState((prev) => ({
        ...prev,
        estimates: prev.estimates.map((estimate) =>
          estimate.id === id ? { ...estimate, status: "viewed" as const } : estimate
        ),
      }));
    const finish = () => {
      void recordCompanyAudit({
        entityType: "estimate",
        entityId: id,
        action: "viewed",
        before: current,
        after: { ...current, status: "viewed" },
        label: current.number || current.name,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
    };
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      finish();
      return;
    }
    const { error } = await supabase.from("estimates").update({ status: "viewed" }).eq("id", id);
    if (error) return;
    apply();
    finish();
  }, [recordCompanyAudit, state.estimates]);

  const ensureEstimateShareToken = useCallback(
    async (id: string) => {
      const book = bookRef.current;
      const current = book.estimates.find((estimate) => estimate.id === id);
      if (!current) throw new Error("Estimate not found.");
      const signing = applyCoOwnerToEstimate(current, book.jobs, book.contacts);
      const tokens = mintEstimateSignerTokens(signing);
      const result = {
        shareToken: tokens.shareToken,
        secondShareToken: tokens.secondShareToken,
        secondContactId: signing.secondContactId,
      };
      if (
        tokens.shareToken === current.shareToken &&
        tokens.secondShareToken === current.secondShareToken &&
        signing.secondContactId === current.secondContactId
      ) {
        return result;
      }
      await updateEstimate(id, { ...tokens, secondContactId: signing.secondContactId });
      return result;
    },
    [updateEstimate]
  );

  const duplicateEstimate = useCallback(
    async (id: string) => {
      const source = state.estimates.find((estimate) => estimate.id === id);
      if (!source) throw new Error("Estimate not found.");
      const lines = state.estimateLines.filter((line) => line.estimateId === source.id);
      const copy = await addEstimate({
        name: source.name.endsWith("(copy)") ? source.name : `${source.name} (copy)`,
        clientId: source.clientId,
        opportunityId: source.opportunityId,
        jobId: source.jobId,
        contactId: source.contactId,
        notes: source.notes,
        validUntil: source.validUntil,
        street: source.street,
        city: source.city,
        state: source.state,
        postalCode: source.postalCode,
        intro: source.intro,
        terms: source.terms,
        contractTypeId: source.contractTypeId,
      });
      const market = marketForEstimate(source, state.jobs, state.opportunities);
      const taxRate = isResidentialMarket(market)
        ? 0
        : source.taxRate || defaultTaxRateForMarket("commercial");
      await updateEstimate(copy.id, {
        taxRate,
        discountKind: source.discountKind,
        discountValue: source.discountValue,
        discountDescription: source.discountDescription,
        depositKind: source.depositKind,
        depositValue: source.depositValue,
        packageMode: source.packageMode,
        selectedPackage: source.selectedPackage,
      });
      const copied = lines
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((line) =>
          fillEstimateLine({
            ...line,
            id: crypto.randomUUID(),
            estimateId: copy.id,
          }),
        );
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, estimateLines: [...prev.estimateLines, ...copied] }));
        return fillEstimate({
          ...copy,
          taxRate,
          discountKind: source.discountKind,
          discountValue: source.discountValue,
          depositKind: source.depositKind,
          depositValue: source.depositValue,
          packageMode: source.packageMode,
          selectedPackage: source.selectedPackage,
        });
      }
      if (copied.length) {
        const payload = copied.map((line) => ({
          id: line.id,
          company_id: user.companyId,
          estimate_id: copy.id,
          catalog_item_id: line.catalogItemId,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: line.sortOrder,
          group_name: line.groupName,
          optional: line.optional,
          selected: line.selected,
          taxable: line.taxable,
          photo_ids: line.photoIds,
          package: line.package,
          quantity_formula: line.quantityFormula || "",
          measurement_key: serializeMeasurementKeys(line.measurementKeys),
          coverage_amount: line.coverageAmount ?? 1,
          coverage_unit: line.coverageUnit || "squares",
        }));
        let { error } = await supabase.from("estimate_lines").insert(payload);
        if (error && isMissingEstimatePackages(error)) {
          const retry = await supabase.from("estimate_lines").insert(
            payload.map(({ package: _pkg, ...row }) => row),
          );
          error = retry.error;
          if (!error) toast.message(missingEstimatePackagesMessage());
        }
        if (error && isMissingEstimateLinePhotos(error)) {
          const retry = await supabase.from("estimate_lines").insert(
            payload.map(({ photo_ids: _photos, ...row }) => row),
          );
          error = retry.error;
          if (!error) toast.message(missingEstimateLinePhotosMessage());
        }
        if (error && isMissingEstimateWriter(error)) {
          const retry = await supabase.from("estimate_lines").insert(
            payload.map((row) => ({
              id: row.id,
              company_id: row.company_id,
              estimate_id: row.estimate_id,
              catalog_item_id: row.catalog_item_id,
              description: row.description,
              quantity: row.quantity,
              unit: row.unit,
              unit_cost: row.unit_cost,
              sort_order: row.sort_order,
            })),
          );
          error = retry.error;
        }
        if (error) {
          toast.error(error.message);
          throw error;
        }
      }
      setState((prev) => ({ ...prev, estimateLines: [...prev.estimateLines, ...copied] }));
      return fillEstimate({
        ...copy,
        taxRate,
        discountKind: source.discountKind,
        discountValue: source.discountValue,
        discountDescription: source.discountDescription,
        depositKind: source.depositKind,
        depositValue: source.depositValue,
        packageMode: source.packageMode,
        selectedPackage: source.selectedPackage,
      });
    },
    [addEstimate, state.estimateLines, state.estimates, state.jobs, state.opportunities, updateEstimate, user.companyId]
  );

  const touchTemplate = (id: string) => {
    const updatedAt = new Date().toISOString();
    return (prev: CrmState): CrmState => ({
      ...prev,
      estimateTemplates: prev.estimateTemplates.map((template) =>
        template.id === id ? { ...template, updatedAt } : template,
      ),
    });
  };

  const addEstimateTemplate = useCallback(
    async (input?: {
      name?: string;
      market?: EstimateTemplate["market"];
      packageMode?: EstimateTemplate["packageMode"];
    }) => {
      const now = new Date().toISOString();
      const gbb = input?.packageMode === "gbb";
      const template = fillEstimateTemplate({
        id: crypto.randomUUID(),
        name: input?.name?.trim() || (gbb ? "New GBB template" : "New template"),
        market: input?.market ?? "residential",
        createdAt: now,
        updatedAt: now,
        terms: resolveEstimateTerms({ companyDefault: companyEstimateTermsFor(companySettings) }),
        packageMode: gbb ? "gbb" : "",
        selectedPackage: gbb ? "better" : "better",
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, estimateTemplates: [template, ...prev.estimateTemplates] }));
        return template;
      }
      const payload = {
        id: template.id,
        company_id: user.companyId,
        name: template.name,
        description: template.description,
        market: template.market,
        intro: template.intro,
        terms: template.terms,
        notes: template.notes,
        tax_rate: template.taxRate,
        discount_kind: template.discountKind,
        discount_value: template.discountValue,
        discount_description: template.discountDescription,
        deposit_kind: template.depositKind,
        deposit_value: template.depositValue,
        package_mode: template.packageMode,
        selected_package: template.selectedPackage,
      };
      let { data, error } = await supabase.from("estimate_templates").insert(payload).select("*").single();
      if (error && isMissingEstimateTemplatePackages(error)) {
        const { package_mode: _mode, selected_package: _pkg, ...withoutPackages } = payload;
        const retry = await supabase.from("estimate_templates").insert(withoutPackages).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error && data) toast.message(missingEstimateTemplatePackagesMessage());
      }
      if (error && isMissingDiscountDescription(error)) {
        const { discount_description: _desc, ...withoutDesc } = payload;
        const retry = await supabase.from("estimate_templates").insert(withoutDesc).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error && data) toast.message(missingDiscountDescriptionMessage());
      }
      if (error) {
        if (isMissingEstimateTemplates(error)) {
          setState((prev) => ({ ...prev, estimateTemplates: [template, ...prev.estimateTemplates] }));
          toast.message(missingEstimateTemplatesMessage());
          return template;
        }
        toast.error(error.message);
        throw error;
      }
      const mapped = data
        ? fillEstimateTemplate({
            ...mapEstimateTemplate(data),
            packageMode: template.packageMode,
            selectedPackage: template.selectedPackage,
          })
        : template;
      setState((prev) => ({ ...prev, estimateTemplates: [mapped, ...prev.estimateTemplates] }));
      return mapped;
    },
    [user.companyId, companySettings.defaultEstimateTerms],
  );

  const updateEstimateTemplate = useCallback(async (id: string, patch: Partial<EstimateTemplate>) => {
    const current = state.estimateTemplates.find((template) => template.id === id);
    const allowed = applyPaymentOnlyTerms(patch, current?.terms);
    if (!allowed) return;
    patch = allowed;
    const updatedAt = new Date().toISOString();
    const next = { ...patch, updatedAt };
    const apply = () =>
      setState((prev) => ({
        ...prev,
        estimateTemplates: prev.estimateTemplates.map((template) =>
          template.id === id ? fillEstimateTemplate({ ...template, ...next }) : template,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("estimate_templates").update(estimateTemplatePatch(next)).eq("id", id);
    if (error) {
      if (isMissingEstimateTemplatePackages(error)) {
        apply();
        toast.message(missingEstimateTemplatePackagesMessage());
        return;
      }
      if (isMissingDiscountDescription(error) && patch.discountDescription !== undefined) {
        apply();
        toast.message(missingDiscountDescriptionMessage());
        return;
      }
      if (isMissingEstimateTemplates(error)) {
        apply();
        toast.message(missingEstimateTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, [state.estimateTemplates]);

  const removeEstimateTemplate = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        estimateTemplates: prev.estimateTemplates.filter((template) => template.id !== id),
        estimateTemplateLines: prev.estimateTemplateLines.filter((line) => line.templateId !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("estimate_templates").delete().eq("id", id);
    if (error) {
      if (isMissingEstimateTemplates(error)) {
        apply();
        toast.message(missingEstimateTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const saveEstimateAsTemplate = useCallback(
    async (estimateId: string, name: string) => {
      const estimate = state.estimates.find((item) => item.id === estimateId);
      if (!estimate) throw new Error("Estimate not found.");
      const { template, lines } = templateFromEstimate(estimate, state.estimateLines, {
        id: crypto.randomUUID(),
        name,
        market: marketForEstimate(estimate, state.jobs, state.opportunities),
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          estimateTemplates: [template, ...prev.estimateTemplates],
          estimateTemplateLines: [...prev.estimateTemplateLines, ...lines],
        }));
        return template;
      }
      const payload = {
        id: template.id,
        company_id: user.companyId,
        name: template.name,
        description: template.description,
        market: template.market,
        intro: template.intro,
        terms: template.terms,
        notes: template.notes,
        tax_rate: template.taxRate,
        discount_kind: template.discountKind,
        discount_value: template.discountValue,
        discount_description: template.discountDescription,
        deposit_kind: template.depositKind,
        deposit_value: template.depositValue,
        package_mode: template.packageMode,
        selected_package: template.selectedPackage,
      };
      let { data, error } = await supabase.from("estimate_templates").insert(payload).select("*").single();
      if (error && isMissingEstimateTemplatePackages(error)) {
        const { package_mode: _mode, selected_package: _pkg, ...withoutPackages } = payload;
        const retry = await supabase.from("estimate_templates").insert(withoutPackages).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error && data) toast.message(missingEstimateTemplatePackagesMessage());
      }
      if (error && isMissingDiscountDescription(error)) {
        const { discount_description: _desc, ...withoutDesc } = payload;
        const retry = await supabase.from("estimate_templates").insert(withoutDesc).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error && data) toast.message(missingDiscountDescriptionMessage());
      }
      if (error) {
        if (isMissingEstimateTemplates(error)) {
          setState((prev) => ({
            ...prev,
            estimateTemplates: [template, ...prev.estimateTemplates],
            estimateTemplateLines: [...prev.estimateTemplateLines, ...lines],
          }));
          toast.message(missingEstimateTemplatesMessage());
          return template;
        }
        toast.error(error.message);
        throw error;
      }
      const mapped = data
        ? fillEstimateTemplate({
            ...mapEstimateTemplate(data),
            packageMode: template.packageMode,
            selectedPackage: template.selectedPackage,
          })
        : template;
      if (lines.length) {
        const linePayload = lines.map((line) => ({
          id: line.id,
          company_id: user.companyId,
          template_id: mapped.id,
          catalog_item_id: line.catalogItemId,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: line.sortOrder,
          group_name: line.groupName,
          optional: line.optional,
          selected: line.selected,
          taxable: line.taxable,
          package: line.package,
        }));
        const inserted = await supabase.from("estimate_template_lines").insert(linePayload);
        if (inserted.error && isMissingEstimateTemplatePackages(inserted.error)) {
          const retry = await supabase.from("estimate_template_lines").insert(
            linePayload.map(({ package: _pkg, ...row }) => row),
          );
          if (!retry.error) toast.message(missingEstimateTemplatePackagesMessage());
          else if (retry.error && !isMissingEstimateTemplates(retry.error)) {
            toast.error(retry.error.message);
          }
        } else if (inserted.error && !isMissingEstimateTemplates(inserted.error)) {
          toast.error(inserted.error.message);
        }
      }
      setState((prev) => ({
        ...prev,
        estimateTemplates: [mapped, ...prev.estimateTemplates],
        estimateTemplateLines: [...prev.estimateTemplateLines, ...lines],
      }));
      return mapped;
    },
    [state.estimateLines, state.estimates, state.jobs, state.opportunities, user.companyId],
  );

  const addTemplateLinesFromCatalog = useCallback(
    async (
      templateId: string,
      catalogItemIds: string[],
      groupName?: string,
      fields?: Partial<Pick<EstimateTemplateLine, "package">>,
    ) => {
      const items = selectedCatalogItems(state.catalog, catalogItemIds);
      if (items.length === 0) return;
      const currentMax = Math.max(
        0,
        ...state.estimateTemplateLines.filter((line) => line.templateId === templateId).map((line) => line.sortOrder),
      );
      const orders = nextLineSortOrders(currentMax, items.length);
      for (const [index, item] of items.entries()) {
        await persistTemplateLine(
          fillEstimateTemplateLine({
            id: crypto.randomUUID(),
            templateId,
            catalogItemId: item.id,
            title: item.name,
            description: catalogItemDescription(item),
            quantity: 1,
            unit: item.unit,
            unitCost: catalogProposalUnitPrice(item, companySettings),
            sortOrder: orders[index],
            groupName: groupName ?? "",
            package: fields?.package ?? "",
          }),
        );
      }
    },
    [companySettings, state.catalog, state.estimateTemplateLines, user.companyId],
  );

  const addTemplateLineFromCatalog = useCallback(
    async (
      templateId: string,
      catalogItemId: string,
      groupName?: string,
      fields?: Partial<Pick<EstimateTemplateLine, "package">>,
    ) => {
      await addTemplateLinesFromCatalog(templateId, [catalogItemId], groupName, fields);
    },
    [addTemplateLinesFromCatalog],
  );

  const addCustomTemplateLine = useCallback(
    async (
      templateId: string,
      groupName?: string,
      fields?: Partial<Pick<EstimateTemplateLine, "package" | "title" | "description" | "quantity" | "unit" | "unitCost">>,
    ) => {
      const sortOrder =
        Math.max(
          0,
          ...state.estimateTemplateLines.filter((line) => line.templateId === templateId).map((line) => line.sortOrder),
        ) + 1;
      const line = fillEstimateTemplateLine({
        id: crypto.randomUUID(),
        templateId,
        catalogItemId: null,
        title: fields?.title ?? "New item",
        description: fields?.description ?? "",
        quantity: fields?.quantity ?? 1,
        unit: fields?.unit ?? "LS",
        unitCost: fields?.unitCost ?? 0,
        sortOrder,
        groupName: groupName ?? "",
        package: fields?.package ?? "",
      });
      await persistTemplateLine(line);
    },
    [state.estimateTemplateLines, user.companyId],
  );

  async function persistTemplateLine(line: EstimateTemplateLine) {
    const supabase = maybeClient();
    if (!supabase) {
      setState((prev) => ({
        ...touchTemplate(line.templateId)(prev),
        estimateTemplateLines: [...prev.estimateTemplateLines, line],
      }));
      return;
    }
    const payload = {
      id: line.id,
      company_id: user.companyId,
      template_id: line.templateId,
      catalog_item_id: line.catalogItemId,
      title: line.title,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unit_cost: line.unitCost,
      sort_order: line.sortOrder,
      group_name: line.groupName,
      optional: line.optional,
      selected: line.selected,
      taxable: line.taxable,
      quantity_formula: line.quantityFormula || "",
      measurement_key: serializeMeasurementKeys(line.measurementKeys),
      coverage_amount: line.coverageAmount ?? 1,
      coverage_unit: line.coverageUnit || "squares",
      package: line.package,
    };
    let { error } = await supabase.from("estimate_template_lines").insert(payload);
    if (error && isMissingEstimateTemplatePackages(error)) {
      const { package: _pkg, ...withoutPackage } = payload;
      const retry = await supabase.from("estimate_template_lines").insert(withoutPackage);
      error = retry.error;
      if (!error) toast.message(missingEstimateTemplatePackagesMessage());
    }
    if (error) {
      if (isMissingEstimateTemplates(error)) {
        setState((prev) => ({
          ...touchTemplate(line.templateId)(prev),
          estimateTemplateLines: [...prev.estimateTemplateLines, line],
        }));
        toast.message(missingEstimateTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    setState((prev) => ({
      ...touchTemplate(line.templateId)(prev),
      estimateTemplateLines: [...prev.estimateTemplateLines, line],
    }));
  }

  const updateTemplateLine = useCallback(async (id: string, patch: Partial<EstimateTemplateLine>) => {
    const current = state.estimateTemplateLines.find((line) => line.id === id);
    const apply = () =>
      setState((prev) => {
        const lines = prev.estimateTemplateLines.map((line) =>
          line.id === id ? fillEstimateTemplateLine({ ...line, ...patch }) : line,
        );
        const templateId = lines.find((line) => line.id === id)?.templateId;
        return templateId
          ? { ...touchTemplate(templateId)(prev), estimateTemplateLines: lines }
          : { ...prev, estimateTemplateLines: lines };
      });
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("estimate_template_lines").update(estimateTemplateLinePatch(patch)).eq("id", id);
    if (error) {
      if (isMissingEstimateTemplatePackages(error)) {
        apply();
        toast.message(missingEstimateTemplatePackagesMessage());
        return;
      }
      if (isMissingEstimateTemplates(error)) {
        apply();
        toast.message(missingEstimateTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
    if (current) {
      const { error: stampError } = await supabase
        .from("estimate_templates")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", current.templateId);
      if (stampError && !isMissingEstimateTemplates(stampError)) toast.error(stampError.message);
    }
  }, [state.estimateTemplateLines]);

  const removeTemplateLine = useCallback(async (id: string) => {
    const current = state.estimateTemplateLines.find((line) => line.id === id);
    const apply = () =>
      setState((prev) => {
        const lines = prev.estimateTemplateLines.filter((line) => line.id !== id);
        return current ? { ...touchTemplate(current.templateId)(prev), estimateTemplateLines: lines } : { ...prev, estimateTemplateLines: lines };
      });
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("estimate_template_lines").delete().eq("id", id);
    if (error) {
      if (isMissingEstimateTemplates(error)) {
        apply();
        toast.message(missingEstimateTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, [state.estimateTemplateLines]);

  const reorderTemplateLine = useCallback(
    async (id: string, direction: "up" | "down") => {
      const current = state.estimateTemplateLines.find((line) => line.id === id);
      if (!current) return;
      const siblings = state.estimateTemplateLines
        .filter((line) => line.templateId === current.templateId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const index = siblings.findIndex((line) => line.id === id);
      const swapWith = direction === "up" ? siblings[index - 1] : siblings[index + 1];
      if (!swapWith) return;
      await updateTemplateLine(id, { sortOrder: swapWith.sortOrder });
      await updateTemplateLine(swapWith.id, { sortOrder: current.sortOrder });
    },
    [state.estimateTemplateLines, updateTemplateLine],
  );

  const addCatalogItem = useCallback(
    async (input: {
      name: string;
      description?: string;
      kind: CatalogKind;
      unit: string;
      unitCost: number;
      marginPercent?: number;
      costCode?: string;
      priceListId?: string | null;
    }) => {
      const name = input.name.trim();
      if (!name) {
        toast.error("Name the item so estimators can find it.");
        throw new Error("Name is required.");
      }
      const priceListId =
        input.priceListId !== undefined
          ? input.priceListId
          : currentPriceList(state.priceLists)?.id ?? null;
      const item = fillCatalogItem({
        id: crypto.randomUUID(),
        name,
        description: input.description,
        kind: input.kind,
        unit: input.unit.trim() || "ea",
        unitCost: Math.max(0, Math.round(input.unitCost * 100) / 100),
        marginPercent: input.marginPercent,
        costCode: input.costCode?.trim() ?? "",
        priceListId,
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, catalog: [item, ...prev.catalog] }));
        return item;
      }
      try {
        const inserted = await insertCatalogRows(supabase, [
          {
            id: item.id,
            company_id: user.companyId,
            name: item.name,
            description: item.description,
            kind: item.kind,
            unit: item.unit,
            unit_cost: item.unitCost,
            cost_code: item.costCode,
            margin_percent: item.marginPercent,
            price_list_id: item.priceListId ?? null,
          },
        ]);
        const mapped = inserted[0] ?? item;
        setState((prev) => ({ ...prev, catalog: [mapped, ...prev.catalog] }));
        return mapped;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not add that item.");
        throw error;
      }
    },
    [state.priceLists, user.companyId],
  );

  const updateCatalogItem = useCallback(async (id: string, patch: Partial<CatalogItem>) => {
    const next: Partial<CatalogItem> = { ...patch };
    if (next.name !== undefined) next.name = next.name.trim();
    if (next.unit !== undefined) next.unit = next.unit.trim() || "ea";
    if (next.costCode !== undefined) next.costCode = next.costCode.trim();
    if (next.unitCost !== undefined) next.unitCost = Math.max(0, Math.round(next.unitCost * 100) / 100);
    if (next.marginPercent !== undefined) next.marginPercent = clampMarginPercent(next.marginPercent);
    if (next.name === "") {
      toast.error("Name the item so estimators can find it.");
      return;
    }
    const apply = () =>
      setState((prev) => ({
        ...prev,
        catalog: prev.catalog.map((item) => (item.id === id ? { ...item, ...next } : item)),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("catalog_items").update(catalogPatch(next)).eq("id", id);
    if (error && isMissingCatalogDescription(error)) {
      const { description: _description, ...rest } = catalogPatch(next);
      const retry = await supabase.from("catalog_items").update(rest).eq("id", id);
      if (!retry.error) {
        toast.message(missingCatalogDescriptionMessage());
        apply();
        return;
      }
      toast.error(retry.error.message);
      return;
    }
    if (error && isMissingCatalogMargin(error)) {
      const { margin_percent: _margin, ...rest } = catalogPatch(next);
      const retry = await supabase.from("catalog_items").update(rest).eq("id", id);
      if (!retry.error) {
        toast.message(missingCatalogMarginMessage());
        apply();
        return;
      }
      toast.error(retry.error.message);
      return;
    }
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const removeCatalogItem = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        catalog: prev.catalog.filter((item) => item.id !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("catalog_items").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const importCatalogItems = useCallback(
    async (rows: CatalogImportDraft[], priceListId?: string | null) => {
      const listId = priceListId ?? currentPriceList(state.priceLists)?.id ?? null;
      const working = catalogForList(state.catalog, state.priceLists, listId).map((item) => ({ ...item }));
      const toInsert: CatalogItem[] = [];
      const toUpdate: Array<{ id: string; patch: CatalogImportDraft }> = [];
      for (const row of rows) {
        const next = {
          name: row.name.trim(),
          description: row.description?.trim() ?? "",
          kind: row.kind,
          unit: row.unit.trim() || "ea",
          unitCost: Math.max(0, Math.round(row.unitCost * 100) / 100),
          marginPercent: clampMarginPercent(row.marginPercent),
          costCode: row.costCode.trim(),
        };
        if (!next.name) continue;
        const existing = matchCatalogItem(working, next);
        if (existing) {
          const same =
            existing.name === next.name &&
            existing.kind === next.kind &&
            existing.unit === next.unit &&
            existing.unitCost === next.unitCost &&
            existing.marginPercent === next.marginPercent &&
            existing.costCode === next.costCode &&
            existing.description === next.description;
          if (!same) {
            toUpdate.push({ id: existing.id, patch: next });
            Object.assign(existing, next);
          }
          continue;
        }
        const item = fillCatalogItem({ id: crypto.randomUUID(), ...next, priceListId: listId });
        toInsert.push(item);
        working.unshift(item);
      }

      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => {
          const byId = new Map(prev.catalog.map((item) => [item.id, item]));
          for (const change of toUpdate) {
            const current = byId.get(change.id);
            if (current) byId.set(change.id, { ...current, ...change.patch });
          }
          return { ...prev, catalog: [...toInsert, ...byId.values()] };
        });
        return { added: toInsert.length, updated: toUpdate.length };
      }

      const chunkSize = 80;
      const inserted: CatalogItem[] = [];
      try {
        for (let i = 0; i < toInsert.length; i += chunkSize) {
          const chunk = toInsert.slice(i, i + chunkSize);
          const payload = chunk.map((item) => ({
            id: item.id,
            company_id: user.companyId,
            name: item.name,
            description: item.description,
            kind: item.kind,
            unit: item.unit,
            unit_cost: item.unitCost,
            cost_code: item.costCode,
            margin_percent: item.marginPercent,
            price_list_id: item.priceListId ?? null,
          }));
          inserted.push(...(await insertCatalogRows(supabase, payload)));
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not import the price book.");
        throw error;
      }

      for (const change of toUpdate) {
        const { error } = await supabase
          .from("catalog_items")
          .update(catalogPatch(change.patch))
          .eq("id", change.id);
        if (error) {
          if (isMissingCatalogDescription(error)) {
            const { description: _description, ...rest } = catalogPatch(change.patch);
            const retry = await supabase.from("catalog_items").update(rest).eq("id", change.id);
            if (!retry.error) {
              toast.message(missingCatalogDescriptionMessage());
              continue;
            }
            toast.error(retry.error.message);
            throw retry.error;
          }
          if (isMissingCatalogMargin(error)) {
            const { margin_percent: _margin, ...rest } = catalogPatch(change.patch);
            const retry = await supabase.from("catalog_items").update(rest).eq("id", change.id);
            if (!retry.error) {
              toast.message(missingCatalogMarginMessage());
              continue;
            }
            toast.error(retry.error.message);
            throw retry.error;
          }
          toast.error(error.message);
          throw error;
        }
      }

      setState((prev) => {
        const byId = new Map(prev.catalog.map((item) => [item.id, item]));
        for (const change of toUpdate) {
          const current = byId.get(change.id);
          if (current) byId.set(change.id, { ...current, ...change.patch });
        }
        for (const item of inserted.length > 0 ? inserted : toInsert) {
          byId.set(item.id, item);
        }
        return { ...prev, catalog: [...byId.values()] };
      });
      return { added: inserted.length || toInsert.length, updated: toUpdate.length };
    },
    [state.catalog, state.priceLists, user.companyId],
  );

  const importHubSpotDeals = useCallback(
    async (
      drafts: HubSpotDealDraft[],
      options?: { onProgress?: (done: number, total: number) => void },
    ): Promise<HubSpotImportResult> => {
      const ready = drafts.filter(isReadyHubSpotDraft);
      const result: HubSpotImportResult = {
        created: 0,
        updated: 0,
        contactsCreated: 0,
        contactsMatched: 0,
        skipped: drafts.length - ready.length,
      };
      if (ready.length === 0) return result;

      const importedAt = new Date().toISOString();
      const staffById = new Map(state.staff.map((member) => [member.id, member]));
      const contactsById = new Map(state.contacts.map((contact) => [contact.id, contact]));
      const jobsByOpportunity = new Map(
        state.jobs.filter((job) => job.opportunityId && !job.deletedAt).map((job) => [job.opportunityId as string, job]),
      );
      const opportunitiesById = new Map(state.opportunities.map((item) => [item.id, item]));
      const codes = new Set(existingRecordCodes([...state.jobs, ...state.opportunities]));

      // One contact per person, even when several deals name them.
      const contactByKey = new Map<string, Contact>();
      const newContacts: Contact[] = [];
      const contactFills = new Map<string, Partial<Contact>>();
      for (const draft of ready) {
        if (contactByKey.has(draft.contact.key)) continue;
        if (draft.contact.existingId) {
          const existing = contactsById.get(draft.contact.existingId);
          if (existing) {
            contactByKey.set(draft.contact.key, existing);
            result.contactsMatched += 1;
            const fill: Partial<Contact> = {};
            if (!existing.phone.trim() && draft.contact.phone) fill.phone = draft.contact.phone;
            if (!existing.email.trim() && draft.contact.email) fill.email = draft.contact.email;
            if (Object.keys(fill).length) contactFills.set(existing.id, fill);
            continue;
          }
        }
        const contact: Contact = {
          id: crypto.randomUUID(),
          clientId: null,
          name: draft.contact.name || draft.name,
          title: "Homeowner",
          email: draft.contact.email,
          phone: draft.contact.phone,
          ownerStaffId: draft.ownerStaffId,
          isReferralPartner: false,
          listingWatchUrl: "",
          listingWatchEnabled: false,
        };
        contactByKey.set(draft.contact.key, contact);
        newContacts.push(contact);
        result.contactsCreated += 1;
      }

      const newOpportunities: Opportunity[] = [];
      const opportunityUpdates: Array<{ id: string; next: Opportunity }> = [];
      const newJobs: Job[] = [];
      const jobUpdates: Array<{ id: string; next: Job }> = [];
      const jobCreatedAt = new Map<string, string>();
      const activityRows: Array<{ entityId: string; body: string }> = [];

      for (const draft of ready) {
        const contact = contactByKey.get(draft.contact.key);
        const owner = staffById.get(draft.ownerStaffId);
        const ownerName = owner?.name ?? draft.ownerName;
        const stage: PipelineStage = draft.stage ?? "pursuing";
        const site = formatJobSite(draft.address);
        const existing = draft.existingOpportunityId
          ? opportunitiesById.get(draft.existingOpportunityId)
          : undefined;
        const opportunityId = existing?.id ?? crypto.randomUUID();
        const code =
          existing?.code ||
          nextJobCode(ownerName || user.name, new Date(draft.createdAt), codes);
        codes.add(code);
        const opportunity: Opportunity = {
          id: opportunityId,
          code,
          name: draft.name,
          clientId: null,
          primaryContactId: contact?.id ?? "",
          stage,
          value: draft.amount,
          bidDueAt: null,
          preBidWalkAt: null,
          location: site || draft.address.city || "Address TBD",
          projectType: existing?.projectType || projectTypeForMarket("residential"),
          market: existing?.market || "residential",
          deliveryMethod: existing?.deliveryMethod || "fixed_price",
          estimator: ownerName,
          winProbability: STAGE_PROBABILITY[stage],
          nextStep: draft.nextStep,
          createdAt: existing?.createdAt || draft.createdAt,
          lostReason: draft.lostReason || undefined,
          ownerStaffId: draft.ownerStaffId,
          originatorStaffId: draft.ownerStaffId,
          leadSource: draft.leadSource,
          referralContactId: existing?.referralContactId ?? null,
          referralName: existing?.referralName ?? "",
          street: draft.address.street,
          city: draft.address.city,
          state: draft.address.state,
          postalCode: draft.address.postalCode,
          notes: draft.notes,
          importedAt: existing?.importedAt || importedAt,
          externalSource: HUBSPOT_SOURCE,
          externalId: hubspotDealExternalId(draft),
        };

        const existingJob = existing ? jobsByOpportunity.get(existing.id) : undefined;
        const closeYmd = draft.closeDate;
        const createdYmd = draft.createdAt.slice(0, 10);
        const finished = draft.column === "complete";
        const started = draft.column === "in_progress" || draft.column === "punch" || finished;
        const projectManager = draft.projectManagerName || ownerName;
        const crewNames = uniqueNames(draft.assigneeNames.length ? draft.assigneeNames : ownerName ? [ownerName] : []);
        const base = fillJobRecord(
          jobDraftFromOpportunity(opportunity, {
            id: existingJob?.id ?? crypto.randomUUID(),
            ownerStaffId: draft.ownerStaffId,
            projectManager,
          }),
          opportunity,
        );
        const job: Job = {
          ...base,
          projectManager,
          salesRep: ownerName || base.salesRep,
          ...(existingJob
            ? {
                customFields: existingJob.customFields,
                primaryPhotoId: existingJob.primaryPhotoId,
                lat: existingJob.lat,
                lng: existingJob.lng,
                geocodedAt: existingJob.geocodedAt,
                geocodeQuery: existingJob.geocodeQuery,
                trades: existingJob.trades,
                otherTradeName: existingJob.otherTradeName,
                subcontractorIds: existingJob.subcontractorIds,
                relatedContactIds: existingJob.relatedContactIds,
                assigned: uniqueNames([...crewNames, ...existingJob.assigned]),
                superintendent: existingJob.superintendent,
              }
            : { assigned: crewNames }),
          status: draft.status,
          contractValue: draft.amount,
          startDate: started ? closeYmd || createdYmd : createdYmd,
          substantialCompletion: finished ? closeYmd || createdYmd : null,
          tags: draft.tags.length ? draft.tags : base.tags,
          importedAt: existingJob?.importedAt || importedAt,
          externalSource: HUBSPOT_SOURCE,
          externalId: hubspotDealExternalId(draft),
        };

        jobCreatedAt.set(job.id, opportunity.createdAt);
        if (existing) {
          opportunityUpdates.push({ id: existing.id, next: opportunity });
          if (existingJob) jobUpdates.push({ id: existingJob.id, next: job });
          else newJobs.push(job);
          result.updated += 1;
        } else {
          newOpportunities.push(opportunity);
          newJobs.push(job);
          result.created += 1;
        }
        const also = draft.assigneeNames.filter((name) => name && name !== ownerName);
        activityRows.push({
          entityId: job.id,
          body: [
            `Imported from HubSpot${draft.recordId ? ` (record ${draft.recordId})` : ""}.`,
            `Stage “${draft.stageLabel || "blank"}” → ${WORK_COLUMN_LABELS[draft.column]}.`,
            `Owner ${draft.ownerLabel ? `“${draft.ownerLabel}”` : "blank"} → ${ownerName}${also.length ? `; also ${also.join(", ")}` : ""}.`,
            draft.sourceLabel ? `Seed “${draft.sourceLabel}” → ${leadSourceLabel(draft.leadSource) || "none"}.` : "",
          ]
            .filter(Boolean)
            .join(" "),
        });
      }

      const total = newContacts.length + newOpportunities.length + newJobs.length + activityRows.length + 1;
      let done = 0;
      const tick = (count: number) => {
        done += count;
        options?.onProgress?.(Math.min(done, total), total);
      };

      const applyState = (activities: Activity[]) => {
        setState((prev) => {
          const contacts = new Map(prev.contacts.map((item) => [item.id, item]));
          for (const [id, fill] of contactFills) {
            const current = contacts.get(id);
            if (current) contacts.set(id, { ...current, ...fill });
          }
          for (const contact of newContacts) contacts.set(contact.id, contact);
          const opportunities = new Map(prev.opportunities.map((item) => [item.id, item]));
          for (const change of opportunityUpdates) opportunities.set(change.id, change.next);
          for (const item of newOpportunities) opportunities.set(item.id, item);
          const jobs = new Map(prev.jobs.map((item) => [item.id, item]));
          for (const change of jobUpdates) jobs.set(change.id, change.next);
          for (const item of newJobs) jobs.set(item.id, item);
          return {
            ...prev,
            contacts: [...contacts.values()],
            opportunities: [...opportunities.values()],
            jobs: dedupeJobsByOpportunity([...jobs.values()]),
            activities: [...activities, ...prev.activities],
          };
        });
      };

      const auditSummary = [
        `Imported ${result.created + result.updated} HubSpot deal${result.created + result.updated === 1 ? "" : "s"}`,
        result.updated ? `${result.updated} updated` : "",
        result.contactsCreated ? `${result.contactsCreated} new contact${result.contactsCreated === 1 ? "" : "s"}` : "",
        result.contactsMatched ? `${result.contactsMatched} matched` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      const supabase = maybeClient();
      if (!supabase) {
        const activities: Activity[] = activityRows.map((row) => ({
          id: crypto.randomUUID(),
          entityType: "job",
          entityId: row.entityId,
          type: "audit",
          body: row.body,
          createdAt: importedAt,
          author: user.name,
        }));
        applyState(activities);
        void recordCompanyAudit({
          entityType: "company_settings",
          entityId: user.companyId,
          action: "updated",
          summary: auditSummary,
        });
        tick(total);
        return result;
      }

      // Fail before anything is written when the import migration has not run.
      const preflight = await supabase.from("opportunities").select("id").not("imported_at", "is", null).limit(1);
      if (preflight.error) {
        const message = isMissingCrmImport(preflight.error)
          ? missingCrmImportMessage()
          : preflight.error.message || "Could not reach the book.";
        toast.error(message);
        throw new Error(message);
      }

      const chunkSize = 80;
      const fail = (error: { message?: string; code?: string } | null, fallback: string): never => {
        const message = isMissingCrmImport(error)
          ? missingCrmImportMessage()
          : isInvalidEnumValue(error)
            ? missingResidentialEnumsMessage()
            : error?.message || fallback;
        toast.error(message);
        throw new Error(message);
      };

      for (let i = 0; i < newContacts.length; i += chunkSize) {
        const chunk = newContacts.slice(i, i + chunkSize);
        const { error } = await supabase.from("contacts").insert(
          chunk.map((contact) => ({
            id: contact.id,
            company_id: user.companyId,
            client_id: null,
            name: contact.name,
            title: contact.title,
            email: contact.email,
            phone: contact.phone,
            owner_staff_id: contact.ownerStaffId || null,
            is_referral_partner: false,
            listing_watch_url: "",
            listing_watch_enabled: false,
            imported_at: importedAt,
            external_source: HUBSPOT_SOURCE,
          })),
        );
        if (error) fail(error, "Could not add the imported contacts.");
        tick(chunk.length);
      }
      for (const [id, fill] of contactFills) {
        const { error } = await supabase.from("contacts").update(contactPatch(fill)).eq("id", id);
        if (error) fail(error, "Could not update a matched contact.");
      }

      const opportunityRow = (opportunity: Opportunity) => ({
        id: opportunity.id,
        company_id: user.companyId,
        name: opportunity.name,
        client_id: null,
        primary_contact_id: opportunity.primaryContactId || null,
        stage: opportunity.stage,
        value: opportunity.value,
        bid_due_at: null,
        pre_bid_walk_at: null,
        location: opportunity.location,
        project_type: opportunity.projectType,
        market: opportunity.market ?? "residential",
        delivery_method: opportunity.deliveryMethod,
        estimator: opportunity.estimator,
        owner_staff_id: opportunity.ownerStaffId || null,
        originator_staff_id: opportunity.originatorStaffId || null,
        win_probability: opportunity.winProbability,
        next_step: opportunity.nextStep,
        lost_reason: opportunity.lostReason ?? null,
        code: opportunity.code,
        lead_source: opportunity.leadSource ?? "",
        referral_contact_id: opportunity.referralContactId ?? null,
        street: opportunity.street ?? "",
        city: opportunity.city ?? "",
        state: opportunity.state ?? "",
        postal_code: opportunity.postalCode ?? "",
        notes: opportunity.notes ?? "",
        created_at: opportunity.createdAt,
        imported_at: opportunity.importedAt ?? importedAt,
        external_source: HUBSPOT_SOURCE,
        external_id: opportunity.externalId ?? null,
      });
      for (let i = 0; i < newOpportunities.length; i += chunkSize) {
        const chunk = newOpportunities.slice(i, i + chunkSize).map(opportunityRow);
        let { error } = await supabase.from("opportunities").insert(chunk);
        if (error && isInvalidEnumValue(error)) {
          const retry = await supabase.from("opportunities").insert(
            chunk.map((row) => ({
              ...row,
              project_type: legacyProjectType(row.project_type),
              delivery_method: legacyDeliveryMethod(row.delivery_method),
            })),
          );
          error = retry.error;
        }
        if (error) fail(error, "Could not add the imported leads.");
        tick(chunk.length);
      }
      for (const change of opportunityUpdates) {
        const { id: _id, company_id: _company, created_at: _created, ...patch } = opportunityRow(change.next);
        const { error } = await supabase.from("opportunities").update(patch).eq("id", change.id);
        if (error) fail(error, "Could not update an imported lead.");
      }

      const jobRow = (job: Job) => ({
        ...jobInsertPayload(job, user.companyId, { id: job.id, code: job.code }),
        created_at: jobCreatedAt.get(job.id) ?? importedAt,
        imported_at: job.importedAt ?? importedAt,
        external_source: HUBSPOT_SOURCE,
        external_id: job.externalId ?? null,
      });
      for (let i = 0; i < newJobs.length; i += chunkSize) {
        const chunk = newJobs.slice(i, i + chunkSize).map(jobRow);
        const inserted = await insertJobRowsWithFallbacks(chunk, async (rows) => {
          const { error } = await supabase.from("jobs").insert(rows as never);
          return { error };
        });
        if (inserted.error) fail(inserted.error, "Could not add the imported jobs.");
        if (inserted.hint) toast.message(inserted.hint);
        tick(chunk.length);
      }
      for (const change of jobUpdates) {
        const { id: _id, company_id: _company, created_at: _created, ...patch } = jobRow(change.next);
        const { error } = await supabase.from("jobs").update(patch as never).eq("id", change.id);
        if (error) fail(error, "Could not update an imported job.");
      }

      const activities: Activity[] = [];
      for (let i = 0; i < activityRows.length; i += chunkSize) {
        const chunk = activityRows.slice(i, i + chunkSize);
        const payload = chunk.map((row) => ({
          company_id: user.companyId,
          entity_type: "job" as const,
          entity_id: row.entityId,
          type: "audit" as const,
          body: row.body,
          author: user.name,
        }));
        let { data, error } = await supabase.from("activities").insert(payload).select("*");
        if (error && isInvalidEnumValue(error)) {
          const retry = await supabase
            .from("activities")
            .insert(payload.map((row) => ({ ...row, type: "stage_change" as const })))
            .select("*");
          data = retry.data;
          error = retry.error;
        }
        // The records are already in; a missing timeline note should not fail the import.
        if (!error && data) activities.push(...data.map(mapActivity));
        tick(chunk.length);
      }

      applyState(activities);
      void recordCompanyAudit({
        entityType: "company_settings",
        entityId: user.companyId,
        action: "updated",
        summary: auditSummary,
      });
      tick(1);
      return result;
    },
    [recordCompanyAudit, state.contacts, state.jobs, state.opportunities, state.staff, user.companyId, user.name],
  );

  const importHubSpotContacts = useCallback(
    async (
      drafts: HubSpotContactDraft[],
      options?: { onProgress?: (done: number, total: number) => void },
    ): Promise<HubSpotContactsImportResult> => {
      const ready = drafts.filter(isReadyHubSpotContactDraft);
      const result: HubSpotContactsImportResult = {
        created: 0,
        updated: 0,
        companiesCreated: 0,
        companiesMatched: 0,
        parentsCreated: 0,
        companiesGrouped: 0,
        skipped: drafts.length - ready.length,
      };
      if (ready.length === 0) return result;

      const importedAt = new Date().toISOString();
      const contactsById = new Map(state.contacts.map((contact) => [contact.id, contact]));
      const clientsById = new Map(state.clients.map((client) => [client.id, client]));

      // Parent brands first, so every office can point at one. A parent that is
      // also a company in the file is created once, here, and reused below.
      const clientByKey = new Map<string, Client>();
      const newParents: Client[] = [];
      const newClients: Client[] = [];
      const clientParentUpdates: Array<{ id: string; parentClientId: string }> = [];
      for (const draft of ready) {
        const company = draft.company;
        const parent = company?.parent;
        if (!company || company.type === "skip" || !parent || parent.onFile || clientByKey.has(parent.key)) continue;
        const existing = parent.existingId ? clientsById.get(parent.existingId) : undefined;
        if (existing) {
          clientByKey.set(parent.key, existing);
          continue;
        }
        const client: Client = {
          id: crypto.randomUUID(),
          name: parent.name,
          type: company.type,
          city: "",
          state: "",
          notes: "",
          parentClientId: null,
        };
        clientByKey.set(parent.key, client);
        newParents.push(client);
        result.parentsCreated += 1;
      }

      // One company per name, even when many contacts work there.
      const parentIdFor = (company: NonNullable<HubSpotContactDraft["company"]>) => {
        const parent = company.parent;
        if (!parent || parent.onFile || parent.key === company.key) return null;
        return clientByKey.get(parent.key)?.id ?? null;
      };
      const placed = new Set<string>();
      for (const draft of ready) {
        const company = draft.company;
        if (!company || company.type === "skip" || placed.has(company.key)) continue;
        placed.add(company.key);
        const asParent = clientByKey.get(company.key);
        if (asParent) {
          // Already placed as a parent above; it is the brand itself, so it has no parent of its own.
          if (clientsById.has(asParent.id)) result.companiesMatched += 1;
          continue;
        }
        const existing = company.existingId ? clientsById.get(company.existingId) : undefined;
        if (existing) {
          clientByKey.set(company.key, existing);
          result.companiesMatched += 1;
          const parentId = parentIdFor(company);
          if (parentId && !existing.parentClientId && parentId !== existing.id) {
            clientParentUpdates.push({ id: existing.id, parentClientId: parentId });
            result.companiesGrouped += 1;
          } else if (existing.parentClientId) {
            result.companiesGrouped += 1;
          }
          continue;
        }
        const parentId = parentIdFor(company);
        const client: Client = {
          id: crypto.randomUUID(),
          name: company.name,
          type: company.type,
          city: "",
          state: "",
          notes: "",
          parentClientId: parentId,
        };
        if (parentId) result.companiesGrouped += 1;
        clientByKey.set(company.key, client);
        newClients.push(client);
        result.companiesCreated += 1;
      }
      // A parent created above that is also a company in the file counts as a company, not a parent.
      for (const parent of newParents) {
        const alsoCompany = ready.some((draft) => draft.company && draft.company.type !== "skip" && draft.company.key === companyNameKey(parent.name));
        if (alsoCompany) {
          result.parentsCreated -= 1;
          result.companiesCreated += 1;
        }
      }

      // One contact per person, even when the file lists them twice.
      const seenPeople = new Set<string>();
      const newContacts: Contact[] = [];
      const contactUpdates: Array<{ id: string; patch: Partial<Contact> }> = [];
      for (const draft of ready) {
        if (seenPeople.has(draft.key)) continue;
        seenPeople.add(draft.key);
        const client = draft.company && draft.company.type !== "skip" ? clientByKey.get(draft.company.key) : undefined;
        const existing = draft.existingId ? contactsById.get(draft.existingId) : undefined;
        if (existing) {
          const keepTitle = existing.title.trim() && existing.title.trim() !== "Homeowner";
          const patch: Partial<Contact> = {
            name: existing.name.trim() ? existing.name : draft.name,
            title: keepTitle ? existing.title : draft.title,
            email: existing.email.trim() ? existing.email : draft.email,
            phone: existing.phone.trim() ? existing.phone : draft.phone,
            ownerStaffId: draft.ownerStaffId,
            isReferralPartner: existing.isReferralPartner || draft.isReferralPartner,
            clientId: existing.clientId ?? client?.id ?? null,
            importedAt: existing.importedAt || importedAt,
            externalSource: HUBSPOT_SOURCE,
            externalId: draft.recordId || existing.externalId || "",
          };
          contactUpdates.push({ id: existing.id, patch });
          result.updated += 1;
          continue;
        }
        newContacts.push({
          id: crypto.randomUUID(),
          clientId: client?.id ?? null,
          name: draft.name,
          title: draft.title,
          email: draft.email,
          phone: draft.phone,
          ownerStaffId: draft.ownerStaffId,
          isReferralPartner: draft.isReferralPartner,
          listingWatchUrl: "",
          listingWatchEnabled: false,
          importedAt,
          externalSource: HUBSPOT_SOURCE,
          externalId: draft.recordId || undefined,
        });
        result.created += 1;
      }

      const total =
        newParents.length + newClients.length + clientParentUpdates.length + newContacts.length + contactUpdates.length + 1;
      let done = 0;
      const tick = (count: number) => {
        done += count;
        options?.onProgress?.(Math.min(done, total), total);
      };

      const applyState = () => {
        setState((prev) => {
          const clients = new Map(prev.clients.map((item) => [item.id, item]));
          for (const client of [...newParents, ...newClients]) clients.set(client.id, client);
          for (const change of clientParentUpdates) {
            const current = clients.get(change.id);
            if (current) clients.set(change.id, { ...current, parentClientId: change.parentClientId });
          }
          const contacts = new Map(prev.contacts.map((item) => [item.id, item]));
          for (const change of contactUpdates) {
            const current = contacts.get(change.id);
            if (current) contacts.set(change.id, { ...current, ...change.patch });
          }
          for (const contact of newContacts) contacts.set(contact.id, contact);
          return { ...prev, clients: [...clients.values()], contacts: [...contacts.values()] };
        });
      };

      const partners = [...newContacts, ...contactUpdates.map((change) => change.patch)].filter(
        (contact) => contact.isReferralPartner,
      ).length;
      const auditSummary = [
        `Imported ${result.created + result.updated} HubSpot contact${result.created + result.updated === 1 ? "" : "s"}`,
        result.updated ? `${result.updated} updated` : "",
        partners ? `${partners} referral partner${partners === 1 ? "" : "s"}` : "",
        result.companiesCreated ? `${result.companiesCreated} new compan${result.companiesCreated === 1 ? "y" : "ies"}` : "",
        result.parentsCreated ? `${result.parentsCreated} parent compan${result.parentsCreated === 1 ? "y" : "ies"}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      const supabase = maybeClient();
      if (!supabase) {
        applyState();
        void recordCompanyAudit({
          entityType: "company_settings",
          entityId: user.companyId,
          action: "updated",
          summary: auditSummary,
        });
        tick(total);
        return result;
      }

      // Fail before anything is written when the import migrations have not run.
      const preflight = await supabase.from("contacts").select("id").not("external_id", "is", null).limit(1);
      if (preflight.error) {
        const message = isMissingContactImportId(preflight.error)
          ? missingContactImportMessage()
          : isMissingCrmImport(preflight.error)
            ? missingCrmImportMessage()
            : preflight.error.message || "Could not reach the book.";
        toast.error(message);
        throw new Error(message);
      }
      const usesParents =
        clientParentUpdates.length > 0 || newClients.some((client) => client.parentClientId);
      if (usesParents) {
        const parentCheck = await supabase.from("clients").select("id").not("parent_client_id", "is", null).limit(1);
        if (parentCheck.error) {
          const message = isMissingClientParent(parentCheck.error)
            ? missingClientParentMessage()
            : parentCheck.error.message || "Could not reach the book.";
          toast.error(message);
          throw new Error(message);
        }
      }

      const chunkSize = 80;
      const fail = (error: { message?: string; code?: string } | null, fallback: string): never => {
        const message = isMissingContactImportId(error)
          ? missingContactImportMessage()
          : isMissingCrmImport(error)
            ? missingCrmImportMessage()
            : isMissingClientParent(error)
              ? missingClientParentMessage()
              : error?.message || fallback;
        toast.error(message);
        throw new Error(message);
      };

      // Parents go in before the offices that reference them.
      const insertClients = async (clients: Client[]) => {
        for (let i = 0; i < clients.length; i += chunkSize) {
          const slice = clients.slice(i, i + chunkSize);
          const chunk = slice.map((client) => ({
            id: client.id,
            company_id: user.companyId,
            name: client.name,
            type: client.type,
            city: client.city,
            state: client.state,
            notes: client.notes,
            ...(client.parentClientId ? { parent_client_id: client.parentClientId } : {}),
          }));
          let { error } = await supabase.from("clients").insert(chunk);
          if (error && isInvalidEnumValue(error)) {
            // Older books do not have the realtor / insurance / trade partner company types yet.
            const retry = await supabase.from("clients").insert(chunk.map((row) => ({ ...row, type: "owner" as const })));
            error = retry.error;
            if (!error) {
              for (const client of slice) client.type = "owner";
              toast.message("Company types were saved as Owner / company; run the latest bootstrap to keep realtor and adjuster types.");
            }
          }
          if (error) fail(error, "Could not add the imported companies.");
          tick(chunk.length);
        }
      };
      await insertClients(newParents);
      await insertClients(newClients);
      for (const change of clientParentUpdates) {
        const { error } = await supabase
          .from("clients")
          .update({ parent_client_id: change.parentClientId })
          .eq("id", change.id);
        if (error) fail(error, "Could not group a company under its parent.");
        tick(1);
      }

      for (let i = 0; i < newContacts.length; i += chunkSize) {
        const chunk = newContacts.slice(i, i + chunkSize);
        const { error } = await supabase.from("contacts").insert(
          chunk.map((contact) => ({
            id: contact.id,
            company_id: user.companyId,
            client_id: contact.clientId,
            name: contact.name,
            title: contact.title,
            email: contact.email,
            phone: contact.phone,
            owner_staff_id: contact.ownerStaffId || null,
            is_referral_partner: contact.isReferralPartner,
            listing_watch_url: "",
            listing_watch_enabled: false,
            imported_at: importedAt,
            external_source: HUBSPOT_SOURCE,
            external_id: contact.externalId ?? null,
          })),
        );
        if (error) fail(error, "Could not add the imported contacts.");
        tick(chunk.length);
      }
      for (const change of contactUpdates) {
        const { error } = await supabase.from("contacts").update(contactPatch(change.patch)).eq("id", change.id);
        if (error) fail(error, "Could not update a matched contact.");
        tick(1);
      }

      applyState();
      void recordCompanyAudit({
        entityType: "company_settings",
        entityId: user.companyId,
        action: "updated",
        summary: auditSummary,
      });
      tick(1);
      return result;
    },
    [recordCompanyAudit, state.clients, state.contacts, user.companyId],
  );

  const addPriceList = useCallback(
    async (input: {
      name: string;
      vendor?: string;
      effectiveOn: string;
      copyItems?: boolean;
      copyFromId?: string | null;
    }) => {
      const name = input.name.trim();
      if (!name) {
        toast.error("Name the price list so you can find it later.");
        throw new Error("Name is required.");
      }
      const effectiveOn = input.effectiveOn.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveOn)) {
        toast.error("Pick the date this price list takes effect.");
        throw new Error("Date is required.");
      }
      const now = new Date().toISOString();
      const vendor = priceListSupplierName(input.vendor);
      const list: PriceList = {
        id: crypto.randomUUID(),
        name,
        vendor,
        effectiveOn,
        outdatedAt: null,
        createdAt: now,
      };
      const firstList = state.priceLists.length === 0;
      const sameSupplier = priceListsForSupplier(state.priceLists, vendor);
      const sourceId = input.copyFromId ?? currentPriceList(sameSupplier)?.id ?? null;
      const sourceItems = catalogForList(state.catalog, state.priceLists, sourceId);
      const copies =
        input.copyItems && !firstList
          ? sourceItems.map((item) => copyCatalogItemToList(item, list.id))
          : [];
      const attachIds = new Set(
        firstList ? state.catalog.map((item) => item.id) : [],
      );
      const replacedIds = new Set(listsReplacedByNewBook(state.priceLists, vendor).map((entry) => entry.id));

      const applyLocal = (mappedList: PriceList, mappedCopies: CatalogItem[]) => {
        setState((prev) => ({
          ...prev,
          priceLists: [
            ...prev.priceLists.map((entry) =>
              replacedIds.has(entry.id) ? { ...entry, outdatedAt: now } : entry,
            ),
            mappedList,
          ],
          catalog: [
            ...mappedCopies,
            ...prev.catalog.map((item) =>
              attachIds.has(item.id) ? { ...item, priceListId: mappedList.id } : item,
            ),
          ],
        }));
      };

      const supabase = maybeClient();
      if (!supabase) {
        applyLocal(list, copies);
        return list;
      }

      const insertRow = {
        id: list.id,
        company_id: user.companyId,
        name: list.name,
        vendor: list.vendor,
        effective_on: list.effectiveOn,
        outdated_at: null,
        created_at: list.createdAt,
      };
      let { data, error } = await supabase.from("price_lists").insert(insertRow).select("*").single();
      if (error && isMissingPriceListSupplier(error)) {
        toast.message(missingPriceListSupplierMessage());
        const { vendor: _vendor, ...withoutSupplier } = insertRow;
        const retry = await supabase.from("price_lists").insert(withoutSupplier).select("*").single();
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        if (isMissingPriceLists(error)) {
          toast.message(missingPriceListsMessage());
          applyLocal(list, copies);
          return list;
        }
        toast.error(error.message);
        throw error;
      }
      const mappedRow = data ? mapPriceList(data) : list;
      const mapped = { ...mappedRow, vendor: mappedRow.vendor || list.vendor };

      const replaced = [...replacedIds];
      if (replaced.length > 0) {
        const outdated = await supabase.from("price_lists").update({ outdated_at: now }).in("id", replaced);
        if (outdated.error && !isMissingPriceLists(outdated.error)) {
          toast.error(outdated.error.message);
          throw outdated.error;
        }
      }

      let mappedCopies = copies;
      if (copies.length > 0) {
        try {
          mappedCopies = await insertCatalogRows(
            supabase,
            copies.map((item) => ({
              id: item.id,
              company_id: user.companyId,
              name: item.name,
              description: item.description,
              kind: item.kind,
              unit: item.unit,
              unit_cost: item.unitCost,
              cost_code: item.costCode,
              margin_percent: item.marginPercent,
              price_list_id: mapped.id,
            })),
          );
        } catch (copyError) {
          toast.error(copyError instanceof Error ? copyError.message : "Could not copy items onto the new list.");
          throw copyError;
        }
      }

      if (attachIds.size > 0) {
        const attached = await supabase
          .from("catalog_items")
          .update({ price_list_id: mapped.id })
          .in("id", [...attachIds]);
        if (attached.error && isMissingPriceLists(attached.error)) {
          toast.message(missingPriceListsMessage());
        } else if (attached.error) {
          toast.error(attached.error.message);
          throw attached.error;
        }
      }

      applyLocal(mapped, mappedCopies.length > 0 ? mappedCopies : copies);
      return mapped;
    },
    [state.catalog, state.priceLists, user.companyId],
  );

  const updatePriceList = useCallback(
    async (id: string, patch: Partial<Pick<PriceList, "name" | "vendor" | "effectiveOn">>) => {
      const next: Partial<PriceList> = { ...patch };
      if (next.name !== undefined) next.name = next.name.trim();
      if (next.name === "") {
        toast.error("Name the price list so you can find it later.");
        return;
      }
      if (next.vendor !== undefined) next.vendor = priceListSupplierName(next.vendor);
      const apply = () =>
        setState((prev) => ({
          ...prev,
          priceLists: prev.priceLists.map((list) => (list.id === id ? { ...list, ...next } : list)),
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply();
        return;
      }
      let { error } = await supabase.from("price_lists").update(priceListPatch(next)).eq("id", id);
      if (error && isMissingPriceListSupplier(error)) {
        toast.message(missingPriceListSupplierMessage());
        const { vendor: _vendor, ...rest } = next;
        const restPatch = priceListPatch(rest);
        if (Object.keys(restPatch).length === 0) {
          apply();
          return;
        }
        const retry = await supabase.from("price_lists").update(restPatch).eq("id", id);
        error = retry.error;
      }
      if (error && isMissingPriceLists(error)) {
        toast.message(missingPriceListsMessage());
        apply();
        return;
      }
      if (error) {
        toast.error(error.message);
        return;
      }
      apply();
    },
    [],
  );

  const outdatePriceList = useCallback(
    async (id: string) => {
      const list = state.priceLists.find((entry) => entry.id === id);
      if (!list) return;
      if (!isLivePriceList(list)) return;
      const liveCount = priceListsForSupplier(state.priceLists, list.vendor).filter(isLivePriceList).length;
      if (liveCount <= 1) {
        toast.error(
          list.vendor.trim()
            ? `Add a new ${list.vendor.trim()} price list first so that supplier still has a current book.`
            : "Add a new price list first so estimators still have a current book.",
        );
        return;
      }
      const now = new Date().toISOString();
      const apply = () =>
        setState((prev) => ({
          ...prev,
          priceLists: prev.priceLists.map((entry) =>
            entry.id === id ? { ...entry, outdatedAt: now } : entry,
          ),
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply();
        return;
      }
      const { error } = await supabase.from("price_lists").update({ outdated_at: now }).eq("id", id);
      if (error && isMissingPriceLists(error)) {
        toast.message(missingPriceListsMessage());
        apply();
        return;
      }
      if (error) {
        toast.error(error.message);
        return;
      }
      apply();
    },
    [state.priceLists],
  );

  const addEstimateLineFromCatalog = useCallback(
    async (
      estimateId: string,
      catalogItemId: string,
      groupName?: string,
      fields?: Partial<Pick<EstimateLine, "package" | "sortOrder">>,
    ) => {
      const item = state.catalog.find((entry) => entry.id === catalogItemId);
      if (!item) return;
      const sortOrder =
        fields?.sortOrder ??
        Math.max(
          0,
          ...state.estimateLines
            .filter((line) => line.estimateId === estimateId)
            .map((line) => line.sortOrder)
        ) + 1;
      const line = fillEstimateLine({
        id: crypto.randomUUID(),
        estimateId,
        catalogItemId: item.id,
        title: item.name,
        description: catalogItemDescription(item),
        quantity: 1,
        unit: item.unit,
        unitCost: catalogProposalUnitPrice(item, companySettings),
        sortOrder,
        groupName: groupName ?? "",
        package: fields?.package ?? "",
      });
      const supabase = maybeClient();
      if (!supabase) {
        const nextLines = [...state.estimateLines, line];
        setState((prev) => ({ ...prev, estimateLines: nextLines }));
        void syncPipelineValueFromEstimate(estimateId, { estimateLines: nextLines });
        return line;
      }
      const payload = {
        company_id: user.companyId,
        estimate_id: estimateId,
        catalog_item_id: item.id,
        title: line.title,
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost: line.unitCost,
        sort_order: sortOrder,
        group_name: line.groupName,
        optional: line.optional,
        selected: line.selected,
        taxable: line.taxable,
        package: line.package,
        quantity_formula: line.quantityFormula || "",
        measurement_key: serializeMeasurementKeys(line.measurementKeys),
        coverage_amount: line.coverageAmount ?? 1,
        coverage_unit: line.coverageUnit || "squares",
      };
      let { data, error } = await supabase.from("estimate_lines").insert(payload).select("*").single();
      if (error && isRestrictedEstimatePackage(error)) {
        toast.error(restrictedEstimatePackageMessage());
        return;
      }
      if (error && isMissingEstimatePackages(error)) {
        const { package: _pkg, ...withoutPackage } = payload;
        const retry = await supabase.from("estimate_lines").insert(withoutPackage).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEstimatePackagesMessage());
      }
      if (error && isMissingEstimateWriter(error)) {
        const retry = await supabase
          .from("estimate_lines")
          .insert({
            company_id: payload.company_id,
            estimate_id: payload.estimate_id,
            catalog_item_id: payload.catalog_item_id,
            description: payload.description,
            quantity: payload.quantity,
            unit: payload.unit,
            unit_cost: payload.unit_cost,
            sort_order: payload.sort_order,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEstimateWriterMessage());
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not add the line.");
        return;
      }
      const saved = fillEstimateLine({ ...line, ...mapEstimateLine(data), id: data.id });
      const nextLines = [...state.estimateLines, saved];
      setState((prev) => ({
        ...prev,
        estimateLines: nextLines,
      }));
      void syncPipelineValueFromEstimate(estimateId, { estimateLines: nextLines });
      return saved;
    },
    [companySettings, state.catalog, state.estimateLines, syncPipelineValueFromEstimate, user.companyId]
  );

  const addEstimateLinesFromCatalog = useCallback(
    async (
      estimateId: string,
      catalogItemIds: string[],
      groupName?: string,
      fields?: Partial<Pick<EstimateLine, "package">>,
    ) => {
      const items = selectedCatalogItems(state.catalog, catalogItemIds);
      if (items.length === 0) return [];
      const currentMax = Math.max(
        0,
        ...state.estimateLines
          .filter((line) => line.estimateId === estimateId)
          .map((line) => line.sortOrder),
      );
      const orders = nextLineSortOrders(currentMax, items.length);
      const added: EstimateLine[] = [];
      for (const [index, item] of items.entries()) {
        const line = await addEstimateLineFromCatalog(estimateId, item.id, groupName, {
          package: fields?.package,
          sortOrder: orders[index],
        });
        if (line) added.push(line);
      }
      return added;
    },
    [addEstimateLineFromCatalog, state.catalog, state.estimateLines],
  );

  const addCustomEstimateLine = useCallback(
    async (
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
    ) => {
      const sortOrder =
        Math.max(
          0,
          ...state.estimateLines
            .filter((line) => line.estimateId === estimateId)
            .map((line) => line.sortOrder)
        ) + 1;
      const line = fillEstimateLine({
        id: crypto.randomUUID(),
        estimateId,
        catalogItemId: fields?.catalogItemId ?? null,
        title: fields?.title ?? "New item",
        description: fields?.description ?? "",
        quantity: fields?.quantity ?? 1,
        unit: fields?.unit ?? "LS",
        unitCost: fields?.unitCost ?? 0,
        sortOrder,
        groupName: groupName ?? "",
        package: fields?.package ?? "",
        optional: fields?.optional,
        selected: fields?.selected,
        taxable: fields?.taxable,
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, estimateLines: [...prev.estimateLines, line] }));
        return line;
      }
      const payload = {
        company_id: user.companyId,
        estimate_id: estimateId,
        title: line.title,
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost: line.unitCost,
        sort_order: sortOrder,
        group_name: line.groupName,
        optional: line.optional,
        selected: line.selected,
        taxable: line.taxable,
        package: line.package,
        quantity_formula: line.quantityFormula || "",
        measurement_key: serializeMeasurementKeys(line.measurementKeys),
        coverage_amount: line.coverageAmount ?? 1,
        coverage_unit: line.coverageUnit || "squares",
      };
      let { data, error } = await supabase.from("estimate_lines").insert(payload).select("*").single();
      if (error && isRestrictedEstimatePackage(error)) {
        toast.error(restrictedEstimatePackageMessage());
        return;
      }
      if (error && isMissingEstimatePackages(error)) {
        const { package: _pkg, ...withoutPackage } = payload;
        const retry = await supabase.from("estimate_lines").insert(withoutPackage).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEstimatePackagesMessage());
      }
      if (error && isMissingEstimateWriter(error)) {
        const retry = await supabase
          .from("estimate_lines")
          .insert({
            company_id: payload.company_id,
            estimate_id: payload.estimate_id,
            description: payload.description,
            quantity: payload.quantity,
            unit: payload.unit,
            unit_cost: payload.unit_cost,
            sort_order: payload.sort_order,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEstimateWriterMessage());
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not add the line.");
        return;
      }
      const saved = fillEstimateLine({ ...line, ...mapEstimateLine(data), id: data.id });
      setState((prev) => ({
        ...prev,
        estimateLines: [...prev.estimateLines, saved],
      }));
      return saved;
    },
    [state.estimateLines, user.companyId]
  );

  const updateEstimateLine = useCallback(async (id: string, patch: Partial<EstimateLine>) => {
    const current = state.estimateLines.find((line) => line.id === id);
    const nextLines = state.estimateLines.map((line) =>
      line.id === id ? fillEstimateLine({ ...line, ...patch }) : line,
    );
    const apply = () => setState((prev) => ({ ...prev, estimateLines: nextLines }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
      return;
    }
    const { error } = await supabase.from("estimate_lines").update(estimateLinePatch(patch)).eq("id", id);
    if (error) {
      if (isMissingEstimatePackages(error)) {
        apply();
        toast.message(missingEstimatePackagesMessage());
        if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
        return;
      }
      if (isMissingEstimateLinePhotos(error)) {
        apply();
        toast.message(missingEstimateLinePhotosMessage());
        if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
        return;
      }
      if (isMissingEstimateWriter(error)) {
        apply();
        toast.message(missingEstimateWriterMessage());
        if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
    if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
  }, [state.estimateLines, syncPipelineValueFromEstimate]);

  const removeEstimateLine = useCallback(async (id: string) => {
    const current = state.estimateLines.find((line) => line.id === id);
    const nextLines = state.estimateLines.filter((line) => line.id !== id);
    const apply = () => setState((prev) => ({ ...prev, estimateLines: nextLines }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
      return;
    }
    const { error } = await supabase.from("estimate_lines").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
    if (current) void syncPipelineValueFromEstimate(current.estimateId, { estimateLines: nextLines });
  }, [state.estimateLines, syncPipelineValueFromEstimate]);

  const reorderEstimateLine = useCallback(
    async (id: string, direction: "up" | "down") => {
      const current = state.estimateLines.find((line) => line.id === id);
      if (!current) return;
      const siblings = state.estimateLines
        .filter((line) => line.estimateId === current.estimateId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const index = siblings.findIndex((line) => line.id === id);
      const swap = direction === "up" ? siblings[index - 1] : siblings[index + 1];
      if (!swap) return;
      const firstOrder = current.sortOrder;
      const secondOrder = swap.sortOrder;
      await updateEstimateLine(current.id, { sortOrder: secondOrder });
      await updateEstimateLine(swap.id, { sortOrder: firstOrder });
    },
    [state.estimateLines, updateEstimateLine]
  );

  const convertEstimateToInvoice = useCallback(
    async (estimateId: string) => {
      const estimate = state.estimates.find((item) => item.id === estimateId);
      if (!estimate) throw new Error("Estimate not found.");
      const estimateJob =
        (estimate.jobId ? state.jobs.find((item) => item.id === estimate.jobId) : undefined) ??
        jobForLead(state.jobs, estimate.opportunityId);
      if (!estimateReadyToInvoice(withCoOwnerSigner(estimate, estimateJob, state.contacts))) {
        toast.error(CONVERT_TO_INVOICE_BLOCK);
        throw new Error(CONVERT_TO_INVOICE_BLOCK);
      }
      const billed = invoiceLinesFromEstimate(
        estimate,
        state.estimateLines,
        marketForEstimate(estimate, state.jobs, state.opportunities),
      );
      if (billed.length === 0) {
        toast.error("Add at least one included line before converting.");
        throw new Error("No included lines.");
      }
      const due = new Date();
      due.setDate(due.getDate() + 30);
      const dueAt = due.toISOString().slice(0, 10);
      const notes = estimate.notes.trim();
      const stamp = invoiceContractStamp(companySettings);
      const terms = stamp.terms;
      const clientRequestId = crypto.randomUUID();
      const supabase = maybeClient();
      if (!supabase) {
        const number = nextNumber(
          "INV",
          state.invoices.map((invoice) => invoice.number),
        );
        const invoice = {
          id: crypto.randomUUID(),
          number,
          name: estimate.name,
          clientId: estimate.clientId,
          jobId: estimate.jobId,
          estimateId: estimate.id,
          status: "draft" as const,
          issuedAt: new Date().toISOString().slice(0, 10),
          dueAt,
          notes,
          terms,
          shareToken: newShareToken(),
          qbStatus: "not_in_qb" as const,
          clientRequestId,
          contractTypeId: stamp.contractTypeId,
        };
        const mappedLines = billed.map((line) => ({
          id: crypto.randomUUID(),
          invoiceId: invoice.id,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unitCost: line.unitCost,
          sortOrder: line.sortOrder,
        }));
        setState((prev) => ({
          ...prev,
          invoices: [invoice, ...prev.invoices],
          invoiceLines: [...prev.invoiceLines, ...mappedLines],
        }));
        return invoice;
      }

      const { data, error } = await supabase.rpc("convert_estimate_to_invoice", {
        p_client_request_id: clientRequestId,
        p_estimate_id: estimate.id,
        p_lines: invoiceLinesPayloadForConvert(billed),
        p_name: estimate.name,
        p_notes: notes,
        p_due_at: dueAt,
        p_terms: terms,
      });
      const parsed = parseConvertEstimateToInvoiceResult(data);
      if (error || !parsed.ok || !parsed.invoice_id) {
        const message = error?.message || parsed.error || "Could not convert the estimate.";
        toast.error(message);
        throw error ?? new Error(message);
      }

      const { data: invoiceRow, error: invoiceError } = await supabase
        .from("invoices")
        .select("*")
        .eq("id", parsed.invoice_id)
        .maybeSingle();
      if (invoiceError || !invoiceRow) {
        toast.error(invoiceError?.message ?? "Could not load the new invoice.");
        throw invoiceError ?? new Error("Could not load the new invoice.");
      }
      const { data: lineRows, error: lineError } = await supabase
        .from("invoice_lines")
        .select("*")
        .eq("invoice_id", parsed.invoice_id);
      if (lineError) {
        toast.error(lineError.message);
        throw lineError;
      }

      const invoice = mapInvoice(invoiceRow);
      invoice.contractTypeId = stamp.contractTypeId;
      invoice.terms = terms;
      if (stamp.contractTypeId) void persistInvoiceContract(supabase, invoice.id, stamp);
      const mappedLines = (lineRows ?? []).map(mapInvoiceLine);
      setState((prev) => ({
        ...prev,
        invoices: [invoice, ...prev.invoices.filter((item) => item.id !== invoice.id)],
        invoiceLines: [
          ...prev.invoiceLines.filter((line) => line.invoiceId !== invoice.id),
          ...mappedLines,
        ],
      }));
      void recordCompanyAudit({
        entityType: "invoice",
        entityId: invoice.id,
        action: "created",
        after: invoice,
        label: invoice.number || invoice.name,
        detail: `Converted from estimate ${estimate.number}`,
        relatedJobId: invoice.jobId,
        relatedOpportunityId: estimate.opportunityId,
      });
      await load();
      return invoice;
    },
    [
      companySettings,
      load,
      recordCompanyAudit,
      state.contacts,
      state.estimateLines,
      state.estimates,
      state.invoices,
      state.jobs,
      state.opportunities,
    ],
  );

  const createInvoiceDraw = useCallback(
    async (input: {
      estimateId: string;
      kind: InvoiceDrawKind;
      amount: number;
      title?: string;
      description?: string;
      name?: string;
      dueAt?: string | null;
      percent?: number | null;
      clientRequestId?: string;
    }) => {
      const estimate = state.estimates.find((item) => item.id === input.estimateId);
      if (!estimate) throw new Error("Estimate not found.");
      if (!(input.amount > 0)) {
        toast.error("There is nothing left to bill on this estimate.");
        throw new Error("Amount must be greater than zero.");
      }
      const job = estimate.jobId ? state.jobs.find((item) => item.id === estimate.jobId) : undefined;
      const defaults = invoiceDrawDefaults(input.kind, {
        jobName: job?.name || estimate.name,
        percent: input.percent,
      });
      const dueAt = input.dueAt ?? dueDatePlusDays(defaults.dueInDays);
      const title = input.title?.trim() || defaults.title;
      const description = input.description?.trim() || "";
      const name = input.name?.trim() || defaults.name;
      const clientRequestId = input.clientRequestId || crypto.randomUUID();
      const supabase = maybeClient();

      if (!supabase) {
        const number = nextNumber(
          "INV",
          state.invoices.map((invoice) => invoice.number),
        );
        const drawIndex =
          Math.max(
            0,
            ...state.invoices
              .filter((invoice) => invoice.estimateId === estimate.id && invoice.drawKind)
              .map((invoice) => invoice.drawIndex ?? 0),
          ) + 1;
        const invoice: Invoice = {
          id: crypto.randomUUID(),
          number,
          name,
          clientId: estimate.clientId,
          jobId: estimate.jobId,
          estimateId: estimate.id,
          status: "draft",
          issuedAt: new Date().toISOString().slice(0, 10),
          dueAt,
          notes: "",
          ...invoiceContractStamp(companySettings, input.kind),
          shareToken: newShareToken(),
          qbStatus: "not_in_qb",
          drawKind: input.kind,
          drawIndex,
          clientRequestId,
        };
        const line: InvoiceLine = {
          id: crypto.randomUUID(),
          invoiceId: invoice.id,
          description: invoiceLineDescription({ title, description }),
          quantity: 1,
          unit: "LS",
          unitCost: input.amount,
          sortOrder: 1,
        };
        setState((prev) => ({
          ...prev,
          invoices: [invoice, ...prev.invoices],
          invoiceLines: [...prev.invoiceLines, line],
        }));
        return invoice;
      }

      const { data, error } = await supabase.rpc("create_invoice_draw", {
        p_client_request_id: clientRequestId,
        p_estimate_id: estimate.id,
        p_kind: input.kind,
        p_amount: input.amount,
        p_title: title,
        p_description: description,
        p_name: name,
        p_due_at: dueAt,
        p_percent: input.percent ?? null,
      });
      const parsed = parseCreateInvoiceDrawResult(data);
      if (error || !parsed.ok || !parsed.invoice_id) {
        const message = error?.message || parsed.error || "Could not create the invoice draw.";
        toast.error(message);
        throw error ?? new Error(message);
      }

      const { data: invoiceRow, error: invoiceError } = await supabase
        .from("invoices")
        .select("*")
        .eq("id", parsed.invoice_id)
        .maybeSingle();
      if (invoiceError || !invoiceRow) {
        toast.error(invoiceError?.message ?? "Could not load the new invoice.");
        throw invoiceError ?? new Error("Could not load the new invoice.");
      }
      const { data: lineRows, error: lineError } = await supabase
        .from("invoice_lines")
        .select("*")
        .eq("invoice_id", parsed.invoice_id);
      if (lineError) {
        toast.error(lineError.message);
        throw lineError;
      }

      const stamp = invoiceContractStamp(companySettings, input.kind);
      const invoice = mapInvoice(invoiceRow);
      invoice.contractTypeId = stamp.contractTypeId;
      invoice.terms = stamp.terms;
      if (stamp.contractTypeId) void persistInvoiceContract(supabase, invoice.id, stamp);
      const mappedLines = (lineRows ?? []).map(mapInvoiceLine);
      setState((prev) => ({
        ...prev,
        invoices: [invoice, ...prev.invoices.filter((item) => item.id !== invoice.id)],
        invoiceLines: [
          ...prev.invoiceLines.filter((line) => line.invoiceId !== invoice.id),
          ...mappedLines,
        ],
      }));
      void recordCompanyAudit({
        entityType: "invoice",
        entityId: invoice.id,
        action: "created",
        after: invoice,
        label: invoice.number || invoice.name,
        detail: `${input.kind} draw on estimate ${estimate.number}`,
        relatedJobId: invoice.jobId,
        relatedOpportunityId: estimate.opportunityId,
      });
      return invoice;
    },
    [
      companySettings,
      recordCompanyAudit,
      state.estimates,
      state.invoices,
      state.jobs,
    ],
  );

  const addInvoice = useCallback(
    async (input: {
      name: string;
      clientId: string | null;
      jobId: string | null;
      dueAt: string | null;
      notes?: string;
      terms?: string;
    }) => {
      const number = nextNumber("INV", state.invoices.map((invoice) => invoice.number));
      const stamp = invoiceContractStamp(companySettings);
      const invoice = {
        id: crypto.randomUUID(),
        number,
        name: input.name,
        clientId: input.clientId,
        jobId: input.jobId,
        estimateId: null,
        status: "draft" as const,
        issuedAt: new Date().toISOString().slice(0, 10),
        dueAt: input.dueAt,
        notes: input.notes ?? "",
        terms: resolveInvoiceTerms({
          explicit: input.terms,
          companyDefault: stamp.terms,
        }),
        contractTypeId: input.terms?.trim() ? null : stamp.contractTypeId,
        shareToken: newShareToken(),
        qbStatus: "not_in_qb" as const,
      };
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, invoices: [invoice, ...prev.invoices] }));
        void recordCompanyAudit({
          entityType: "invoice",
          entityId: invoice.id,
          action: "created",
          after: invoice,
          label: invoice.number || invoice.name,
          relatedJobId: invoice.jobId,
        });
        return invoice;
      }
      const payload = {
        company_id: user.companyId,
        number,
        name: invoice.name,
        client_id: invoice.clientId || null,
        job_id: invoice.jobId,
        notes: invoice.notes,
        terms: invoice.terms,
        contract_type_id: invoice.contractTypeId,
        due_at: invoice.dueAt,
        share_token: invoice.shareToken,
        qb_status: invoice.qbStatus,
      };
      const { data, error } = await insertInvoiceRow(supabase, payload);
      if (error || !data) {
        toast.error(error?.message ?? "Could not create the invoice.");
        throw error ?? new Error("Could not create the invoice.");
      }
      const mapped = { ...invoice, ...mapInvoice(data), id: data.id, number: data.number || number };
      if (!Object.prototype.hasOwnProperty.call(data, "terms")) mapped.terms = invoice.terms;
      setState((prev) => ({ ...prev, invoices: [mapped, ...prev.invoices] }));
      void recordCompanyAudit({
        entityType: "invoice",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.number || mapped.name,
        relatedJobId: mapped.jobId,
      });
      return mapped;
    },
    [companySettings, recordCompanyAudit, state.invoices, user.companyId]
  );

  const updateInvoice = useCallback(async (id: string, patch: Partial<Invoice>, options?: { skipAudit?: boolean }) => {
    const current = state.invoices.find((invoice) => invoice.id === id);
    const switchingContract =
      Boolean(current) &&
      patch.contractTypeId !== undefined &&
      patch.contractTypeId !== current?.contractTypeId &&
      invoiceFollowsCompanyTerms(current ?? { status: "sent" });
    if (switchingContract && current) {
      const body = companyInvoiceTermsFor(companySettings, patch.contractTypeId);
      patch = { ...patch, terms: body ? mergePaymentTerms(body, current.terms) : current.terms };
    } else {
      const allowed = applyPaymentOnlyTerms(
        patch,
        current
          ? liveInvoiceTerms({
              invoice: current,
              companyDefault: companyInvoiceTermsFor(companySettings, current.contractTypeId),
            })
          : undefined,
      );
      if (!allowed) return;
      patch = allowed;
    }
    const apply = () =>
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((invoice) => (invoice.id === id ? { ...invoice, ...patch } : invoice)),
      }));
    const finish = async () => {
      if (!options?.skipAudit && current) {
        const action = patch.status !== undefined && patch.status !== current.status ? "status_changed" : "updated";
        await recordCompanyAudit({
          entityType: "invoice",
          entityId: id,
          action,
          before: current,
          after: { ...current, ...patch },
          label: current.number || "Invoice",
          detail: action === "status_changed" ? `${current.status} → ${patch.status}` : undefined,
          relatedJobId: current.jobId,
        });
      }
    };
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      await finish();
      return;
    }
    let { error } = await supabase.from("invoices").update(invoicePatch(patch)).eq("id", id);
    if (error && isMissingInvoiceContractType(error) && patch.contractTypeId !== undefined) {
      const { contract_type_id: _contractTypeId, ...rest } = invoicePatch(patch);
      const retry = await supabase.from("invoices").update(rest).eq("id", id);
      error = retry.error;
      if (!error) {
        apply();
        toast.message(missingInvoiceContractTypesMessage());
        await finish();
        return;
      }
    }
    if (error) {
      if (isMissingInvoiceTermsColumn(error) && patch.terms !== undefined) {
        apply();
        toast.message(missingDocumentTermsMessage());
        await finish();
        return;
      }
      if (isMissingPaperArchive(error) && patch.archivedAt !== undefined) {
        apply();
        toast.message(missingPaperArchiveMessage());
        await finish();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
    await finish();
  }, [companySettings, recordCompanyAudit, state.invoices]);

  const sendInvoice = useCallback(async (id: string, options?: { contractTypeId?: string | null }) => {
    const current = state.invoices.find((invoice) => invoice.id === id);
    if (!current) return;
    const shareToken = current.shareToken || newShareToken();
    const contractTypeId = options?.contractTypeId?.trim() || current.contractTypeId || null;
    const terms = liveInvoiceTerms({
      invoice: current,
      companyDefault: companyInvoiceTermsFor(companySettings, contractTypeId),
    });
    const apply = () =>
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((invoice) =>
          invoice.id === id ? { ...invoice, status: "sent" as const, shareToken, terms, contractTypeId } : invoice
        ),
      }));
    const finish = () => {
      void recordCompanyAudit({
        entityType: "invoice",
        entityId: id,
        action: "status_changed",
        before: current,
        after: { ...current, status: "sent", shareToken, terms, contractTypeId },
        label: current.number || current.name,
        detail: `${current.status} → sent`,
        relatedJobId: current.jobId,
      });
      if (current.jobId) {
        enqueueAutomationEventRef.current({
          kind: "invoice_sent",
          invoiceId: id,
          jobId: current.jobId,
        });
      }
    };
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      finish();
      return;
    }
    let { error } = await supabase
      .from("invoices")
      .update({ status: "sent", share_token: shareToken, terms, contract_type_id: contractTypeId })
      .eq("id", id);
    if (error && isMissingInvoiceContractType(error)) {
      const retry = await supabase
        .from("invoices")
        .update({ status: "sent", share_token: shareToken, terms })
        .eq("id", id);
      error = retry.error;
      if (!error) toast.message(missingInvoiceContractTypesMessage());
    }
    if (error && isMissingShareToken(error)) {
      const retry = await supabase.from("invoices").update({ status: "sent", terms }).eq("id", id);
      error = retry.error;
    }
    if (error && isMissingInvoiceTermsColumn(error)) {
      const retry = await supabase
        .from("invoices")
        .update({ status: "sent", share_token: shareToken })
        .eq("id", id);
      error = retry.error;
      if (!error) toast.message(missingDocumentTermsMessage());
    }
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
    finish();
  }, [companySettings, recordCompanyAudit, state.invoices]);

  const ensureInvoiceShareToken = useCallback(async (id: string) => {
    const current = state.invoices.find((invoice) => invoice.id === id);
    if (!current) throw new Error("Invoice not found.");
    if (current.shareToken) return current.shareToken;
    const shareToken = newShareToken();
    const apply = () =>
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((invoice) =>
          invoice.id === id ? { ...invoice, shareToken } : invoice
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return shareToken;
    }
    const { error } = await supabase.from("invoices").update(invoicePatch({ shareToken })).eq("id", id);
    if (error) {
      if (isMissingShareToken(error)) {
        apply();
        return shareToken;
      }
      toast.error(error.message);
      throw error;
    }
    apply();
    return shareToken;
  }, [state.invoices]);

  const createPortalInvite = useCallback(
    async (input: { contactId: string; jobId?: string | null }) => {
      const contactId = input.contactId.trim();
      if (!contactId) {
        toast.error("Choose a primary homeowner before sending a portal link.");
        return null;
      }
      const contact = state.contacts.find((item) => item.id === contactId);
      if (!contact) {
        toast.error("That homeowner isn’t on this job anymore.");
        return null;
      }

      const jobId = input.jobId?.trim() || null;
      if (jobId) {
        const openEstimates = state.estimates.filter(
          (estimate) =>
            !estimate.archivedAt &&
            estimate.jobId === jobId &&
            ["sent", "viewed", "accepted"].includes(estimate.status),
        );
        const openInvoices = state.invoices.filter(
          (invoice) =>
            !invoice.archivedAt &&
            invoice.jobId === jobId &&
            ["sent", "partial", "paid", "overdue"].includes(invoice.status),
        );
        await Promise.all([
          ...openEstimates.map((estimate) =>
            estimate.shareToken
              ? Promise.resolve(estimate.shareToken)
              : ensureEstimateShareToken(estimate.id).then((tokens) => tokens.shareToken),
          ),
          ...openInvoices.map((invoice) =>
            invoice.shareToken ? Promise.resolve(invoice.shareToken) : ensureInvoiceShareToken(invoice.id),
          ),
        ]);
      }

      const token = newPortalToken();
      const expiresAt = portalInviteExpiry();
      const url = portalUrl(token, typeof window !== "undefined" ? window.location.origin : "");
      const supabase = maybeClient();
      if (!supabase) {
        toast.message("Portal link ready locally. Connect Supabase to save invites for clients.");
        return { url, token };
      }
      const { error } = await supabase.from("portal_invites").insert({
        company_id: user.companyId,
        contact_id: contactId,
        job_id: jobId,
        token,
        expires_at: expiresAt,
        created_by: user.staffId || null,
      });
      if (error) {
        if (isMissingClientPortal(error)) {
          toast.message(missingClientPortalMessage());
          return { url, token };
        }
        toast.error(error.message);
        return null;
      }
      toast.success(`Portal link ready for ${contact.name}`);
      return { url, token };
    },
    [
      ensureEstimateShareToken,
      ensureInvoiceShareToken,
      state.contacts,
      state.estimates,
      state.invoices,
      user.companyId,
      user.staffId,
    ],
  );

  const createRealtorPortalInvite = useCallback(
    async (input: { contactId: string }) => {
      const contactId = input.contactId.trim();
      if (!contactId) {
        toast.error("Choose a referral partner before sending a realtor portal link.");
        return null;
      }
      const contact = state.contacts.find((item) => item.id === contactId);
      if (!contact) {
        toast.error("That contact isn’t in this book anymore.");
        return null;
      }
      if (!contact.isReferralPartner) {
        toast.error("Realtor portal invites are for referral partners only.");
        return null;
      }

      const token = newRealtorPortalToken();
      const expiresAt = realtorPortalInviteExpiry();
      const url = realtorPortalUrl(token, typeof window !== "undefined" ? window.location.origin : "");
      const supabase = maybeClient();
      if (!supabase) {
        toast.message("Realtor portal link ready locally. Connect Supabase to save invites.");
        return { url, token };
      }
      const { error } = await supabase.from("realtor_portal_invites").insert({
        company_id: user.companyId,
        contact_id: contactId,
        token,
        expires_at: expiresAt,
        created_by: user.staffId || null,
      });
      if (error) {
        if (isMissingRealtorPortal(error)) {
          toast.message(missingRealtorPortalMessage());
          return { url, token };
        }
        toast.error(error.message);
        return null;
      }
      toast.success(`Realtor portal link ready for ${contact.name}`);
      return { url, token };
    },
    [state.contacts, user.companyId, user.staffId],
  );

  const voidInvoice = useCallback(async (id: string) => {
    const current = state.invoices.find((invoice) => invoice.id === id);
    const supabase = requireClient();
    if (!supabase) throw new Error("Connect a Supabase project to save.");
    const { error } = await supabase.from("invoices").update({ status: "void" }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((invoice) =>
        invoice.id === id ? { ...invoice, status: "void" } : invoice
      ),
    }));
    if (current) {
      void recordCompanyAudit({
        entityType: "invoice",
        entityId: id,
        action: "status_changed",
        before: current,
        after: { ...current, status: "void" },
        label: current.number || current.name,
        detail: `${current.status} → void`,
        relatedJobId: current.jobId,
      });
    }
  }, [recordCompanyAudit, state.invoices]);

  const recordPayment = useCallback(
    async (input: {
      invoiceId?: string | null;
      jobId?: string | null;
      amount: number;
      method: string;
      paidAt: string;
      reference: string;
      receiptUrl?: string;
      file?: File;
    }) => {
      const invoice = input.invoiceId
        ? state.invoices.find((item) => item.id === input.invoiceId)
        : undefined;
      const jobId = input.jobId ?? invoice?.jobId ?? null;
      const job = jobId ? state.jobs.find((item) => item.id === jobId) : undefined;
      const opportunityId = job?.opportunityId ?? null;
      if (!input.invoiceId && !jobId) {
        toast.error("Tie the payment to a job or an invoice.");
        return false;
      }
      let receiptUrl = input.receiptUrl?.trim() ?? "";
      let receiptStoragePath: string | null = null;
      const supabase = maybeClient();
      if (input.file) {
        if (supabase && user.companyId && user.companyId !== "local") {
          const ext = input.file.name.split(".").pop()?.toLowerCase() || "jpg";
          const relativePath = `payments/${crypto.randomUUID()}.${ext}`;
          try {
            const uploaded = await uploadViaApi("receipts", input.file, relativePath);
            receiptStoragePath = uploaded.path;
            receiptUrl = uploaded.publicUrl;
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not upload the receipt.");
            return false;
          }
        } else {
          receiptUrl = await fileToDataUrl(input.file);
        }
      }
      if (!receiptUrl) {
        toast.error("Photograph the check, remit, or deposit slip. Every payment keeps the image.");
        return false;
      }
      const payment = fillPayment({
        id: crypto.randomUUID(),
        invoiceId: invoice?.id ?? null,
        jobId,
        amount: input.amount,
        method: input.method,
        paidAt: input.paidAt,
        reference: input.reference,
        receiptUrl,
        receiptStoragePath,
        qbStatus: "not_in_qb",
        createdBy: user.name,
      });
      if (!supabase) {
        setState((prev) => {
          let invoices = prev.invoices;
          if (invoice) {
            const nextPayments = [payment, ...prev.payments];
            const nextStatus = derivedInvoiceStatus(
              {
                ...invoice,
                status:
                  invoice.status === "void"
                    ? "void"
                    : invoice.status === "draft"
                      ? "sent"
                      : invoice.status,
              },
              prev.invoiceLines,
              nextPayments,
            );
            invoices = prev.invoices.map((item) =>
              item.id === invoice.id ? { ...item, status: nextStatus } : item,
            );
          }
          return { ...prev, payments: [payment, ...prev.payments], invoices };
        });
        toast.success("Payment recorded with the receipt.");
        void recordCompanyAudit({
          entityType: "payment",
          entityId: payment.id,
          action: "created",
          after: payment,
          label: payment.reference || `$${payment.amount}`,
          detail: `Payment of ${payment.amount} recorded`,
          relatedJobId: payment.jobId,
        });
        return true;
      }
      const actor = actorUuid(user);
      const payload = {
        id: payment.id,
        company_id: user.companyId,
        invoice_id: payment.invoiceId,
        job_id: payment.jobId,
        opportunity_id: opportunityId,
        amount: payment.amount,
        method: payment.method,
        paid_at: payment.paidAt,
        reference: payment.reference,
        receipt_url: payment.receiptUrl,
        receipt_storage_path: payment.receiptStoragePath || "",
        qb_status: payment.qbStatus,
        ...(actor ? { created_by: actor } : {}),
      };
      let { data, error } = await supabase.from("payments").insert(payload).select("*").single();
      const uuidRetry = withCreatedByRetry(payload, user, error);
      if (uuidRetry) {
        const retryUuid = await supabase.from("payments").insert(uuidRetry).select("*").single();
        data = retryUuid.data;
        error = retryUuid.error;
      }
      if (error && /opportunity_id/i.test(error.message ?? "")) {
        const { opportunity_id: _opportunityId, ...withoutOpportunity } = payload;
        const retryOpportunity = await supabase
          .from("payments")
          .insert(withoutOpportunity)
          .select("*")
          .single();
        data = retryOpportunity.data;
        error = retryOpportunity.error;
      }
      if (error && isMissingFinancials(error)) {
        if (!payment.invoiceId) {
          toast.error(missingFinancialsMessage());
          setState((prev) => ({ ...prev, payments: [payment, ...prev.payments] }));
          return true;
        }
        const retry = await supabase
          .from("payments")
          .insert({
            company_id: user.companyId,
            invoice_id: payment.invoiceId,
            amount: payment.amount,
            method: payment.method,
            paid_at: payment.paidAt,
            reference: payment.reference,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingFinancialsMessage());
      }
      if (error || !data) {
        const message = error?.message ?? "Could not record the payment.";
        toast.error(
          /payments_has_job_or_invoice/i.test(message)
            ? "Tie the payment to a job or an invoice."
            : message,
        );
        return false;
      }
      const saved = { ...mapPayment(data), createdBy: user.name };
      const nextPayments = [saved, ...state.payments];
      let nextStatus = invoice?.status;
      if (invoice) {
        nextStatus = derivedInvoiceStatus(
          {
            ...invoice,
            status: invoice.status === "void" ? "void" : invoice.status === "draft" ? "sent" : invoice.status,
          },
          state.invoiceLines,
          nextPayments,
        );
        const { error: statusError } = await supabase
          .from("invoices")
          .update({ status: nextStatus })
          .eq("id", invoice.id);
        if (statusError) toast.error(statusError.message);
      }
      setState((prev) => ({
        ...prev,
        payments: [saved, ...prev.payments],
        invoices: invoice
          ? prev.invoices.map((item) =>
              item.id === invoice.id ? { ...item, status: nextStatus ?? item.status } : item,
            )
          : prev.invoices,
      }));
      if (jobId) {
        void addActivity({
          entityType: "job",
          entityId: jobId,
          type: "note",
          body: `Payment of ${input.amount.toLocaleString("en-US", { style: "currency", currency: "USD" })} recorded${invoice ? ` on ${invoice.number}` : ""}.`,
        });
      }
      toast.success("Payment recorded with the receipt.");
      void recordCompanyAudit({
        entityType: "payment",
        entityId: saved.id,
        action: "created",
        after: saved,
        label: saved.reference || `$${saved.amount}`,
        detail: `Payment of ${saved.amount} recorded`,
        relatedJobId: saved.jobId,
      });
      enqueueAutomationEventRef.current({
        kind: "invoice_paid",
        invoiceId: saved.invoiceId ?? undefined,
        jobId: saved.jobId ?? undefined,
      });
      return true;
    },
    [addActivity, recordCompanyAudit, state.invoiceLines, state.invoices, state.jobs, state.payments, user.companyId, user.id, user.name, user.staffId]
  );

  const addExpense = useCallback(
    async (input: {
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
    }) => {
      if (!input.amount || input.amount <= 0) {
        toast.error("Enter an amount.");
        return null;
      }
      if (!input.vendor.trim()) {
        toast.error("Enter the vendor.");
        return null;
      }
      if (!input.jobId) {
        toast.error("Pick the job. This expense is recorded on that job.");
        return null;
      }
      let receiptUrl = input.receiptUrl?.trim() ?? "";
      let receiptStoragePath: string | null = null;
      const supabase = maybeClient();
      if (input.file) {
        if (supabase && user.companyId && user.companyId !== "local") {
          const ext = input.file.name.split(".").pop()?.toLowerCase() || "jpg";
          const relativePath = `expenses/${crypto.randomUUID()}.${ext}`;
          try {
            const uploaded = await uploadViaApi("receipts", input.file, relativePath);
            receiptStoragePath = uploaded.path;
            receiptUrl = uploaded.publicUrl;
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not upload the receipt.");
            return null;
          }
        } else {
          receiptUrl = await fileToDataUrl(input.file);
        }
      }
      if (!receiptUrl) {
        toast.error("Photograph the receipt. Every expense keeps the image.");
        return null;
      }
      const offlineNumber = nextExpenseNumber(state.expenses.map((item) => item.number));
      const expense: Expense = {
        id: crypto.randomUUID(),
        number: offlineNumber,
        invoiceNumber: input.invoiceNumber?.trim() ?? "",
        jobId: input.jobId,
        vendor: input.vendor.trim(),
        account: input.account,
        amount: input.amount,
        incurredAt: input.incurredAt,
        method: input.method,
        memo: input.memo.trim(),
        receiptUrl,
        receiptStoragePath,
        qbStatus: "not_in_qb",
        extractedByAi: Boolean(input.extractedByAi),
        createdAt: new Date().toISOString(),
        createdBy: user.name,
      };
      if (!supabase) {
        setState((prev) => ({ ...prev, expenses: [expense, ...prev.expenses] }));
        if (expense.jobId) {
          void addActivity({
            entityType: "job",
            entityId: expense.jobId,
            type: "note",
            body: `${expense.number}${expense.invoiceNumber ? ` · invoice ${expense.invoiceNumber}` : ""} · ${expense.vendor} · ${expense.amount.toLocaleString("en-US", { style: "currency", currency: "USD" })}.`,
          });
        }
        toast.success(`${expense.number} saved with the receipt.`);
        return expense;
      }
      // Omit number — Postgres trigger assign_expense_number fills EXP-{seq}.
      const expensePayload = {
        id: expense.id,
        company_id: user.companyId,
        invoice_number: expense.invoiceNumber,
        job_id: expense.jobId,
        vendor: expense.vendor,
        account: expense.account,
        amount: expense.amount,
        incurred_at: expense.incurredAt,
        method: expense.method,
        memo: expense.memo,
        receipt_url: expense.receiptUrl,
        receipt_storage_path: expense.receiptStoragePath,
        qb_status: expense.qbStatus,
        extracted_by_ai: expense.extractedByAi,
        created_by: expense.createdBy,
      };
      let { data: savedRow, error: saveError } = await supabase
        .from("expenses")
        .insert(expensePayload)
        .select("*")
        .single();
      const uuidRetry = withCreatedByRetry(expensePayload, user, saveError);
      if (uuidRetry) {
        const retry = await supabase.from("expenses").insert(uuidRetry).select("*").single();
        savedRow = retry.data;
        saveError = retry.error;
      }
      if (saveError || !savedRow) {
        if (saveError && isMissingFinancials(saveError)) {
          toast.message(missingFinancialsMessage());
          setState((prev) => ({ ...prev, expenses: [expense, ...prev.expenses] }));
          return expense;
        }
        toast.error(saveError?.message ?? "Could not save the expense.");
        return null;
      }
      const saved = { ...mapExpense(savedRow), createdBy: user.name };
      setState((prev) => ({ ...prev, expenses: [saved, ...prev.expenses] }));
      if (saved.jobId) {
        void addActivity({
          entityType: "job",
          entityId: saved.jobId,
          type: "note",
          body: `${saved.number}${saved.invoiceNumber ? ` · invoice ${saved.invoiceNumber}` : ""} · ${saved.vendor} · ${saved.amount.toLocaleString("en-US", { style: "currency", currency: "USD" })}.`,
        });
      }
      toast.success(`${saved.number} saved with the receipt.`);
      void recordCompanyAudit({
        entityType: "expense",
        entityId: saved.id,
        action: "created",
        after: saved,
        label: saved.number || saved.vendor,
        detail: `${saved.number} · ${saved.vendor}`,
        relatedJobId: saved.jobId,
      });
      return saved;
    },
    [addActivity, recordCompanyAudit, state.expenses, user.companyId, user.id, user.name, user.staffId],
  );

  const addForecastedExpense = useCallback(
    async (input: {
      jobId: string;
      vendor: string;
      account: string;
      amount: number;
      expectedAt: string;
      memo: string;
    }) => {
      if (!input.jobId) {
        toast.error("Pick the job. A forecasted expense stays on that job’s financials.");
        return null;
      }
      if (!input.amount || input.amount <= 0) {
        toast.error("Enter an amount.");
        return null;
      }
      const forecast: ForecastedExpense = {
        id: crypto.randomUUID(),
        number: nextNumber("FEST", (state.forecastedExpenses ?? []).map((item) => item.number)),
        jobId: input.jobId,
        vendor: input.vendor.trim(),
        account: input.account,
        amount: input.amount,
        expectedAt: input.expectedAt,
        memo: input.memo.trim(),
        createdAt: new Date().toISOString(),
        createdBy: user.name,
      };
      const money = forecast.amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
      const note = [
        `Forecasted estimate ${forecast.number}`,
        forecast.vendor,
        money,
      ]
        .filter(Boolean)
        .join(" · ") + ".";
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          forecastedExpenses: [forecast, ...(prev.forecastedExpenses ?? [])],
        }));
        void addActivity({
          entityType: "job",
          entityId: forecast.jobId ?? input.jobId,
          type: "note",
          body: note,
        });
        toast.success(`${forecast.number} saved as a forecasted estimate.`);
        return forecast;
      }
      const payload = {
        id: forecast.id,
        company_id: user.companyId,
        number: forecast.number,
        job_id: forecast.jobId,
        vendor: forecast.vendor,
        account: forecast.account,
        amount: forecast.amount,
        expected_at: forecast.expectedAt,
        memo: forecast.memo,
        created_by: forecast.createdBy,
      };
      let { data: savedRow, error: saveError } = await supabase
        .from("forecasted_expenses")
        .insert(payload)
        .select("*")
        .single();
      const uuidRetry = withCreatedByRetry(payload, user, saveError);
      if (uuidRetry) {
        const retry = await supabase.from("forecasted_expenses").insert(uuidRetry).select("*").single();
        savedRow = retry.data;
        saveError = retry.error;
      }
      if (saveError || !savedRow) {
        if (saveError && isMissingForecastedExpenses(saveError)) {
          toast.message(missingForecastedExpensesMessage());
          setState((prev) => ({
            ...prev,
            forecastedExpenses: [forecast, ...(prev.forecastedExpenses ?? [])],
          }));
          void addActivity({
            entityType: "job",
            entityId: input.jobId,
            type: "note",
            body: note,
          });
          return forecast;
        }
        toast.error(saveError?.message ?? "Could not save the forecasted expense.");
        return null;
      }
      const saved = { ...mapForecastedExpense(savedRow), createdBy: user.name };
      setState((prev) => ({
        ...prev,
        forecastedExpenses: [saved, ...(prev.forecastedExpenses ?? [])],
      }));
      if (saved.jobId) {
        void addActivity({
          entityType: "job",
          entityId: saved.jobId,
          type: "note",
          body: note,
        });
      }
      toast.success(`${saved.number} saved as a forecasted estimate.`);
      void recordCompanyAudit({
        entityType: "forecasted_expense",
        entityId: saved.id,
        action: "created",
        after: saved,
        label: saved.number || saved.vendor,
        detail: `${saved.number} · ${saved.vendor}`,
        relatedJobId: saved.jobId,
      });
      return saved;
    },
    [addActivity, recordCompanyAudit, state.forecastedExpenses, user.companyId, user.id, user.name, user.staffId],
  );

  const removeForecastedExpense = useCallback(
    async (id: string) => {
      const current = (state.forecastedExpenses ?? []).find((item) => item.id === id);
      if (!current) return false;
      setState((prev) => ({
        ...prev,
        forecastedExpenses: (prev.forecastedExpenses ?? []).filter((item) => item.id !== id),
      }));
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase.from("forecasted_expenses").delete().eq("id", id);
        if (error && !isMissingForecastedExpenses(error)) {
          setState((prev) => ({
            ...prev,
            forecastedExpenses: [current, ...(prev.forecastedExpenses ?? [])],
          }));
          toast.error(error.message);
          return false;
        }
      }
      if (current.jobId) {
        await addActivity({
          entityType: "job",
          entityId: current.jobId,
          type: "note",
          body: `Removed forecasted estimate ${current.number} · ${current.vendor}.`,
        });
      }
      toast.success(`${current.number} removed.`);
      void recordCompanyAudit({
        entityType: "forecasted_expense",
        entityId: current.id,
        action: "deleted",
        before: current,
        label: current.number || current.vendor,
        detail: `Removed ${current.number}`,
        relatedJobId: current.jobId,
      });
      return true;
    },
    [addActivity, recordCompanyAudit, state.forecastedExpenses],
  );

  const writeChartAccount = useCallback(
    async (account: CompanyChartAccount, previous: CompanyChartAccount | null) => {
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") {
        return { account, missing: false };
      }
      const stamp = new Date().toISOString();
      const patch = {
        account_number: account.accountNumber,
        name: account.name,
        active: account.active,
        updated_at: stamp,
      };
      if (previous) {
        const updated = await supabase
          .from("qb_chart_accounts")
          .update(patch)
          .eq("company_id", user.companyId)
          .eq("account_number", previous.accountNumber)
          .select("*")
          .maybeSingle();
        if (updated.error) {
          if (isMissingExpenseCategories(updated.error)) return { account, missing: true };
          toast.error(updated.error.message);
          return null;
        }
        if (updated.data) return { account: mapCompanyChartAccount(updated.data), missing: false };
      }
      const inserted = await supabase
        .from("qb_chart_accounts")
        .insert({ ...patch, company_id: user.companyId })
        .select("*")
        .single();
      if (inserted.error || !inserted.data) {
        if (inserted.error && isMissingExpenseCategories(inserted.error)) return { account, missing: true };
        toast.error(inserted.error?.message || "Could not save that account.");
        return null;
      }
      return { account: mapCompanyChartAccount(inserted.data), missing: false };
    },
    [user.companyId],
  );

  const saveChartAccount = useCallback(
    async (draft: ChartDraft) => {
      const categories = expenseCategoriesOrDefaults(state.expenseCategories);
      const charts = chartAccountsOrDefaults(state.chartAccounts, categories);
      const next = applyChartAccountEdit(charts, categories, draft);
      if (!next.ok) {
        toast.error(next.error);
        return null;
      }
      const written = await writeChartAccount(next.account, next.previous);
      if (!written) return null;
      const account = written.account;
      if (written.missing) toast.message(missingExpenseCategoriesMessage());
      setState((prev) => ({
        ...prev,
        chartAccounts: installChartAccount(prev.chartAccounts ?? [], account, next.previous?.id),
        expenseCategories: next.previous
          ? storedCategoryRows(
              retargetChartAccount(expenseCategoriesOrDefaults(prev.expenseCategories), next.previous, account),
            )
          : prev.expenseCategories,
      }));
      if (next.previous && !written.missing && user.companyId && user.companyId !== "local") {
        const supabase = maybeClient();
        if (supabase) {
          const { error } = await supabase
            .from("expense_categories")
            .update({
              qb_account_number: account.accountNumber,
              qb_account_name: account.name,
              chart_account_id: account.id,
              updated_at: new Date().toISOString(),
            })
            .eq("company_id", user.companyId)
            .eq("qb_account_number", next.previous.accountNumber);
          if (error && !isMissingExpenseCategories(error)) toast.error(error.message);
        }
      }
      toast.success(`${account.accountNumber} · ${account.name} is on the chart.`);
      return account;
    },
    [state.chartAccounts, state.expenseCategories, user.companyId, writeChartAccount],
  );

  const saveExpenseCategory = useCallback(
    async (draft: CategoryDraft) => {
      const categories = expenseCategoriesOrDefaults(state.expenseCategories);
      const charts = chartAccountsOrDefaults(state.chartAccounts, categories);
      const edited = applyCategoryEdit(categories, charts, draft);
      if (!edited.ok) {
        toast.error(edited.error);
        return null;
      }
      let category = edited.category;
      let chartsNext = charts;
      const chart = charts.find((item) => item.id === category.chartAccountId) ?? null;
      const supabase = maybeClient();
      const online = Boolean(supabase && user.companyId && user.companyId !== "local");
      if (online && chart && !isPersistedId(chart.id)) {
        const written = await writeChartAccount(chart, chart);
        if (!written) return null;
        if (written.missing) toast.message(missingExpenseCategoriesMessage());
        chartsNext = installChartAccount(charts, written.account, chart.id);
        category = { ...category, chartAccountId: isPersistedId(written.account.id) ? written.account.id : category.chartAccountId };
        if (written.account.id !== chart.id) {
          category = {
            ...category,
            chartAccountId: written.account.id,
            qbAccountNumber: written.account.accountNumber,
            qbAccountName: written.account.name,
          };
        }
      }
      if (online && supabase && user.companyId) {
        const chartId = isPersistedId(category.chartAccountId ?? "") ? category.chartAccountId : null;
        const { data, error } = await supabase
          .from("expense_categories")
          .upsert(
            {
              company_id: user.companyId,
              key: category.key,
              label: category.label,
              chart_account_id: chartId,
              qb_account_number: category.qbAccountNumber,
              qb_account_name: category.qbAccountName,
              section: category.section,
              requires_job: category.requiresJob,
              sort_order: category.sortOrder,
              active: category.active,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "company_id,key" },
          )
          .select("*")
          .single();
        if (error || !data) {
          if (error && isMissingExpenseCategories(error)) toast.message(missingExpenseCategoriesMessage());
          else {
            toast.error(error?.message || "Could not save that category.");
            return null;
          }
        } else {
          category = mapExpenseCategory(data);
        }
      }
      const persistedChart =
        chart && chart.id !== category.chartAccountId
          ? chartsNext.find((item) => item.id === category.chartAccountId) ?? null
          : null;
      setState((prev) => ({
        ...prev,
        chartAccounts: persistedChart
          ? installChartAccount(prev.chartAccounts ?? [], persistedChart, chart?.id)
          : prev.chartAccounts,
        expenseCategories: installCategory(
          persistedChart && chart
            ? retargetChartAccount(prev.expenseCategories ?? [], chart, persistedChart)
            : prev.expenseCategories ?? [],
          category,
        ),
      }));
      const where = category.qbAccountNumber
        ? `${category.qbAccountNumber} · ${category.qbAccountName}`
        : category.qbAccountName;
      toast.success(
        draft.id ? `${category.label} posts to ${where}.` : `${category.label} is on the list. It posts to ${where}.`,
      );
      return category;
    },
    [state.chartAccounts, state.expenseCategories, user.companyId, writeChartAccount],
  );

  const removeExpenseCategory = useCallback(
    async (id: string) => {
      const categories = expenseCategoriesOrDefaults(state.expenseCategories);
      const removed = removeCategoryEdit(
        categories,
        id,
        expenseCategoryInUse(
          categories.find((item) => item.id === id)?.key ?? "",
          state.expenses,
          state.forecastedExpenses ?? [],
        ),
      );
      if (!removed.ok) {
        toast.error(removed.error);
        return false;
      }
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local" && isPersistedId(removed.category.id)) {
        const { error } = await supabase.from("expense_categories").delete().eq("id", removed.category.id);
        if (error && !isMissingExpenseCategories(error)) {
          toast.error(error.message);
          return false;
        }
        if (error && isMissingExpenseCategories(error)) toast.message(missingExpenseCategoriesMessage());
      }
      setState((prev) => ({
        ...prev,
        expenseCategories: (prev.expenseCategories ?? []).filter(
          (item) => item.id !== removed.category.id && item.key !== removed.category.key,
        ),
      }));
      toast.success(`${removed.category.label} removed.`);
      return true;
    },
    [state.expenseCategories, state.expenses, state.forecastedExpenses, user.companyId],
  );

  const removeChartAccount = useCallback(
    async (id: string) => {
      const categories = expenseCategoriesOrDefaults(state.expenseCategories);
      const charts = chartAccountsOrDefaults(state.chartAccounts, categories);
      const removed = removeChartAccountEdit(charts, categories, id);
      if (!removed.ok) {
        toast.error(removed.error);
        return false;
      }
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local" && isPersistedId(removed.account.id)) {
        const { error } = await supabase.from("qb_chart_accounts").delete().eq("id", removed.account.id);
        if (error && !isMissingExpenseCategories(error)) {
          toast.error(error.message);
          return false;
        }
        if (error && isMissingExpenseCategories(error)) toast.message(missingExpenseCategoriesMessage());
      }
      setState((prev) => ({
        ...prev,
        chartAccounts: (prev.chartAccounts ?? []).filter(
          (item) => item.id !== removed.account.id && item.accountNumber !== removed.account.accountNumber,
        ),
      }));
      toast.success(`${removed.account.accountNumber} · ${removed.account.name} removed from the chart.`);
      return true;
    },
    [state.chartAccounts, state.expenseCategories, user.companyId],
  );

  const saveJobInsurance = useCallback(
    async (claim: JobInsurance) => {
      if (!claim.jobId) {
        toast.error("This claim needs a job.");
        return null;
      }
      const previous = (state.jobInsurance ?? []).find((item) => item.jobId === claim.jobId || item.id === claim.id);
      const normalized: JobInsurance = {
        ...claim,
        id: claim.id || crypto.randomUUID(),
        carrier: claim.carrier.trim(),
        claimNumber: claim.claimNumber.trim(),
        adjusterName: claim.adjusterName.trim(),
        adjusterEmail: claim.adjusterEmail.trim(),
        adjusterPhone: storedPhone(claim.adjusterPhone),
        lineItems: parseLineItems(claim.lineItems ?? []),
        documents: parseDocuments(claim.documents ?? []),
        supplements: parseSupplements(claim.supplements ?? []),
        updatedAt: new Date().toISOString(),
      };
      // Auto-advance only when supplements or checks moved — never fight a status the office just typed.
      const workflowMoved =
        !previous ||
        JSON.stringify(previous.supplements) !== JSON.stringify(normalized.supplements) ||
        JSON.stringify(previous.checks) !== JSON.stringify(normalized.checks);
      const suggested = workflowMoved ? suggestClaimStatus(normalized) : null;
      const next: JobInsurance =
        suggested && suggested !== normalized.status ? { ...normalized, status: suggested } : normalized;
      const place = (record: JobInsurance) => (current: CrmState) => ({
        ...current,
        jobInsurance: [
          record,
          ...(current.jobInsurance ?? []).filter((item) => item.jobId !== record.jobId && item.id !== record.id),
        ],
      });
      setState(place(next));
      const note = insuranceActivityNote(previous, next);
      const supabase = maybeClient();
      if (!supabase) {
        if (note) {
          void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
        }
        if (previous?.status !== next.status) {
          enqueueAutomationEventRef.current({ kind: "claim_status_changed", jobId: next.jobId, at: next.updatedAt });
        }
        toast.success(
          suggested && suggested !== claim.status
            ? `Claim saved · moved to ${suggested.replaceAll("_", " ")}.`
            : "Claim saved.",
        );
        return next;
      }
      const payload = {
        ...jobInsurancePayload(next, user.companyId),
        line_items: next.lineItems as unknown as Json,
        documents: next.documents as unknown as Json,
        supplements: next.supplements as unknown as Json,
        checks: next.checks as unknown as Json,
      };
      let { data, error } = await supabase.from("job_insurance").upsert(payload, { onConflict: "job_id" }).select("*").single();
      if (error && error.code === "23505") {
        const retry = await supabase
          .from("job_insurance")
          .update(payload)
          .eq("job_id", next.jobId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        if (error && isMissingJobInsurance(error)) {
          toast.message(missingJobInsuranceMessage());
          if (note) {
            void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
          }
          return next;
        }
        setState((current) => {
          const without = (current.jobInsurance ?? []).filter((item) => item.jobId !== next.jobId && item.id !== next.id);
          return { ...current, jobInsurance: previous ? [previous, ...without] : without };
        });
        toast.error(error?.message ?? "Could not save the claim.");
        return null;
      }
      const saved = mapJobInsurance(data);
      setState(place(saved));
      if (note) {
        void addActivity({ entityType: "job", entityId: saved.jobId, type: "note", body: note });
      }
      if (previous?.status !== saved.status) {
        enqueueAutomationEventRef.current({ kind: "claim_status_changed", jobId: saved.jobId, at: saved.updatedAt });
      }
      const openSupplementMoved = saved.supplements.some((item) => {
        const prior = previous?.supplements.find((row) => row.id === item.id);
        return prior && prior.status !== item.status && (item.status === "submitted" || item.status === "approved" || item.status === "partial" || item.status === "denied");
      });
      if (openSupplementMoved) {
        enqueueAutomationEventRef.current({ kind: "claim_supplement_updated", jobId: saved.jobId, at: saved.updatedAt });
      }
      toast.success(saved.claimNumber ? `Claim ${saved.claimNumber} saved.` : "Claim saved.");
      return saved;
    },
    [addActivity, state.jobInsurance, user.companyId],
  );

  const saveJobPayAtClose = useCallback(
    async (record: JobPayAtClose) => {
      if (!record.jobId) {
        toast.error("This pay-at-close file needs a job.");
        return null;
      }
      const next: JobPayAtClose = {
        ...record,
        id: record.id || crypto.randomUUID(),
        titleCompany: record.titleCompany.trim(),
        escrowOfficer: record.escrowOfficer.trim(),
        escrowEmail: record.escrowEmail.trim(),
        escrowPhone: storedPhone(record.escrowPhone),
        escrowFileNumber: record.escrowFileNumber.trim(),
        listingAgent: record.listingAgent.trim(),
        signerNames: record.signerNames.trim(),
        updatedAt: new Date().toISOString(),
      };
      const previous = (state.jobPayAtClose ?? []).find((item) => item.jobId === next.jobId || item.id === next.id);
      const decisionChanged =
        ((next.status === "approved" || next.status === "declined") && next.status !== previous?.status) ||
        next.decidedAt !== (previous?.decidedAt ?? null);
      if (decisionChanged && !canDecidePayAtClose(effectiveStaff?.role)) {
        toast.error("Only a company admin can approve or decline a pay-at-close request.");
        return null;
      }
      if (decisionChanged && next.status === "approved") {
        const blockers = payAtCloseApprovalBlockers(next);
        if (blockers.length) {
          toast.error(blockers[0]);
          return null;
        }
      }
      const place = (item: JobPayAtClose) => (current: CrmState) => ({
        ...current,
        jobPayAtClose: [
          item,
          ...(current.jobPayAtClose ?? []).filter((row) => row.jobId !== item.jobId && row.id !== item.id),
        ],
      });
      setState(place(next));
      const note = payAtCloseActivityNote(previous, next);
      const supabase = maybeClient();
      if (!supabase) {
        if (note) {
          void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
        }
        toast.success("Pay at close saved.");
        return next;
      }
      const payload = {
        ...jobPayAtClosePayload(next, user.companyId),
        property: next.property as unknown as Json,
        liens: next.liens as unknown as Json,
        checklist: next.checklist as unknown as Json,
        report: next.report as unknown as Json,
        interview: next.interview as unknown as Json,
        application_uploads: next.application.uploads as unknown as Json,
      };
      let { data, error } = await supabase
        .from("job_pay_at_close")
        .upsert(payload, { onConflict: "job_id" })
        .select("*")
        .single();
      if (error && error.code === "23505") {
        const retry = await supabase
          .from("job_pay_at_close")
          .update(payload)
          .eq("job_id", next.jobId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        if (error && isMissingJobPayAtClose(error)) {
          toast.message(missingJobPayAtCloseMessage());
          if (note) {
            void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
          }
          return next;
        }
        setState((current) => {
          const without = (current.jobPayAtClose ?? []).filter((item) => item.jobId !== next.jobId && item.id !== next.id);
          return { ...current, jobPayAtClose: previous ? [previous, ...without] : without };
        });
        toast.error(
          error?.code === "42501"
            ? "Only a company admin can approve or decline a pay-at-close request."
            : (error?.message ?? "Could not save the pay-at-close file."),
        );
        return null;
      }
      const jobState = state.jobs.find((job) => job.id === next.jobId)?.state ?? "";
      const saved = mapJobPayAtClose(data, jobState);
      setState(place(saved));
      if (note) {
        void addActivity({ entityType: "job", entityId: saved.jobId, type: "note", body: note });
      }
      toast.success("Pay at close saved.");
      return saved;
    },
    [addActivity, effectiveStaff?.role, state.jobPayAtClose, state.jobs, user.companyId],
  );

  const saveJobLien = useCallback(
    async (record: JobLien) => {
      if (!record.jobId) {
        toast.error("This lien file needs a job.");
        return null;
      }
      const next = withLienDeadlines({
        ...record,
        id: record.id || crypto.randomUUID(),
        updatedAt: new Date().toISOString(),
      });
      const previous = (state.jobLiens ?? []).find((item) => item.jobId === next.jobId || item.id === next.id);
      const place = (item: JobLien) => (current: CrmState) => ({
        ...current,
        jobLiens: [
          item,
          ...(current.jobLiens ?? []).filter((row) => row.jobId !== item.jobId && row.id !== item.id),
        ],
      });
      setState(place(next));
      const note = lienActivityNote(previous, next);
      const supabase = maybeClient();
      if (!supabase) {
        if (note) void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
        toast.success("Lien file saved.");
        return next;
      }
      const payload = jobLienPayload(next, user.companyId);
      let { data, error } = await supabase
        .from("job_liens")
        .upsert(payload, { onConflict: "job_id" })
        .select("*")
        .single();
      if (error && error.code === "23505") {
        const retry = await supabase.from("job_liens").update(payload).eq("job_id", next.jobId).select("*").single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        if (error && isMissingJobLiens(error)) {
          toast.message(missingJobLiensMessage());
          if (note) void addActivity({ entityType: "job", entityId: next.jobId, type: "note", body: note });
          return next;
        }
        setState((current) => {
          const without = (current.jobLiens ?? []).filter((item) => item.jobId !== next.jobId && item.id !== next.id);
          return { ...current, jobLiens: previous ? [previous, ...without] : without };
        });
        toast.error(error?.message ?? "Could not save the lien file.");
        return null;
      }
      const saved = mapJobLien(data);
      setState(place(saved));
      if (note) void addActivity({ entityType: "job", entityId: saved.jobId, type: "note", body: note });
      toast.success("Lien file saved.");
      return saved;
    },
    [addActivity, state.jobLiens, user.companyId],
  );

  const saveLienWaiver = useCallback(
    async (waiver: LienWaiver, file?: File | null) => {
      if (!waiver.jobId) {
        toast.error("This waiver needs a job.");
        return null;
      }
      if (file && file.size > 25 * 1024 * 1024) {
        toast.error(`${file.name} is over 25 MB.`);
        return null;
      }
      const id = waiver.id || crypto.randomUUID();
      let storagePath = waiver.storagePath;
      let fileName = waiver.fileName;
      let contentType = waiver.contentType;
      if (file) {
        const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
        const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
        try {
          const uploaded = await uploadViaApi("job-files", file, `${waiver.jobId}/lien-waivers/${id}.${ext}`, file.name);
          storagePath = uploaded.path;
          fileName = file.name;
          contentType = uploaded.contentType || file.type || "application/octet-stream";
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not upload the waiver.");
          return null;
        }
      }
      const next: LienWaiver = {
        ...waiver,
        id,
        party: waiver.party.trim(),
        amount: Number.isFinite(waiver.amount) ? waiver.amount : 0,
        storagePath,
        fileName,
        contentType,
        createdAt: waiver.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const previous = (state.lienWaivers ?? []).find((item) => item.id === next.id);
      const place = (item: LienWaiver) => (current: CrmState) => ({
        ...current,
        lienWaivers: [item, ...(current.lienWaivers ?? []).filter((row) => row.id !== item.id)],
      });
      setState(place(next));
      const supabase = maybeClient();
      if (!supabase) {
        toast.success("Lien waiver saved.");
        return next;
      }
      const { data, error } = await supabase.from("lien_waivers").upsert(lienWaiverPayload(next, user.companyId)).select("*").single();
      if (error || !data) {
        if (error && isMissingJobLiens(error)) {
          toast.message(missingJobLiensMessage());
          return next;
        }
        if (storagePath && storagePath !== previous?.storagePath) {
          await deleteViaApi(storagePath, "job-files").catch(() => undefined);
        }
        setState((current) => {
          const without = (current.lienWaivers ?? []).filter((item) => item.id !== next.id);
          return { ...current, lienWaivers: previous ? [previous, ...without] : without };
        });
        toast.error(error?.message ?? "Could not save the lien waiver.");
        return null;
      }
      const saved = mapLienWaiver(data);
      setState(place(saved));
      if (!previous) {
        void addActivity({
          entityType: "job",
          entityId: saved.jobId,
          type: "note",
          body: `Lien waiver recorded: ${waiverTitle(saved)}${saved.party ? ` — ${saved.party}` : ""}.`,
        });
      }
      toast.success("Lien waiver saved.");
      return saved;
    },
    [addActivity, state.lienWaivers, user.companyId],
  );

  const deleteLienWaiver = useCallback(
    async (id: string) => {
      const previous = (state.lienWaivers ?? []).find((item) => item.id === id);
      if (!previous) return false;
      setState((current) => ({
        ...current,
        lienWaivers: (current.lienWaivers ?? []).filter((item) => item.id !== id),
      }));
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase.from("lien_waivers").delete().eq("id", id);
        if (error && !isMissingJobLiens(error)) {
          setState((current) => ({
            ...current,
            lienWaivers: [previous, ...(current.lienWaivers ?? []).filter((item) => item.id !== id)],
          }));
          toast.error(error.message ?? "Could not remove the lien waiver.");
          return false;
        }
        if (error && isMissingJobLiens(error)) toast.message(missingJobLiensMessage());
      }
      if (previous.storagePath) {
        try {
          await deleteViaApi(previous.storagePath, "job-files");
        } catch {
          toast.message("Waiver removed. The file is still in storage.");
          return true;
        }
      }
      toast.success("Lien waiver removed.");
      return true;
    },
    [state.lienWaivers],
  );

  const placeCloseout = useCallback(
    (record: CommissionCloseout) => (current: CrmState) => ({
      ...current,
      commissionCloseouts: [
        record,
        ...(current.commissionCloseouts ?? []).filter((item) => item.jobId !== record.jobId && item.id !== record.id),
      ],
    }),
    [],
  );

  const persistCloseout = useCallback(
    async (next: CommissionCloseout, previous: CommissionCloseout | null) => {
      setState(placeCloseout(next));
      const supabase = maybeClient();
      if (!supabase) return next;
      const payload = {
        ...commissionCloseoutPayload(next, user.companyId),
        qb_lines: next.qbLines as unknown as Json,
        splits: next.splits as unknown as Json,
        expense_adjustments: next.expenseAdjustments as unknown as Json,
        vent_photo_ids: next.ventPhotoIds as unknown as Json,
      };
      const saved = await supabase
        .from("commission_closeouts")
        .upsert(payload, { onConflict: "job_id" })
        .select("*")
        .single();
      if (saved.error || !saved.data) {
        if (saved.error && isMissingCommissionCloseouts(saved.error)) {
          toast.message(missingCommissionCloseoutsMessage());
          return next;
        }
        setState((current) => {
          const without = (current.commissionCloseouts ?? []).filter(
            (item) => item.jobId !== next.jobId && item.id !== next.id,
          );
          return { ...current, commissionCloseouts: previous ? [previous, ...without] : without };
        });
        toast.error(saved.error?.message ?? "Could not save the closeout.");
        return null;
      }
      const mapped = mapCommissionCloseout(saved.data);
      setState(placeCloseout(mapped));
      return mapped;
    },
    [placeCloseout, user.companyId],
  );

  const fileCloseoutNotice = useCallback(
    async (input: { job: Job; title: string; notes: string; audience: StaffMember[]; sms: string; activity: string }) => {
      const people = normalizeTaskAssignees(input.audience.map((member) => member.name));
      const open = state.tasks.some(
        (task) => !task.completed && task.relatedId === input.job.id && task.title === input.title,
      );
      if (!open && people.length) {
        if (isSupabaseConfigured()) {
          await addTask({
            title: input.title,
            dueAt: localYmd(new Date()),
            relatedType: "job",
            relatedId: input.job.id,
            assignee: people[0] ?? "",
            assignees: people,
            notes: input.notes,
          });
        } else {
          setState((prev) => ({
            ...prev,
            tasks: [
              {
                id: crypto.randomUUID(),
                title: input.title,
                dueAt: localYmd(new Date()),
                completed: false,
                relatedType: "job",
                relatedId: input.job.id,
                assignee: people[0] ?? "",
                assignees: people,
                notes: input.notes,
                remindedAt: null,
              },
              ...prev.tasks,
            ],
          }));
        }
      }
      if (isSupabaseConfigured()) {
        for (const member of input.audience) await notifyStaffByText(member, input.sms);
      }
      await addActivity({
        entityType: "job",
        entityId: input.job.id,
        type: "note",
        body: input.activity,
      });
    },
    [addActivity, addTask, notifyStaffByText, state.tasks],
  );

  const finishCloseoutTasks = useCallback(
    async (jobId: string, prefix: string) => {
      const prefixes = prefix === CLOSEOUT_PAYOUT_TASK ? [CLOSEOUT_PAYOUT_TASK, LEGACY_CLOSEOUT_PAYOUT_TASK] : [prefix];
      const open = state.tasks.filter(
        (task) => !task.completed && task.relatedId === jobId && prefixes.some((item) => task.title.startsWith(item)),
      );
      if (!isSupabaseConfigured()) {
        if (!open.length) return;
        const ids = new Set(open.map((task) => task.id));
        setState((prev) => ({
          ...prev,
          tasks: prev.tasks.map((task) => (ids.has(task.id) ? { ...task, completed: true } : task)),
        }));
        return;
      }
      for (const task of open) {
        await toggleTask(task.id);
      }
    },
    [state.tasks, toggleTask],
  );

  const sheetForCloseout = useCallback(
    (closeout: CommissionCloseout) => {
      const job = state.jobs.find((item) => item.id === closeout.jobId);
      if (!job) return null;
      return buildCommissionSheet({
        job,
        client: state.clients.find((item) => item.id === job.clientId) ?? null,
        contact: state.contacts.find((item) => item.id === job.primaryContactId) ?? null,
        opportunity: state.opportunities.find((item) => item.id === job.opportunityId) ?? null,
        claim: (state.jobInsurance ?? []).find((item) => item.jobId === job.id) ?? null,
        payments: paymentsForJob(job.id, state.payments, state.invoices),
        expenses: expensesForJob(job.id, state.expenses),
        forecasts: forecastedExpensesForJob(job.id, state.forecastedExpenses ?? []),
        qbLines: closeout.qbLines,
        splits: closeout.splits,
        expenseAdjustments: closeout.expenseAdjustments,
        closingDate: job.substantialCompletion ?? closeout.submittedAt,
      });
    },
    [state.clients, state.contacts, state.expenses, state.forecastedExpenses, state.invoices, state.jobInsurance, state.jobs, state.opportunities, state.payments],
  );

  const submitCommissionCloseout = useCallback(
    async (jobId: string, notes = "", vents?: VentCloseoutInput) => {
      const actor = effectiveStaff;
      const job = state.jobs.find((item) => item.id === jobId);
      if (!actor || !job) {
        toast.error("Open the job before submitting it for closeout.");
        return null;
      }
      if (
        !canSubmitProjectCloseout({
          role: actor.role,
          title: actor.title,
          viewerName: actor.name,
          viewerStaffId: actor.id,
          projectManager: job.projectManager,
          ownerStaffId: job.ownerStaffId,
        })
      ) {
        toast.error("A project manager sends this project for closeout.");
        return null;
      }
      const previous = (state.commissionCloseouts ?? []).find((item) => item.jobId === jobId) ?? null;
      if (previous && previous.status !== "returned") {
        toast.error(
          previous.status === "payout"
            ? "Commission payout is already marked on this job."
            : "This project is already in closeout.",
        );
        return null;
      }
      if (vents) {
        const ventBlock = ventSubmitBlock(vents);
        if (ventBlock) {
          toast.error(ventBlock);
          return null;
        }
      } else if (!closeoutHasVentRecord(previous)) {
        const ventBlock = ventSubmitBlock({ photoIds: [], note: "" });
        if (ventBlock) {
          toast.error(ventBlock);
          return null;
        }
      }
      if (await blockOpenPermits(jobId)) return null;
      const now = new Date().toISOString();
      const next = newCommissionCloseout({
        id: crypto.randomUUID(),
        jobId,
        submittedBy: actor.id,
        submittedByName: actor.name,
        expenses: expensesForJob(jobId, state.expenses),
        now,
        notes,
        vents,
        previous,
      });
      const saved = await persistCloseout(next, previous);
      if (!saved) return null;
      const opportunity = job.opportunityId
        ? bookRef.current.opportunities.find((item) => item.id === job.opportunityId)
        : undefined;
      if (columnAfterCloseoutSubmitted(workColumnFor(job, opportunity))) {
        await moveWork(job.id, "complete");
      }
      const code = job.code || job.name;
      const notice = await requestCloseoutEmail(job.id);
      const emailed = notice.sent > 0;
      await addActivity({
        entityType: "job",
        entityId: job.id,
        type: "note",
        body: emailed
          ? `${actor.name} submitted this project for closeout. Emailed the project manager and the Closeouts group.`
          : `${actor.name} submitted this project for closeout. No closeout email went out.`,
      });
      toast.success(
        emailed
          ? `${code} was emailed to the project manager and the Closeouts group.`
          : `${code} was saved. Add the project manager’s email, or put someone on the Closeouts list, to notify them.`,
      );
      return saved;
    },
    [addActivity, effectiveStaff, moveWork, persistCloseout, state.commissionCloseouts, state.expenses, state.jobs],
  );

  const saveCommissionCloseoutReview = useCallback(
    async (id: string, patch: CloseoutReviewPatch) => {
      const actor = effectiveStaff;
      const current = (state.commissionCloseouts ?? []).find((item) => item.id === id);
      if (!actor || !current) return null;
      if (!canReviewCloseout(actor.role) || current.status !== "submitted") {
        toast.error("Accounting reviews a closeout while it is waiting on them.");
        return null;
      }
      const next: CommissionCloseout = {
        ...current,
        qbLines: patch.qbLines,
        splits: patch.splits,
        varianceAck: patch.varianceAck,
        accountingNote: patch.accountingNote.trim(),
        notes: patch.notes,
        expenseAdjustments: patch.expenseAdjustments,
        ventCompliant: patch.ventCompliant,
        updatedAt: new Date().toISOString(),
      };
      return persistCloseout(next, current);
    },
    [effectiveStaff, persistCloseout, state.commissionCloseouts],
  );

  const returnCommissionCloseout = useCallback(
    async (id: string, note: string) => {
      const actor = effectiveStaff;
      const current = (state.commissionCloseouts ?? []).find((item) => item.id === id);
      const job = current ? state.jobs.find((item) => item.id === current.jobId) : undefined;
      const reason = note.trim();
      if (!actor || !current || !job) return null;
      if (!canReviewCloseout(actor.role) || (current.status !== "submitted" && current.status !== "released")) {
        toast.error("Accounting can send a closeout back before payout is marked.");
        return null;
      }
      if (!reason) {
        toast.error("Write what needs to change before sending it back.");
        return null;
      }
      const next: CommissionCloseout = {
        ...current,
        status: "returned",
        accountingNote: reason,
        reviewedBy: actor.id,
        reviewedByName: actor.name,
        reviewedAt: new Date().toISOString(),
        releasedToStaffId: "",
        releasedToName: "",
        varianceAck: false,
        updatedAt: new Date().toISOString(),
      };
      const saved = await persistCloseout(next, current);
      if (!saved) return null;
      await finishCloseoutTasks(job.id, CLOSEOUT_REVIEW_TASK);
      const submitter = state.staff.find((member) => member.id === current.submittedBy || member.name === current.submittedByName);
      await fileCloseoutNotice({
        job,
        title: `Closeout sent back ${job.code || job.name}`,
        notes: reason,
        audience: submitter ? [submitter] : [],
        sms: `Accounting sent ${job.code || job.name} back. ${reason}`,
        activity: `${actor.name} sent the closeout back. ${reason}`,
      });
      toast.success("Closeout sent back.");
      return saved;
    },
    [effectiveStaff, fileCloseoutNotice, finishCloseoutTasks, persistCloseout, state.commissionCloseouts, state.jobs, state.staff],
  );

  const releaseCommissionCloseout = useCallback(
    async (
      id: string,
      staffId: string,
      review?: CloseoutReviewPatch,
    ) => {
      const actor = effectiveStaff;
      const current = (state.commissionCloseouts ?? []).find((item) => item.id === id);
      const job = current ? state.jobs.find((item) => item.id === current.jobId) : undefined;
      const recipient = state.staff.find((member) => member.id === staffId);
      if (!actor || !current || !job || !recipient) {
        toast.error("Pick the project manager who will mark payout.");
        return null;
      }
      if (!canReviewCloseout(actor.role) || current.status !== "submitted") {
        toast.error("Release a closeout while accounting still has it.");
        return null;
      }
      const draft: CommissionCloseout = review
        ? {
            ...current,
            qbLines: review.qbLines,
            splits: review.splits,
            varianceAck: review.varianceAck,
            accountingNote: review.accountingNote.trim(),
            notes: review.notes,
            expenseAdjustments: review.expenseAdjustments,
            ventCompliant: review.ventCompliant,
          }
        : current;
      const sheet = sheetForCloseout(draft);
      const block = sheet ? closeoutReleaseBlock(sheet, draft.varianceAck) : "This closeout is missing its job.";
      const ventBlock = ventComplianceBlock(draft.ventCompliant);
      if (block || ventBlock) {
        toast.error(block || ventBlock);
        return null;
      }
      if (await blockOpenPermits(job.id)) return null;
      const now = new Date().toISOString();
      const next: CommissionCloseout = {
        ...draft,
        status: "released",
        reviewedBy: actor.id,
        reviewedByName: actor.name,
        reviewedAt: now,
        releasedToStaffId: recipient.id,
        releasedToName: recipient.name,
        updatedAt: now,
      };
      const saved = await persistCloseout(next, current);
      if (!saved) return null;
      await finishCloseoutTasks(job.id, CLOSEOUT_REVIEW_TASK);
      const reviewOnCommissions = !isBusinessDevelopment(recipient.role);
      const jobLabel = job.code || job.name;
      await fileCloseoutNotice({
        job,
        title: closeoutTaskTitle("payout", job.code),
        notes: reviewOnCommissions
          ? `${actor.name} released ${jobLabel} for payout. Review it on Commissions before the check is marked.`
          : `${actor.name} released ${jobLabel} for payout. Review it on the job before the check is marked.`,
        audience: [recipient],
        sms: reviewOnCommissions
          ? `${jobLabel} is ready for review. Open Commissions to review your closeout.`
          : `${jobLabel} is ready for review. Open the job to review your closeout.`,
        activity: reviewOnCommissions
          ? `${actor.name} released the closeout. ${recipient.name} can review it on Commissions.`
          : `${actor.name} released the closeout. ${recipient.name} can review it on the job.`,
      });
      toast.success(
        reviewOnCommissions
          ? `Sent to ${recipient.name}. It is ready for review on Commissions.`
          : `Sent to ${recipient.name}. It is ready for review on the job.`,
      );
      return saved;
    },
    [effectiveStaff, fileCloseoutNotice, finishCloseoutTasks, persistCloseout, sheetForCloseout, state.commissionCloseouts, state.jobs, state.staff],
  );

  const markCommissionPayout = useCallback(
    async (id: string) => {
      const actor = effectiveStaff;
      const current = (state.commissionCloseouts ?? []).find((item) => item.id === id);
      const job = current ? state.jobs.find((item) => item.id === current.jobId) : undefined;
      if (!actor || !current || !job) return null;
      if (
        !canMarkCommissionPayout({
          closeout: current,
          viewerStaffId: actor.id,
          viewerName: actor.name,
          viewerRole: actor.role,
        })
      ) {
        toast.error(
          current.releasedToName
            ? `${current.releasedToName} marks this for commission payout.`
            : "This closeout is not ready for payout.",
        );
        return null;
      }
      if (await blockOpenPermits(job.id)) return null;
      const now = new Date().toISOString();
      const next: CommissionCloseout = {
        ...current,
        status: "payout",
        payoutMarkedBy: actor.id,
        payoutMarkedByName: actor.name,
        payoutMarkedAt: now,
        updatedAt: now,
      };
      const saved = await persistCloseout(next, current);
      if (!saved) return null;
      await finishCloseoutTasks(job.id, CLOSEOUT_PAYOUT_TASK);
      await addActivity({
        entityType: "job",
        entityId: job.id,
        type: "note",
        body: `${actor.name} marked this closeout for commission payout.`,
      });
      toast.success("Marked for commission payout.");
      return saved;
    },
    [addActivity, effectiveStaff, finishCloseoutTasks, persistCloseout, state.commissionCloseouts, state.jobs],
  );

  const placeRefund = useCallback(
    (record: RefundRequest) => (current: CrmState) => ({
      ...current,
      refundRequests: [record, ...(current.refundRequests ?? []).filter((item) => item.id !== record.id)],
    }),
    [],
  );

  const persistRefund = useCallback(
    async (next: RefundRequest, previous: RefundRequest | null) => {
      setState(placeRefund(next));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(next.id) || !looksLikeUuid(user.companyId) || !looksLikeUuid(next.jobId)) {
        return next;
      }
      const payload = {
        ...refundRequestPayload(next, user.companyId),
        payment_id: looksLikeUuid(next.paymentId) ? next.paymentId : null,
        refund_payment_id:
          next.refundPaymentId && looksLikeUuid(next.refundPaymentId) ? next.refundPaymentId : null,
        questions: next.questions as unknown as Json,
      };
      const saved = await supabase.from("refund_requests").upsert(payload).select("*").single();
      if (saved.error || !saved.data) {
        if (saved.error && isMissingRefundRequests(saved.error)) {
          toast.message(missingRefundRequestsMessage());
          return next;
        }
        setState((current) => {
          const without = (current.refundRequests ?? []).filter((item) => item.id !== next.id);
          return { ...current, refundRequests: previous ? [previous, ...without] : without };
        });
        toast.error(saved.error?.message ?? "Could not save the refund.");
        return null;
      }
      const mapped = mapRefundRequest(saved.data);
      setState(placeRefund(mapped));
      return mapped;
    },
    [placeRefund, user.companyId],
  );

  const finishRefundTasks = useCallback(
    async (jobId: string, number: string) => {
      const title = `Review refund ${number}`;
      const open = state.tasks.filter(
        (task) => !task.completed && task.relatedId === jobId && task.title === title,
      );
      for (const task of open) {
        await toggleTask(task.id);
      }
    },
    [state.tasks, toggleTask],
  );

  const postRefundPayment = useCallback(
    async (refund: RefundRequest, payout: number) => {
      const source = state.payments.find((item) => item.id === refund.paymentId);
      const now = new Date().toISOString();
      const payment = fillPayment({
        id: crypto.randomUUID(),
        invoiceId: source?.invoiceId ?? null,
        jobId: refund.jobId,
        amount: -payout,
        method: "refund",
        paidAt: localYmd(new Date()),
        reference: refund.number,
        receiptUrl: "",
        qbStatus: "not_in_qb",
        createdBy: effectiveStaff?.name || user.name,
        postingStatus: "posted",
        postedAt: now,
        postedBy: effectiveStaff?.name || user.name,
      });
      const applyLocal = (saved: typeof payment) => {
        setState((prev) => {
          const payments = [saved, ...prev.payments.filter((item) => item.id !== saved.id)];
          const invoice = saved.invoiceId ? prev.invoices.find((item) => item.id === saved.invoiceId) : undefined;
          if (!invoice || invoice.status === "void" || invoice.status === "draft") return { ...prev, payments };
          const status = derivedInvoiceStatus(invoice, prev.invoiceLines, payments);
          return {
            ...prev,
            payments,
            invoices: prev.invoices.map((item) => (item.id === invoice.id ? { ...item, status } : item)),
          };
        });
      };
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(user.companyId)) {
        applyLocal(payment);
        return payment;
      }
      const actor = actorUuid(user);
      const payload = {
        id: payment.id,
        company_id: user.companyId,
        invoice_id: payment.invoiceId,
        job_id: payment.jobId && looksLikeUuid(payment.jobId) ? payment.jobId : null,
        amount: payment.amount,
        method: payment.method,
        paid_at: payment.paidAt,
        reference: payment.reference,
        receipt_url: "",
        receipt_storage_path: "",
        qb_status: payment.qbStatus,
        posting_status: "posted" as const,
        ...(actor ? { created_by: actor } : {}),
      };
      let inserted = await supabase.from("payments").insert(payload).select("*").single();
      const uuidRetry = withCreatedByRetry(payload, user, inserted.error);
      if (uuidRetry) inserted = await supabase.from("payments").insert(uuidRetry).select("*").single();
      if (inserted.error && isMissingFinancials(inserted.error)) {
        toast.message(missingFinancialsMessage());
        applyLocal(payment);
        return payment;
      }
      if (inserted.error || !inserted.data) {
        toast.error(inserted.error?.message ?? "Could not post the refund on the job.");
        return null;
      }
      const saved = { ...mapPayment(inserted.data), createdBy: payment.createdBy };
      applyLocal(saved);
      return saved;
    },
    [effectiveStaff?.name, state.payments, user],
  );

  const requestRefund = useCallback(
    async (input: {
      jobId: string;
      paymentId: string;
      amount: number;
      reason: string;
      note: string;
      destination: RefundDestination;
      feeCoveredByCompany: boolean;
      attachmentName?: string;
      attachmentUrl?: string;
    }) => {
      const actor = effectiveStaff;
      const job = state.jobs.find((item) => item.id === input.jobId);
      if (!actor || !job) {
        toast.error("Open the job before requesting a refund.");
        return null;
      }
      if (!canViewProjectFinancials(actor.role)) {
        toast.error("This seat can't request a refund.");
        return null;
      }
      const refunds = state.refundRequests ?? [];
      const payment =
        paymentsForJob(job.id, state.payments, state.invoices).find((item) => item.id === input.paymentId) ?? null;
      const problem = refundDraftError({
        payment,
        refunds,
        amount: input.amount,
        reason: input.reason,
        feeCoveredByCompany: input.feeCoveredByCompany,
      });
      if (problem || !payment) {
        toast.error(problem ?? "Choose the payment to refund.");
        return null;
      }
      const contact = state.contacts.find((item) => item.id === job.primaryContactId);
      const client = state.clients.find((item) => item.id === job.clientId);
      const customer = contact?.name.trim() || client?.name.trim() || job.name;
      const now = new Date().toISOString();
      const feeAmount = cardFeeForRefund(payment, input.amount);
      const cap = refundableRemaining(payment, refunds);
      const next: RefundRequest = {
        id: crypto.randomUUID(),
        number: nextRefundNumber(refunds.map((item) => item.number)),
        jobId: job.id,
        paymentId: payment.id,
        amount: roundCents(input.amount),
        full: input.amount >= cap - 0.001,
        reason: input.reason,
        note: input.note.trim(),
        destination: input.destination,
        destinationLabel: refundDestinationLabel(payment, input.destination, customer),
        feeAmount,
        feeCoveredByCompany: feeAmount > 0 ? input.feeCoveredByCompany : true,
        attachmentName: input.attachmentName?.trim() ?? "",
        attachmentUrl: input.attachmentUrl?.trim() ?? "",
        status: "requested",
        requestedBy: actor.id,
        requestedByName: actor.name,
        requestedAt: now,
        decidedBy: "",
        decidedByName: "",
        decidedAt: null,
        denyReason: "",
        processedAt: null,
        refundedAt: null,
        refundPaymentId: null,
        questions: [],
        updatedAt: now,
      };
      const saved = await persistRefund(next, null);
      if (!saved) return null;
      const money = next.amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
      await addActivity({
        entityType: "job",
        entityId: job.id,
        type: "note",
        body: `${actor.name} requested a ${money} refund on the ${paymentHeading(payment).toLowerCase()}.`,
      });
      const title = `Review refund ${saved.number}`;
      const reviewers = state.staff.filter(
        (member) => !member.locked && member.id !== actor.id && canProcessRefunds(member.role),
      );
      const people = normalizeTaskAssignees(reviewers.map((member) => member.name));
      const open = state.tasks.some(
        (task) => !task.completed && task.relatedId === job.id && task.title === title,
      );
      if (!open && people.length) {
        await addTask({
          title,
          dueAt: localYmd(new Date()),
          relatedType: "job",
          relatedId: job.id,
          assignee: people[0] ?? "",
          assignees: people,
          notes: `${actor.name} requested ${money} back on ${job.code || job.name}. ${refundDestinationLabel(payment, next.destination, customer)}.`,
        });
      }
      toast.success(`${saved.number} is with Accounting.`);
      return saved;
    },
    [
      addActivity,
      addTask,
      effectiveStaff,
      persistRefund,
      state.clients,
      state.contacts,
      state.invoices,
      state.jobs,
      state.payments,
      state.refundRequests,
      state.staff,
      state.tasks,
    ],
  );

  const withdrawRefund = useCallback(
    async (id: string) => {
      const actor = effectiveStaff;
      const current = (state.refundRequests ?? []).find((item) => item.id === id);
      if (!actor || !current) return null;
      const mine = current.requestedBy === actor.id || current.requestedByName === actor.name;
      if (!mine && !canProcessRefunds(actor.role)) {
        toast.error("The person who requested this refund can withdraw it.");
        return null;
      }
      if (current.status !== "requested" && current.status !== "approved") {
        toast.error("This refund has already moved, so it can't be withdrawn.");
        return null;
      }
      const now = new Date().toISOString();
      const next: RefundRequest = {
        ...current,
        status: "withdrawn",
        decidedBy: actor.id,
        decidedByName: actor.name,
        decidedAt: now,
        updatedAt: now,
      };
      const saved = await persistRefund(next, current);
      if (!saved) return null;
      await finishRefundTasks(current.jobId, current.number);
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body: `${actor.name} withdrew refund ${current.number}.`,
      });
      toast.success(`${current.number} withdrawn.`);
      return saved;
    },
    [addActivity, effectiveStaff, finishRefundTasks, persistRefund, state.refundRequests],
  );

  const decideRefund = useCallback(
    async (id: string, decision: "approve" | "deny", denyReason = "") => {
      const actor = effectiveStaff;
      const current = (state.refundRequests ?? []).find((item) => item.id === id);
      if (!actor || !current) return null;
      if (!canProcessRefunds(actor.role)) {
        toast.error("Accounting approves refunds.");
        return null;
      }
      if (current.status !== "requested") {
        toast.error("This refund is no longer waiting on approval.");
        return null;
      }
      if (decision === "deny" && !denyReason.trim()) {
        toast.error("Say why this refund is denied.");
        return null;
      }
      const payment =
        paymentsForJob(current.jobId, state.payments, state.invoices).find((item) => item.id === current.paymentId) ??
        null;
      if (decision === "approve") {
        const failed = refundApprovalChecks({
          payment,
          refund: current,
          refunds: state.refundRequests ?? [],
          viewerStaffId: actor.id,
          viewerName: actor.name,
        }).find((item) => !item.ok);
        if (failed) {
          toast.error(failed.label);
          return null;
        }
      }
      const now = new Date().toISOString();
      const next: RefundRequest = {
        ...current,
        status: decision === "approve" ? "approved" : "denied",
        decidedBy: actor.id,
        decidedByName: actor.name,
        decidedAt: now,
        denyReason: decision === "deny" ? denyReason.trim() : "",
        updatedAt: now,
      };
      const saved = await persistRefund(next, current);
      if (!saved) return null;
      await finishRefundTasks(current.jobId, current.number);
      const money = refundPayout(current).toLocaleString("en-US", { style: "currency", currency: "USD" });
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body:
          decision === "approve"
            ? `${actor.name} approved refund ${current.number} for ${money}.`
            : `${actor.name} denied refund ${current.number}. ${denyReason.trim()}`,
      });
      toast.success(decision === "approve" ? `${current.number} approved.` : `${current.number} denied.`);
      return saved;
    },
    [
      addActivity,
      effectiveStaff,
      finishRefundTasks,
      persistRefund,
      state.invoices,
      state.payments,
      state.refundRequests,
    ],
  );

  const advanceRefund = useCallback(
    async (id: string, step: "processing" | "refunded") => {
      const actor = effectiveStaff;
      const current = (state.refundRequests ?? []).find((item) => item.id === id);
      if (!actor || !current) return null;
      if (!canProcessRefunds(actor.role)) {
        toast.error("Accounting sends the refund.");
        return null;
      }
      if (step === "processing" && current.status !== "approved") {
        toast.error("Approve the refund before processing it.");
        return null;
      }
      if (step === "refunded" && current.status !== "processing") {
        toast.error("Mark the refund processing before the money goes back.");
        return null;
      }
      const now = new Date().toISOString();
      let refundPaymentId = current.refundPaymentId;
      if (step === "refunded" && !refundPaymentId) {
        const posted = await postRefundPayment(current, refundPayout(current));
        if (!posted) return null;
        refundPaymentId = posted.id;
      }
      const next: RefundRequest = {
        ...current,
        status: step,
        processedAt: step === "processing" ? now : current.processedAt,
        refundedAt: step === "refunded" ? now : current.refundedAt,
        refundPaymentId,
        updatedAt: now,
      };
      const saved = await persistRefund(next, current);
      if (!saved) {
        if (step === "refunded" && refundPaymentId && refundPaymentId !== current.refundPaymentId) {
          setState((prev) => {
            const posted = prev.payments.find((item) => item.id === refundPaymentId);
            const payments = prev.payments.filter((item) => item.id !== refundPaymentId);
            if (!posted?.invoiceId) return { ...prev, payments };
            const invoice = prev.invoices.find((item) => item.id === posted.invoiceId);
            if (!invoice) return { ...prev, payments };
            const status = derivedInvoiceStatus(invoice, prev.invoiceLines, payments);
            return {
              ...prev,
              payments,
              invoices: prev.invoices.map((item) => (item.id === invoice.id ? { ...item, status } : item)),
            };
          });
          const supabase = maybeClient();
          if (supabase) await supabase.from("payments").delete().eq("id", refundPaymentId);
        }
        return null;
      }
      const money = refundPayout(current).toLocaleString("en-US", { style: "currency", currency: "USD" });
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body:
          step === "processing"
            ? `${actor.name} started processing refund ${current.number}.`
            : `${actor.name} refunded ${money} on ${current.number}.`,
      });
      toast.success(step === "processing" ? `${current.number} is processing.` : `${money} refunded.`);
      return saved;
    },
    [addActivity, effectiveStaff, persistRefund, postRefundPayment, state.refundRequests],
  );

  const askRefundQuestion = useCallback(
    async (id: string, body: string) => {
      const actor = effectiveStaff;
      const current = (state.refundRequests ?? []).find((item) => item.id === id);
      const note = body.trim();
      if (!actor || !current) return null;
      if (!note) {
        toast.error("Write the question first.");
        return null;
      }
      if (!isOpenRefund(current)) {
        toast.error("This refund is already closed.");
        return null;
      }
      const now = new Date().toISOString();
      const next: RefundRequest = {
        ...current,
        questions: [
          ...current.questions,
          { id: crypto.randomUUID(), authorId: actor.id, authorName: actor.name, body: note, createdAt: now },
        ],
        updatedAt: now,
      };
      const saved = await persistRefund(next, current);
      if (!saved) return null;
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body: `${actor.name} asked about refund ${current.number}: ${note}`,
      });
      if (current.requestedByName && current.requestedByName !== actor.name) {
        await addTask({
          title: `Answer a question on ${current.number}`,
          dueAt: localYmd(new Date()),
          relatedType: "job",
          relatedId: current.jobId,
          assignee: current.requestedByName,
          notes: note,
        });
      }
      toast.success("Question sent.");
      return saved;
    },
    [addActivity, addTask, effectiveStaff, persistRefund, state.refundRequests],
  );

  const placeChangeOrder = useCallback(
    (record: ChangeOrder) => (current: CrmState) => ({
      ...current,
      changeOrders: [record, ...(current.changeOrders ?? []).filter((item) => item.id !== record.id)],
    }),
    [],
  );

  const writeJobContract = useCallback(
    async (jobId: string, total: number) => {
      const job = state.jobs.find((item) => item.id === jobId);
      setState((current) => ({
        ...current,
        jobs: current.jobs.map((item) => (item.id === jobId ? { ...item, contractValue: total } : item)),
        opportunities: current.opportunities.map((item) =>
          job?.opportunityId && item.id === job.opportunityId ? { ...item, value: total } : item,
        ),
      }));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(jobId)) return;
      const { error } = await supabase.from("jobs").update({ contract_value: total }).eq("id", jobId);
      if (error) toast.error(error.message);
      if (job?.opportunityId && looksLikeUuid(job.opportunityId)) {
        const { error: leadError } = await supabase
          .from("opportunities")
          .update({ value: total })
          .eq("id", job.opportunityId);
        if (leadError) toast.error(leadError.message);
      }
    },
    [state.jobs],
  );

  const addChangeOrder = useCallback(
    async (jobId: string) => {
      const job = state.jobs.find((item) => item.id === jobId);
      if (!job) throw new Error("Job not found.");
      const estimate = signedEstimateForJob(job, state.estimates);
      if (!estimate) {
        toast.error("Accept the estimate before writing a change order.");
        throw new Error("No signed estimate.");
      }
      const prior = (state.changeOrders ?? []).find((item) => item.jobId === jobId && item.baseTotal > 0);
      const market = marketForEstimate(estimate, state.jobs, state.opportunities);
      const billed = billingEstimate(estimate, market);
      const order: ChangeOrder = {
        id: crypto.randomUUID(),
        number: nextChangeOrderNumber(
          (state.changeOrders ?? []).filter((item) => item.jobId === jobId).map((item) => item.number),
        ),
        jobId,
        estimateId: estimate.id,
        opportunityId: job.opportunityId,
        clientId: estimate.clientId,
        reason: "",
        notes: "",
        status: "draft",
        taxRate: billed.taxRate,
        baseTotal: prior?.baseTotal || baseTotalForJob(job, state.estimates, state.estimateLines),
        shareToken: newShareToken(),
        sentAt: null,
        viewedAt: null,
        acceptedAt: null,
        signatureName: "",
        signatureImage: "",
        invoiceId: null,
        createdBy: user.staffId || user.id,
        createdAt: new Date().toISOString(),
      };
      setState(placeChangeOrder(order));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(user.companyId)) return order;
      const { data, error } = await supabase
        .from("change_orders")
        .insert({
          id: order.id,
          company_id: user.companyId,
          job_id: order.jobId,
          estimate_id: order.estimateId,
          opportunity_id: looksLikeUuid(order.opportunityId) ? order.opportunityId : null,
          client_id: looksLikeUuid(order.clientId) ? order.clientId : null,
          number: order.number,
          reason: order.reason,
          notes: order.notes,
          status: order.status,
          tax_rate: order.taxRate,
          base_total: order.baseTotal,
          share_token: order.shareToken,
          created_by: order.createdBy,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (error && isMissingChangeOrders(error)) {
          toast.message(missingChangeOrdersMessage());
          return order;
        }
        setState((current) => ({
          ...current,
          changeOrders: (current.changeOrders ?? []).filter((item) => item.id !== order.id),
        }));
        toast.error(error?.message ?? "Could not save the change order.");
        throw error ?? new Error("Could not save the change order.");
      }
      const mapped = mapChangeOrder(data);
      setState(placeChangeOrder(mapped));
      void recordCompanyAudit({
        entityType: "job",
        entityId: jobId,
        action: "created",
        after: mapped,
        label: mapped.number,
        detail: `Started change order ${mapped.number} on ${estimate.number}`,
        relatedJobId: jobId,
        relatedOpportunityId: job.opportunityId,
      });
      return mapped;
    },
    [
      placeChangeOrder,
      recordCompanyAudit,
      state.changeOrders,
      state.estimateLines,
      state.estimates,
      state.jobs,
      state.opportunities,
      user.companyId,
      user.id,
      user.staffId,
    ],
  );

  const updateChangeOrder = useCallback(
    async (id: string, patch: Partial<ChangeOrder>) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current || current.status === "accepted" || current.status === "void") return;
      const next = { ...current, ...patch, id: current.id, jobId: current.jobId, estimateId: current.estimateId };
      setState(placeChangeOrder(next));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(id)) return;
      const { error } = await supabase.from("change_orders").update(changeOrderPatch(patch)).eq("id", id);
      if (error && isMissingChangeOrders(error)) {
        toast.message(missingChangeOrdersMessage());
        return;
      }
      if (error) {
        setState(placeChangeOrder(current));
        toast.error(error.message);
      }
    },
    [placeChangeOrder, state.changeOrders],
  );

  const addChangeOrderLine = useCallback(
    async (
      changeOrderId: string,
      input?: Partial<Pick<ChangeOrderLine, "title" | "description" | "quantity" | "unit" | "unitCost" | "taxable" | "catalogItemId">>,
    ) => {
      const order = (state.changeOrders ?? []).find((item) => item.id === changeOrderId);
      if (!order || order.status !== "draft") {
        toast.error("This change order is locked.");
        return null;
      }
      const existing = linesForChangeOrder(state.changeOrderLines ?? [], changeOrderId);
      const line: ChangeOrderLine = {
        id: crypto.randomUUID(),
        changeOrderId,
        catalogItemId: input?.catalogItemId ?? null,
        title: input?.title?.trim() || "Change",
        description: input?.description ?? "",
        quantity: Number.isFinite(input?.quantity) ? Number(input?.quantity) : 1,
        unit: input?.unit?.trim() || "EA",
        unitCost: Number.isFinite(input?.unitCost) ? Number(input?.unitCost) : 0,
        taxable: input?.taxable !== false,
        sortOrder: existing.length,
      };
      setState((current) => ({
        ...current,
        changeOrderLines: [...(current.changeOrderLines ?? []), line],
      }));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(user.companyId) || !looksLikeUuid(changeOrderId)) return line;
      const { data, error } = await supabase
        .from("change_order_lines")
        .insert({
          id: line.id,
          company_id: user.companyId,
          change_order_id: changeOrderId,
          catalog_item_id: looksLikeUuid(line.catalogItemId) ? line.catalogItemId : null,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          taxable: line.taxable,
          sort_order: line.sortOrder,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (error && isMissingChangeOrders(error)) {
          toast.message(missingChangeOrdersMessage());
          return line;
        }
        setState((current) => ({
          ...current,
          changeOrderLines: (current.changeOrderLines ?? []).filter((item) => item.id !== line.id),
        }));
        toast.error(error?.message ?? "Could not add the line.");
        return null;
      }
      const mapped = mapChangeOrderLine(data);
      setState((current) => ({
        ...current,
        changeOrderLines: (current.changeOrderLines ?? []).map((item) => (item.id === line.id ? mapped : item)),
      }));
      return mapped;
    },
    [state.changeOrderLines, state.changeOrders, user.companyId],
  );

  const addChangeOrderLineFromCatalog = useCallback(
    async (changeOrderId: string, catalogItemId: string) => {
      const item = state.catalog.find((entry) => entry.id === catalogItemId);
      if (!item) return null;
      return addChangeOrderLine(changeOrderId, {
        catalogItemId: item.id,
        title: item.name,
        description: item.description,
        quantity: 1,
        unit: item.unit,
        unitCost: changeOrderSellPrice(item, companySettings),
        taxable: true,
      });
    },
    [addChangeOrderLine, companySettings, state.catalog],
  );

  const updateChangeOrderLine = useCallback(
    async (id: string, patch: Partial<ChangeOrderLine>) => {
      const current = (state.changeOrderLines ?? []).find((item) => item.id === id);
      if (!current) return;
      const order = (state.changeOrders ?? []).find((item) => item.id === current.changeOrderId);
      if (!order || order.status !== "draft") return;
      const next = { ...current, ...patch, id: current.id, changeOrderId: current.changeOrderId };
      setState((prev) => ({
        ...prev,
        changeOrderLines: (prev.changeOrderLines ?? []).map((item) => (item.id === id ? next : item)),
      }));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(id)) return;
      const { error } = await supabase.from("change_order_lines").update(changeOrderLinePatch(patch)).eq("id", id);
      if (error && isMissingChangeOrders(error)) {
        toast.message(missingChangeOrdersMessage());
        return;
      }
      if (error) {
        setState((prev) => ({
          ...prev,
          changeOrderLines: (prev.changeOrderLines ?? []).map((item) => (item.id === id ? current : item)),
        }));
        toast.error(error.message);
      }
    },
    [state.changeOrderLines, state.changeOrders],
  );

  const removeChangeOrderLine = useCallback(
    async (id: string) => {
      const current = (state.changeOrderLines ?? []).find((item) => item.id === id);
      if (!current) return;
      const order = (state.changeOrders ?? []).find((item) => item.id === current.changeOrderId);
      if (!order || order.status !== "draft") return;
      setState((prev) => ({
        ...prev,
        changeOrderLines: (prev.changeOrderLines ?? []).filter((item) => item.id !== id),
      }));
      const supabase = maybeClient();
      if (!supabase || !looksLikeUuid(id)) return;
      const { error } = await supabase.from("change_order_lines").delete().eq("id", id);
      if (error && isMissingChangeOrders(error)) return;
      if (error) {
        setState((prev) => ({
          ...prev,
          changeOrderLines: [...(prev.changeOrderLines ?? []), current],
        }));
        toast.error(error.message);
      }
    },
    [state.changeOrderLines, state.changeOrders],
  );

  const sendChangeOrder = useCallback(
    async (id: string) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current) return null;
      const lines = linesForChangeOrder(state.changeOrderLines ?? [], id);
      if (lines.length === 0) {
        toast.error("Add a line before sending.");
        return null;
      }
      if (current.status === "accepted" || current.status === "void" || current.status === "declined") {
        toast.error("This change order can’t be sent.");
        return null;
      }
      const shareToken = current.shareToken || newShareToken();
      const sending = current.status === "draft";
      const next: ChangeOrder = sending
        ? { ...current, status: "sent", sentAt: new Date().toISOString(), shareToken }
        : { ...current, shareToken };
      setState(placeChangeOrder(next));
      const supabase = maybeClient();
      if (supabase && looksLikeUuid(id)) {
        const { error } = await supabase
          .from("change_orders")
          .update(changeOrderPatch({ status: next.status, sentAt: next.sentAt, shareToken }))
          .eq("id", id);
        if (error && isMissingChangeOrders(error)) toast.message(missingChangeOrdersMessage());
        else if (error) {
          setState(placeChangeOrder(current));
          toast.error(error.message);
          return null;
        }
      }
      if (sending) {
        await addActivity({
          entityType: "job",
          entityId: current.jobId,
          type: "note",
          body: `Sent change order ${current.number} for signature.`,
        });
      }
      return shareUrl("c", shareToken);
    },
    [addActivity, placeChangeOrder, state.changeOrderLines, state.changeOrders],
  );

  const acceptChangeOrder = useCallback(
    async (id: string, signature: { name: string; image: string }) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current) return false;
      const name = signature.name.trim();
      if (
        name.length < 2 ||
        !signature.image.startsWith("data:image/png;base64,") ||
        signature.image.length < 100 ||
        signature.image.length > 200000
      ) {
        toast.error("A name and a drawn signature are required.");
        return false;
      }
      if (current.status === "void" || current.status === "declined") return false;
      const next: ChangeOrder = {
        ...current,
        status: "accepted",
        acceptedAt: current.acceptedAt ?? new Date().toISOString(),
        signatureName: name,
        signatureImage: signature.image,
      };
      const orders = [next, ...(state.changeOrders ?? []).filter((item) => item.id !== id)];
      const total = revisedContractTotal(current.jobId, orders, state.changeOrderLines ?? []);
      setState((prev) => {
        const placed = placeChangeOrder(next)(prev);
        return {
          ...placed,
          jobs: placed.jobs.map((item) =>
            item.id === current.jobId ? { ...item, contractValue: total } : item,
          ),
          opportunities: placed.opportunities.map((item) =>
            current.opportunityId && item.id === current.opportunityId ? { ...item, value: total } : item,
          ),
        };
      });
      const supabase = maybeClient();
      if (supabase && looksLikeUuid(id)) {
        const { error } = await supabase
          .from("change_orders")
          .update(
            changeOrderPatch({
              status: "accepted",
              acceptedAt: next.acceptedAt,
              signatureName: name,
              signatureImage: signature.image,
            }),
          )
          .eq("id", id);
        if (error && isMissingChangeOrders(error)) toast.message(missingChangeOrdersMessage());
        else if (error) {
          setState(placeChangeOrder(current));
          toast.error(error.message);
          return false;
        }
      }
      await writeJobContract(current.jobId, total);
      const delta = changeOrderTotals(next, linesForChangeOrder(state.changeOrderLines ?? [], id)).total;
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body: `${name} signed change order ${current.number}. Contract is now ${total.toLocaleString("en-US", { style: "currency", currency: "USD" })}.`,
      });
      void recordCompanyAudit({
        entityType: "job",
        entityId: current.jobId,
        action: "status_changed",
        before: current,
        after: next,
        label: current.number,
        detail: `Signed change order ${current.number} (${delta.toLocaleString("en-US", { style: "currency", currency: "USD" })}).`,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      return true;
    },
    [
      addActivity,
      placeChangeOrder,
      recordCompanyAudit,
      state.changeOrderLines,
      state.changeOrders,
      writeJobContract,
    ],
  );

  const declineChangeOrder = useCallback(
    async (id: string) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current || current.status === "accepted" || current.status === "void") return;
      await updateChangeOrder(id, { status: "declined" });
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body: `Change order ${current.number} was declined.`,
      });
    },
    [addActivity, state.changeOrders, updateChangeOrder],
  );

  const voidChangeOrder = useCallback(
    async (id: string) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current || current.status === "void") return;
      const wasAccepted = current.status === "accepted";
      const next: ChangeOrder = { ...current, status: "void" };
      const orders = [next, ...(state.changeOrders ?? []).filter((item) => item.id !== id)];
      setState(placeChangeOrder(next));
      const supabase = maybeClient();
      if (supabase && looksLikeUuid(id)) {
        const { error } = await supabase.from("change_orders").update({ status: "void", updated_at: new Date().toISOString() }).eq("id", id);
        if (error && isMissingChangeOrders(error)) toast.message(missingChangeOrdersMessage());
        else if (error) {
          setState(placeChangeOrder(current));
          toast.error(error.message);
          return;
        }
      }
      if (wasAccepted) {
        const total = revisedContractTotal(current.jobId, orders, state.changeOrderLines ?? []);
        await writeJobContract(current.jobId, total);
      }
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "note",
        body: `Voided change order ${current.number}.`,
      });
    },
    [addActivity, placeChangeOrder, state.changeOrderLines, state.changeOrders, writeJobContract],
  );

  const reopenChangeOrder = useCallback(
    async (id: string) => {
      const current = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!current || current.status === "accepted" || current.status === "void" || current.status === "draft") return;
      await updateChangeOrder(id, { status: "draft", sentAt: null, viewedAt: null });
    },
    [state.changeOrders, updateChangeOrder],
  );

  const convertChangeOrderToInvoice = useCallback(
    async (id: string) => {
      const order = (state.changeOrders ?? []).find((item) => item.id === id);
      if (!order) return null;
      if (order.status !== "accepted") {
        toast.error("Sign the change order before billing it.");
        return null;
      }
      if (order.invoiceId) {
        const existing = state.invoices.find((item) => item.id === order.invoiceId);
        if (existing) return existing;
      }
      const billed = invoiceLinesFromChangeOrder(order, state.changeOrderLines ?? []);
      if (billed.length === 0) {
        toast.error("Add at least one line before billing.");
        return null;
      }
      const job = state.jobs.find((item) => item.id === order.jobId);
      const clientId = order.clientId || job?.clientId || null;
      if (!clientId) {
        toast.error("This job needs a customer before it can be billed.");
        return null;
      }
      const number = nextNumber("INV", state.invoices.map((invoice) => invoice.number));
      const issuedAt = new Date().toISOString().slice(0, 10);
      const due = new Date();
      due.setDate(due.getDate() + 30);
      const dueAt = due.toISOString().slice(0, 10);
      const name = `${order.number} · ${job?.name || "Change order"}`;
      const notes = order.reason.trim();
      const supabase = maybeClient();
      if (!supabase) {
        const invoice = {
          id: crypto.randomUUID(),
          number,
          name,
          clientId,
          jobId: order.jobId,
          estimateId: null,
          status: "draft" as const,
          issuedAt,
          dueAt,
          notes,
          terms: "",
          shareToken: newShareToken(),
          qbStatus: "not_in_qb" as const,
        };
        const mappedLines = billed.map((line) => ({
          id: crypto.randomUUID(),
          invoiceId: invoice.id,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unitCost: line.unitCost,
          sortOrder: line.sortOrder,
        }));
        setState((prev) => ({
          ...placeChangeOrder({ ...order, invoiceId: invoice.id })(prev),
          invoices: [invoice, ...prev.invoices],
          invoiceLines: [...prev.invoiceLines, ...mappedLines],
        }));
        return invoice;
      }
      const { data, error } = await insertInvoiceRow(supabase, {
        company_id: user.companyId,
        number,
        name,
        client_id: clientId,
        job_id: order.jobId,
        estimate_id: null,
        status: "draft",
        issued_at: issuedAt,
        due_at: dueAt,
        notes,
        terms: "",
        share_token: newShareToken(),
        qb_status: "not_in_qb",
      });
      if (error || !data) {
        toast.error(error?.message ?? "Could not bill the change order.");
        return null;
      }
      const { error: lineError } = await supabase.from("invoice_lines").insert(
        billed.map((line) => ({
          company_id: user.companyId,
          invoice_id: data.id,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: line.sortOrder,
        })),
      );
      if (lineError) {
        toast.error(lineError.message);
        return null;
      }
      const invoice = mapInvoice(data);
      setState((prev) => ({
        ...placeChangeOrder({ ...order, invoiceId: invoice.id })(prev),
        invoices: [invoice, ...prev.invoices],
        invoiceLines: [
          ...prev.invoiceLines,
          ...billed.map((line) => ({
            id: crypto.randomUUID(),
            invoiceId: invoice.id,
            description: line.description,
            quantity: line.quantity,
            unit: line.unit,
            unitCost: line.unitCost,
            sortOrder: line.sortOrder,
          })),
        ],
      }));
      if (looksLikeUuid(order.id)) {
        await supabase.from("change_orders").update({ invoice_id: invoice.id }).eq("id", order.id);
      }
      await addActivity({
        entityType: "job",
        entityId: order.jobId,
        type: "note",
        body: `Billed change order ${order.number} on ${invoice.number}.`,
      });
      return invoice;
    },
    [
      addActivity,
      placeChangeOrder,
      state.changeOrderLines,
      state.changeOrders,
      state.invoices,
      state.jobs,
      user.companyId,
    ],
  );

  const addMaterialOrder = useCallback(
    async (input: {
      jobId: string;
      id?: string;
      vendor?: string;
      notes?: string;
      neededBy?: string | null;
      templateId?: string | null;
      estimateId?: string | null;
    }) => {
      const template = input.templateId
        ? (state.materialOrderTemplates ?? []).find((item) => item.id === input.templateId)
        : undefined;
      const estimate = input.estimateId
        ? state.estimates.find((item) => item.id === input.estimateId)
        : undefined;
      const job = state.jobs.find((item) => item.id === input.jobId);
      const orderId = input.id?.trim() || crypto.randomUUID();
      const existingById = (state.materialOrders ?? []).find((item) => item.id === orderId);
      if (existingById) return existingById;
      const order = fillMaterialOrder({
        id: orderId,
        // Placeholder only — Postgres assigns the real number when the trigger is present.
        number: nextMaterialOrderNumber({
          address: job ? jobAddress(job) : "",
          existing: (state.materialOrders ?? []).map((item) => item.number),
        }),
        jobId: input.jobId,
        estimateId: estimate?.id ?? null,
        vendor: input.vendor ?? template?.vendor ?? "",
        notes: input.notes ?? template?.notes ?? "",
        neededBy: input.neededBy ?? null,
        createdBy: user.name,
        createdAt: new Date().toISOString(),
      });
      const copiedLines = template
        ? materialOrderLinesFromTemplate(
            template.id,
            order.id,
            state.materialOrderTemplateLines ?? [],
          ).map((line) => fillMaterialOrderLine(line))
        : estimate
          ? materialOrderLinesFromEstimate({
              orderId: order.id,
              estimate,
              estimateLines: state.estimateLines,
              catalog: state.catalog,
            })
          : [];
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          materialOrders: [order, ...(prev.materialOrders ?? [])],
          materialOrderLines: [...(prev.materialOrderLines ?? []), ...copiedLines],
        }));
        syncMaterialOrderDeliveryRef.current(order);
        return order;
      }
      // Prefer server-assigned numbers. Keep a client-built number only for pre-migration fallbacks.
      let savedRow = await supabase
        .from("material_orders")
        .insert(materialOrderInsert(order, user.companyId))
        .select("*")
        .single();
      if (savedRow.error && isMissingMaterialOrderLifecycle(savedRow.error)) {
        toast.message(missingMaterialOrderLifecycleMessage());
        savedRow = await supabase
          .from("material_orders")
          .insert(materialOrderWorkflowInsert(order, user.companyId))
          .select("*")
          .single();
      }
      if (savedRow.error && isMissingMaterialOrderWorkflow(savedRow.error)) {
        toast.message(missingMaterialOrderWorkflowMessage());
        savedRow = await supabase
          .from("material_orders")
          .insert(materialOrderLegacyInsert(order, user.companyId, { includeNumber: false }))
          .select("*")
          .single();
      }
      if (savedRow.error && isMissingMaterialOrderNumberTrigger(savedRow.error)) {
        toast.message(missingMaterialOrderNumberTriggerMessage());
        savedRow = await supabase
          .from("material_orders")
          .insert(materialOrderInsert(order, user.companyId, { includeNumber: true }))
          .select("*")
          .single();
        if (savedRow.error && isMissingMaterialOrderLifecycle(savedRow.error)) {
          savedRow = await supabase
            .from("material_orders")
            .insert(materialOrderWorkflowInsert(order, user.companyId, { includeNumber: true }))
            .select("*")
            .single();
        }
        if (savedRow.error && isMissingMaterialOrderWorkflow(savedRow.error)) {
          savedRow = await supabase
            .from("material_orders")
            .insert(materialOrderLegacyInsert(order, user.companyId, { includeNumber: true }))
            .select("*")
            .single();
        }
      }
      let resumedExisting = false;
      if (savedRow.error && isMaterialOrderIdConflict(savedRow.error)) {
        // Idempotent retry: same client UUID already landed.
        savedRow = await supabase.from("material_orders").select("*").eq("id", order.id).single();
        resumedExisting = !savedRow.error && Boolean(savedRow.data);
      }
      const { data, error } = savedRow;
      if (error || !data) {
        if (error && isMissingMaterialOrders(error)) {
          toast.message(missingMaterialOrdersMessage());
          setState((prev) => ({
            ...prev,
            materialOrders: [order, ...(prev.materialOrders ?? [])],
            materialOrderLines: [...(prev.materialOrderLines ?? []), ...copiedLines],
          }));
          syncMaterialOrderDeliveryRef.current(order);
          return order;
        }
        toast.error(error?.message ?? "Could not save the material order.");
        throw error ?? new Error("Could not save the material order.");
      }
      const saved = mapMaterialOrder(data);
      let linesToStore = copiedLines;
      if (copiedLines.length) {
        let shouldInsertLines = !resumedExisting;
        if (resumedExisting) {
          const existing = await supabase
            .from("material_order_lines")
            .select("id")
            .eq("material_order_id", saved.id)
            .limit(1);
          shouldInsertLines = !existing.error && (existing.data?.length ?? 0) === 0;
          if (!shouldInsertLines) {
            const loaded = await supabase
              .from("material_order_lines")
              .select("*")
              .eq("material_order_id", saved.id);
            linesToStore = loaded.error
              ? []
              : (loaded.data ?? []).map((row) => mapMaterialOrderLine(row));
          }
        }
        if (shouldInsertLines) {
          const inserted = await supabase.from("material_order_lines").insert(
            copiedLines.map((line) => ({
              id: line.id,
              company_id: user.companyId,
              material_order_id: saved.id,
              catalog_item_id: line.catalogItemId,
              name: line.name || "Custom item",
              quantity: line.quantity,
              unit: line.unit,
              unit_cost: line.unitCost,
              sort_order: line.sortOrder,
            })),
          );
          if (inserted.error && !isMissingMaterialOrders(inserted.error)) {
            toast.error(inserted.error.message);
          }
        }
      }
      setState((prev) => {
        const orders = prev.materialOrders ?? [];
        const hasOrder = orders.some((item) => item.id === saved.id);
        const priorLines = (prev.materialOrderLines ?? []).filter(
          (line) => line.materialOrderId !== saved.id,
        );
        return {
          ...prev,
          materialOrders: hasOrder
            ? orders.map((item) => (item.id === saved.id ? saved : item))
            : [saved, ...orders],
          materialOrderLines: [...priorLines, ...linesToStore],
        };
      });
      syncMaterialOrderDeliveryRef.current(saved);
      return saved;
    },
    [
      state.catalog,
      state.estimateLines,
      state.estimates,
      state.jobs,
      state.materialOrders,
      state.materialOrderTemplates,
      state.materialOrderTemplateLines,
      user.companyId,
      user.name,
    ],
  );

  const updateMaterialOrder = useCallback(async (id: string, patch: Partial<MaterialOrder>) => {
    const current = (bookRef.current.materialOrders ?? []).find((order) => order.id === id);
    const statusAware =
      current && patch.status !== undefined && patch.status !== current.status
        ? { ...materialOrderStatusPatch(current, patch.status), ...patch }
        : patch;
    const next = current ? fillMaterialOrder({ ...current, ...statusAware }) : null;
    const apply = () =>
      setState((prev) => ({
        ...prev,
        materialOrders: (prev.materialOrders ?? []).map((order) =>
          order.id === id ? fillMaterialOrder({ ...order, ...statusAware }) : order,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      if (next) syncMaterialOrderDeliveryRef.current(next);
      return true;
    }
    let { error } = await supabase.from("material_orders").update(materialOrderPatch(statusAware)).eq("id", id);
    if (error && isMissingMaterialOrderLifecycle(error)) {
      const withoutLifecycle = materialOrderWorkflowPatch(statusAware);
      if (Object.keys(withoutLifecycle).length === 0) {
        toast.message(missingMaterialOrderLifecycleMessage());
        apply();
        if (next) syncMaterialOrderDeliveryRef.current(next);
        return true;
      }
      const retry = await supabase.from("material_orders").update(withoutLifecycle).eq("id", id);
      if (!retry.error) {
        toast.message(missingMaterialOrderLifecycleMessage());
        apply();
        if (next) syncMaterialOrderDeliveryRef.current(next);
        return true;
      }
      error = retry.error;
    }
    if (error && isMissingMaterialOrderWorkflow(error)) {
      const legacy = materialOrderLegacyPatch(statusAware);
      if (Object.keys(legacy).length === 0) {
        toast.message(missingMaterialOrderWorkflowMessage());
        apply();
        if (next) syncMaterialOrderDeliveryRef.current(next);
        return true;
      }
      const retry = await supabase.from("material_orders").update(legacy).eq("id", id);
      if (!retry.error) {
        toast.message(missingMaterialOrderWorkflowMessage());
        apply();
        if (next) syncMaterialOrderDeliveryRef.current(next);
        return true;
      }
      error = retry.error;
    }
    if (error) {
      if (isMissingMaterialOrders(error)) {
        toast.message(missingMaterialOrdersMessage());
        apply();
        if (next) syncMaterialOrderDeliveryRef.current(next);
        return true;
      }
      if (isMissingPaperArchive(error) && patch.archivedAt !== undefined) {
        toast.message(missingPaperArchiveMessage());
        apply();
        return true;
      }
      toast.error(error.message);
      return false;
    }
    apply();
    if (next) syncMaterialOrderDeliveryRef.current(next);
    return true;
  }, []);

  const applyMaterialOrderTemplate = useCallback(
    async (orderId: string, templateId: string) => {
      const book = bookRef.current;
      const order = (book.materialOrders ?? []).find((item) => item.id === orderId);
      const template = (book.materialOrderTemplates ?? []).find((item) => item.id === templateId);
      if (!order || !template || order.status !== "draft") return [];
      const existing = (book.materialOrderLines ?? []).filter((line) => line.materialOrderId === orderId);
      const start = existing.reduce((max, line) => Math.max(max, line.sortOrder), 0);
      const lines = materialOrderLinesFromTemplate(
        template.id,
        orderId,
        book.materialOrderTemplateLines ?? [],
      ).map((line, index) => fillMaterialOrderLine({ ...line, sortOrder: start + index + 1 }));
      if (lines.length) {
        const supabase = maybeClient();
        if (!supabase) {
          setState((prev) => ({
            ...prev,
            materialOrderLines: [...(prev.materialOrderLines ?? []), ...lines],
          }));
        } else {
          const inserted = await supabase.from("material_order_lines").insert(
            lines.map((line) => ({
              id: line.id,
              company_id: user.companyId,
              material_order_id: orderId,
              catalog_item_id: line.catalogItemId,
              name: line.name || "Custom item",
              quantity: line.quantity,
              unit: line.unit,
              unit_cost: line.unitCost,
              sort_order: line.sortOrder,
            })),
          );
          if (inserted.error && !isMissingMaterialOrders(inserted.error)) {
            toast.error(inserted.error.message);
            return [];
          }
          if (inserted.error) toast.message(missingMaterialOrdersMessage());
          setState((prev) => ({
            ...prev,
            materialOrderLines: [...(prev.materialOrderLines ?? []), ...lines],
          }));
        }
      }
      const patch: Partial<MaterialOrder> = {};
      if (!order.vendor.trim() && template.vendor.trim()) patch.vendor = template.vendor;
      if (!order.notes.trim() && template.notes.trim()) patch.notes = template.notes;
      if (Object.keys(patch).length) await updateMaterialOrder(orderId, patch);
      return lines;
    },
    [updateMaterialOrder, user.companyId],
  );

  const addMaterialOrderLineFromCatalog = useCallback(
    async (orderId: string, catalogItemId: string) => {
      const item = state.catalog.find((entry) => entry.id === catalogItemId);
      if (!item) return;
      const sortOrder =
        Math.max(
          0,
          ...(state.materialOrderLines ?? [])
            .filter((line) => line.materialOrderId === orderId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line = lineFromCatalogItem(orderId, item, sortOrder);
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          materialOrderLines: [...(prev.materialOrderLines ?? []), line],
        }));
        return line;
      }
      const payload = {
        id: line.id,
        company_id: user.companyId,
        material_order_id: orderId,
        catalog_item_id: item.id,
        name: line.name,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost: line.unitCost,
        sort_order: sortOrder,
      };
      const { data, error } = await supabase.from("material_order_lines").insert(payload).select("*").single();
      if (error || !data) {
        if (error && isMissingMaterialOrders(error)) {
          toast.message(missingMaterialOrdersMessage());
          setState((prev) => ({
            ...prev,
            materialOrderLines: [...(prev.materialOrderLines ?? []), line],
          }));
          return line;
        }
        toast.error(error?.message ?? "Could not add that catalog item.");
        return;
      }
      const saved = mapMaterialOrderLine(data);
      setState((prev) => ({
        ...prev,
        materialOrderLines: [...(prev.materialOrderLines ?? []), saved],
      }));
      return saved;
    },
    [state.catalog, state.materialOrderLines, user.companyId],
  );

  const addCustomMaterialOrderLine = useCallback(
    async (orderId: string) => {
      const sortOrder =
        Math.max(
          0,
          ...(state.materialOrderLines ?? [])
            .filter((line) => line.materialOrderId === orderId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line = fillMaterialOrderLine({
        id: crypto.randomUUID(),
        materialOrderId: orderId,
        name: "",
        quantity: 1,
        unit: "EA",
        unitCost: 0,
        sortOrder,
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          materialOrderLines: [...(prev.materialOrderLines ?? []), line],
        }));
        return line;
      }
      const payload = {
        id: line.id,
        company_id: user.companyId,
        material_order_id: orderId,
        catalog_item_id: null,
        name: line.name || "Custom item",
        quantity: line.quantity,
        unit: line.unit,
        unit_cost: line.unitCost,
        sort_order: sortOrder,
      };
      const { data, error } = await supabase.from("material_order_lines").insert(payload).select("*").single();
      if (error || !data) {
        if (error && isMissingMaterialOrders(error)) {
          toast.message(missingMaterialOrdersMessage());
          setState((prev) => ({
            ...prev,
            materialOrderLines: [...(prev.materialOrderLines ?? []), line],
          }));
          return line;
        }
        toast.error(error?.message ?? "Could not add a line.");
        return;
      }
      const saved = mapMaterialOrderLine(data);
      setState((prev) => ({
        ...prev,
        materialOrderLines: [...(prev.materialOrderLines ?? []), saved],
      }));
      return saved;
    },
    [state.materialOrderLines, user.companyId],
  );

  const updateMaterialOrderLine = useCallback(async (id: string, patch: Partial<MaterialOrderLine>) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        materialOrderLines: (prev.materialOrderLines ?? []).map((line) =>
          line.id === id ? fillMaterialOrderLine({ ...line, ...patch }) : line,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("material_order_lines").update(materialOrderLinePatch(patch)).eq("id", id);
    if (error) {
      if (isMissingMaterialOrders(error)) {
        toast.message(missingMaterialOrdersMessage());
        apply();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const removeMaterialOrderLine = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        materialOrderLines: (prev.materialOrderLines ?? []).filter((line) => line.id !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("material_order_lines").delete().eq("id", id);
    if (error) {
      if (isMissingMaterialOrders(error)) {
        toast.message(missingMaterialOrdersMessage());
        apply();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const touchMaterialOrderTemplate = (id: string) => {
    const updatedAt = new Date().toISOString();
    return (prev: CrmState): CrmState => ({
      ...prev,
      materialOrderTemplates: (prev.materialOrderTemplates ?? []).map((template) =>
        template.id === id ? { ...template, updatedAt } : template,
      ),
    });
  };

  const addMaterialOrderTemplate = useCallback(
    async (input?: { name?: string }) => {
      const now = new Date().toISOString();
      const template = fillMaterialOrderTemplate({
        id: crypto.randomUUID(),
        name: input?.name?.trim() || "New template",
        createdAt: now,
        updatedAt: now,
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          materialOrderTemplates: [template, ...(prev.materialOrderTemplates ?? [])],
        }));
        return template;
      }
      const { data, error } = await supabase
        .from("material_order_templates")
        .insert({
          id: template.id,
          company_id: user.companyId,
          name: template.name,
          description: template.description,
          vendor: template.vendor,
          notes: template.notes,
        })
        .select("*")
        .single();
      if (error) {
        if (isMissingMaterialOrderTemplates(error)) {
          setState((prev) => ({
            ...prev,
            materialOrderTemplates: [template, ...(prev.materialOrderTemplates ?? [])],
          }));
          toast.message(missingMaterialOrderTemplatesMessage());
          return template;
        }
        toast.error(error.message);
        throw error;
      }
      const mapped = data ? mapMaterialOrderTemplate(data) : template;
      setState((prev) => ({
        ...prev,
        materialOrderTemplates: [mapped, ...(prev.materialOrderTemplates ?? [])],
      }));
      return mapped;
    },
    [user.companyId],
  );

  const updateMaterialOrderTemplate = useCallback(async (id: string, patch: Partial<MaterialOrderTemplate>) => {
    const updatedAt = new Date().toISOString();
    const next = { ...patch, updatedAt };
    const apply = () =>
      setState((prev) => ({
        ...prev,
        materialOrderTemplates: (prev.materialOrderTemplates ?? []).map((template) =>
          template.id === id ? fillMaterialOrderTemplate({ ...template, ...next }) : template,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase
      .from("material_order_templates")
      .update(materialOrderTemplatePatch(next))
      .eq("id", id);
    if (error) {
      if (isMissingMaterialOrderTemplates(error)) {
        apply();
        toast.message(missingMaterialOrderTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const removeMaterialOrderTemplate = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        materialOrderTemplates: (prev.materialOrderTemplates ?? []).filter((template) => template.id !== id),
        materialOrderTemplateLines: (prev.materialOrderTemplateLines ?? []).filter(
          (line) => line.templateId !== id,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("material_order_templates").delete().eq("id", id);
    if (error) {
      if (isMissingMaterialOrderTemplates(error)) {
        apply();
        toast.message(missingMaterialOrderTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const saveMaterialOrderAsTemplate = useCallback(
    async (orderId: string, name: string) => {
      const order = (state.materialOrders ?? []).find((item) => item.id === orderId);
      if (!order) throw new Error("Material order not found.");
      const { template, lines } = templateFromMaterialOrder(order, state.materialOrderLines ?? [], {
        id: crypto.randomUUID(),
        name,
      });
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          materialOrderTemplates: [template, ...(prev.materialOrderTemplates ?? [])],
          materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), ...lines],
        }));
        return template;
      }
      const { data, error } = await supabase
        .from("material_order_templates")
        .insert({
          id: template.id,
          company_id: user.companyId,
          name: template.name,
          description: template.description,
          vendor: template.vendor,
          notes: template.notes,
        })
        .select("*")
        .single();
      if (error) {
        if (isMissingMaterialOrderTemplates(error)) {
          setState((prev) => ({
            ...prev,
            materialOrderTemplates: [template, ...(prev.materialOrderTemplates ?? [])],
            materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), ...lines],
          }));
          toast.message(missingMaterialOrderTemplatesMessage());
          return template;
        }
        toast.error(error.message);
        throw error;
      }
      const mapped = data ? mapMaterialOrderTemplate(data) : template;
      if (lines.length) {
        const inserted = await supabase.from("material_order_template_lines").insert(
          lines.map((line) => ({
            id: line.id,
            company_id: user.companyId,
            template_id: mapped.id,
            catalog_item_id: line.catalogItemId,
            name: line.name || "Custom item",
            quantity: line.quantity,
            unit: line.unit,
            unit_cost: line.unitCost,
            sort_order: line.sortOrder,
          })),
        );
        if (inserted.error && !isMissingMaterialOrderTemplates(inserted.error)) {
          toast.error(inserted.error.message);
        }
      }
      setState((prev) => ({
        ...prev,
        materialOrderTemplates: [mapped, ...(prev.materialOrderTemplates ?? [])],
        materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), ...lines],
      }));
      return mapped;
    },
    [state.materialOrderLines, state.materialOrders, user.companyId],
  );

  const addMaterialOrderTemplateLineFromCatalog = useCallback(
    async (templateId: string, catalogItemId: string) => {
      const item = state.catalog.find((entry) => entry.id === catalogItemId);
      if (!item) return;
      const sortOrder =
        Math.max(
          0,
          ...(state.materialOrderTemplateLines ?? [])
            .filter((line) => line.templateId === templateId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line = templateLineFromCatalogItem(templateId, item, sortOrder);
      await persistMaterialOrderTemplateLine(line);
      return line;
    },
    [state.catalog, state.materialOrderTemplateLines, user.companyId],
  );

  const addCustomMaterialOrderTemplateLine = useCallback(
    async (templateId: string) => {
      const sortOrder =
        Math.max(
          0,
          ...(state.materialOrderTemplateLines ?? [])
            .filter((line) => line.templateId === templateId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line = fillMaterialOrderTemplateLine({
        id: crypto.randomUUID(),
        templateId,
        name: "",
        quantity: 1,
        unit: "EA",
        unitCost: 0,
        sortOrder,
      });
      await persistMaterialOrderTemplateLine(line);
      return line;
    },
    [state.materialOrderTemplateLines, user.companyId],
  );

  async function persistMaterialOrderTemplateLine(line: MaterialOrderTemplateLine) {
    const supabase = maybeClient();
    if (!supabase) {
      setState((prev) => ({
        ...touchMaterialOrderTemplate(line.templateId)(prev),
        materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), line],
      }));
      return;
    }
    const { error } = await supabase.from("material_order_template_lines").insert({
      id: line.id,
      company_id: user.companyId,
      template_id: line.templateId,
      catalog_item_id: line.catalogItemId,
      name: line.name || "Custom item",
      quantity: line.quantity,
      unit: line.unit,
      unit_cost: line.unitCost,
      sort_order: line.sortOrder,
    });
    if (error) {
      if (isMissingMaterialOrderTemplates(error)) {
        setState((prev) => ({
          ...touchMaterialOrderTemplate(line.templateId)(prev),
          materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), line],
        }));
        toast.message(missingMaterialOrderTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    setState((prev) => ({
      ...touchMaterialOrderTemplate(line.templateId)(prev),
      materialOrderTemplateLines: [...(prev.materialOrderTemplateLines ?? []), line],
    }));
  }

  const updateMaterialOrderTemplateLine = useCallback(
    async (id: string, patch: Partial<MaterialOrderTemplateLine>) => {
      const apply = () =>
        setState((prev) => {
          const lines = (prev.materialOrderTemplateLines ?? []).map((line) =>
            line.id === id ? fillMaterialOrderTemplateLine({ ...line, ...patch }) : line,
          );
          const templateId = lines.find((line) => line.id === id)?.templateId;
          return templateId
            ? { ...touchMaterialOrderTemplate(templateId)(prev), materialOrderTemplateLines: lines }
            : { ...prev, materialOrderTemplateLines: lines };
        });
      const supabase = maybeClient();
      if (!supabase) {
        apply();
        return;
      }
      const { error } = await supabase
        .from("material_order_template_lines")
        .update(materialOrderTemplateLinePatch(patch))
        .eq("id", id);
      if (error) {
        if (isMissingMaterialOrderTemplates(error)) {
          apply();
          toast.message(missingMaterialOrderTemplatesMessage());
          return;
        }
        toast.error(error.message);
        return;
      }
      apply();
    },
    [],
  );

  const removeMaterialOrderTemplateLine = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => {
        const current = (prev.materialOrderTemplateLines ?? []).find((line) => line.id === id);
        const lines = (prev.materialOrderTemplateLines ?? []).filter((line) => line.id !== id);
        return current
          ? { ...touchMaterialOrderTemplate(current.templateId)(prev), materialOrderTemplateLines: lines }
          : { ...prev, materialOrderTemplateLines: lines };
      });
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("material_order_template_lines").delete().eq("id", id);
    if (error) {
      if (isMissingMaterialOrderTemplates(error)) {
        apply();
        toast.message(missingMaterialOrderTemplatesMessage());
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const setQbStatus = useCallback(
    async (kind: "invoice" | "payment" | "expense", id: string, status: QbSyncStatus) => {
      const supabase = maybeClient();
      if (kind === "invoice") {
        const current = bookRef.current.invoices.find((item) => item.id === id);
        const leaveDraft = status === "queued" && current?.status === "draft";
        const applyInvoice = () =>
          setState((prev) => ({
            ...prev,
            invoices: prev.invoices.map((item) =>
              item.id === id
                ? { ...item, qbStatus: status, ...(leaveDraft ? { status: "sent" as const } : {}) }
                : item,
            ),
          }));
        if (!supabase) {
          applyInvoice();
          return true;
        }
        const { error } = await supabase
          .from("invoices")
          .update({
            qb_status: status,
            ...(leaveDraft ? { status: "sent" } : {}),
          })
          .eq("id", id);
        if (error && isMissingFinancials(error)) {
          toast.message(missingFinancialsMessage());
          applyInvoice();
          return true;
        }
        if (error) {
          toast.error(error.message);
          return false;
        }
        applyInvoice();
        return true;
      }
      if (kind === "payment") {
        if (!supabase) {
          setState((prev) => ({
            ...prev,
            payments: prev.payments.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
          }));
          return true;
        }
        const { error } = await supabase.from("payments").update({ qb_status: status }).eq("id", id);
        if (error && isMissingFinancials(error)) {
          toast.message(missingFinancialsMessage());
          setState((prev) => ({
            ...prev,
            payments: prev.payments.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
          }));
          return true;
        }
        if (error) {
          toast.error(error.message);
          return false;
        }
        setState((prev) => ({
          ...prev,
          payments: prev.payments.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
        }));
        return true;
      }
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          expenses: prev.expenses.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
        }));
        return true;
      }
      const { error } = await supabase.from("expenses").update({ qb_status: status }).eq("id", id);
      if (error && isMissingFinancials(error)) {
        toast.message(missingFinancialsMessage());
        setState((prev) => ({
          ...prev,
          expenses: prev.expenses.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
        }));
        return true;
      }
      if (error) {
        toast.error(error.message);
        return false;
      }
      setState((prev) => ({
        ...prev,
        expenses: prev.expenses.map((item) => (item.id === id ? { ...item, qbStatus: status } : item)),
      }));
      return true;
    },
    [],
  );

  const updateExpense = useCallback(async (id: string, patch: Partial<Expense>) => {
    const current = state.expenses.find((item) => item.id === id);
    if (current) {
      const next = { ...current, ...patch };
      if (expenseRequiresJob(next.account, expenseCategoriesOrDefaults(state.expenseCategories)) && !next.jobId) {
        toast.error("Assign this expense to a job so QuickBooks costs it to Customer:Job, not company overhead.");
        return false;
      }
    }
    const apply = () =>
      setState((prev) => ({
        ...prev,
        expenses: prev.expenses.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return true;
    }
    const { error } = await supabase.from("expenses").update(expensePatch(patch)).eq("id", id);
    if (error && isMissingFinancials(error)) {
      toast.message(missingFinancialsMessage());
      apply();
      return true;
    }
    if (error) {
      toast.error(error.message);
      return false;
    }
    apply();
    return true;
  }, [state.expenseCategories, state.expenses]);

  const updatePayment = useCallback(async (id: string, patch: Partial<Payment>) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        payments: prev.payments.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return true;
    }
    const { error } = await supabase.from("payments").update(paymentPatch(patch)).eq("id", id);
    if (error && isMissingFinancials(error)) {
      toast.message(missingFinancialsMessage());
      apply();
      return true;
    }
    if (error) {
      toast.error(error.message);
      return false;
    }
    apply();
    return true;
  }, []);

  const settlePendingPayment = useCallback(
    async (id: string, next: "posted" | "rejected") => {
      const payment = state.payments.find((item) => item.id === id);
      if (!payment || !isPendingPayment(payment)) {
        toast.error("That payment is not pending.");
        return false;
      }
      const patch: Partial<Payment> = {
        postingStatus: next,
        postedAt: next === "posted" ? new Date().toISOString() : payment.postedAt ?? null,
        postedBy: next === "posted" ? user.name : payment.postedBy ?? "",
      };
      const ok = await updatePayment(id, patch);
      if (!ok) return false;
      if (next === "posted" && payment.invoiceId) {
        const invoice = state.invoices.find((item) => item.id === payment.invoiceId);
        if (invoice) {
          const nextPayments = state.payments.map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          );
          const status = derivedInvoiceStatus(
            {
              ...invoice,
              status: invoice.status === "void" ? "void" : invoice.status === "draft" ? "sent" : invoice.status,
            },
            state.invoiceLines,
            nextPayments,
          );
          await updateInvoice(invoice.id, { status });
        }
      }
      toast.success(
        next === "posted"
          ? "Matched. Posted to the job as a deposit."
          : "Rejected. It will not count on the books.",
      );
      return true;
    },
    [state.invoiceLines, state.invoices, state.payments, updateInvoice, updatePayment, user.name],
  );

  const updateInvoiceLine = useCallback(async (id: string, patch: Partial<InvoiceLine>) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        invoiceLines: prev.invoiceLines.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return true;
    }
    const { error } = await supabase.from("invoice_lines").update(invoiceLinePatch(patch)).eq("id", id);
    if (error) {
      toast.error(error.message);
      return false;
    }
    apply();
    return true;
  }, []);

  const addInvoiceLineFromCatalog = useCallback(
    async (invoiceId: string, catalogItemId: string, fields?: { sortOrder?: number }) => {
      const item = state.catalog.find((entry) => entry.id === catalogItemId);
      if (!item) return;
      const sortOrder =
        fields?.sortOrder ??
        Math.max(
          0,
          ...state.invoiceLines
            .filter((line) => line.invoiceId === invoiceId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line: InvoiceLine = {
        id: crypto.randomUUID(),
        invoiceId,
        description: invoiceLineDescription({
          title: item.name,
          description: catalogItemDescription(item),
        }),
        quantity: 1,
        unit: item.unit || "LS",
        unitCost: catalogProposalUnitPrice(item, companySettings),
        sortOrder,
      };
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, invoiceLines: [...prev.invoiceLines, line] }));
        return line;
      }
      const { data, error } = await supabase
        .from("invoice_lines")
        .insert({
          id: line.id,
          company_id: user.companyId,
          invoice_id: invoiceId,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: sortOrder,
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message ?? "Could not add the line.");
        return;
      }
      const saved = mapInvoiceLine(data);
      setState((prev) => ({
        ...prev,
        invoiceLines: [...prev.invoiceLines.filter((row) => row.id !== saved.id), saved],
      }));
      return saved;
    },
    [companySettings, state.catalog, state.invoiceLines, user.companyId],
  );

  const addInvoiceLinesFromCatalog = useCallback(
    async (invoiceId: string, catalogItemIds: string[]) => {
      const items = selectedCatalogItems(state.catalog, catalogItemIds);
      if (items.length === 0) return [];
      const currentMax = Math.max(
        0,
        ...state.invoiceLines
          .filter((line) => line.invoiceId === invoiceId)
          .map((line) => line.sortOrder),
      );
      const orders = nextLineSortOrders(currentMax, items.length);
      const added: InvoiceLine[] = [];
      for (const [index, item] of items.entries()) {
        const line = await addInvoiceLineFromCatalog(invoiceId, item.id, { sortOrder: orders[index] });
        if (line) added.push(line);
      }
      return added;
    },
    [addInvoiceLineFromCatalog, state.catalog, state.invoiceLines],
  );

  const addCustomInvoiceLine = useCallback(
    async (
      invoiceId: string,
      fields?: Partial<Pick<InvoiceLine, "quantity" | "unit" | "unitCost">> & {
        title?: string;
        description?: string;
      },
    ) => {
      const sortOrder =
        Math.max(
          0,
          ...state.invoiceLines
            .filter((line) => line.invoiceId === invoiceId)
            .map((line) => line.sortOrder),
        ) + 1;
      const line: InvoiceLine = {
        id: crypto.randomUUID(),
        invoiceId,
        description: invoiceLineDescription({
          title: fields?.title?.trim() || "New item",
          description: fields?.description ?? "",
        }),
        quantity: fields?.quantity ?? 1,
        unit: fields?.unit || "LS",
        unitCost: fields?.unitCost ?? 0,
        sortOrder,
      };
      const supabase = maybeClient();
      if (!supabase) {
        setState((prev) => ({ ...prev, invoiceLines: [...prev.invoiceLines, line] }));
        return line;
      }
      const { data, error } = await supabase
        .from("invoice_lines")
        .insert({
          id: line.id,
          company_id: user.companyId,
          invoice_id: invoiceId,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unit_cost: line.unitCost,
          sort_order: sortOrder,
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message ?? "Could not add the line.");
        return;
      }
      const saved = mapInvoiceLine(data);
      setState((prev) => ({
        ...prev,
        invoiceLines: [...prev.invoiceLines.filter((row) => row.id !== saved.id), saved],
      }));
      return saved;
    },
    [state.invoiceLines, user.companyId],
  );

  const removeInvoiceLine = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        invoiceLines: prev.invoiceLines.filter((line) => line.id !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("invoice_lines").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const reorderInvoiceLine = useCallback(
    async (id: string, direction: "up" | "down") => {
      const current = state.invoiceLines.find((line) => line.id === id);
      if (!current) return;
      const siblings = state.invoiceLines
        .filter((line) => line.invoiceId === current.invoiceId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const index = siblings.findIndex((line) => line.id === id);
      const swap = direction === "up" ? siblings[index - 1] : siblings[index + 1];
      if (!swap) return;
      const currentOrder = current.sortOrder === swap.sortOrder ? index : current.sortOrder;
      const swapOrder =
        current.sortOrder === swap.sortOrder
          ? direction === "up"
            ? index - 1
            : index + 1
          : swap.sortOrder;
      await updateInvoiceLine(current.id, { sortOrder: swapOrder });
      await updateInvoiceLine(swap.id, { sortOrder: currentOrder });
    },
    [state.invoiceLines, updateInvoiceLine],
  );

  const addQbReviewComment = useCallback(
    async (input: {
      kind: QbReviewKind;
      recordId: string;
      body: string;
      intent?: QbReviewIntent;
      mentionedStaffIds?: string[];
    }) => {
      const body = input.body.trim();
      if (!body) {
        toast.error("Write a note first.");
        return null;
      }
      const mentionedStaffIds = [...new Set((input.mentionedStaffIds ?? []).filter(Boolean))];
      const comment: QbReviewComment = {
        id: crypto.randomUUID(),
        kind: input.kind,
        recordId: input.recordId,
        body,
        intent: input.intent ?? "comment",
        authorStaffId: user.staffId,
        authorName: user.name,
        mentionedStaffIds,
        createdAt: new Date().toISOString(),
      };
      const apply = (saved: QbReviewComment) =>
        setState((prev) => ({
          ...prev,
          qbReviewComments: [...(prev.qbReviewComments ?? []), saved],
        }));
      const tagged = state.staff.filter((member) => mentionedStaffIds.includes(member.id));
      const notify = (saved: QbReviewComment) => {
        if (tagged.length === 0) return saved;
        toast.success(
          tagged.length === 1
            ? `${tagged[0].name} will see this on Home and on the file.`
            : `Tagged ${tagged.map((member) => member.name.split(" ")[0]).join(", ")}.`,
        );
        return saved;
      };
      const supabase = maybeClient();
      if (!supabase) {
        apply(comment);
        return notify(comment);
      }
      const payload = {
        id: comment.id,
        company_id: user.companyId,
        kind: comment.kind,
        record_id: comment.recordId,
        body: comment.body,
        intent: comment.intent,
        author_staff_id: comment.authorStaffId,
        author_name: comment.authorName,
        mentioned_staff_ids: comment.mentionedStaffIds,
      };
      let { data, error } = await supabase.from("qb_review_comments").insert(payload).select("*").single();
      if (error && isMissingQbReviewMentions(error)) {
        toast.message(missingQbReviewMentionsMessage());
        const retry = await supabase
          .from("qb_review_comments")
          .insert({
            id: comment.id,
            company_id: user.companyId,
            kind: comment.kind,
            record_id: comment.recordId,
            body: comment.body,
            intent: comment.intent,
            author_staff_id: comment.authorStaffId,
            author_name: comment.authorName,
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        if (isMissingQbReview(error)) {
          toast.message(missingQbReviewMessage());
          apply(comment);
          return notify(comment);
        }
        toast.error(error.message);
        return null;
      }
      if (!data) {
        apply(comment);
        return notify(comment);
      }
      const saved = mapQbReviewComment(data);
      const kept = { ...saved, mentionedStaffIds: saved.mentionedStaffIds.length ? saved.mentionedStaffIds : mentionedStaffIds };
      apply(kept);
      if (kept.mentionedStaffIds.length > 0) {
        void requestFileMentionEmail({
          commentId: kept.id,
          mentionedStaffIds: kept.mentionedStaffIds,
        });
      }
      return notify(kept);
    },
    [state.staff, user.companyId, user.name, user.staffId],
  );

  const ensureVendorProfile = useCallback(
    async (name: string) => {
      const display = vendorProfileName(name);
      if (!display) {
        toast.error("Enter a vendor or trade name.");
        return null;
      }
      const existing = findVendorProfile(bookRef.current.vendorProfiles ?? [], { name: display });
      if (existing) return existing;
      const profile = fillVendorProfile({
        id: crypto.randomUUID(),
        name: display,
        updatedBy: user.name,
      });
      const apply = (saved: VendorProfile) =>
        setState((prev) => ({
          ...prev,
          vendorProfiles: [saved, ...(prev.vendorProfiles ?? [])],
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply(profile);
        return profile;
      }
      const { data, error } = await supabase
        .from("vendor_profiles")
        .insert({
          id: profile.id,
          company_id: user.companyId,
          name: profile.name,
          name_key: profile.nameKey,
          notes: profile.notes,
          updated_by: profile.updatedBy,
          updated_at: profile.updatedAt,
          created_at: profile.createdAt,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (error && isMissingVendorProfiles(error)) {
          toast.message(missingVendorProfilesMessage());
          apply(profile);
          return profile;
        }
        if (error?.code === "23505") {
          const found = await supabase
            .from("vendor_profiles")
            .select("*")
            .eq("company_id", user.companyId)
            .eq("name_key", profile.nameKey)
            .maybeSingle();
          if (found.data) {
            const saved = mapVendorProfile(found.data);
            apply(saved);
            return saved;
          }
        }
        toast.error(error?.message ?? "Could not save the vendor profile.");
        return null;
      }
      const saved = mapVendorProfile(data);
      apply(saved);
      return saved;
    },
    [user.companyId, user.name],
  );

  const updateVendorProfileNotes = useCallback(
    async (name: string, notes: string) => {
      const profile = await ensureVendorProfile(name);
      if (!profile) return null;
      const next = fillVendorProfile({
        ...profile,
        notes,
        updatedBy: user.name,
        updatedAt: new Date().toISOString(),
      });
      const apply = () =>
        setState((prev) => ({
          ...prev,
          vendorProfiles: (prev.vendorProfiles ?? []).map((item) => (item.id === next.id ? next : item)),
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply();
        return next;
      }
      const { data, error } = await supabase
        .from("vendor_profiles")
        .update({
          notes: next.notes,
          updated_by: next.updatedBy,
          updated_at: next.updatedAt,
        })
        .eq("id", next.id)
        .select("*")
        .single();
      if (error) {
        if (isMissingVendorProfiles(error)) {
          toast.message(missingVendorProfilesMessage());
          apply();
          return next;
        }
        toast.error(error.message);
        return null;
      }
      const saved = data ? mapVendorProfile(data) : next;
      setState((prev) => ({
        ...prev,
        vendorProfiles: (prev.vendorProfiles ?? []).map((item) => (item.id === saved.id ? saved : item)),
      }));
      return saved;
    },
    [ensureVendorProfile, user.name],
  );

  const addVendorFeedback = useCallback(
    async (name: string, body: string) => {
      const text = body.trim();
      if (!text) {
        toast.error("Write the feedback first.");
        return null;
      }
      const profile = await ensureVendorProfile(name);
      if (!profile) return null;
      const item = fillVendorFeedback({
        id: crypto.randomUUID(),
        profileId: profile.id,
        body: text,
        createdBy: user.name,
      });
      const apply = (saved: VendorFeedback) =>
        setState((prev) => ({
          ...prev,
          vendorFeedback: [saved, ...(prev.vendorFeedback ?? [])],
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply(item);
        return item;
      }
      const { data, error } = await supabase
        .from("vendor_feedback")
        .insert({
          id: item.id,
          company_id: user.companyId,
          profile_id: item.profileId,
          body: item.body,
          created_by: item.createdBy,
          created_at: item.createdAt,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (error && isMissingVendorProfiles(error)) {
          toast.message(missingVendorProfilesMessage());
          apply(item);
          return item;
        }
        toast.error(error?.message ?? "Could not save the feedback.");
        return null;
      }
      const saved = mapVendorFeedback(data);
      apply(saved);
      return saved;
    },
    [ensureVendorProfile, user.companyId, user.name],
  );

  const removeVendorFeedback = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        vendorFeedback: (prev.vendorFeedback ?? []).filter((item) => item.id !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("vendor_feedback").delete().eq("id", id);
    if (error) {
      if (isMissingVendorProfiles(error)) {
        toast.message(missingVendorProfilesMessage());
        apply();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const addVendorPrice = useCallback(
    async (name: string, input: { name: string; unit?: string; unitCost?: number; notes?: string }) => {
      const profile = await ensureVendorProfile(name);
      if (!profile) return;
      const sortOrder =
        Math.max(0, ...(bookRef.current.vendorPrices ?? []).filter((item) => item.profileId === profile.id).map((item) => item.sortOrder)) +
        1;
      const item = fillVendorPrice({
        id: crypto.randomUUID(),
        profileId: profile.id,
        name: input.name,
        unit: input.unit,
        unitCost: input.unitCost,
        notes: input.notes,
        sortOrder,
      });
      const apply = (saved: VendorPrice) =>
        setState((prev) => ({
          ...prev,
          vendorPrices: [...(prev.vendorPrices ?? []), saved],
        }));
      const supabase = maybeClient();
      if (!supabase) {
        apply(item);
        return item;
      }
      const { data, error } = await supabase
        .from("vendor_prices")
        .insert({
          id: item.id,
          company_id: user.companyId,
          profile_id: item.profileId,
          name: item.name,
          unit: item.unit,
          unit_cost: item.unitCost,
          notes: item.notes,
          sort_order: item.sortOrder,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (error && isMissingVendorProfiles(error)) {
          toast.message(missingVendorProfilesMessage());
          apply(item);
          return item;
        }
        toast.error(error?.message ?? "Could not save the price.");
        return;
      }
      const saved = mapVendorPrice(data);
      apply(saved);
      return saved;
    },
    [ensureVendorProfile, user.companyId],
  );

  const updateVendorPrice = useCallback(async (id: string, patch: Partial<VendorPrice>) => {
    const current = (bookRef.current.vendorPrices ?? []).find((item) => item.id === id);
    const next = current ? fillVendorPrice({ ...current, ...patch }) : null;
    const apply = () =>
      setState((prev) => ({
        ...prev,
        vendorPrices: (prev.vendorPrices ?? []).map((item) =>
          item.id === id ? fillVendorPrice({ ...item, ...patch }) : item,
        ),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("vendor_prices").update({
      ...(patch.name !== undefined ? { name: next?.name } : {}),
      ...(patch.unit !== undefined ? { unit: next?.unit } : {}),
      ...(patch.unitCost !== undefined ? { unit_cost: next?.unitCost } : {}),
      ...(patch.notes !== undefined ? { notes: next?.notes } : {}),
    }).eq("id", id);
    if (error) {
      if (isMissingVendorProfiles(error)) {
        toast.message(missingVendorProfilesMessage());
        apply();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const removeVendorPrice = useCallback(async (id: string) => {
    const apply = () =>
      setState((prev) => ({
        ...prev,
        vendorPrices: (prev.vendorPrices ?? []).filter((item) => item.id !== id),
      }));
    const supabase = maybeClient();
    if (!supabase) {
      apply();
      return;
    }
    const { error } = await supabase.from("vendor_prices").delete().eq("id", id);
    if (error) {
      if (isMissingVendorProfiles(error)) {
        toast.message(missingVendorProfilesMessage());
        apply();
        return;
      }
      toast.error(error.message);
      return;
    }
    apply();
  }, []);

  const persistCalendar = useCallback(
    (accounts: CalendarAccount[], shares: CalendarShare[]) => {
      if (!isSupabaseConfigured()) {
        writeLocalCalendar({ calendarAccounts: accounts, calendarShares: shares });
      }
    },
    []
  );

  const persistTraining = useCallback(
    (progress: TrainingProgress[], bulletins: TrainingBulletin[]) => {
      if (!isSupabaseConfigured()) {
        writeLocalTraining({ trainingProgress: progress, trainingBulletins: bulletins });
      }
    },
    []
  );

  const warnMissingGuestInviteColumns = useCallback(() => {
    if (guestInviteColumnWarned.current) return;
    guestInviteColumnWarned.current = true;
    toast.message(missingScheduleGuestInvitesMessage());
  }, []);

  const dispatchColumnWarned = useRef(false);
  const warnMissingDispatchColumns = useCallback(() => {
    if (dispatchColumnWarned.current) return;
    dispatchColumnWarned.current = true;
    toast.message(missingScheduleDispatchMessage());
  }, []);

  const organizationRoster = useCallback(
    () => ({
      staffEmails: bookRef.current.staff.map((member) => member.email),
    }),
    [],
  );

  const stampGoogleInvite = useCallback(
    async (event: ScheduleEvent, googleEventId: string, organizerStaffId: string | null) => {
      const stamped: ScheduleEvent = { ...event, googleEventId, googleOrganizerStaffId: organizerStaffId };
      setState((prev) => ({
        ...prev,
        events: prev.events.map((item) => (item.id === event.id ? { ...item, googleEventId, googleOrganizerStaffId: organizerStaffId } : item)),
      }));
      bookRef.current = {
        ...bookRef.current,
        events: bookRef.current.events.map((item) =>
          item.id === event.id ? { ...item, googleEventId, googleOrganizerStaffId: organizerStaffId } : item,
        ),
      };
      const supabase = maybeClient();
      if (!supabase) return stamped;
      const { error } = await supabase
        .from("schedule_events")
        .update({
          google_event_id: googleEventId,
          google_organizer_staff_id: organizerStaffId,
        })
        .eq("id", event.id);
      if (error && isMissingScheduleGuestInvites(error)) warnMissingGuestInviteColumns();
      else if (error) toast.error(error.message);
      return stamped;
    },
    [warnMissingGuestInviteColumns],
  );

  const pushExternalCalendarInvite = useCallback(
    async (before: ScheduleEvent | null, event: ScheduleEvent, mode: "save" | "delete") => {
      const roster = organizationRoster();
      const outside = externalInvitees(event.guestEmails ?? [], roster);
      const hasGoogle = Boolean(event.googleEventId);
      const shouldSync = shouldPushEventToGoogle(event) || outside.length > 0 || hasGoogle;
      if (mode === "save" && !shouldSync) return event;
      if (mode === "delete" && !hasGoogle) return event;
      if (mode === "save" && !eventTimesAreInvitable(event.startsAt, event.endsAt)) {
        if (outside.length > 0 || shouldPushEventToGoogle(event)) {
          toast.message("Set an end time after the start so Google Calendar can sync.");
        }
        return event;
      }
      const staffId =
        event.googleOrganizerStaffId ||
        event.assigneeStaffId ||
        user.staffId;
      if (!staffId) {
        if (outside.length > 0 || shouldPushEventToGoogle(event)) {
          toast.message("Connect Google Calendar on this seat to sync the event.");
        }
        return event;
      }
      const previousOutside = externalInvitees(before?.guestEmails ?? [], roster);
      const guestsChanged =
        previousOutside.length !== outside.length ||
        previousOutside.some((email) => !outside.includes(email));
      const keepOnGoogle = mode === "save" && (outside.length > 0 || shouldPushEventToGoogle(event));
      const result = await postExternalCalendarInvite({
        staffId,
        googleEventId: event.googleEventId || "",
        cancel: mode === "delete" || !keepOnGoogle,
        title: event.title,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        location: event.location,
        notes: event.notes,
        guestEmails: event.guestEmails ?? [],
        sendUpdates: mode === "delete" || guestsChanged || !event.googleEventId ? "all" : "none",
      }).catch(() => null);
      if (!result) {
        toast.message("Could not reach Google Calendar to send the invite.");
        return event;
      }
      if (result.error) {
        toast.message(result.error);
        return event;
      }
      if (result.warning) toast.message(result.warning);
      else if (result.cancelled && before?.googleEventId) {
        toast.message("Cancelled the Google Calendar invite.");
      } else if (mode === "save") {
        const previous = new Set(previousOutside);
        const added = result.sent.filter((email) => !before || !previous.has(email));
        if (added.length) toast.success(inviteSentCopy(added));
        if (result.truncated > 0) {
          toast.message(`Only the first ${MAX_EXTERNAL_INVITEES} people outside the company were invited.`);
        }
      }
      if (mode === "delete") return event;
      const nextId = result.googleEventId;
      const organizer = nextId ? result.organizerStaffId : null;
      if ((event.googleEventId ?? "") === nextId && (event.googleOrganizerStaffId ?? null) === organizer) {
        return event;
      }
      return stampGoogleInvite(event, nextId, organizer);
    },
    [organizationRoster, stampGoogleInvite, user.staffId],
  );

  const addScheduleEvent = useCallback(
    async (input: Omit<ScheduleEvent, "id">) => {
      const supabase = requireClient();
      if (!supabase) {
        const event: ScheduleEvent = {
          ...input,
          id: crypto.randomUUID(),
          guestEmails: input.guestEmails ?? [],
          googleEventId: input.googleEventId ?? "",
          googleOrganizerStaffId: input.googleOrganizerStaffId ?? null,
          assigneeStaffId: input.assigneeStaffId ?? null,
          teamId: input.teamId ?? null,
          reminderHoursBefore: input.reminderHoursBefore ?? 24,
          customerRemindedAt: input.customerRemindedAt ?? null,
          syncToGoogle: input.syncToGoogle ?? false,
        };
        setState((prev) => ({ ...prev, events: [...prev.events, event] }));
        void recordCompanyAudit({
          entityType: "schedule_event",
          entityId: event.id,
          action: "created",
          after: event,
          label: event.title,
          relatedJobId: event.jobId,
          relatedOpportunityId: event.opportunityId,
        });
        queueAppointmentScheduled(event);
        await moveScheduledInspection(event);
        void pushExternalCalendarInvite(null, event, "save");
        return event;
      }
      const inserted = await supabase
        .from("schedule_events")
        .insert({
          company_id: user.companyId,
          ...scheduleEventWrite(input),
        })
        .select("*")
        .single();
      let data = inserted.data;
      let error = inserted.error;
      if (error && isMissingScheduleDispatch(error)) {
        warnMissingDispatchColumns();
        const retryDispatch = await supabase
          .from("schedule_events")
          .insert({
            company_id: user.companyId,
            ...scheduleEventWriteCore(input),
          })
          .select("*")
          .single();
        data = retryDispatch.data;
        error = retryDispatch.error;
      }
      if (error && isMissingScheduleGuestInvites(error)) {
        warnMissingGuestInviteColumns();
        const retry = await supabase
          .from("schedule_events")
          .insert({
            company_id: user.companyId,
            ...scheduleEventWriteWithoutGuests(input),
          })
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not add the event.");
        throw error ?? new Error("Could not add the event.");
      }
      const event = withGuestFields(mapScheduleEvent(data), input);
      setState((prev) => ({ ...prev, events: [...prev.events, event] }));
      void recordCompanyAudit({
        entityType: "schedule_event",
        entityId: event.id,
        action: "created",
        after: event,
        label: event.title,
        relatedJobId: event.jobId,
        relatedOpportunityId: event.opportunityId,
      });
      queueAppointmentScheduled(event);
      await moveScheduledInspection(event);
      void pushExternalCalendarInvite(null, event, "save");
      return event;
    },
    [
      moveScheduledInspection,
      pushExternalCalendarInvite,
      recordCompanyAudit,
      user.companyId,
      warnMissingDispatchColumns,
      warnMissingGuestInviteColumns,
    ]
  );

  const updateScheduleEvent = useCallback(
    async (id: string, patch: Partial<Omit<ScheduleEvent, "id">>) => {
      const current =
        bookRef.current.events.find((event) => event.id === id) ??
        state.events.find((event) => event.id === id);
      if (!current) throw new Error("Event not found.");
      const next: ScheduleEvent = { ...current, ...patch, id };
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          events: prev.events.map((event) => (event.id === id ? next : event)),
        }));
        void recordCompanyAudit({
          entityType: "schedule_event",
          entityId: id,
          action: "updated",
          before: current,
          after: next,
          label: next.title,
          relatedJobId: next.jobId,
          relatedOpportunityId: next.opportunityId,
        });
        await moveScheduledInspection(next);
        return pushExternalCalendarInvite(current, next, "save");
      }
      const updated = await supabase
        .from("schedule_events")
        .update(scheduleEventWrite(next))
        .eq("id", id)
        .select("*")
        .single();
      let data = updated.data;
      let error = updated.error;
      if (error && isMissingScheduleDispatch(error)) {
        warnMissingDispatchColumns();
        const retryDispatch = await supabase
          .from("schedule_events")
          .update(scheduleEventWriteCore(next))
          .eq("id", id)
          .select("*")
          .single();
        data = retryDispatch.data;
        error = retryDispatch.error;
      }
      if (error && isMissingScheduleGuestInvites(error)) {
        warnMissingGuestInviteColumns();
        const retry = await supabase
          .from("schedule_events")
          .update(scheduleEventWriteWithoutGuests(next))
          .eq("id", id)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not update the event.");
        throw error ?? new Error("Could not update the event.");
      }
      const event = withGuestFields(mapScheduleEvent(data), next);
      setState((prev) => ({
        ...prev,
        events: prev.events.map((item) => (item.id === id ? event : item)),
      }));
      void recordCompanyAudit({
        entityType: "schedule_event",
        entityId: id,
        action: "updated",
        before: current,
        after: event,
        label: event.title,
        relatedJobId: event.jobId,
        relatedOpportunityId: event.opportunityId,
      });
      await moveScheduledInspection(event);
      return pushExternalCalendarInvite(current, event, "save");
    },
    [
      moveScheduledInspection,
      pushExternalCalendarInvite,
      recordCompanyAudit,
      state.events,
      warnMissingDispatchColumns,
      warnMissingGuestInviteColumns,
    ],
  );

  const deleteScheduleEvent = useCallback(
    async (id: string) => {
      const current =
        bookRef.current.events.find((event) => event.id === id) ??
        state.events.find((event) => event.id === id);
      if (!current) return;
      const supabase = requireClient();
      if (!supabase) {
        setState((prev) => ({
          ...prev,
          events: prev.events.filter((event) => event.id !== id),
        }));
        void recordCompanyAudit({
          entityType: "schedule_event",
          entityId: id,
          action: "deleted",
          before: current,
          label: current.title,
          relatedJobId: current.jobId,
          relatedOpportunityId: current.opportunityId,
        });
        await pushExternalCalendarInvite(current, current, "delete");
        return;
      }
      const { error } = await supabase.from("schedule_events").delete().eq("id", id);
      if (error) {
        toast.error(error.message);
        throw error;
      }
      setState((prev) => ({
        ...prev,
        events: prev.events.filter((event) => event.id !== id),
      }));
      void recordCompanyAudit({
        entityType: "schedule_event",
        entityId: id,
        action: "deleted",
        before: current,
        label: current.title,
        relatedJobId: current.jobId,
        relatedOpportunityId: current.opportunityId,
      });
      await pushExternalCalendarInvite(current, current, "delete");
    },
    [pushExternalCalendarInvite, recordCompanyAudit, state.events],
  );

  syncMaterialOrderDeliveryRef.current = (order) => {
    const previous = materialOrderSyncsRef.current.get(order.id) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        const book = bookRef.current;
        const job = book.jobs.find((item) => item.id === order.jobId);
        const calendarOrder = order.onCalendar === false ? { ...order, neededBy: null } : order;
        const eventId = await applyMaterialOrderDeliverySync({
          order: calendarOrder,
          events: book.events,
          existingId: materialOrderEventIdsRef.current.get(order.id),
          location: job ? jobAddress(job) : "",
          assignee: job?.projectManager || user.name,
          opportunityId: job?.opportunityId ?? null,
          clientId: job?.clientId ?? null,
          add: async (draft) => {
            const created = await addScheduleEvent(draft);
            if (!bookRef.current.events.some((event) => event.id === created.id)) {
              bookRef.current = { ...bookRef.current, events: [...bookRef.current.events, created] };
            }
            return created;
          },
          update: async (id, draft) => {
            await updateScheduleEvent(id, draft);
          },
          remove: deleteScheduleEvent,
        });
        if (eventId) materialOrderEventIdsRef.current.set(order.id, eventId);
        else materialOrderEventIdsRef.current.delete(order.id);
      });
    materialOrderSyncsRef.current.set(
      order.id,
      next.then(() => undefined).catch(() => undefined),
    );
  };

  const upsertAccount = useCallback(
    async (account: CalendarAccount) => {
      setState((prev) => {
        const exists = prev.calendarAccounts.some((item) => item.staffId === account.staffId);
        const calendarAccounts = exists
          ? prev.calendarAccounts.map((item) => (item.staffId === account.staffId ? account : item))
          : [...prev.calendarAccounts, account];
        persistCalendar(calendarAccounts, prev.calendarShares);
        return { ...prev, calendarAccounts };
      });
      const supabase = requireClient();
      if (!supabase || !user.companyId || user.companyId === "local") return;
      const { error } = await supabase.from("calendar_accounts").upsert(
        {
          company_id: user.companyId,
          staff_id: account.staffId,
          google_email: account.googleEmail,
          google_calendar_id: account.calendarId,
          linked: account.linked,
          linked_at: account.linkedAt,
          share_with_team: account.shareWithTeam,
          source: account.source,
        },
        { onConflict: "company_id,staff_id" }
      );
      if (error) toast.error(error.message);
    },
    [persistCalendar, user.companyId]
  );

  const linkDemoCalendar = useCallback(async () => {
    const staffId = user.staffId;
    if (!staffId) return;
    const current = accountForStaff(state.calendarAccounts, staffId);
    await upsertAccount({
      ...current,
      staffId,
      googleEmail: demoGoogleEmail(user.name),
      calendarId: "primary",
      linked: true,
      linkedAt: new Date().toISOString(),
      source: "demo",
    });
    toast.success("Demo Google Calendar linked.");
  }, [state.calendarAccounts, upsertAccount, user.name, user.staffId]);

  const markCalendarLinked = useCallback(
    async (staffId: string, googleEmail: string, source: "google" | "demo") => {
      const current = accountForStaff(state.calendarAccounts, staffId);
      await upsertAccount({
        ...current,
        staffId,
        googleEmail,
        linked: true,
        linkedAt: new Date().toISOString(),
        source,
      });
    },
    [state.calendarAccounts, upsertAccount]
  );

  const disconnectCalendar = useCallback(async () => {
    const staffId = user.staffId;
    if (!staffId) return;
    try {
      await fetch("/api/google/calendar/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId }),
      });
    } catch {
      // Local demo still unlinks below.
    }
    const current = accountForStaff(state.calendarAccounts, staffId);
    await upsertAccount({
      ...current,
      googleEmail: "",
      linked: false,
      linkedAt: null,
      source: "demo",
    });
    toast.message("Google Calendar disconnected.");
  }, [state.calendarAccounts, upsertAccount, user.staffId]);

  const upsertGmailAccount = useCallback(
    async (account: GmailAccount) => {
      setState((prev) => {
        const exists = prev.gmailAccounts.some((item) => item.staffId === account.staffId);
        const gmailAccounts = exists
          ? prev.gmailAccounts.map((item) => (item.staffId === account.staffId ? { ...item, ...account } : item))
          : [...prev.gmailAccounts, account];
        return { ...prev, gmailAccounts };
      });
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") return account;
      if (!looksLikeUuid(account.staffId)) return account;
      const { data, error } = await supabase
        .from("gmail_accounts")
        .upsert(
          {
            company_id: user.companyId,
            staff_id: account.staffId,
            google_email: account.googleEmail,
            linked: account.linked,
            linked_at: account.linkedAt,
            source: account.source,
          },
          { onConflict: "company_id,staff_id" },
        )
        .select("*")
        .single();
      if (error) {
        if (isMissingGmail(error)) toast.message(missingGmailMessage());
        else toast.error(error.message);
        return account;
      }
      if (!data) return account;
      const saved = mapGmailAccount(data);
      setState((prev) => ({
        ...prev,
        gmailAccounts: prev.gmailAccounts.map((item) => (item.staffId === saved.staffId ? saved : item)),
      }));
      return saved;
    },
    [user.companyId],
  );

  const mergeGmailMessages = useCallback((messages: GmailMessage[]) => {
    setState((prev) => {
      const incomingIds = new Set(messages.map((item) => item.gmailId));
      const accountIds = new Set(messages.map((item) => item.accountId).filter(Boolean));
      const kept = prev.gmailMessages.filter(
        (item) => !accountIds.has(item.accountId) || !incomingIds.has(item.gmailId),
      );
      const byGmail = new Map(kept.map((item) => [`${item.accountId}:${item.gmailId}`, item]));
      for (const message of messages) {
        byGmail.set(`${message.accountId}:${message.gmailId}`, message);
      }
      return { ...prev, gmailMessages: [...byGmail.values()] };
    });
  }, []);

  const markGmailLinked = useCallback(
    async (staffId: string, googleEmail: string, source: "google" | "demo") => {
      const current = state.gmailAccounts.find((item) => item.staffId === staffId);
      await upsertGmailAccount({
        id: current?.id || crypto.randomUUID(),
        staffId,
        googleEmail,
        linked: true,
        linkedAt: new Date().toISOString(),
        source,
      });
    },
    [state.gmailAccounts, upsertGmailAccount],
  );

  const disconnectGmail = useCallback(async () => {
    const staffId = user.staffId;
    if (!staffId) return;
    try {
      await fetch("/api/google/gmail/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staffId }),
      });
    } catch {
      // Local demo still unlinks below.
    }
    const current = state.gmailAccounts.find((item) => item.staffId === staffId);
    if (current) {
      await upsertGmailAccount({
        ...current,
        googleEmail: "",
        linked: false,
        linkedAt: null,
        source: "demo",
      });
    }
    toast.message("Gmail disconnected.");
  }, [state.gmailAccounts, upsertGmailAccount, user.staffId]);

  const loadSampleInbox = useCallback(async () => {
    const staffId = user.staffId;
    if (!staffId) return;
    const existing = state.gmailAccounts.find((item) => item.staffId === staffId);
    const account = await upsertGmailAccount({
      id: existing?.id || crypto.randomUUID(),
      staffId,
      googleEmail: existing?.googleEmail || "demo@northlineco.com",
      linked: true,
      linkedAt: new Date().toISOString(),
      source: "demo",
    });
    if (state.gmailMessages.some((item) => item.accountId === account.id)) {
      toast.message("Sample inbox is already loaded.");
      return;
    }
    const samples = sampleGmailMessages({
      accountId: account.id,
      contacts: state.contacts,
      jobs: state.jobs,
      opportunities: state.opportunities,
    });
    const supabase = maybeClient();
    if (!supabase || !user.companyId || user.companyId === "local") {
      setState((prev) => ({ ...prev, gmailMessages: [...samples, ...prev.gmailMessages] }));
      toast.success("Sample inbox loaded. Tag a thread to a job.");
      return;
    }
    const rows = samples.map((message) => ({
      id: message.id,
      company_id: user.companyId,
      account_id: account.id,
      gmail_id: message.gmailId,
      thread_id: message.threadId,
      from_name: message.fromName,
      from_email: message.fromEmail,
      to_email: message.toEmail,
      cc_email: message.ccEmail,
      subject: message.subject,
      snippet: message.snippet,
      body_text: message.bodyText,
      received_at: message.receivedAt,
      direction: message.direction,
      job_id: looksLikeUuid(message.jobId) ? message.jobId : null,
      contact_id: looksLikeUuid(message.contactId) ? message.contactId : null,
      related_contact_ids: (message.relatedContactIds ?? []).filter((id) => looksLikeUuid(id)),
    }));
    const { data, error } = await supabase.from("gmail_messages").insert(rows).select("*");
    if (error) {
      if (isMissingGmail(error)) toast.message(missingGmailMessage());
      else toast.error(error.message);
      setState((prev) => ({ ...prev, gmailMessages: [...samples, ...prev.gmailMessages] }));
      return;
    }
    const saved = (data ?? []).map(mapGmailMessage);
    setState((prev) => ({ ...prev, gmailMessages: [...saved, ...prev.gmailMessages] }));
    toast.success("Sample inbox loaded. Tag a thread to a job.");
  }, [
    state.contacts,
    state.gmailAccounts,
    state.gmailMessages,
    state.jobs,
    state.opportunities,
    upsertGmailAccount,
    user.companyId,
    user.staffId,
  ]);

  const tagGmailThread = useCallback(
    async (threadId: string, jobId: string | null) => {
      const thread = state.gmailMessages.filter((item) => (item.threadId || item.id) === threadId);
      if (thread.length === 0) return;
      const previousJobId = [...thread].reverse().find((item) => item.jobId)?.jobId ?? null;
      const ids = thread.map((item) => item.id);
      setState((prev) => ({
        ...prev,
        gmailMessages: prev.gmailMessages.map((item) =>
          ids.includes(item.id) ? { ...item, jobId } : item,
        ),
      }));
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        const { error } = await supabase
          .from("gmail_messages")
          .update({ job_id: looksLikeUuid(jobId) ? jobId : null })
          .in("id", ids.filter((id) => looksLikeUuid(id)));
        if (error) {
          if (isMissingGmail(error)) toast.message(missingGmailMessage());
          else toast.error(error.message);
        }
      }
      if (jobId && jobId !== previousJobId) {
        const latest = [...thread].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
        const contact = latest.contactId
          ? state.contacts.find((item) => item.id === latest.contactId)
          : undefined;
        await addActivity({
          entityType: "job",
          entityId: jobId,
          type: "email",
          body: emailActivityBody(latest, contact?.name),
        });
      }
      if (jobId) toast.success("Tagged to the job.");
      else toast.message("Removed job tag.");
    },
    [addActivity, state.contacts, state.gmailMessages, user.companyId],
  );

  const tagGmailPeople = useCallback(
    async (threadId: string, input: { contactId?: string | null; relatedContactIds?: string[] }) => {
      const thread = state.gmailMessages.filter((item) => (item.threadId || item.id) === threadId);
      if (thread.length === 0) return;
      const ids = thread.map((item) => item.id);
      const contactId = input.contactId === undefined ? undefined : input.contactId;
      const relatedContactIds = input.relatedContactIds;
      setState((prev) => ({
        ...prev,
        gmailMessages: prev.gmailMessages.map((item) =>
          ids.includes(item.id)
            ? {
                ...item,
                contactId: contactId === undefined ? item.contactId : contactId,
                relatedContactIds: relatedContactIds ?? item.relatedContactIds,
              }
            : item,
        ),
      }));
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") return;
      const patch: { contact_id?: string | null; related_contact_ids?: string[] } = {};
      if (contactId !== undefined) patch.contact_id = looksLikeUuid(contactId) ? contactId : null;
      if (relatedContactIds)
        patch.related_contact_ids = relatedContactIds.filter((id) => looksLikeUuid(id));
      if (Object.keys(patch).length === 0) return;
      const { error } = await supabase
        .from("gmail_messages")
        .update(patch)
        .in(
          "id",
          ids.filter((id) => looksLikeUuid(id)),
        );
      if (error) {
        if (isMissingGmail(error)) toast.message(missingGmailMessage());
        else toast.error(error.message);
      }
    },
    [state.gmailMessages, user.companyId],
  );

  const sendGmailMessage = useCallback(
    async (input: {
      to: string;
      subject: string;
      body: string;
      threadId?: string | null;
      jobId?: string | null;
      contactId?: string | null;
    }) => {
      const to = input.to.trim();
      const subject = input.subject.trim();
      const sender = state.staff.find((item) => item.id === user.staffId);
      const body = appendEmailSignature(
        input.body,
        resolveEmailSignature(companySettings, sender),
      ).trim();
      if (!to.includes("@") || !subject || !body) {
        toast.error("Add a recipient, subject, and message.");
        return { ok: false };
      }
      const account = state.gmailAccounts.find((item) => item.staffId === user.staffId);
      if (!account?.linked) {
        toast.error("Connect Gmail for this seat, or load the sample inbox.");
        return { ok: false };
      }
      let gmailId = `local_${crypto.randomUUID()}`;
      let threadId = input.threadId?.trim() || gmailId;
      const office = account.googleEmail || user.name;
      if (account.source === "google") {
        const response = await fetch("/api/google/gmail/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            staffId: user.staffId,
            fromName: user.name,
            to,
            subject,
            body,
            threadId: input.threadId || undefined,
          }),
        });
        const json = (await response.json()) as { error?: string; gmailId?: string; threadId?: string };
        if (!response.ok) {
          toast.error(json.error || "Could not send that email.");
          return { ok: false };
        }
        gmailId = json.gmailId || gmailId;
        threadId = json.threadId || threadId;
      }
      const tags = tagsFromAddresses(state.contacts, [to]);
      const contactId = input.contactId || tags.contactId;
      const message = {
        id: crypto.randomUUID(),
        accountId: account.id,
        gmailId,
        threadId,
        fromName: user.name,
        fromEmail: office,
        toEmail: to,
        ccEmail: "",
        subject,
        snippet: body.slice(0, 180),
        bodyText: body,
        receivedAt: new Date().toISOString(),
        direction: "outbound" as const,
        jobId: input.jobId || null,
        contactId,
        relatedContactIds: tags.relatedContactIds,
      };
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") {
        setState((prev) => ({ ...prev, gmailMessages: [message, ...prev.gmailMessages] }));
      } else {
        const { data, error } = await supabase
          .from("gmail_messages")
          .insert({
            id: message.id,
            company_id: user.companyId,
            account_id: account.id,
            gmail_id: message.gmailId,
            thread_id: message.threadId,
            from_name: message.fromName,
            from_email: message.fromEmail,
            to_email: message.toEmail,
            cc_email: message.ccEmail,
            subject: message.subject,
            snippet: message.snippet,
            body_text: message.bodyText,
            received_at: message.receivedAt,
            direction: message.direction,
            job_id: looksLikeUuid(message.jobId) ? message.jobId : null,
            contact_id: looksLikeUuid(message.contactId) ? message.contactId : null,
            related_contact_ids: message.relatedContactIds.filter((id) => looksLikeUuid(id)),
          })
          .select("*")
          .single();
        if (error) {
          if (isMissingGmail(error)) toast.message(missingGmailMessage());
          else toast.error(error.message);
          setState((prev) => ({ ...prev, gmailMessages: [message, ...prev.gmailMessages] }));
        } else if (data) {
          setState((prev) => ({ ...prev, gmailMessages: [mapGmailMessage(data), ...prev.gmailMessages] }));
        }
      }
      if (message.jobId) {
        const contact = contactId ? state.contacts.find((item) => item.id === contactId) : undefined;
        await addActivity({
          entityType: "job",
          entityId: message.jobId,
          type: "email",
          body: emailActivityBody(message, contact?.name),
        });
      }
      toast.success(account.source === "google" ? "Email sent." : "Saved to this inbox (sample send).");
      return { ok: true, threadId };
    },
    [addActivity, companySettings, state.contacts, state.gmailAccounts, state.staff, user.companyId, user.name, user.staffId],
  );

  const setShareWithTeam = useCallback(
    async (shareWithTeam: boolean) => {
      const staffId = user.staffId;
      if (!staffId) return;
      const current = accountForStaff(state.calendarAccounts, staffId);
      await upsertAccount({ ...current, staffId, shareWithTeam });
    },
    [state.calendarAccounts, upsertAccount, user.staffId]
  );

  const setCalendarShare = useCallback(
    async (viewerStaffId: string, shared: boolean) => {
      const ownerStaffId = user.staffId;
      if (!ownerStaffId || viewerStaffId === ownerStaffId) return;
      let nextShares: CalendarShare[] = [];
      setState((prev) => {
        const filtered = prev.calendarShares.filter(
          (share) => !(share.ownerStaffId === ownerStaffId && share.viewerStaffId === viewerStaffId)
        );
        nextShares = shared
          ? [...filtered, { ownerStaffId, viewerStaffId }]
          : filtered;
        persistCalendar(prev.calendarAccounts, nextShares);
        return { ...prev, calendarShares: nextShares };
      });
      const supabase = requireClient();
      if (!supabase || !user.companyId || user.companyId === "local") return;
      if (shared) {
        const { error } = await supabase.from("calendar_shares").insert({
          company_id: user.companyId,
          owner_staff_id: ownerStaffId,
          viewer_staff_id: viewerStaffId,
        });
        if (error && !error.message.toLowerCase().includes("duplicate")) toast.error(error.message);
      } else {
        const { error } = await supabase
          .from("calendar_shares")
          .delete()
          .eq("owner_staff_id", ownerStaffId)
          .eq("viewer_staff_id", viewerStaffId);
        if (error) toast.error(error.message);
      }
    },
    [persistCalendar, user.companyId, user.staffId]
  );

  const progressFor = useCallback(
    (staffId: string) => staffProgress(state.trainingProgress, staffId),
    [state.trainingProgress],
  );

  const upsertProgress = useCallback(
    async (next: TrainingProgress) => {
      setState((prev) => {
        const exists = prev.trainingProgress.some((item) => item.staffId === next.staffId);
        const trainingProgress = exists
          ? prev.trainingProgress.map((item) => (item.staffId === next.staffId ? next : item))
          : [...prev.trainingProgress, next];
        persistTraining(trainingProgress, prev.trainingBulletins);
        return { ...prev, trainingProgress };
      });
      const supabase = requireClient();
      if (!supabase || !user.companyId || user.companyId === "local") return;
      const { error } = await supabase.from("training_progress").upsert(
        {
          company_id: user.companyId,
          staff_id: next.staffId,
          read: next.read as Json,
          badges: next.badges as Json,
          attempts: next.attempts as unknown as Json,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id,staff_id" },
      );
      if (error) {
        const missing =
          error.message.includes("schema cache") ||
          error.code === "PGRST205" ||
          error.message.includes("Could not find the table");
        toast.error(
          missing
            ? "Run supabase/migrations/20260819240000_training.sql in the SQL editor, then try again."
            : error.message,
        );
      }
    },
    [persistTraining, user.companyId],
  );

  const markLessonRead = useCallback(
    async (chapterId: string, index: number) => {
      const staffId = user.staffId;
      if (!staffId) return;
      const key = lessonKey(chapterId, index);
      const current = staffProgress(state.trainingProgress, staffId);
      if (current.read[key]) return;
      await upsertProgress({
        ...current,
        read: { ...current.read, [key]: new Date().toISOString() },
      });
    },
    [state.trainingProgress, upsertProgress, user.staffId],
  );

  const submitQuiz = useCallback(
    async (input: {
      kind: QuizKind;
      chapterId: string | null;
      score: number;
      correct: number;
      total: number;
    }) => {
      const staffId = user.staffId;
      if (!staffId) {
        throw new Error("No seat is selected.");
      }
      const next = recordAttempt(staffProgress(state.trainingProgress, staffId), {
        kind: input.kind,
        chapterId: input.chapterId,
        score: input.score,
        correct: input.correct,
        total: input.total,
        createdAt: new Date().toISOString(),
      });
      await upsertProgress(next);
      return next;
    },
    [state.trainingProgress, upsertProgress, user.staffId],
  );

  const addTrainingBulletin = useCallback(
    async (title: string, body: string) => {
      const trimmedTitle = title.trim();
      const trimmedBody = body.trim();
      if (!trimmedTitle || !trimmedBody) {
        toast.error("A title and note are required.");
        return;
      }
      const bulletin: TrainingBulletin = {
        id: crypto.randomUUID(),
        title: trimmedTitle,
        body: trimmedBody,
        author: user.name,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => {
        const trainingBulletins = [bulletin, ...prev.trainingBulletins];
        persistTraining(prev.trainingProgress, trainingBulletins);
        return { ...prev, trainingBulletins };
      });
      const supabase = requireClient();
      if (!supabase || !user.companyId || user.companyId === "local") {
        toast.success("Training bulletin posted.");
        return;
      }
      const { data, error } = await supabase
        .from("training_bulletins")
        .insert({
          id: bulletin.id,
          company_id: user.companyId,
          title: bulletin.title,
          body: bulletin.body,
          author: bulletin.author,
          created_at: bulletin.createdAt,
        })
        .select("*")
        .single();
      if (error || !data) {
        const missing =
          error?.message.includes("schema cache") ||
          error?.code === "PGRST205" ||
          error?.message.includes("Could not find the table");
        toast.error(
          missing
            ? "Run supabase/migrations/20260819240000_training.sql in the SQL editor, then try again."
            : error?.message ?? "Could not post the bulletin.",
        );
        return;
      }
      setState((prev) => ({
        ...prev,
        trainingBulletins: prev.trainingBulletins.map((item) =>
          item.id === bulletin.id ? mapTrainingBulletin(data) : item,
        ),
      }));
      toast.success("Training bulletin posted.");
    },
    [persistTraining, user.companyId, user.name],
  );

  const addJobPhoto = useCallback(
    async (input: {
      jobId: string;
      caption: string;
      category: PhotoCategory;
      takenAt: string;
      imageUrl?: string;
      file?: File;
    }) => {
      const supabase = requireClient();
    if (!supabase) throw new Error("Connect a Supabase project to save.");
      let imageUrl = input.imageUrl?.trim() ?? "";
      let storagePath: string | null = null;
      if (input.file) {
        const ext = input.file.name.split(".").pop()?.toLowerCase() || "jpg";
        const relativePath = `${input.jobId}/${crypto.randomUUID()}.${ext}`;
        try {
          const uploaded = await uploadViaApi("job-photos", input.file, relativePath);
          storagePath = uploaded.path;
          imageUrl = uploaded.publicUrl;
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not upload the photo.");
          return null;
        }
      }
      if (!imageUrl) {
        toast.error("Add a photo file or an image URL.");
        return null;
      }
      let takenAt = input.takenAt;
      if (/^\d{4}-\d{2}-\d{2}$/.test(takenAt)) {
        takenAt =
          takenAt === localYmd(new Date()) ? new Date().toISOString() : `${takenAt}T12:00:00`;
      }
      const photographer = (effectiveStaff?.name || user.name).trim();
      const payload = {
        company_id: user.companyId,
        job_id: input.jobId,
        caption: input.caption,
        category: input.category,
        taken_at: takenAt,
        image_url: imageUrl,
        storage_path: storagePath,
        created_by: photographer,
      };
      let { data, error } = await supabase.from("job_photos").insert(payload).select("*").single();
      if (error && isMissingPhotoCreatedBy(error)) {
        const { created_by: _createdBy, ...without } = payload;
        const retry = await supabase.from("job_photos").insert(without).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingPhotoCreatedByMessage());
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not save the photo.");
        return null;
      }
      const mapped = mapJobPhoto(data);
      const photo = { ...mapped, createdBy: mapped.createdBy?.trim() || photographer };
      setState((prev) => ({
        ...prev,
        photos: [photo, ...prev.photos],
      }));
      void supabase.rpc("mark_onboarding_task", { p_task: "photo" });
      const job = state.jobs.find((item) => item.id === input.jobId);
      if (job && !job.primaryPhotoId) {
        await updateJob(input.jobId, { primaryPhotoId: photo.id }, { skipAudit: true });
      }
      void recordCompanyAudit({
        entityType: "photo",
        entityId: photo.id,
        action: "uploaded",
        after: photo,
        label: photo.caption?.trim() || "Photo",
        relatedJobId: photo.jobId,
      });
      return photo;
    },
    [effectiveStaff?.name, recordCompanyAudit, state.jobs, updateJob, user.companyId, user.name]
  );

  const updateJobPhoto = useCallback(
    async (id: string, input: { file: File }) => {
      const current = state.photos.find((photo) => photo.id === id);
      if (!current) {
        toast.error("That photo is no longer in the book.");
        return false;
      }
      const ext = input.file.name.split(".").pop()?.toLowerCase() || "jpg";
      const relativePath = `${current.jobId}/${crypto.randomUUID()}.${ext}`;
      let imageUrl = "";
      let storagePath: string | null = current.storagePath;
      try {
        const uploaded = await uploadViaApi("job-photos", input.file, relativePath, input.file.name);
        storagePath = uploaded.path;
        imageUrl = uploaded.publicUrl;
      } catch (error) {
        const supabase = maybeClient();
        if (supabase) {
          toast.error(error instanceof Error ? error.message : "Could not upload the annotated photo.");
          return false;
        }
        imageUrl = URL.createObjectURL(input.file);
      }
      const next = { ...current, imageUrl, storagePath };
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("job_photos")
          .update({ image_url: imageUrl, storage_path: storagePath })
          .eq("id", id);
        if (error) {
          toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        photos: prev.photos.map((photo) => (photo.id === id ? next : photo)),
      }));
      void recordCompanyAudit({
        entityType: "photo",
        entityId: current.id,
        action: "updated",
        before: current,
        after: next,
        label: current.caption?.trim() || "Photo",
        detail: "Annotated photo saved.",
        relatedJobId: current.jobId,
      });
      return true;
    },
    [recordCompanyAudit, state.photos],
  );

  const patchJobPhoto = useCallback(
    async (id: string, input: { caption?: string; category?: PhotoCategory; notes?: string }) => {
      const current = state.photos.find((photo) => photo.id === id);
      if (!current) {
        toast.error("That photo is no longer in the book.");
        return false;
      }
      const caption = input.caption !== undefined ? input.caption : current.caption;
      const category = input.category !== undefined ? input.category : current.category;
      const notes = input.notes !== undefined ? input.notes : (current.notes ?? "");
      if (caption === current.caption && category === current.category && notes === (current.notes ?? "")) {
        return true;
      }
      const next = { ...current, caption, category, notes };
      const supabase = maybeClient();
      if (supabase) {
        const payload: Database["public"]["Tables"]["job_photos"]["Update"] = {};
        if (input.caption !== undefined) payload.caption = caption;
        if (input.category !== undefined) payload.category = category;
        if (input.notes !== undefined) payload.notes = notes;
        let { error } = await supabase.from("job_photos").update(payload).eq("id", id);
        if (error && input.notes !== undefined && isMissingPhotoNotes(error)) {
          const withoutNotes: Database["public"]["Tables"]["job_photos"]["Update"] = { ...payload };
          delete withoutNotes.notes;
          if (Object.keys(withoutNotes).length === 0) {
            toast.message(missingPhotoNotesMessage());
            error = null;
          } else {
            const retry = await supabase.from("job_photos").update(withoutNotes).eq("id", id);
            error = retry.error;
            if (!error) toast.message(missingPhotoNotesMessage());
          }
        }
        if (error) {
          toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        photos: prev.photos.map((photo) => (photo.id === id ? next : photo)),
      }));
      const detail = [
        input.caption !== undefined && caption !== current.caption ? "Caption updated." : "",
        input.category !== undefined && category !== current.category ? "Tag updated." : "",
        input.notes !== undefined && notes !== (current.notes ?? "") ? "Notes updated." : "",
      ]
        .filter(Boolean)
        .join(" ");
      void recordCompanyAudit({
        entityType: "photo",
        entityId: current.id,
        action: "updated",
        before: current,
        after: next,
        label: caption.trim() || "Photo",
        detail,
        relatedJobId: current.jobId,
      });
      return true;
    },
    [recordCompanyAudit, state.photos],
  );

  const recordPhotoAudit = useCallback(
    async (input: {
      jobId: string;
      photoId: string;
      action: "deleted" | "restored";
      caption: string;
      category: string;
      imageUrl: string;
      storagePath: string;
      detail: string;
    }) => {
      const actor = (effectiveStaff?.name || user.name).trim();
      const event = {
        id: crypto.randomUUID(),
        company_id: user.companyId,
        job_id: input.jobId,
        photo_id: input.photoId,
        action: input.action,
        actor,
        actor_staff_id: looksLikeUuid(effectiveStaff?.id || user.staffId) ? (effectiveStaff?.id || user.staffId) : null,
        caption: input.caption,
        category: input.category,
        image_url: input.imageUrl,
        storage_path: input.storagePath,
        detail: input.detail,
        created_at: new Date().toISOString(),
      };
      const supabase = maybeClient();
      if (supabase && user.companyId && user.companyId !== "local") {
        const { data, error } = await supabase.from("photo_audit_events").insert(event).select("*").single();
        if (error) {
          if (isMissingPhotoTrashcan(error)) toast.message(missingPhotoTrashcanMessage());
          else toast.error(error.message);
        } else if (data) {
          setState((prev) => ({
            ...prev,
            photoAuditEvents: [
              {
                id: data.id,
                jobId: data.job_id,
                photoId: data.photo_id,
                action: data.action === "restored" ? "restored" : "deleted",
                actor: data.actor ?? actor,
                actorStaffId: data.actor_staff_id,
                caption: data.caption ?? "",
                category: data.category ?? "",
                imageUrl: data.image_url ?? "",
                storagePath: data.storage_path ?? "",
                detail: data.detail ?? "",
                createdAt: data.created_at,
              },
              ...(prev.photoAuditEvents ?? []),
            ],
          }));
          return;
        }
      }
      setState((prev) => ({
        ...prev,
        photoAuditEvents: [
          {
            id: event.id,
            jobId: event.job_id,
            photoId: event.photo_id,
            action: event.action,
            actor: event.actor,
            actorStaffId: event.actor_staff_id,
            caption: event.caption,
            category: event.category,
            imageUrl: event.image_url,
            storagePath: event.storage_path,
            detail: event.detail,
            createdAt: event.created_at,
          },
          ...(prev.photoAuditEvents ?? []),
        ],
      }));
    },
    [effectiveStaff?.id, effectiveStaff?.name, user.companyId, user.name, user.staffId],
  );

  const deleteJobPhoto = useCallback(
    async (id: string) => {
      const current = state.photos.find((photo) => photo.id === id);
      if (!current) return false;
      if (current.deletedAt) {
        toast.message("That photo is already in the trashcan.");
        return false;
      }
      const actor = (effectiveStaff?.name || user.name).trim();
      const deletedAt = new Date().toISOString();
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("job_photos")
          .update({ deleted_at: deletedAt, deleted_by: actor })
          .eq("id", id);
        if (error) {
          if (isMissingPhotoTrashcan(error)) toast.error(missingPhotoTrashcanMessage());
          else toast.error(error.message);
          return false;
        }
      }
      // Soft-delete only — never call deleteViaApi / removeFromB2 for job photos.
      removeMirroredCompanyCamPhoto(id);
      setState((prev) => ({
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === id ? { ...photo, deletedAt, deletedBy: actor } : photo,
        ),
      }));
      const job = state.jobs.find((item) => item.id === current.jobId);
      if (job?.primaryPhotoId === id) {
        const nextPrimary =
          livePhotos(state.photos, current.jobId).find((photo) => photo.id !== id)?.id ?? null;
        await updateJob(current.jobId, { primaryPhotoId: nextPrimary }, { skipAudit: true });
      }
      await recordPhotoAudit({
        jobId: current.jobId,
        photoId: current.id,
        action: "deleted",
        caption: current.caption,
        category: current.category,
        imageUrl: current.imageUrl,
        storagePath: current.storagePath ?? "",
        detail: "Moved to Project Trashcan. Backblaze object kept.",
      });
      await recordCompanyAudit({
        entityType: "photo",
        entityId: current.id,
        action: "deleted",
        before: current,
        after: { ...current, deletedAt, deletedBy: actor },
        label: current.caption.trim() || "Untitled",
        detail: "Moved to Project Trashcan. Backblaze object kept.",
        relatedJobId: current.jobId,
      });
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "audit",
        body: `Moved photo “${current.caption.trim() || "Untitled"}” to the Project Trashcan.`,
      });
      return true;
    },
    [
      addActivity,
      effectiveStaff?.name,
      recordCompanyAudit,
      recordPhotoAudit,
      state.jobs,
      state.photos,
      updateJob,
      user.name,
    ],
  );

  const restoreJobPhoto = useCallback(
    async (id: string, options?: { skipAudit?: boolean }) => {
      const current = state.photos.find((photo) => photo.id === id);
      if (!current?.deletedAt) return false;
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("job_photos")
          .update({ deleted_at: null, deleted_by: "" })
          .eq("id", id);
        if (error) {
          if (isMissingPhotoTrashcan(error)) toast.error(missingPhotoTrashcanMessage());
          else toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        photos: prev.photos.map((photo) =>
          photo.id === id ? { ...photo, deletedAt: null, deletedBy: "" } : photo,
        ),
      }));
      await recordPhotoAudit({
        jobId: current.jobId,
        photoId: current.id,
        action: "restored",
        caption: current.caption,
        category: current.category,
        imageUrl: current.imageUrl,
        storagePath: current.storagePath ?? "",
        detail: "Restored from Project Trashcan.",
      });
      if (!options?.skipAudit) {
        await recordCompanyAudit({
          entityType: "photo",
          entityId: current.id,
          action: "restored",
          before: current,
          after: { ...current, deletedAt: null, deletedBy: "" },
          label: current.caption.trim() || "Untitled",
          detail: "Restored from Project Trashcan.",
          relatedJobId: current.jobId,
        });
      }
      await addActivity({
        entityType: "job",
        entityId: current.jobId,
        type: "audit",
        body: `Restored photo “${current.caption.trim() || "Untitled"}” from the Project Trashcan.`,
      });
      return true;
    },
    [addActivity, recordCompanyAudit, recordPhotoAudit, state.photos],
  );


  const revertCompanyAudit = useCallback(
    async (eventId: string) => {
      const event = (state.companyAuditEvents ?? []).find((item) => item.id === eventId);
      if (!event) {
        toast.error("That audit event was not found.");
        return false;
      }
      if (!canRevertCompanyAudit(event)) {
        toast.error("That change cannot be reverted from the audit trail.");
        return false;
      }

      const actor = (effectiveStaff?.name || user.name).trim();
      let ok = false;

      if (event.entityType === "job" && event.action === "deleted") {
        ok = await restoreJob(event.entityId, { skipAudit: true });
      } else if (event.entityType === "job" && event.action === "restored") {
        const reason = String(event.beforeState.deletedReason ?? "Reverted restore from audit trail");
        ok = await deleteJob(event.entityId, reason);
        // deleteJob writes its own audit; mark original below anyway
      } else if (event.entityType === "job" && (event.action === "updated" || event.action === "status_changed")) {
        const fields = event.changedFields.length
          ? event.changedFields
          : Object.keys(event.beforeState);
        ok = await updateJob(event.entityId, pickAuditFields(event.beforeState, fields) as Partial<Job>, {
          skipAudit: true,
        });
      } else if (event.entityType === "contact" && event.action === "updated") {
        const fields = event.changedFields.length
          ? event.changedFields
          : Object.keys(event.beforeState);
        ok = await updateContact(
          event.entityId,
          pickAuditFields(event.beforeState, fields) as Partial<Omit<Contact, "id">>,
          { skipAudit: true },
        );
      } else if (event.entityType === "opportunity" && (event.action === "updated" || event.action === "status_changed")) {
        const fields = event.changedFields.length
          ? event.changedFields
          : Object.keys(event.beforeState);
        ok = await updateOpportunity(
          event.entityId,
          pickAuditFields(event.beforeState, fields) as Partial<Opportunity>,
          { skipAudit: true },
        );
      } else if (event.entityType === "photo" && event.action === "deleted") {
        ok = await restoreJobPhoto(event.entityId, { skipAudit: true });
      } else if (event.entityType === "photo" && event.action === "restored") {
        ok = await deleteJobPhoto(event.entityId);
      } else if (event.entityType === "estimate" && (event.action === "updated" || event.action === "status_changed")) {
        const fields = event.changedFields.length
          ? event.changedFields
          : Object.keys(event.beforeState);
        await updateEstimate(
          event.entityId,
          pickAuditFields(event.beforeState, fields) as Partial<Estimate>,
          { skipAudit: true },
        );
        ok = true;
      } else if (event.entityType === "invoice" && (event.action === "updated" || event.action === "status_changed")) {
        const fields = event.changedFields.length
          ? event.changedFields
          : Object.keys(event.beforeState);
        await updateInvoice(
          event.entityId,
          pickAuditFields(event.beforeState, fields) as Partial<Invoice>,
          { skipAudit: true },
        );
        ok = true;
      }

      if (!ok) return false;

      const revertedAt = new Date().toISOString();
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("company_audit_events")
          .update({ reverted_at: revertedAt, reverted_by: actor })
          .eq("id", event.id);
        if (error && !isMissingCompanyAudit(error)) {
          toast.error(error.message);
        }
      }
      setState((prev) => ({
        ...prev,
        companyAuditEvents: (prev.companyAuditEvents ?? []).map((item) =>
          item.id === event.id ? { ...item, revertedAt, revertedBy: actor } : item,
        ),
      }));

      await recordCompanyAudit({
        entityType: event.entityType,
        entityId: event.entityId,
        action: "reverted",
        before: event.afterState,
        after: event.beforeState,
        label: event.summary,
        detail: `Reverted: ${event.summary}`,
        relatedJobId: event.relatedJobId,
        relatedOpportunityId: event.relatedOpportunityId,
        revertOfEventId: event.id,
      });
      toast.success("Change reverted.");
      return true;
    },
    [
      deleteJob,
      deleteJobPhoto,
      effectiveStaff?.name,
      recordCompanyAudit,
      restoreJob,
      restoreJobPhoto,
      state.companyAuditEvents,
      updateContact,
      updateEstimate,
      updateInvoice,
      updateJob,
      updateOpportunity,
      user.name,
    ],
  );

  const addJobFiles = useCallback(
    async (jobId: string, files: File[]) => {
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return [];
      }
      const author = (effectiveStaff?.name || user.name).trim();
      const saved: JobFile[] = [];
      const job = state.jobs.find((item) => item.id === jobId);
      let fields = job?.customFields ?? [];

      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name} is over 25 MB.`);
          continue;
        }
        const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
        const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
        const fileId = crypto.randomUUID();
        const relativePath = `${jobId}/${fileId}.${ext}`;

        let uploaded: { bucket: string; storagePath: string; url: string } | null = null;
        try {
          const result = await uploadViaApi("job-files", file, relativePath);
          uploaded = {
            bucket: result.bucket,
            storagePath: result.path,
            url: result.publicUrl,
          };
        } catch (error) {
          if (file.size <= 1_000_000) {
            try {
              uploaded = { bucket: "inline", storagePath: "", url: await readFileDataUrl(file) };
            } catch {
              toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
              continue;
            }
          } else {
            toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
            continue;
          }
        }

        if (!uploaded) {
          toast.error(`Could not attach ${file.name}.`);
          continue;
        }

        const record: JobFile = {
          id: fileId,
          jobId,
          name: file.name.replace(/^.*[/\\]/, "").trim() || "Untitled",
          mimeType: file.type || "",
          sizeBytes: file.size,
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          createdBy: author,
          createdAt: new Date().toISOString(),
          bucket: uploaded.bucket,
        };

        const payload = {
          id: record.id,
          company_id: user.companyId,
          job_id: record.jobId,
          name: record.name,
          content_type: record.mimeType || "application/octet-stream",
          category: "other",
          size_bytes: record.sizeBytes,
          storage_path: record.storagePath,
          url: record.url,
          uploaded_by: looksLikeUuid(user.id) ? user.id : null,
        };
        let { data, error } = await supabase.from("job_files").insert(payload).select("*").single();
        if (error) {
          const message = (error.message ?? "").toLowerCase();
          if (
            message.includes("content_type") ||
            message.includes("uploaded_by") ||
            message.includes("category") ||
            message.includes("schema cache") ||
            message.includes("could not find the")
          ) {
            ({ data, error } = await supabase
              .from("job_files")
              .insert({
                id: record.id,
                company_id: user.companyId,
                job_id: record.jobId,
                name: record.name,
                mime_type: record.mimeType,
                size_bytes: record.sizeBytes,
                storage_path: record.storagePath,
                url: record.url,
                created_by: record.createdBy,
              })
              .select("*")
              .single());
          }
        }
        if (data && !error) {
          saved.push({ ...mapJobFile(data), bucket: uploaded.bucket });
          continue;
        }

        fields = withJobFileField(fields, record);
        if (job) {
          await updateJob(jobId, { customFields: fields });
        }
        saved.push(record);
      }
      if (saved.length > 0) {
        setState((prev) => ({ ...prev, jobFiles: [...saved, ...(prev.jobFiles ?? [])] }));
        for (const file of saved) {
          void recordCompanyAudit({
            entityType: "job_file",
            entityId: file.id,
            action: "uploaded",
            after: file,
            label: file.name,
            relatedJobId: file.jobId,
          });
        }
      }
      return saved;
    },
    [effectiveStaff?.name, recordCompanyAudit, state.jobs, updateJob, user.companyId, user.id, user.name],
  );

  const deleteJobFile = useCallback(
    async (id: string) => {
      const current = state.jobFiles.find((file) => file.id === id);
      if (!current) return false;
      const locked = signedContractForFile(state.estimates, id);
      if (locked) {
        toast.error(`${current.name} is the signed contract on ${locked.number} and stays on the job.`);
        return false;
      }
      const supabase = maybeClient();
      if (supabase) {
        if (current.storagePath && current.bucket !== "inline") {
          try {
            await deleteViaApi(current.storagePath, "job-files");
          } catch {
            // Row delete still proceeds; orphaned B2 objects are harmless.
          }
        }
        const { error } = await supabase.from("job_files").delete().eq("id", id);
        if (error && !isMissingJobFiles(error)) {
          toast.error(error.message);
          return false;
        }
      }
      const job = state.jobs.find((item) => item.id === current.jobId);
      if (job?.customFields.some((field) => field.id === id)) {
        await updateJob(job.id, { customFields: withoutJobFileId(job.customFields, id) });
      }
      setState((prev) => ({
        ...prev,
        jobFiles: prev.jobFiles.filter((file) => file.id !== id),
      }));
      void recordCompanyAudit({
        entityType: "job_file",
        entityId: id,
        action: "deleted",
        before: current,
        label: current.name,
        relatedJobId: current.jobId,
      });
      return true;
    },
    [recordCompanyAudit, state.estimates, state.jobFiles, state.jobs, updateJob],
  );

  const shareJobFile = useCallback(
    async (id: string) => {
      const current = state.jobFiles.find((file) => file.id === id);
      if (!current) return null;
      const existing = current.shareToken?.trim() || "";
      if (existing) return shareUrl("f", existing);
      const token = newShareToken();
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("job_files")
          .update({
            share_token: token,
            share_token_created_at: new Date().toISOString(),
          })
          .eq("id", id);
        if (error) {
          const message = (error.message ?? "").toLowerCase();
          if (message.includes("share_token_created_at")) {
            const retry = await supabase.from("job_files").update({ share_token: token }).eq("id", id);
            if (retry.error) {
              toast.error(retry.error.message);
              return null;
            }
          } else {
            toast.error(error.message);
            return null;
          }
        }
      }
      setState((prev) => ({
        ...prev,
        jobFiles: prev.jobFiles.map((file) =>
          file.id === id ? { ...file, shareToken: token } : file,
        ),
      }));
      void recordCompanyAudit({
        entityType: "job_file",
        entityId: id,
        action: "shared",
        before: current,
        after: { ...current, shareToken: token },
        label: current.name,
        relatedJobId: current.jobId,
      });
      return shareUrl("f", token);
    },
    [recordCompanyAudit, state.jobFiles],
  );

  const revokeJobFileShare = useCallback(
    async (id: string) => {
      const current = state.jobFiles.find((file) => file.id === id);
      if (!current) return false;
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase
          .from("job_files")
          .update({ share_token: null, share_token_created_at: null })
          .eq("id", id);
        if (error) {
          const message = (error.message ?? "").toLowerCase();
          if (message.includes("share_token_created_at")) {
            const retry = await supabase.from("job_files").update({ share_token: null }).eq("id", id);
            if (retry.error) {
              toast.error(retry.error.message);
              return false;
            }
          } else {
            toast.error(error.message);
            return false;
          }
        }
      }
      setState((prev) => ({
        ...prev,
        jobFiles: prev.jobFiles.map((file) =>
          file.id === id ? { ...file, shareToken: "" } : file,
        ),
      }));
      void recordCompanyAudit({
        entityType: "job_file",
        entityId: id,
        action: "updated",
        before: current,
        after: { ...current, shareToken: "" },
        label: current.name,
        detail: "Revoked file share link",
        relatedJobId: current.jobId,
      });
      return true;
    },
    [recordCompanyAudit, state.jobFiles],
  );

  const addEstimateFiles = useCallback(
    async (estimateId: string, files: File[]) => {
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return [];
      }
      const estimate = state.estimates.find((item) => item.id === estimateId);
      if (!estimate) {
        toast.error("Estimate not found.");
        return [];
      }
      const author = (effectiveStaff?.name || user.name).trim();
      const saved: EstimateFile[] = [];

      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name} is over 25 MB.`);
          continue;
        }
        const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
        const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
        const fileId = crypto.randomUUID();
        const relativePath = `${estimateId}/${fileId}.${ext}`;

        let uploaded: { bucket: string; storagePath: string; url: string } | null = null;
        try {
          const result = await uploadViaApi("estimate-files", file, relativePath);
          uploaded = {
            bucket: result.bucket,
            storagePath: result.path,
            url: result.publicUrl,
          };
        } catch (error) {
          if (file.size <= 1_000_000) {
            try {
              uploaded = { bucket: "inline", storagePath: "", url: await readFileDataUrl(file) };
            } catch {
              toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
              continue;
            }
          } else {
            toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
            continue;
          }
        }

        if (!uploaded) {
          toast.error(`Could not attach ${file.name}.`);
          continue;
        }

        const record: EstimateFile = {
          id: fileId,
          estimateId,
          name: file.name.replace(/^.*[/\\]/, "").trim() || "Untitled",
          mimeType: file.type || "",
          sizeBytes: file.size,
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          createdBy: author,
          createdAt: new Date().toISOString(),
          bucket: uploaded.bucket,
        };

        const { data, error } = await supabase
          .from("estimate_files")
          .insert({
            id: record.id,
            company_id: user.companyId,
            estimate_id: record.estimateId,
            name: record.name,
            mime_type: record.mimeType || "application/octet-stream",
            size_bytes: record.sizeBytes,
            storage_path: record.storagePath,
            url: record.url,
            created_by: record.createdBy,
          })
          .select("*")
          .single();

        if (error || !data) {
          if (isMissingEstimateFiles(error)) toast.error(missingEstimateFilesMessage());
          else toast.error(error?.message ?? `Could not save ${file.name}.`);
          if (uploaded.storagePath && uploaded.bucket !== "inline") {
            try {
              await deleteViaApi(uploaded.storagePath, "estimate-files");
            } catch {
              /* orphan ok */
            }
          }
          continue;
        }

        saved.push({ ...mapEstimateFile(data), bucket: uploaded.bucket });
      }

      if (saved.length > 0) {
        setState((prev) => ({
          ...prev,
          estimateFiles: [...saved, ...(prev.estimateFiles ?? [])],
        }));
        for (const file of saved) {
          void recordCompanyAudit({
            entityType: "estimate_file",
            entityId: file.id,
            action: "uploaded",
            after: file,
            label: file.name,
            relatedJobId: estimate.jobId,
            relatedOpportunityId: estimate.opportunityId,
          });
        }
      }
      return saved;
    },
    [
      effectiveStaff?.name,
      recordCompanyAudit,
      state.estimates,
      user.companyId,
      user.name,
    ],
  );

  const deleteEstimateFile = useCallback(
    async (id: string) => {
      const current = (state.estimateFiles ?? []).find((file) => file.id === id);
      if (!current) return false;
      const estimate = state.estimates.find((item) => item.id === current.estimateId);
      const supabase = maybeClient();
      if (supabase) {
        if (current.storagePath && current.bucket !== "inline") {
          try {
            await deleteViaApi(current.storagePath, "estimate-files");
          } catch {
            // Row delete still proceeds; orphaned B2 objects are harmless.
          }
        }
        const { error } = await supabase.from("estimate_files").delete().eq("id", id);
        if (error && !isMissingEstimateFiles(error)) {
          toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        estimateFiles: (prev.estimateFiles ?? []).filter((file) => file.id !== id),
      }));
      void recordCompanyAudit({
        entityType: "estimate_file",
        entityId: id,
        action: "deleted",
        before: current,
        label: current.name,
        relatedJobId: estimate?.jobId ?? null,
        relatedOpportunityId: estimate?.opportunityId ?? null,
      });
      return true;
    },
    [recordCompanyAudit, state.estimateFiles, state.estimates],
  );

  const attachCompanyFileToEstimate = useCallback(
    async (estimateId: string, companyFileId: string) => {
      const source = (state.companyFiles ?? []).find((file) => file.id === companyFileId);
      if (!source) {
        toast.error("That directory file was not found.");
        return null;
      }
      const estimate = state.estimates.find((item) => item.id === estimateId);
      if (!estimate) {
        toast.error("Estimate not found.");
        return null;
      }
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return null;
      }

      const fileId = crypto.randomUUID();
      const relativePath = documentFileRelativePath(estimateId, fileId, source.name);
      let copied: { storagePath: string; url: string; bucket?: string };
      try {
        copied = await copyCompanyFileViaApi(source, "estimate-files", relativePath);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not copy that file onto the estimate.");
        return null;
      }

      const author = (effectiveStaff?.name || user.name).trim();
      const { data, error } = await supabase
        .from("estimate_files")
        .insert({
          id: fileId,
          company_id: user.companyId,
          estimate_id: estimateId,
          name: source.name,
          mime_type: source.mimeType || "application/octet-stream",
          size_bytes: source.sizeBytes,
          storage_path: copied.storagePath,
          url: copied.url,
          created_by: author,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (isMissingEstimateFiles(error)) toast.error(missingEstimateFilesMessage());
        else toast.error(error?.message ?? "Could not attach that file to the estimate.");
        return null;
      }
      const mapped = { ...mapEstimateFile(data), bucket: copied.bucket };
      setState((prev) => ({
        ...prev,
        estimateFiles: [mapped, ...(prev.estimateFiles ?? [])],
      }));
      void recordCompanyAudit({
        entityType: "estimate_file",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.name,
        detail: `Attached company file “${source.name}” to estimate`,
        relatedJobId: estimate.jobId,
        relatedOpportunityId: estimate.opportunityId,
      });
      return mapped;
    },
    [
      effectiveStaff?.name,
      recordCompanyAudit,
      state.companyFiles,
      state.estimates,
      user.companyId,
      user.name,
    ],
  );

  const addInvoiceFiles = useCallback(
    async (invoiceId: string, files: File[]) => {
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return [];
      }
      const invoice = state.invoices.find((item) => item.id === invoiceId);
      if (!invoice) {
        toast.error("Invoice not found.");
        return [];
      }
      const author = (effectiveStaff?.name || user.name).trim();
      const saved: InvoiceFile[] = [];

      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name} is over 25 MB.`);
          continue;
        }
        const fileId = crypto.randomUUID();
        const relativePath = documentFileRelativePath(invoiceId, fileId, file.name);

        let uploaded: { bucket: string; storagePath: string; url: string } | null = null;
        try {
          const result = await uploadViaApi("invoice-files", file, relativePath);
          uploaded = {
            bucket: result.bucket,
            storagePath: result.path,
            url: result.publicUrl,
          };
        } catch (error) {
          if (file.size <= 1_000_000) {
            try {
              uploaded = { bucket: "inline", storagePath: "", url: await readFileDataUrl(file) };
            } catch {
              toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
              continue;
            }
          } else {
            toast.error(error instanceof Error ? error.message : `Could not attach ${file.name}.`);
            continue;
          }
        }

        if (!uploaded) {
          toast.error(`Could not attach ${file.name}.`);
          continue;
        }

        const record: InvoiceFile = {
          id: fileId,
          invoiceId,
          name: file.name.replace(/^.*[/\\]/, "").trim() || "Untitled",
          mimeType: file.type || "",
          sizeBytes: file.size,
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          createdBy: author,
          createdAt: new Date().toISOString(),
          bucket: uploaded.bucket,
        };

        const { data, error } = await supabase
          .from("invoice_files")
          .insert({
            id: record.id,
            company_id: user.companyId,
            invoice_id: record.invoiceId,
            name: record.name,
            mime_type: record.mimeType || "application/octet-stream",
            size_bytes: record.sizeBytes,
            storage_path: record.storagePath,
            url: record.url,
            created_by: record.createdBy,
          })
          .select("*")
          .single();

        if (error || !data) {
          if (isMissingInvoiceFiles(error)) toast.error(missingInvoiceFilesMessage());
          else toast.error(error?.message ?? `Could not save ${file.name}.`);
          if (uploaded.storagePath && uploaded.bucket !== "inline") {
            try {
              await deleteViaApi(uploaded.storagePath, "invoice-files");
            } catch {
              /* orphan ok */
            }
          }
          continue;
        }

        saved.push({ ...mapInvoiceFile(data), bucket: uploaded.bucket });
      }

      if (saved.length > 0) {
        setState((prev) => ({
          ...prev,
          invoiceFiles: [...saved, ...(prev.invoiceFiles ?? [])],
        }));
        for (const file of saved) {
          void recordCompanyAudit({
            entityType: "invoice_file",
            entityId: file.id,
            action: "uploaded",
            after: file,
            label: file.name,
            relatedJobId: invoice.jobId,
          });
        }
      }
      return saved;
    },
    [
      effectiveStaff?.name,
      recordCompanyAudit,
      state.invoices,
      user.companyId,
      user.name,
    ],
  );

  const deleteInvoiceFile = useCallback(
    async (id: string) => {
      const current = (state.invoiceFiles ?? []).find((file) => file.id === id);
      if (!current) return false;
      const invoice = state.invoices.find((item) => item.id === current.invoiceId);
      const supabase = maybeClient();
      if (supabase) {
        if (current.storagePath && current.bucket !== "inline") {
          try {
            await deleteViaApi(current.storagePath, "invoice-files");
          } catch {
            // Row delete still proceeds; orphaned B2 objects are harmless.
          }
        }
        const { error } = await supabase.from("invoice_files").delete().eq("id", id);
        if (error && !isMissingInvoiceFiles(error)) {
          toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        invoiceFiles: (prev.invoiceFiles ?? []).filter((file) => file.id !== id),
      }));
      void recordCompanyAudit({
        entityType: "invoice_file",
        entityId: id,
        action: "deleted",
        before: current,
        label: current.name,
        relatedJobId: invoice?.jobId ?? null,
      });
      return true;
    },
    [recordCompanyAudit, state.invoiceFiles, state.invoices],
  );

  const attachCompanyFileToInvoice = useCallback(
    async (invoiceId: string, companyFileId: string) => {
      const source = (state.companyFiles ?? []).find((file) => file.id === companyFileId);
      if (!source) {
        toast.error("That directory file was not found.");
        return null;
      }
      const invoice = state.invoices.find((item) => item.id === invoiceId);
      if (!invoice) {
        toast.error("Invoice not found.");
        return null;
      }
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return null;
      }

      const fileId = crypto.randomUUID();
      const relativePath = documentFileRelativePath(invoiceId, fileId, source.name);
      let copied: { storagePath: string; url: string; bucket?: string };
      try {
        copied = await copyCompanyFileViaApi(source, "invoice-files", relativePath);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not copy that file onto the invoice.");
        return null;
      }

      const author = (effectiveStaff?.name || user.name).trim();
      const { data, error } = await supabase
        .from("invoice_files")
        .insert({
          id: fileId,
          company_id: user.companyId,
          invoice_id: invoiceId,
          name: source.name,
          mime_type: source.mimeType || "application/octet-stream",
          size_bytes: source.sizeBytes,
          storage_path: copied.storagePath,
          url: copied.url,
          created_by: author,
        })
        .select("*")
        .single();
      if (error || !data) {
        if (isMissingInvoiceFiles(error)) toast.error(missingInvoiceFilesMessage());
        else toast.error(error?.message ?? "Could not attach that file to the invoice.");
        return null;
      }
      const mapped = { ...mapInvoiceFile(data), bucket: copied.bucket };
      setState((prev) => ({
        ...prev,
        invoiceFiles: [mapped, ...(prev.invoiceFiles ?? [])],
      }));
      void recordCompanyAudit({
        entityType: "invoice_file",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.name,
        detail: `Attached company file “${source.name}” to invoice`,
        relatedJobId: invoice.jobId,
      });
      return mapped;
    },
    [
      effectiveStaff?.name,
      recordCompanyAudit,
      state.companyFiles,
      state.invoices,
      user.companyId,
      user.name,
    ],
  );

  const addCompanyFiles = useCallback(
    async (files: File[], options?: { category?: CompanyFileCategory; notes?: string }) => {
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to upload directory files.");
        return [];
      }
      const category = options?.category ?? "other";
      const notes = options?.notes?.trim() ?? "";
      const saved: CompanyFile[] = [];

      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`${file.name} is over 25 MB.`);
          continue;
        }
        const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "";
        const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
        const fileId = crypto.randomUUID();
        const relativePath = `${fileId}.${ext}`;
        let uploaded: { bucket: string; storagePath: string; url: string } | null = null;
        try {
          const result = await uploadViaApi("company-files", file, relativePath);
          uploaded = {
            bucket: result.bucket,
            storagePath: result.path,
            url: result.publicUrl,
          };
        } catch (error) {
          toast.error(error instanceof Error ? error.message : `Could not upload ${file.name}.`);
          continue;
        }
        if (!uploaded) continue;

        const now = new Date().toISOString();
        const payload = {
          id: fileId,
          company_id: user.companyId,
          name: file.name.replace(/^.*[/\\]/, "").trim() || "Untitled",
          category,
          content_type: file.type || "application/octet-stream",
          size_bytes: file.size,
          storage_path: uploaded.storagePath,
          url: uploaded.url,
          notes,
          uploaded_by: looksLikeUuid(user.id) ? user.id : null,
          created_at: now,
          updated_at: now,
        };
        const { data, error } = await supabase.from("company_files").insert(payload).select("*").single();
        if (error || !data) {
          if (isMissingCompanyFiles(error)) toast.error(missingCompanyFilesMessage());
          else toast.error(error?.message ?? `Could not save ${file.name}.`);
          try {
            await deleteViaApi(uploaded.storagePath, "company-files");
          } catch {
            /* orphan ok */
          }
          continue;
        }
        saved.push({ ...mapCompanyFile(data), bucket: uploaded.bucket });
      }

      if (saved.length > 0) {
        setState((prev) => ({
          ...prev,
          companyFiles: [...saved, ...(prev.companyFiles ?? [])],
        }));
        for (const file of saved) {
          void recordCompanyAudit({
            entityType: "company_file",
            entityId: file.id,
            action: "uploaded",
            after: file,
            label: file.name,
          });
        }
      }
      return saved;
    },
    [user.companyId, user.id, recordCompanyAudit],
  );

  const updateCompanyFile = useCallback(
    async (id: string, patch: { name?: string; category?: CompanyFileCategory; notes?: string }) => {
      const current = (state.companyFiles ?? []).find((file) => file.id === id);
      if (!current) return false;
      const next = {
        name: patch.name !== undefined ? patch.name.trim() || current.name : current.name,
        category: patch.category ?? current.category,
        notes: patch.notes !== undefined ? patch.notes : current.notes,
        updated_at: new Date().toISOString(),
      };
      const supabase = maybeClient();
      if (supabase) {
        const { error } = await supabase.from("company_files").update(next).eq("id", id);
        if (error) {
          if (isMissingCompanyFiles(error)) toast.error(missingCompanyFilesMessage());
          else toast.error(error.message);
          return false;
        }
      }
      const after = {
        ...current,
        name: next.name,
        category: next.category,
        notes: next.notes,
        updatedAt: next.updated_at,
      };
      setState((prev) => ({
        ...prev,
        companyFiles: (prev.companyFiles ?? []).map((file) =>
          file.id === id ? after : file,
        ),
      }));
      void recordCompanyAudit({
        entityType: "company_file",
        entityId: id,
        action: "updated",
        before: current,
        after,
        label: after.name,
      });
      return true;
    },
    [recordCompanyAudit, state.companyFiles],
  );

  const deleteCompanyFile = useCallback(
    async (id: string) => {
      const current = (state.companyFiles ?? []).find((file) => file.id === id);
      if (!current) return false;
      const supabase = maybeClient();
      if (supabase) {
        if (current.storagePath) {
          try {
            await deleteViaApi(current.storagePath, "company-files");
          } catch {
            /* continue */
          }
        }
        const { error } = await supabase.from("company_files").delete().eq("id", id);
        if (error && !isMissingCompanyFiles(error)) {
          toast.error(error.message);
          return false;
        }
      }
      setState((prev) => ({
        ...prev,
        companyFiles: (prev.companyFiles ?? []).filter((file) => file.id !== id),
      }));
      void recordCompanyAudit({
        entityType: "company_file",
        entityId: id,
        action: "deleted",
        before: current,
        label: current.name,
      });
      return true;
    },
    [recordCompanyAudit, state.companyFiles],
  );

  const attachCompanyFileToJob = useCallback(
    async (jobId: string, companyFileId: string) => {
      const source = (state.companyFiles ?? []).find((file) => file.id === companyFileId);
      if (!source) {
        toast.error("That directory file was not found.");
        return null;
      }
      const supabase = requireClient();
      if (!supabase) throw new Error("Connect a Supabase project to save.");
      if (!user.companyId || user.companyId === "local") {
        toast.error("Connect a Supabase project to attach files.");
        return null;
      }

      const rawExt = source.name.split(".").pop()?.toLowerCase() ?? "";
      const ext = rawExt && rawExt.length <= 8 && /^[a-z0-9]+$/.test(rawExt) ? rawExt : "bin";
      const fileId = crypto.randomUUID();
      const relativePath = `${jobId}/${fileId}.${ext}`;

      const response = await fetch("/api/storage/copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromPath: source.storagePath,
          kind: "job-files",
          path: relativePath,
          contentType: source.mimeType,
        }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        error?: string;
        storagePath?: string;
        path?: string;
        url?: string;
        publicUrl?: string;
        bucket?: string;
      };
      if (!response.ok || !(json.storagePath || json.path)) {
        toast.error(json.error || "Could not copy that file onto the job.");
        return null;
      }

      const author = (effectiveStaff?.name || user.name).trim();
      const payload = {
        id: fileId,
        company_id: user.companyId,
        job_id: jobId,
        name: source.name,
        content_type: source.mimeType || "application/octet-stream",
        category: source.category === "other" ? "other" : source.category,
        size_bytes: source.sizeBytes,
        storage_path: json.storagePath || json.path || "",
        url: json.url || json.publicUrl || "",
        uploaded_by: looksLikeUuid(user.id) ? user.id : null,
      };
      let { data, error } = await supabase.from("job_files").insert(payload).select("*").single();
      if (error) {
        const message = (error.message ?? "").toLowerCase();
        if (
          message.includes("content_type") ||
          message.includes("uploaded_by") ||
          message.includes("category") ||
          message.includes("schema cache") ||
          message.includes("could not find the")
        ) {
          ({ data, error } = await supabase
            .from("job_files")
            .insert({
              id: fileId,
              company_id: user.companyId,
              job_id: jobId,
              name: source.name,
              mime_type: source.mimeType,
              size_bytes: source.sizeBytes,
              storage_path: payload.storage_path,
              url: payload.url,
              created_by: author,
            })
            .select("*")
            .single());
        }
      }
      if (error || !data) {
        toast.error(error?.message ?? "Could not attach that file to the job.");
        return null;
      }
      const mapped = { ...mapJobFile(data), bucket: json.bucket, sourceCompanyFileId: source.id };
      setState((prev) => ({
        ...prev,
        jobFiles: [mapped, ...(prev.jobFiles ?? [])],
      }));
      void recordCompanyAudit({
        entityType: "job_file",
        entityId: mapped.id,
        action: "created",
        after: mapped,
        label: mapped.name,
        detail: `Attached company file “${source.name}” to job`,
        relatedJobId: mapped.jobId,
      });
      return mapped;
    },
    [effectiveStaff?.name, recordCompanyAudit, state.companyFiles, user.companyId, user.id, user.name],
  );

  const addPhotoReport = useCallback(
    async (report: PhotoReport) => {
      const next: PhotoReport = {
        ...report,
        template: parsePageTemplate(report.template),
        shareToken: report.shareToken || newShareToken(),
        updatedAt: new Date().toISOString(),
      };
      setState((prev) => ({ ...prev, photoReports: [next, ...prev.photoReports] }));
      void recordCompanyAudit({
        entityType: "photo_report",
        entityId: next.id,
        action: "created",
        after: next,
        label: next.title,
        relatedJobId: next.jobId,
      });
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") return next;
      const payload = {
        id: next.id,
        company_id: user.companyId,
        job_id: next.jobId,
        title: next.title,
        pages: next.pages as unknown as Json,
        template: next.template,
        share_token: next.shareToken,
        created_by: next.createdBy,
        created_at: next.createdAt,
        updated_at: next.updatedAt,
      };
      let { data, error } = await supabase.from("photo_reports").insert(payload).select("*").single();
      if (error && isMissingPageShare(error)) {
        const { template: _template, share_token: _share, ...legacy } = payload;
        const retry = await supabase.from("photo_reports").insert(legacy).select("*").single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.error(missingPageShareMessage());
      }
      if (error || !data) {
        toast.error(
          isMissingPageShare(error)
            ? missingPageShareMessage()
            : isMissingPhotoReports(error)
              ? missingPhotoReportsMessage()
              : error?.message ?? "Could not save the page.",
        );
        return next;
      }
      const saved = mapPhotoReport(data);
      const merged: PhotoReport = {
        ...saved,
        shareToken: saved.shareToken || next.shareToken,
        template: "template" in data && data.template ? parsePageTemplate(data.template) : next.template,
      };
      setState((prev) => ({
        ...prev,
        photoReports: prev.photoReports.map((item) => (item.id === next.id ? merged : item)),
      }));
      return merged;
    },
    [recordCompanyAudit, user.companyId],
  );

  const updatePhotoReport = useCallback(
    async (id: string, patch: Partial<Omit<PhotoReport, "id" | "jobId" | "createdAt">>) => {
      const updatedAt = patch.updatedAt || new Date().toISOString();
      let next: PhotoReport | undefined;
      setState((prev) => {
        next = prev.photoReports.find((item) => item.id === id);
        if (!next) return prev;
        next = { ...next, ...patch, updatedAt };
        return {
          ...prev,
          photoReports: prev.photoReports.map((item) => (item.id === id ? next! : item)),
        };
      });
      if (!next) return false;
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") return true;
      const payload = {
        title: next.title,
        pages: next.pages as unknown as Json,
        template: next.template,
        share_token: next.shareToken,
        updated_at: next.updatedAt,
        created_by: next.createdBy,
      };
      let { error } = await supabase.from("photo_reports").update(payload).eq("id", id);
      if (error && isMissingPageShare(error)) {
        const { template: _template, share_token: _share, ...legacy } = payload;
        const retry = await supabase.from("photo_reports").update(legacy).eq("id", id);
        error = retry.error;
        if (!error) toast.error(missingPageShareMessage());
      }
      if (error) {
        toast.error(
          isMissingPageShare(error)
            ? missingPageShareMessage()
            : isMissingPhotoReports(error)
              ? missingPhotoReportsMessage()
              : error.message || "Could not save the page.",
        );
        return false;
      }
      return true;
    },
    [user.companyId],
  );

  const deletePhotoReport = useCallback(
    async (id: string) => {
      setState((prev) => ({
        ...prev,
        photoReports: prev.photoReports.filter((item) => item.id !== id),
      }));
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") return true;
      const { error } = await supabase.from("photo_reports").delete().eq("id", id);
      if (error && !isMissingPhotoReports(error)) {
        toast.error(error.message || "Could not delete the page.");
        return false;
      }
      return true;
    },
    [user.companyId],
  );

  const ensurePageShareToken = useCallback(
    async (id: string) => {
      const current = state.photoReports.find((report) => report.id === id);
      if (!current) throw new Error("Page not found.");
      if (current.shareToken) return current.shareToken;
      const shareToken = newShareToken();
      await updatePhotoReport(id, { shareToken });
      return shareToken;
    },
    [state.photoReports, updatePhotoReport],
  );

  const canEditCompany = Boolean(viewer && canManageSettings(viewer.role, viewer));

  const persistCompany = useCallback(
    async (next: CompanySettings, quiet = false) => {
      const name = next.name.trim();
      if (!name) {
        toast.error("Company name is required.");
        return null;
      }
      if (!canEditCompany) {
        toast.error("Only a company admin can change business settings.");
        return null;
      }
      const requestedSlug = next.slug?.trim() ?? "";
      if (requestedSlug && companySlugIsReserved(normalizeCompanySlug(requestedSlug))) {
        toast.error("That company link is reserved. Pick another.");
        return null;
      }
      const slug = mintCompanySlug(name, requestedSlug);
      const settings = withSyncedDefaultInvoiceTerms(withSyncedDefaultEstimateTerms({
        name,
        slug,
        phone: storedPhone(next.phone),
        email: next.email.trim(),
        website: next.website.trim(),
        street: next.street.trim(),
        city: next.city.trim(),
        state: next.state.trim(),
        postalCode: next.postalCode.trim(),
        licenseNumber: next.licenseNumber.trim(),
        logoUrl: next.logoUrl?.trim() ?? "",
        logoStoragePath: next.logoStoragePath?.trim() ?? "",
        cardLogoUrl: next.cardLogoUrl?.trim() ?? "",
        cardLogoStoragePath: next.cardLogoStoragePath?.trim() ?? "",
        cardHeaderUrl: next.cardHeaderUrl?.trim() ?? "",
        cardHeaderStoragePath: next.cardHeaderStoragePath?.trim() ?? "",
        paymentVenmo: next.paymentVenmo?.trim() ?? "",
        paymentZelle: next.paymentZelle?.trim() ?? "",
        paymentCashapp: next.paymentCashapp?.trim() ?? "",
        paymentPaypal: next.paymentPaypal?.trim() ?? "",
        paymentNote: next.paymentNote?.trim() ?? "",
        socialFacebook: next.socialFacebook?.trim() ?? "",
        socialInstagram: next.socialInstagram?.trim() ?? "",
        socialYoutube: next.socialYoutube?.trim() ?? "",
        socialLinkedin: next.socialLinkedin?.trim() ?? "",
        socialTiktok: next.socialTiktok?.trim() ?? "",
        defaultEstimateTerms: next.defaultEstimateTerms ?? null,
        defaultInvoiceTerms: next.defaultInvoiceTerms ?? null,
        contractTypes: contractTypesFromCompany(next),
        minimumMarginPercent: clampMarginPercent(next.minimumMarginPercent),
        defaultEmailSignature: next.defaultEmailSignature?.trim() ?? "",
        emailTemplates: next.emailTemplates ?? {},
        defaultMonthlySalesQuota: Math.max(0, Number(next.defaultMonthlySalesQuota) || 0),
        invoiceContractTypes: next.invoiceContractTypes ?? [],
      }));
      const syncOpenDocumentTerms = async () => {
        const previousEstimates = bookRef.current.estimates;
        const previousInvoices = bookRef.current.invoices;
        const applied = applyCompanyTermsToOpenDocuments(
          { estimates: previousEstimates, invoices: previousInvoices },
          settings,
        );
        if (applied.estimateCount === 0 && applied.invoiceCount === 0) return;
        setState((prev) => {
          const nextApplied = applyCompanyTermsToOpenDocuments(
            { estimates: prev.estimates, invoices: prev.invoices },
            settings,
          );
          const next = {
            ...prev,
            estimates: nextApplied.estimates as typeof prev.estimates,
            invoices: nextApplied.invoices as typeof prev.invoices,
          };
          bookRef.current = next;
          return next;
        });
        const supabase = maybeClient();
        if (!supabase || !user.companyId || user.companyId === "local") return;
        const estimateWrites = applied.estimates.filter((estimate) => {
          const previous = previousEstimates.find((item) => item.id === estimate.id);
          return previous && previous.terms !== estimate.terms;
        });
        const invoiceWrites = applied.invoices.filter((invoice) => {
          const previous = previousInvoices.find((item) => item.id === invoice.id);
          return previous && previous.terms !== invoice.terms;
        });
        await Promise.all([
          ...estimateWrites.map((estimate) =>
            supabase.from("estimates").update({ terms: estimate.terms }).eq("id", estimate.id),
          ),
          ...invoiceWrites.map((invoice) =>
            supabase.from("invoices").update({ terms: invoice.terms }).eq("id", invoice.id),
          ),
        ]);
      };

      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") {
        setCompanySettings(settings);
        setUser((current) => ({ ...current, company: settings.name }));
        writeLocalCompany(settings);
        await syncOpenDocumentTerms();
        if (!quiet) toast.success("Business settings saved.");
        return settings;
      }
      const supabase = createClient();
      const payload = {
        name: settings.name,
        slug: settings.slug,
        phone: settings.phone,
        email: settings.email,
        website: settings.website,
        street: settings.street,
        city: settings.city,
        state: settings.state,
        postal_code: settings.postalCode,
        license_number: settings.licenseNumber,
        logo_url: settings.logoUrl,
        logo_storage_path: settings.logoStoragePath,
        card_logo_url: settings.cardLogoUrl ?? "",
        card_logo_storage_path: settings.cardLogoStoragePath ?? "",
        card_header_url: settings.cardHeaderUrl ?? "",
        card_header_storage_path: settings.cardHeaderStoragePath ?? "",
        payment_venmo: settings.paymentVenmo ?? "",
        payment_zelle: settings.paymentZelle ?? "",
        payment_cashapp: settings.paymentCashapp ?? "",
        payment_paypal: settings.paymentPaypal ?? "",
        payment_note: settings.paymentNote ?? "",
        social_facebook: settings.socialFacebook ?? "",
        social_instagram: settings.socialInstagram ?? "",
        social_youtube: settings.socialYoutube ?? "",
        social_linkedin: settings.socialLinkedin ?? "",
        social_tiktok: settings.socialTiktok ?? "",
        default_estimate_terms: settings.defaultEstimateTerms,
        default_invoice_terms: settings.defaultInvoiceTerms,
        contract_types: (settings.contractTypes ?? []) as unknown as Json,
        invoice_contract_types: (settings.invoiceContractTypes ?? []) as unknown as Json,
        minimum_margin_percent: settings.minimumMarginPercent,
        default_email_signature: settings.defaultEmailSignature ?? "",
        email_templates: (settings.emailTemplates ?? {}) as Json,
        default_monthly_sales_quota: settings.defaultMonthlySalesQuota ?? 0,
        updated_at: new Date().toISOString(),
      };
      let { data, error } = await supabase
        .from("companies")
        .update(payload)
        .eq("id", user.companyId)
        .select("*")
        .single();
      let attempted: Record<string, unknown> = payload;
      if (error && isMissingLogoColumn(error)) {
        const { logo_url: _logoUrl, logo_storage_path: _logoPath, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingLogoMessage());
      }
      if (error && isMissingCompanyDocumentTermsColumns(error)) {
        const { default_estimate_terms: _estimateTerms, default_invoice_terms: _invoiceTerms, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingDocumentTermsMessage());
      }
      if (error && isMissingInvoiceContractTypes(error)) {
        const { invoice_contract_types: _invoiceContractTypes, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingInvoiceContractTypesMessage());
      }
      if (error && isMissingCompanyContractTypes(error)) {
        const { contract_types: _contractTypes, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingContractTypesMessage());
      }
      if (error && isMissingCatalogMargin(error)) {
        const { minimum_margin_percent: _minMargin, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingCatalogMarginMessage());
      }
      if (error && isMissingEmailSignatureColumns(error)) {
        const { default_email_signature: _sig, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEmailSignatureMessage());
      }
      if (error && isMissingEmailTemplates(error)) {
        const { email_templates: _templates, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingEmailTemplatesMessage());
      }
      if (error && /default_monthly_sales_quota/i.test(String(error.message ?? ""))) {
        const { default_monthly_sales_quota: _quota, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error && isMissingCardPhotoColumns(error)) {
        const { card_logo_url: _cardLogo, card_logo_storage_path: _cardLogoPath, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingCardPhotoMessage());
      }
      if (error && isMissingCardHeaderColumns(error)) {
        const { card_header_url: _cardHeader, card_header_storage_path: _cardHeaderPath, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingCardHeaderMessage());
      }
      if (error && isMissingPaymentReviewColumns(error)) {
        const {
          payment_venmo: _venmo,
          payment_zelle: _zelle,
          payment_cashapp: _cashapp,
          payment_paypal: _paypal,
          payment_note: _note,
          social_facebook: _fb,
          social_instagram: _ig,
          social_youtube: _yt,
          social_linkedin: _li,
          social_tiktok: _tt,
          ...rest
        } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingPaymentReviewMessage());
      }
      if (error && isMissingCompanySlug(error)) {
        const { slug: _slug, ...rest } = attempted;
        attempted = rest;
        const retry = await supabase
          .from("companies")
          .update(rest as typeof payload)
          .eq("id", user.companyId)
          .select("*")
          .single();
        data = retry.data;
        error = retry.error;
        if (!error) toast.message(missingBusinessCardsMessage());
      }
      if (error || !data) {
        const missingColumn =
          error?.message?.includes("schema cache") ||
          error?.code === "PGRST204" ||
          error?.message?.includes("Could not find the");
        toast.error(
          isReservedCompanySlugError(error)
            ? "That company link is reserved. Pick another."
            : isDuplicateCardSlug(error)
              ? "That company link is already in use."
              : isCardSlugPrivilegeError(error)
                ? cardSlugPrivilegeMessage()
                : missingColumn
                ? "Run supabase/bootstrap.sql (or 20260831130000_business_cards.sql) in the SQL editor, then try again."
                : error?.message ?? "Could not save business settings."
        );
        return null;
      }
      const mapped = mapCompany(data);
      const saved = {
        ...mapped,
        slug: mapped.slug || settings.slug,
        logoUrl: settings.logoUrl,
        logoStoragePath: settings.logoStoragePath,
        cardLogoUrl: settings.cardLogoUrl,
        cardLogoStoragePath: settings.cardLogoStoragePath,
        cardHeaderUrl: settings.cardHeaderUrl,
        cardHeaderStoragePath: settings.cardHeaderStoragePath,
        paymentVenmo: settings.paymentVenmo,
        paymentZelle: settings.paymentZelle,
        paymentCashapp: settings.paymentCashapp,
        paymentPaypal: settings.paymentPaypal,
        paymentNote: settings.paymentNote,
        socialFacebook: settings.socialFacebook,
        socialInstagram: settings.socialInstagram,
        socialYoutube: settings.socialYoutube,
        socialLinkedin: settings.socialLinkedin,
        socialTiktok: settings.socialTiktok,
        defaultEstimateTerms: mapped.defaultEstimateTerms ?? settings.defaultEstimateTerms,
        defaultInvoiceTerms: mapped.defaultInvoiceTerms ?? settings.defaultInvoiceTerms,
        contractTypes:
          mapped.contractTypes && mapped.contractTypes.length > 0
            ? mapped.contractTypes
            : settings.contractTypes,
        invoiceContractTypes:
          mapped.invoiceContractTypes && mapped.invoiceContractTypes.length > 0
            ? mapped.invoiceContractTypes
            : settings.invoiceContractTypes,
        minimumMarginPercent: mapped.minimumMarginPercent ?? settings.minimumMarginPercent,
        emailTemplates:
          mapped.emailTemplates && Object.keys(mapped.emailTemplates).length
            ? mapped.emailTemplates
            : settings.emailTemplates ?? {},
      };
      setCompanySettings(saved);
      setUser((current) => ({ ...current, company: saved.name }));
      await syncOpenDocumentTerms();
      void recordCompanyAudit({
        entityType: "company_settings",
        entityId: user.companyId || "company",
        action: "updated",
        before: companySettings,
        after: saved,
        label: saved.name,
      });
      if (!quiet) toast.success("Business settings saved.");
      return saved;
    },
    [canEditCompany, companySettings, recordCompanyAudit, user.companyId]
  );

  const updateCompany = useCallback(
    async (next: CompanySettings) => Boolean(await persistCompany(next)),
    [persistCompany]
  );

  const uploadCompanyAsset = useCallback(
    async (file: File, folder: string, previousPath: string) => {
      const supabase = maybeClient();
      if (!supabase || !user.companyId || user.companyId === "local") {
        return { url: await fileToDataUrl(file), path: "" };
      }
      const relativePath = `${folder}/${crypto.randomUUID()}.${logoExtension(file)}`;
      try {
        const uploaded = await uploadViaApi("company-assets", file, relativePath);
        if (previousPath && previousPath !== uploaded.path) {
          void deleteViaApi(previousPath, "company-assets").catch(() => undefined);
        }
        return { url: uploaded.publicUrl, path: uploaded.path };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Upload failed";
        const missingBucket = /not configured|b2|backblaze/i.test(message);
        toast.error(missingBucket ? missingLogoMessage() : message);
        return null;
      }
    },
    [user.companyId],
  );

  const uploadCompanyLogo = useCallback(
    async (file: File, slot: CompanyLogoSlot = "document") => {
      const invalid = validateLogoFile(file, slot === "header" ? "image" : "logo");
      if (invalid) {
        toast.error(invalid);
        return null;
      }
      if (!canEditCompany) {
        toast.error("Only a company admin can change business settings.");
        return null;
      }
      const previousPath =
        (slot === "header"
          ? companySettings.cardHeaderStoragePath
          : slot === "card"
            ? companySettings.cardLogoStoragePath
            : companySettings.logoStoragePath
        )?.trim() ?? "";
      const folder = slot === "header" ? "card-header" : slot === "card" ? "card-logo" : "logo";
      const stored = await uploadCompanyAsset(file, folder, previousPath);
      if (!stored) return null;
      const saved = await persistCompany(
        slot === "header"
          ? { ...companySettings, cardHeaderUrl: stored.url, cardHeaderStoragePath: stored.path }
          : slot === "card"
            ? { ...companySettings, cardLogoUrl: stored.url, cardLogoStoragePath: stored.path }
            : { ...companySettings, logoUrl: stored.url, logoStoragePath: stored.path },
        true,
      );
      if (saved) {
        toast.success(
          slot === "header"
            ? "Header image added to digital cards."
            : slot === "card"
              ? "Card logo added to digital cards."
              : "Logo added to estimates, invoices, and reports.",
        );
      }
      return saved;
    },
    [canEditCompany, companySettings, persistCompany, uploadCompanyAsset],
  );

  const removeCompanyLogo = useCallback(
    async (slot: CompanyLogoSlot = "document") => {
      if (!canEditCompany) {
        toast.error("Only a company admin can change business settings.");
        return false;
      }
      const previousPath =
        (slot === "header"
          ? companySettings.cardHeaderStoragePath
          : slot === "card"
            ? companySettings.cardLogoStoragePath
            : companySettings.logoStoragePath
        )?.trim() ?? "";
      if (previousPath) {
        void deleteViaApi(previousPath, "company-assets").catch(() => undefined);
      }
      const saved = await persistCompany(
        slot === "header"
          ? { ...companySettings, cardHeaderUrl: "", cardHeaderStoragePath: "" }
          : slot === "card"
            ? { ...companySettings, cardLogoUrl: "", cardLogoStoragePath: "" }
            : { ...companySettings, logoUrl: "", logoStoragePath: "" },
        true,
      );
      if (saved) {
        toast.success(
          slot === "header"
            ? "Header image removed. Cards use the red header again."
            : slot === "card"
              ? "Card logo removed."
              : "Logo removed.",
        );
      }
      return Boolean(saved);
    },
    [canEditCompany, companySettings, persistCompany],
  );

  const persistStaffFields = useCallback(
    async (
      member: StaffMember,
      extras?: { inviteToken?: string | null; inviteExpiresAt?: string | null },
    ) => {
      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") return true;
      const supabase = createClient();
      const inviteToken = extras?.inviteToken ?? member.inviteToken;
      const inviteExpiresAt = extras?.inviteExpiresAt ?? member.inviteExpiresAt;
      const payload = {
        id: member.id,
        company_id: user.companyId,
        name: member.name,
        title: member.title,
        role: member.role,
        team_id: looksLikeUuid(member.teamId) ? member.teamId : null,
        initials: member.initials || initialsFromName(member.name),
        email: member.email,
        phone: member.phone,
        card_slug: member.cardSlug || mintPersonCardSlug(member.name),
        card_slug_aliases: serializeCardSlugAliases(member.cardSlugAliases ?? []),
        photo_url: member.photoUrl ?? "",
        photo_storage_path: member.photoStoragePath ?? "",
        card_header_url: member.cardHeaderUrl ?? "",
        card_header_storage_path: member.cardHeaderStoragePath ?? "",
        google_location_id: looksLikeUuid(member.googleLocationId) ? member.googleLocationId : null,
        email_signature: member.emailSignature ?? "",
        monthly_sales_quota: member.monthlySalesQuota ?? null,
        locked: member.locked,
        restricted: member.restricted,
        manage_automations: Boolean(member.manageAutomations),
        invite_expires_at: inviteExpiresAt,
      };
      let { error } = await supabase.from("team_members").upsert(payload);
      if (error && isMissingStaffPhoneColumn(error)) {
        const { phone: _phone, ...withoutPhone } = payload;
        const retry = await supabase.from("team_members").upsert(withoutPhone);
        error = retry.error;
        if (!retry.error) toast.message(missingStaffPhoneMessage());
      }
      if (error && /card_slug_aliases/i.test(error.message ?? "")) {
        const { card_slug_aliases: _aliases, ...withoutAliases } = payload;
        const retry = await supabase.from("team_members").upsert(withoutAliases);
        error = retry.error;
      }
      if (error && isMissingCardSlug(error)) {
        const { card_slug: _cardSlug, ...withoutSlug } = payload;
        const retry = await supabase.from("team_members").upsert(withoutSlug);
        error = retry.error;
        if (!retry.error) toast.message(missingBusinessCardsMessage());
      }
      if (error && isMissingEmailSignatureColumns(error)) {
        const { email_signature: _sig, ...withoutSig } = payload;
        const retry = await supabase.from("team_members").upsert(withoutSig);
        error = retry.error;
        if (!retry.error) toast.message(missingEmailSignatureMessage());
      }
      if (error && /monthly_sales_quota/i.test(error.message ?? "")) {
        const { monthly_sales_quota: _quota, ...withoutQuota } = payload;
        const retry = await supabase.from("team_members").upsert(withoutQuota);
        error = retry.error;
      }
      if (error && isMissingCardPhotoColumns(error)) {
        const { photo_url: _photo, photo_storage_path: _photoPath, ...withoutPhoto } = payload;
        const retry = await supabase.from("team_members").upsert(withoutPhoto);
        error = retry.error;
        if (!retry.error) toast.message(missingCardPhotoMessage());
      }
      if (error && isMissingCardHeaderColumns(error)) {
        const { card_header_url: _header, card_header_storage_path: _headerPath, ...withoutHeader } = payload;
        const retry = await supabase.from("team_members").upsert(withoutHeader);
        error = retry.error;
        if (!retry.error) toast.message(missingCardHeaderMessage());
      }
      if (error && isMissingPaymentReviewColumns(error)) {
        const { google_location_id: _review, ...withoutReview } = payload;
        const retry = await supabase.from("team_members").upsert(withoutReview);
        error = retry.error;
        if (!retry.error) toast.message(missingPaymentReviewMessage());
      }
      if (error && /manage_automations/i.test(error.message ?? "")) {
        const { manage_automations: _manage, ...withoutManage } = payload;
        const retry = await supabase.from("team_members").upsert(withoutManage);
        error = retry.error;
      }
      if (error) {
        toast.error("Could not save teammate", {
          description: isDuplicateStaffEmail(error)
            ? "That email already belongs to someone on this company."
            : isDuplicateCardSlug(error)
              ? "That card URL is already in use."
              : isCardSlugPrivilegeError(error)
                ? cardSlugPrivilegeMessage()
                : isMissingAccountManagement(error)
              ? missingAccountManagementMessage()
              : error.message,
        });
        return false;
      }
      if (inviteToken && member.email) {
        const replacingInvite = Boolean(extras?.inviteToken);
        const inviteRow = {
          token: inviteToken,
          company_id: user.companyId,
          staff_id: member.id,
          email: member.email,
          expires_at: inviteExpiresAt ?? inviteExpiry(),
          created_by: user.id || null,
          ...(replacingInvite
            ? {
                used_at: null,
                accepted_at: null,
                declined_at: null,
                reinvite_requested_at: null,
              }
            : {}),
        };
        let { error: inviteError } = await supabase.from("account_invites").upsert(inviteRow, {
          onConflict: "staff_id",
        });
        if (
          inviteError &&
          replacingInvite &&
          /used_at|accepted_at|declined_at|reinvite_requested_at/i.test(inviteError.message ?? "")
        ) {
          const retry = await supabase.from("account_invites").upsert(
            {
              token: inviteToken,
              company_id: user.companyId,
              staff_id: member.id,
              email: member.email,
              expires_at: inviteExpiresAt ?? inviteExpiry(),
              created_by: user.id || null,
            },
            { onConflict: "staff_id" },
          );
          inviteError = retry.error;
        }
        if (inviteError) {
          toast.error("Teammate saved, invite link did not", {
            description: isMissingAccountManagement(inviteError)
              ? missingAccountManagementMessage()
              : inviteError.message,
          });
          return false;
        }
      } else {
        const { error: clearInvite } = await supabase.from("account_invites").delete().eq("staff_id", member.id);
        if (clearInvite && !isMissingAccountManagement(clearInvite)) {
          toast.error("Could not clear the old invite", { description: clearInvite.message });
        }
      }
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ role: member.role, full_name: member.name, title: member.title })
        .eq("staff_id", member.id);
      if (profileError && !isMissingAccountManagement(profileError) && profileError.code !== "PGRST116") {
        toast.error("Seat saved, login role did not update", { description: profileError.message });
      }
      return persistTeamMemberships(supabase, user.companyId, member);
    },
    [user.companyId, user.id],
  );

  const persistNotificationGroups = useCallback(
    async (member: StaffMember) => {
      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") return true;
      const supabase = createClient();
      const groups = normalizeNotificationGroups(member.role, member.notificationGroups);
      const cleared = await supabase
        .from("notification_group_members")
        .delete()
        .eq("staff_id", member.id)
        .eq("company_id", user.companyId);
      if (cleared.error) {
        const missing = cleared.error.code === "PGRST205" || /notification_group_members/i.test(cleared.error.message ?? "");
        if (missing) return true;
        toast.error("Teammate saved, notification groups did not", { description: cleared.error.message });
        return false;
      }
      if (groups.length === 0) return true;
      const inserted = await supabase.from("notification_group_members").insert(
        groups.map((groupKey) => ({
          company_id: user.companyId,
          staff_id: member.id,
          group_key: groupKey,
        })),
      );
      if (inserted.error) {
        toast.error("Teammate saved, notification groups did not", { description: inserted.error.message });
        return false;
      }
      return true;
    },
    [user.companyId],
  );

  const persistTeam = useCallback(
    async (team: Team) => {
      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") return true;
      const supabase = createClient();
      const { error } = await supabase.from("teams").upsert({
        id: team.id,
        company_id: user.companyId,
        name: team.name,
        lead_staff_id: looksLikeUuid(team.leadStaffId) ? team.leadStaffId : null,
      });
      if (error) {
        toast.error("Could not save the team", { description: error.message });
        return false;
      }
      return true;
    },
    [user.companyId],
  );

  const persistLeadClears = useCallback(
    async (nextTeams: Team[], previous: Team[]) => {
      for (const team of nextTeams) {
        const before = previous.find((item) => item.id === team.id);
        if (!before || before.leadStaffId === team.leadStaffId) continue;
        const ok = await persistTeam(team);
        if (!ok) return false;
      }
      return true;
    },
    [persistTeam],
  );

  const inviteStaff = useCallback(
    async (input: {
      name: string;
      email: string;
      role: SeatRole;
      title?: string;
      phone?: string;
      teamId?: string | null;
      teamIds?: string[] | null;
    }) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can add people.");
        return null;
      }
      const name = input.name.trim();
      const email = normalizeSeatEmail(input.email);
      if (!name) {
        toast.error("Name is required.");
        return null;
      }
      if (email && state.staff.some((member) => normalizeSeatEmail(member.email) === email)) {
        toast.error("That email already belongs to someone on this company.");
        return null;
      }
      const teamIds = inviteTeamIds(input, state.teams);
      if (!teamIds) {
        toast.error("Pick a team that still exists.");
        return null;
      }
      const token = email ? newInviteToken() : null;
      const expires = email ? inviteExpiry() : null;
      const member: StaffMember = staffWithTeams(
        {
          id: crypto.randomUUID(),
          name,
          title: input.title?.trim() || defaultTitleForRole(input.role),
          role: input.role,
          teamId: null,
          initials: initialsFromName(name),
          email,
          phone: storedPhone(input.phone),
          cardSlug: mintPersonCardSlug(
            name,
            "",
            state.staff.map((item) => item.cardSlug),
          ),
          locked: false,
          restricted: false,
          inviteToken: token,
          inviteExpiresAt: expires,
          emailSignature: "",
        },
        teamIds,
      );
      const ok = await persistStaffFields(member, { inviteToken: token, inviteExpiresAt: expires });
      if (!ok) return null;
      let nextTeams = state.teams;
      const primaryTeamId = member.teamId ?? "";
      if (primaryTeamId && member.role === "team_lead") {
        const team = nextTeams.find((item) => item.id === primaryTeamId);
        if (team && !team.leadStaffId) {
          const withLead = { ...team, leadStaffId: member.id };
          const saved = await persistTeam(withLead);
          if (saved) nextTeams = nextTeams.map((item) => (item.id === primaryTeamId ? withLead : item));
        }
      }
      setState((current) => ({
        ...current,
        staff: [...current.staff, member],
        teams: nextTeams,
      }));
      if ((member.role === "team_lead" || member.role === "team_admin") && !primaryTeamId) {
        toast.message("Give that seat a team so they can see teammates’ books.");
      }
      const inviteUrl = token ? inviteSignupUrl(window.location.origin, token) : null;
      toast.success(email ? `Invite ready for ${name}` : `${name} added to the roster`);
      return { member, inviteUrl };
    },
    [canEditCompany, persistStaffFields, persistTeam, state.staff, state.teams],
  );

  const inviteStaffMany = useCallback(
    async (
      rows: Array<{
        name: string;
        email: string;
        role: SeatRole;
        title?: string;
        teamId?: string | null;
        teamIds?: string[] | null;
      }>,
    ) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can add people.");
        return [];
      }
      const taken = new Set(
        state.staff.map((member) => normalizeSeatEmail(member.email)).filter(Boolean),
      );
      const created: Array<{ member: StaffMember; inviteUrl: string | null }> = [];
      const slugs = state.staff.map((item) => item.cardSlug);
      let nextTeams = state.teams;
      for (const input of rows) {
        const name = input.name.trim();
        const email = normalizeSeatEmail(input.email);
        if (!name || !email) {
          toast.error("Every invited row needs a name and email.");
          break;
        }
        if (taken.has(email)) {
          toast.error(`${email} already belongs to someone on this company.`);
          break;
        }
        const teamIds = inviteTeamIds(input, nextTeams);
        if (!teamIds) {
          toast.error("Pick a team that still exists.");
          break;
        }
        const token = newInviteToken();
        const expires = inviteExpiry();
        const member: StaffMember = staffWithTeams(
          {
            id: crypto.randomUUID(),
            name,
            title: input.title?.trim() || defaultTitleForRole(input.role),
            role: input.role,
            teamId: null,
            initials: initialsFromName(name),
            email,
            phone: "",
            cardSlug: mintPersonCardSlug(name, "", slugs),
            locked: false,
            restricted: false,
            inviteToken: token,
            inviteExpiresAt: expires,
            emailSignature: "",
          },
          teamIds,
        );
        slugs.push(member.cardSlug);
        const ok = await persistStaffFields(member, { inviteToken: token, inviteExpiresAt: expires });
        if (!ok) break;
        taken.add(email);
        const primaryTeamId = member.teamId ?? "";
        if (primaryTeamId && member.role === "team_lead") {
          const team = nextTeams.find((item) => item.id === primaryTeamId);
          if (team && !team.leadStaffId) {
            const withLead = { ...team, leadStaffId: member.id };
            const saved = await persistTeam(withLead);
            if (saved) nextTeams = nextTeams.map((item) => (item.id === primaryTeamId ? withLead : item));
          }
        }
        created.push({
          member,
          inviteUrl: inviteSignupUrl(window.location.origin, token),
        });
      }
      if (created.length) {
        const members = created.map((item) => item.member);
        setState((current) => ({
          ...current,
          staff: [...current.staff, ...members],
          teams: nextTeams,
        }));
      }
      return created;
    },
    [canEditCompany, persistStaffFields, persistTeam, state.staff, state.teams],
  );

  const updateStaffAccount = useCallback(
    async (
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
    ) => {
      const profileKeys = new Set([
        "name",
        "title",
        "phone",
        "emailSignature",
        "photoUrl",
        "photoStoragePath",
        "googleLocationId",
      ]);
      const mintingOwnCard = Boolean(
        patch.cardSlug &&
          id === viewer?.id &&
          !state.staff.find((member) => member.id === id)?.cardSlug,
      );
      const onlyOwnProfile = Object.keys(patch).every(
        (key) => profileKeys.has(key) || (mintingOwnCard && key === "cardSlug"),
      );
      const editingSelf = id === viewer?.id;
      if (!canEditCompany && !(editingSelf && onlyOwnProfile)) {
        toast.error(
          editingSelf
            ? "Only a company admin can change login, role, or email."
            : "Only a company admin can change other accounts.",
        );
        return false;
      }
      const current = state.staff.find((member) => member.id === id);
      if (!current) return false;
      const requestedSlug = patch.cardSlug !== undefined ? normalizePersonCardSlug(patch.cardSlug) : "";
      const currentSlug = normalizePersonCardSlug(current.cardSlug || "");
      if (
        requestedSlug &&
        requestedSlug !== currentSlug &&
        takenCardSlugs(state.staff, id).has(requestedSlug)
      ) {
        toast.error("That card URL is already in use.");
        return false;
      }
      const next: StaffMember = {
        ...current,
        ...patch,
        name: patch.name !== undefined ? patch.name.trim() : current.name,
        title: patch.title !== undefined ? patch.title.trim() : current.title,
        email: patch.email !== undefined ? normalizeSeatEmail(patch.email) : current.email,
        phone: patch.phone !== undefined ? storedPhone(patch.phone) : current.phone,
        emailSignature:
          patch.emailSignature !== undefined ? patch.emailSignature.trim() : current.emailSignature,
        googleLocationId:
          patch.googleLocationId !== undefined
            ? (looksLikeUuid(patch.googleLocationId) ? patch.googleLocationId : null)
            : (current.googleLocationId ?? null),
        cardSlug: requestedSlug
          ? requestedSlug
          : current.cardSlug ||
            mintPersonCardSlug(
              patch.name !== undefined ? patch.name.trim() : current.name,
              "",
              takenCardSlugs(state.staff, id),
            ),
        initials:
          patch.name !== undefined ? initialsFromName(patch.name.trim() || current.name) : current.initials,
      };
      const requestedTeamIds =
        patch.teamIds !== undefined
          ? normalizeTeamIds(patch.teamIds)
          : patch.teamId !== undefined
            ? normalizeTeamIds([patch.teamId])
            : undefined;
      const placed =
        requestedTeamIds !== undefined ? staffWithTeams(next, requestedTeamIds, current.teamId) : next;
      if (requestedTeamIds !== undefined) {
        next.teamId = placed.teamId;
        next.teamIds = placed.teamIds;
      }
      if (patch.notificationGroups !== undefined || patch.role !== undefined) {
        next.notificationGroups = normalizeNotificationGroups(
          next.role,
          patch.notificationGroups ?? current.notificationGroups,
        );
      }
      if (!next.name) {
        toast.error("Name is required.");
        return false;
      }
      if (wouldLeaveNoAdmin(state.staff, id, next)) {
        toast.error("Keep at least one unlocked company admin.");
        return false;
      }
      if (id === viewer?.id && (next.locked || Boolean(patch.restricted && next.restricted))) {
        toast.error("You cannot lock or restrict your own seat.");
        return false;
      }
      if (
        next.email &&
        state.staff.some((member) => member.id !== id && normalizeSeatEmail(member.email) === next.email)
      ) {
        toast.error("That email already belongs to someone on this company.");
        return false;
      }
      if (!next.email) {
        next.inviteToken = null;
        next.inviteExpiresAt = null;
      }
      const ok = await persistStaffFields(next);
      if (!ok) return false;
      if (patch.notificationGroups !== undefined) {
        const groupsOk = await persistNotificationGroups(next);
        if (!groupsOk) return false;
      }
      let nextTeams = state.teams;
      if (requestedTeamIds !== undefined && !sameTeamIds(current, next)) {
        nextTeams = teamsLedAfterMembershipChange(nextTeams, id, memberTeamIds(next));
        if (next.role === "team_lead") {
          const previous = new Set(memberTeamIds(current));
          for (const teamId of memberTeamIds(next)) {
            if (previous.has(teamId)) continue;
            const team = nextTeams.find((item) => item.id === teamId);
            if (team && !team.leadStaffId) {
              nextTeams = nextTeams.map((item) => (item.id === teamId ? { ...item, leadStaffId: id } : item));
              break;
            }
          }
        }
        const savedLeads = await persistLeadClears(nextTeams, state.teams);
        if (!savedLeads) return false;
      }
      setState((currentBook) => ({
        ...currentBook,
        staff: currentBook.staff.map((member) => (member.id === id ? next : member)),
        teams: nextTeams,
      }));
      if (id === user.staffId) {
        setUser((currentUser) => ({
          ...currentUser,
          name: next.name,
          title: next.title,
          role: next.role,
          teamId: next.teamId,
          teamIds: memberTeamIds(next),
        }));
      }
      if ((next.role === "team_lead" || next.role === "team_admin") && memberTeamIds(next).length === 0) {
        toast.message("Give that seat a team so they can see teammates’ books.");
      }
      toast.success(`${next.name} updated`);
      return true;
    },
    [canEditCompany, persistLeadClears, persistNotificationGroups, persistStaffFields, state.staff, state.teams, user.staffId, viewer?.id],
  );

  const persistStaffPhoto = useCallback(
    async (staffId: string, photoUrl: string, photoStoragePath: string, message: string) => {
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      if (!canEditCompany && staffId !== viewer?.id) {
        toast.error("Only a company admin can change other accounts.");
        return false;
      }
      const next: StaffMember = { ...current, photoUrl, photoStoragePath };
      const ok = await persistStaffFields(next);
      if (!ok) return false;
      setState((book) => ({
        ...book,
        staff: book.staff.map((member) => (member.id === staffId ? next : member)),
      }));
      toast.success(message);
      return true;
    },
    [canEditCompany, persistStaffFields, state.staff, viewer?.id],
  );

  const uploadStaffPhoto = useCallback(
    async (staffId: string, file: File) => {
      const invalid = validateLogoFile(file);
      if (invalid) {
        toast.error(invalid);
        return false;
      }
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      if (!canEditCompany && staffId !== viewer?.id) {
        toast.error("Only a company admin can change other accounts.");
        return false;
      }
      const stored = await uploadCompanyAsset(
        file,
        "seat-photo",
        current.photoStoragePath?.trim() ?? "",
      );
      if (!stored) return false;
      return persistStaffPhoto(staffId, stored.url, stored.path, "Photo added to their card.");
    },
    [canEditCompany, persistStaffPhoto, state.staff, uploadCompanyAsset, viewer?.id],
  );

  const removeStaffPhoto = useCallback(
    async (staffId: string) => {
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      const previousPath = current.photoStoragePath?.trim() ?? "";
      if (previousPath) {
        void deleteViaApi(previousPath, "company-assets").catch(() => undefined);
      }
      return persistStaffPhoto(staffId, "", "", "Photo removed. The card falls back to initials.");
    },
    [persistStaffPhoto, state.staff],
  );

  const persistStaffCardHeader = useCallback(
    async (staffId: string, cardHeaderUrl: string, cardHeaderStoragePath: string, message: string) => {
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      if (!canEditCompany && staffId !== viewer?.id) {
        toast.error("Only a company admin can change other accounts.");
        return false;
      }
      const next: StaffMember = { ...current, cardHeaderUrl, cardHeaderStoragePath };
      const ok = await persistStaffFields(next);
      if (!ok) return false;
      setState((book) => ({
        ...book,
        staff: book.staff.map((member) => (member.id === staffId ? next : member)),
      }));
      toast.success(message);
      return true;
    },
    [canEditCompany, persistStaffFields, state.staff, viewer?.id],
  );

  const uploadStaffCardHeader = useCallback(
    async (staffId: string, file: File) => {
      const invalid = validateLogoFile(file, "image");
      if (invalid) {
        toast.error(invalid);
        return false;
      }
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      if (!canEditCompany && staffId !== viewer?.id) {
        toast.error("Only a company admin can change other accounts.");
        return false;
      }
      const stored = await uploadCompanyAsset(
        file,
        "card-header",
        current.cardHeaderStoragePath?.trim() ?? "",
      );
      if (!stored) return false;
      return persistStaffCardHeader(
        staffId,
        stored.url,
        stored.path,
        "Header image added to their card.",
      );
    },
    [canEditCompany, persistStaffCardHeader, state.staff, uploadCompanyAsset, viewer?.id],
  );

  const removeStaffCardHeader = useCallback(
    async (staffId: string) => {
      const current = state.staff.find((member) => member.id === staffId);
      if (!current) return false;
      const previousPath = current.cardHeaderStoragePath?.trim() ?? "";
      if (previousPath) {
        void deleteViaApi(previousPath, "company-assets").catch(() => undefined);
      }
      return persistStaffCardHeader(
        staffId,
        "",
        "",
        "Header image removed. This card uses the company header again.",
      );
    },
    [persistStaffCardHeader, state.staff],
  );

  const refreshStaffInvite = useCallback(
    async (id: string) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can send invites.");
        return null;
      }
      const current = state.staff.find((member) => member.id === id);
      if (!current) return null;
      if (!current.email) {
        toast.error("Add an email before sending an invite.");
        return null;
      }
      if (current.locked) {
        toast.error("Unlock this account before sending an invite.");
        return null;
      }
      const token = newInviteToken();
      const expires = inviteExpiry();
      const next: StaffMember = {
        ...current,
        inviteToken: token,
        inviteExpiresAt: expires,
        inviteUsedAt: null,
        inviteAcceptedAt: null,
        inviteDeclinedAt: null,
      };
      const ok = await persistStaffFields(next, { inviteToken: token, inviteExpiresAt: expires });
      if (!ok) return null;
      setState((currentBook) => ({
        ...currentBook,
        staff: currentBook.staff.map((member) => (member.id === id ? next : member)),
      }));
      toast.success(`Invite refreshed for ${current.name}`);
      return inviteSignupUrl(window.location.origin, token);
    },
    [canEditCompany, persistStaffFields, state.staff],
  );

  const revokeStaffInvite = useCallback(
    async (id: string) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can revoke invites.");
        return false;
      }
      const current = state.staff.find((member) => member.id === id);
      if (!current) return false;
      const next: StaffMember = { ...current, inviteToken: null, inviteExpiresAt: null };
      const ok = await persistStaffFields(next, { inviteToken: null, inviteExpiresAt: null });
      if (!ok) return false;
      setState((currentBook) => ({
        ...currentBook,
        staff: currentBook.staff.map((member) => (member.id === id ? next : member)),
      }));
      toast.success(`Invite revoked for ${current.name}`);
      return true;
    },
    [canEditCompany, persistStaffFields, state.staff],
  );

  const removeStaff = useCallback(
    async (id: string, reassignTo?: string | null) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can remove people.");
        return false;
      }
      const current = state.staff.find((member) => member.id === id);
      if (!current) return false;
      if (id === viewer?.id || id === user.staffId) {
        toast.error("You cannot remove your own seat.");
        return false;
      }
      if (wouldLeaveNoAdmin(state.staff, id, { role: "project_manager", locked: true, restricted: true })) {
        toast.error("Keep at least one unlocked company admin.");
        return false;
      }
      const requested = reassignTo && state.staff.some((member) => member.id === reassignTo && member.id !== id)
        ? reassignTo
        : "";
      const fallbackId = requested || viewer?.id || user.staffId;
      const applyLocalRemove = () => {
        setState((currentBook) => ({
          ...currentBook,
          staff: currentBook.staff.filter((member) => member.id !== id),
          contacts: currentBook.contacts.map((contact) =>
            contact.ownerStaffId === id ? { ...contact, ownerStaffId: fallbackId } : contact,
          ),
          opportunities: currentBook.opportunities.map((opportunity) => ({
            ...opportunity,
            ownerStaffId: opportunity.ownerStaffId === id ? fallbackId : opportunity.ownerStaffId,
            originatorStaffId:
              opportunity.originatorStaffId === id ? fallbackId : opportunity.originatorStaffId,
          })),
          jobs: currentBook.jobs.map((job) =>
            job.ownerStaffId === id ? { ...job, ownerStaffId: fallbackId } : job,
          ),
          teams: currentBook.teams.map((team) =>
            team.leadStaffId === id ? { ...team, leadStaffId: fallbackId } : team,
          ),
        }));
      };
      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") {
        applyLocalRemove();
        toast.success(`${current.name} removed`);
        return true;
      }
      const supabase = createClient();
      const reassign = async (table: "contacts" | "opportunities" | "jobs" | "teams", column: string) => {
        const { error } = await supabase
          .from(table)
          .update({ [column]: fallbackId } as never)
          .eq("company_id", user.companyId)
          .eq(column, id);
        if (error && !isMissingAccountManagement(error) && error.code !== "PGRST204") {
          toast.error(`Could not reassign ${table}`, { description: error.message });
        }
      };
      await reassign("contacts", "owner_staff_id");
      await reassign("opportunities", "owner_staff_id");
      await reassign("opportunities", "originator_staff_id");
      await reassign("jobs", "owner_staff_id");
      await reassign("teams", "lead_staff_id");
      await supabase.from("account_invites").delete().eq("staff_id", id);
      const { error: profileError } = await supabase.from("profiles").delete().eq("staff_id", id);
      if (profileError && !isMissingAccountManagement(profileError)) {
        const locked: StaffMember = { ...current, locked: true };
        const ok = await persistStaffFields(locked);
        if (ok) {
          setState((currentBook) => ({
            ...currentBook,
            staff: currentBook.staff.map((member) => (member.id === id ? locked : member)),
          }));
        }
        toast.error("Could not remove their login, so the seat was locked instead", {
          description: profileError.message,
        });
        return false;
      }
      const { error } = await supabase.from("team_members").delete().eq("id", id);
      if (error) {
        toast.error("Could not remove teammate", { description: error.message });
        return false;
      }
      applyLocalRemove();
      toast.success(`${current.name} removed`);
      return true;
    },
    [canEditCompany, persistStaffFields, state.staff, user.companyId, user.staffId, viewer?.id],
  );

  const persistGoogleLocations = useCallback(
    async (next: GoogleLocation[], message: string) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can change review locations.");
        return false;
      }
      setState((book) => ({ ...book, googleLocations: next }));
      if (isSupabaseConfigured() && user.companyId && user.companyId !== "local") {
        const supabase = createClient();
        const { error } = await supabase.from("google_locations").upsert(
          next.map((location) => ({
            id: location.id,
            company_id: user.companyId,
            name: location.name,
            review_url: location.reviewUrl,
            is_default: location.isDefault,
          })),
        );
        if (error) {
          toast.error(
            isMissingPaymentReviewColumns(error) ? missingPaymentReviewMessage() : error.message,
          );
          return false;
        }
      }
      if (message) toast.success(message);
      return true;
    },
    [canEditCompany, user.companyId],
  );

  const addGoogleLocation = useCallback(
    async (input: { name: string; reviewUrl: string }) => {
      const name = input.name.trim();
      if (!name) {
        toast.error("Name the location.");
        return null;
      }
      const location: GoogleLocation = {
        id: crypto.randomUUID(),
        name,
        reviewUrl: input.reviewUrl.trim(),
        // The first listing is what everyone without one of their own uses.
        isDefault: state.googleLocations.length === 0,
      };
      const ok = await persistGoogleLocations(
        [...state.googleLocations, location],
        `${name} added.`,
      );
      return ok ? location : null;
    },
    [persistGoogleLocations, state.googleLocations],
  );

  const updateGoogleLocation = useCallback(
    async (id: string, patch: { name?: string; reviewUrl?: string; isDefault?: boolean }) => {
      const current = state.googleLocations.find((location) => location.id === id);
      if (!current) return false;
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) {
        toast.error("Name the location.");
        return false;
      }
      const makeDefault = patch.isDefault ?? current.isDefault;
      const next = state.googleLocations.map((location) => {
        if (location.id === id) {
          return {
            ...location,
            name,
            reviewUrl: patch.reviewUrl !== undefined ? patch.reviewUrl.trim() : location.reviewUrl,
            isDefault: makeDefault,
          };
        }
        // Postgres allows one default per company.
        return makeDefault ? { ...location, isDefault: false } : location;
      });
      return persistGoogleLocations(next, `${name} saved.`);
    },
    [persistGoogleLocations, state.googleLocations],
  );

  const removeGoogleLocation = useCallback(
    async (id: string) => {
      const current = state.googleLocations.find((location) => location.id === id);
      if (!current) return false;
      if (!canEditCompany) {
        toast.error("Only a company admin can change review locations.");
        return false;
      }
      const assigned = state.staff.filter((member) => member.googleLocationId === id);
      if (isSupabaseConfigured() && user.companyId && user.companyId !== "local") {
        const supabase = createClient();
        const { error } = await supabase.from("google_locations").delete().eq("id", id);
        if (error) {
          toast.error(error.message);
          return false;
        }
      }
      const remaining = state.googleLocations.filter((location) => location.id !== id);
      // Postgres nulls the seats out on delete; mirror that here.
      setState((book) => ({
        ...book,
        googleLocations: remaining,
        staff: book.staff.map((member) =>
          member.googleLocationId === id ? { ...member, googleLocationId: null } : member,
        ),
      }));
      if (current.isDefault && remaining.length > 0) {
        await persistGoogleLocations(
          remaining.map((location, index) => ({ ...location, isDefault: index === 0 })),
          "",
        );
      }
      toast.success(
        assigned.length > 0
          ? `${current.name} removed. ${assigned.length} ${assigned.length === 1 ? "person" : "people"} moved to the default listing.`
          : `${current.name} removed.`,
      );
      return true;
    },
    [canEditCompany, persistGoogleLocations, state.googleLocations, state.staff, user.companyId],
  );

  const addTeam = useCallback(
    async (input: { name: string; leadStaffId?: string | null }) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can add teams.");
        return null;
      }
      const name = input.name.trim();
      if (!name) {
        toast.error("Name the team.");
        return null;
      }
      if (state.teams.some((team) => team.name.toLowerCase() === name.toLowerCase())) {
        toast.error("A team with that name already exists.");
        return null;
      }
      const leadStaffId = looksLikeUuid(input.leadStaffId) ? input.leadStaffId! : "";
      if (leadStaffId && !state.staff.some((member) => member.id === leadStaffId && !member.locked)) {
        toast.error("Pick someone with an active seat as the lead.");
        return null;
      }
      const team: Team = { id: crypto.randomUUID(), name, leadStaffId: "" };
      const saved = await persistTeam(team);
      if (!saved) return null;
      let nextTeams = [...state.teams, team];
      let nextStaff = state.staff;
      if (leadStaffId) {
        const withLead = { ...team, leadStaffId };
        const proposed = teamsAfterLeavingLead(
          nextTeams.map((item) => (item.id === team.id ? withLead : item)),
          leadStaffId,
          team.id,
        );
        const leadsOk = await persistLeadClears(proposed, nextTeams);
        if (leadsOk) {
          nextTeams = proposed;
          const lead = nextStaff.find((member) => member.id === leadStaffId);
          if (lead && !memberTeamIds(lead).includes(team.id)) {
            const moved = addTeamMembership(lead, team.id);
            const ok = await persistStaffFields(moved);
            if (ok) nextStaff = nextStaff.map((member) => (member.id === leadStaffId ? moved : member));
          }
        } else {
          toast.message(`${name} is on the roster. Edit the team to set a lead.`);
        }
      }
      setState((current) => ({ ...current, teams: nextTeams, staff: nextStaff }));
      toast.success(`${name} added`);
      return nextTeams.find((item) => item.id === team.id) ?? team;
    },
    [canEditCompany, persistLeadClears, persistStaffFields, persistTeam, state.staff, state.teams],
  );

  const updateTeam = useCallback(
    async (id: string, patch: { name?: string; leadStaffId?: string | null }) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can change teams.");
        return false;
      }
      const current = state.teams.find((team) => team.id === id);
      if (!current) return false;
      const name = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!name) {
        toast.error("Name the team.");
        return false;
      }
      if (state.teams.some((team) => team.id !== id && team.name.toLowerCase() === name.toLowerCase())) {
        toast.error("A team with that name already exists.");
        return false;
      }
      const leadStaffId =
        patch.leadStaffId !== undefined
          ? looksLikeUuid(patch.leadStaffId)
            ? patch.leadStaffId ?? ""
            : ""
          : current.leadStaffId;
      if (leadStaffId && !state.staff.some((member) => member.id === leadStaffId)) {
        toast.error("That lead is no longer on the roster.");
        return false;
      }
      const next: Team = { ...current, name, leadStaffId };
      let nextTeams = state.teams.map((team) => (team.id === id ? next : team));
      if (leadStaffId) nextTeams = teamsAfterLeavingLead(nextTeams, leadStaffId, id);
      const saved = await persistTeam(next);
      if (!saved) return false;
      const leadsOk = await persistLeadClears(nextTeams, state.teams);
      if (!leadsOk) return false;
      let nextStaff = state.staff;
      if (leadStaffId) {
        const lead = nextStaff.find((member) => member.id === leadStaffId);
        if (lead && !memberTeamIds(lead).includes(id)) {
          const moved = addTeamMembership(lead, id);
          const ok = await persistStaffFields(moved);
          if (!ok) return false;
          nextStaff = nextStaff.map((member) => (member.id === leadStaffId ? moved : member));
        }
      }
      setState((currentBook) => ({ ...currentBook, teams: nextTeams, staff: nextStaff }));
      toast.success(`${name} updated`);
      return true;
    },
    [canEditCompany, persistLeadClears, persistStaffFields, persistTeam, state.staff, state.teams],
  );

  const removeTeam = useCallback(
    async (id: string) => {
      if (!canEditCompany) {
        toast.error("Only a company admin can remove teams.");
        return false;
      }
      const current = state.teams.find((team) => team.id === id);
      if (!current) return false;
      const apply = () => {
        setState((currentBook) => ({
          ...currentBook,
          teams: currentBook.teams.filter((team) => team.id !== id),
          staff: currentBook.staff.map((member) => {
            const ids = memberTeamIds(member);
            if (!ids.includes(id)) return member;
            return staffWithTeams(member, ids.filter((teamId) => teamId !== id));
          }),
        }));
      };
      if (!isSupabaseConfigured() || !user.companyId || user.companyId === "local") {
        apply();
        toast.success(`${current.name} removed. People on it lose this team.`);
        return true;
      }
      const supabase = createClient();
      const { error } = await supabase.from("teams").delete().eq("id", id).eq("company_id", user.companyId);
      if (error) {
        toast.error("Could not remove the team", { description: error.message });
        return false;
      }
      apply();
      toast.success(`${current.name} removed. People on it lose this team.`);
      return true;
    },
    [canEditCompany, state.teams, user.companyId],
  );

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  const signOut = useCallback(async () => {
    void recordCompanyAudit({
      entityType: "session",
      entityId: user.id || user.staffId || "session",
      action: "logout",
      label: user.name,
      detail: "Signed out",
    });
    if (isSupabaseConfigured() || clerkBrowserEnabled()) {
      await signOutBrowserSession();
    }
    router.replace("/login");
    router.refresh();
  }, [recordCompanyAudit, router, user.id, user.name, user.staffId]);

  const value = useMemo<CrmContextValue>(
    () => ({
      ...scoped,
      tasks: collapseSharedReviewTasks(scoped.tasks).tasks,
      user: displayUser,
      viewer,
      effectiveStaff,
      impersonatedStaff,
      loginAsOptions,
      scopeLabel: viewer
        ? scopeDescription(effectiveStaff ?? viewer, viewer, Boolean(impersonatedStaff), state.teams)
        : "",
      teamMembers,
      book: state,
      configured,
      hydrated,
      hydrateError,
      messagesReady,
      messagesError,
      liveStatus,
      switchSeat,
      loginAs,
      stopLoginAs,
      getClient,
      getContact,
      customerName,
      getOpportunity,
      getJob,
      getEstimate,
      getEstimateTemplate,
      getInvoice,
      getChangeOrder,
      getMaterialOrder,
      getMaterialOrderTemplate,
      jobForOpportunity,
      company: companySettings,
      canEditCompany,
      updateCompany,
      uploadCompanyLogo,
      removeCompanyLogo,
      inviteStaff,
      inviteStaffMany,
      updateStaffAccount,
      uploadStaffPhoto,
      removeStaffPhoto,
      uploadStaffCardHeader,
      removeStaffCardHeader,
      addGoogleLocation,
      updateGoogleLocation,
      removeGoogleLocation,
      addTeam,
      updateTeam,
      removeTeam,
      refreshStaffInvite,
      revokeStaffInvite,
      removeStaff,
      moveOpportunity,
      moveWork,
      updateOpportunity,
      assignOpportunityOwner,
      fileReturningClientNotice,
      decideReturningClientLead,
      decideJobCodeReview,
      updateJob,
      deleteJob,
      restoreJob,
      addOpportunity,
      addClient,
      updateClient,
      addContact,
      updateContact,
      addJob,
      addActivity,
      sendTextMessage,
      reactToText,
      unsendText,
      logOutboundText,
      logOutboundEmail,
      refreshEmailStatuses,
      markThreadOpened,
      addThreadMember,
      removeThreadMember,
      toggleTask,
      addTask,
      updateTask,
      deleteTask,
      saveAutomation,
      setAutomationEnabled,
      confirmAutomationRun,
      skipAutomationRun,
      testAutomation,
      addEstimate,
      updateEstimate,
      sendEstimate,
      signEstimateAsAssignee,
      acceptEstimate,
      recordSignedContract,
      declineEstimate,
      reopenEstimate,
      markEstimateViewed,
      ensureEstimateShareToken,
      addEstimateLineFromCatalog,
      addEstimateLinesFromCatalog,
      addCustomEstimateLine,
      updateEstimateLine,
      removeEstimateLine,
      reorderEstimateLine,
      duplicateEstimate,
      addEstimateTemplate,
      updateEstimateTemplate,
      removeEstimateTemplate,
      saveEstimateAsTemplate,
      addCatalogItem,
      updateCatalogItem,
      removeCatalogItem,
      importCatalogItems,
      importHubSpotDeals,
      importHubSpotContacts,
      addPriceList,
      updatePriceList,
      outdatePriceList,
      addTemplateLineFromCatalog,
      addTemplateLinesFromCatalog,
      addCustomTemplateLine,
      updateTemplateLine,
      removeTemplateLine,
      reorderTemplateLine,
      convertEstimateToInvoice,
      createInvoiceDraw,
      addChangeOrder,
      updateChangeOrder,
      addChangeOrderLine,
      addChangeOrderLineFromCatalog,
      updateChangeOrderLine,
      removeChangeOrderLine,
      sendChangeOrder,
      acceptChangeOrder,
      declineChangeOrder,
      voidChangeOrder,
      reopenChangeOrder,
      convertChangeOrderToInvoice,
      addInvoice,
      updateInvoice,
      sendInvoice,
      ensureInvoiceShareToken,
      createPortalInvite,
      createRealtorPortalInvite,
      voidInvoice,
      recordPayment,
      addExpense,
      addForecastedExpense,
      removeForecastedExpense,
      saveExpenseCategory,
      removeExpenseCategory,
      saveChartAccount,
      removeChartAccount,
      saveJobInsurance,
      saveJobPayAtClose,
      saveJobLien,
      saveLienWaiver,
      deleteLienWaiver,
      submitCommissionCloseout,
      saveCommissionCloseoutReview,
      returnCommissionCloseout,
      releaseCommissionCloseout,
      markCommissionPayout,
      requestRefund,
      withdrawRefund,
      decideRefund,
      advanceRefund,
      askRefundQuestion,
      addMaterialOrder,
      updateMaterialOrder,
      applyMaterialOrderTemplate,
      addMaterialOrderLineFromCatalog,
      addCustomMaterialOrderLine,
      updateMaterialOrderLine,
      removeMaterialOrderLine,
      addMaterialOrderTemplate,
      updateMaterialOrderTemplate,
      removeMaterialOrderTemplate,
      saveMaterialOrderAsTemplate,
      addMaterialOrderTemplateLineFromCatalog,
      addCustomMaterialOrderTemplateLine,
      updateMaterialOrderTemplateLine,
      removeMaterialOrderTemplateLine,
      updateExpense,
      updatePayment,
      settlePendingPayment,
      updateInvoiceLine,
      addInvoiceLineFromCatalog,
      addInvoiceLinesFromCatalog,
      addCustomInvoiceLine,
      removeInvoiceLine,
      reorderInvoiceLine,
      setQbStatus,
      addQbReviewComment,
      ensureVendorProfile,
      updateVendorProfileNotes,
      addVendorFeedback,
      removeVendorFeedback,
      addVendorPrice,
      updateVendorPrice,
      removeVendorPrice,
      addScheduleEvent,
      updateScheduleEvent,
      deleteScheduleEvent,
      linkDemoCalendar,
      markCalendarLinked,
      disconnectCalendar,
      setShareWithTeam,
      setCalendarShare,
      loadSampleInbox,
      markGmailLinked,
      disconnectGmail,
      mergeGmailMessages,
      tagGmailThread,
      tagGmailPeople,
      sendGmailMessage,
      progressFor,
      markLessonRead,
      submitQuiz,
      addTrainingBulletin,
      addJobPhoto,
      updateJobPhoto,
      patchJobPhoto,
      deleteJobPhoto,
      restoreJobPhoto,
      revertCompanyAudit,
      logAudit,
      addJobFiles,
      deleteJobFile,
      shareJobFile,
      revokeJobFileShare,
      addEstimateFiles,
      deleteEstimateFile,
      attachCompanyFileToEstimate,
      addInvoiceFiles,
      deleteInvoiceFile,
      attachCompanyFileToInvoice,
      addCompanyFiles,
      updateCompanyFile,
      deleteCompanyFile,
      attachCompanyFileToJob,
      addPhotoReport,
      updatePhotoReport,
      deletePhotoReport,
      ensurePageShareToken,
      reload,
      signOut,
    }),
    [
      scoped,
      displayUser,
      viewer,
      effectiveStaff,
      impersonatedStaff,
      loginAsOptions,
      state,
      teamMembers,
      configured,
      hydrated,
      hydrateError,
      messagesReady,
      messagesError,
      liveStatus,
      switchSeat,
      loginAs,
      stopLoginAs,
      getClient,
      getContact,
      customerName,
      getOpportunity,
      getJob,
      getEstimate,
      getEstimateTemplate,
      getInvoice,
      getChangeOrder,
      getMaterialOrder,
      getMaterialOrderTemplate,
      jobForOpportunity,
      companySettings,
      canEditCompany,
      updateCompany,
      uploadCompanyLogo,
      removeCompanyLogo,
      inviteStaff,
      inviteStaffMany,
      updateStaffAccount,
      uploadStaffPhoto,
      removeStaffPhoto,
      uploadStaffCardHeader,
      removeStaffCardHeader,
      addGoogleLocation,
      updateGoogleLocation,
      removeGoogleLocation,
      addTeam,
      updateTeam,
      removeTeam,
      refreshStaffInvite,
      revokeStaffInvite,
      removeStaff,
      moveOpportunity,
      moveWork,
      updateOpportunity,
      assignOpportunityOwner,
      fileReturningClientNotice,
      decideReturningClientLead,
      decideJobCodeReview,
      updateJob,
      deleteJob,
      restoreJob,
      addOpportunity,
      addClient,
      updateClient,
      addContact,
      updateContact,
      addJob,
      addActivity,
      sendTextMessage,
      reactToText,
      unsendText,
      logOutboundText,
      logOutboundEmail,
      refreshEmailStatuses,
      markThreadOpened,
      addThreadMember,
      removeThreadMember,
      toggleTask,
      addTask,
      updateTask,
      deleteTask,
      saveAutomation,
      setAutomationEnabled,
      confirmAutomationRun,
      skipAutomationRun,
      testAutomation,
      addEstimate,
      updateEstimate,
      sendEstimate,
      signEstimateAsAssignee,
      acceptEstimate,
      recordSignedContract,
      declineEstimate,
      reopenEstimate,
      markEstimateViewed,
      ensureEstimateShareToken,
      addEstimateLineFromCatalog,
      addEstimateLinesFromCatalog,
      addCustomEstimateLine,
      updateEstimateLine,
      removeEstimateLine,
      reorderEstimateLine,
      duplicateEstimate,
      addEstimateTemplate,
      updateEstimateTemplate,
      removeEstimateTemplate,
      saveEstimateAsTemplate,
      addCatalogItem,
      updateCatalogItem,
      removeCatalogItem,
      importCatalogItems,
      importHubSpotDeals,
      importHubSpotContacts,
      addPriceList,
      updatePriceList,
      outdatePriceList,
      addTemplateLineFromCatalog,
      addTemplateLinesFromCatalog,
      addCustomTemplateLine,
      updateTemplateLine,
      removeTemplateLine,
      reorderTemplateLine,
      convertEstimateToInvoice,
      createInvoiceDraw,
      addChangeOrder,
      updateChangeOrder,
      addChangeOrderLine,
      addChangeOrderLineFromCatalog,
      updateChangeOrderLine,
      removeChangeOrderLine,
      sendChangeOrder,
      acceptChangeOrder,
      declineChangeOrder,
      voidChangeOrder,
      reopenChangeOrder,
      convertChangeOrderToInvoice,
      addInvoice,
      updateInvoice,
      sendInvoice,
      ensureInvoiceShareToken,
      createPortalInvite,
      createRealtorPortalInvite,
      voidInvoice,
      recordPayment,
      addExpense,
      addForecastedExpense,
      removeForecastedExpense,
      saveExpenseCategory,
      removeExpenseCategory,
      saveChartAccount,
      removeChartAccount,
      saveJobInsurance,
      saveJobPayAtClose,
      saveJobLien,
      saveLienWaiver,
      deleteLienWaiver,
      submitCommissionCloseout,
      saveCommissionCloseoutReview,
      returnCommissionCloseout,
      releaseCommissionCloseout,
      markCommissionPayout,
      requestRefund,
      withdrawRefund,
      decideRefund,
      advanceRefund,
      askRefundQuestion,
      addMaterialOrder,
      updateMaterialOrder,
      applyMaterialOrderTemplate,
      addMaterialOrderLineFromCatalog,
      addCustomMaterialOrderLine,
      updateMaterialOrderLine,
      removeMaterialOrderLine,
      addMaterialOrderTemplate,
      updateMaterialOrderTemplate,
      removeMaterialOrderTemplate,
      saveMaterialOrderAsTemplate,
      addMaterialOrderTemplateLineFromCatalog,
      addCustomMaterialOrderTemplateLine,
      updateMaterialOrderTemplateLine,
      removeMaterialOrderTemplateLine,
      updateExpense,
      updatePayment,
      settlePendingPayment,
      updateInvoiceLine,
      addInvoiceLineFromCatalog,
      addInvoiceLinesFromCatalog,
      addCustomInvoiceLine,
      removeInvoiceLine,
      reorderInvoiceLine,
      setQbStatus,
      addQbReviewComment,
      ensureVendorProfile,
      updateVendorProfileNotes,
      addVendorFeedback,
      removeVendorFeedback,
      addVendorPrice,
      updateVendorPrice,
      removeVendorPrice,
      addScheduleEvent,
      updateScheduleEvent,
      deleteScheduleEvent,
      linkDemoCalendar,
      markCalendarLinked,
      disconnectCalendar,
      setShareWithTeam,
      setCalendarShare,
      loadSampleInbox,
      markGmailLinked,
      disconnectGmail,
      mergeGmailMessages,
      tagGmailThread,
      tagGmailPeople,
      sendGmailMessage,
      progressFor,
      markLessonRead,
      submitQuiz,
      addTrainingBulletin,
      addJobPhoto,
      updateJobPhoto,
      patchJobPhoto,
      deleteJobPhoto,
      restoreJobPhoto,
      revertCompanyAudit,
      logAudit,
      addJobFiles,
      deleteJobFile,
      shareJobFile,
      revokeJobFileShare,
      addEstimateFiles,
      deleteEstimateFile,
      attachCompanyFileToEstimate,
      addInvoiceFiles,
      deleteInvoiceFile,
      attachCompanyFileToInvoice,
      addCompanyFiles,
      updateCompanyFile,
      deleteCompanyFile,
      attachCompanyFileToJob,
      addPhotoReport,
      updatePhotoReport,
      deletePhotoReport,
      ensurePageShareToken,
      reload,
      signOut,
    ]
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm() {
  const context = useContext(CrmContext);
  if (!context) {
    throw new Error("useCrm must be used within CrmProvider");
  }
  return context;
}

export function useCrmOptional() {
  return useContext(CrmContext);
}
