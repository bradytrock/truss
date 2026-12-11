import type { ClientType, DeliveryMethod, ProjectType } from "@/lib/types";

export const NULLABLE_COMPANY_SQL = "supabase/migrations/20260819280000_nullable_company.sql";
export const ESTIMATE_WRITER_SQL = "supabase/migrations/20260819290000_estimate_writer.sql";
export const ESTIMATE_LINE_PHOTOS_SQL = "supabase/migrations/20260825200000_estimate_line_photos.sql";

export function isMissingEstimateLinePhotos(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  return (error.message ?? "").toLowerCase().includes("photo_ids");
}

export function missingEstimateLinePhotosMessage() {
  return `Saved in this browser. Run ${ESTIMATE_LINE_PHOTOS_SQL} in the SQL editor so line photos stay on the proposal.`;
}

export const RESIDENTIAL_ENUMS_SQL = "supabase/migrations/20260819200000_residential_homeowners.sql";
export const JOB_OVERVIEW_SQL = "supabase/migrations/20260819270000_job_overview.sql";

export const ESTIMATE_SECOND_SIGNER_SQL = "supabase/migrations/20260819350000_estimate_second_signer.sql";
export const ESTIMATE_OWNER_SIGNATURE_SQL =
  "supabase/migrations/20260819360000_estimate_owner_signature.sql";

export function isMissingSecondSigner(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("second_contact_id") || message.includes("second_accepted_at");
}

export function missingSecondSignerMessage() {
  return `Saved in this browser. Run ${ESTIMATE_SECOND_SIGNER_SQL} in the SQL editor to keep a second homeowner and both signatures in Postgres.`;
}

export function isMissingOwnerSignature(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("owner_signed_at") || message.includes("owner_signed_name");
}

export function missingOwnerSignatureMessage() {
  return `Saved in this browser. Run ${ESTIMATE_OWNER_SIGNATURE_SQL} in the SQL editor so sending a proposal keeps the project owner's signature in Postgres.`;
}

export const ESTIMATE_ASSIGNEE_SIGNATURE_SQL =
  "supabase/migrations/20261112140000_estimate_assignee_signature.sql";

export function isMissingAssigneeSignature(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("owner_signed_image") ||
    message.includes("owner_signed_staff_id") ||
    message.includes("owner_signed_title")
  );
}

export function missingAssigneeSignatureMessage() {
  return `Saved in this browser. Run ${ESTIMATE_ASSIGNEE_SIGNATURE_SQL} in the SQL editor so a signature on an estimate is kept in Postgres.`;
}

export function isMissingEstimateWriter(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  if (isMissingSecondSigner(error)) return false;
  if (isMissingOwnerSignature(error)) return false;
  if (isMissingEstimateLinePhotos(error)) return false;
  if (isMissingEstimatePackages(error)) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("tax_rate") ||
    message.includes("discount_kind") ||
    message.includes("deposit_kind") ||
    message.includes("group_name") ||
    message.includes("contact_id")
  );
}

export function missingEstimateWriterMessage() {
  return `Saved in this browser. Run ${ESTIMATE_WRITER_SQL} in the SQL editor to keep tax, optional lines, and terms in Postgres.`;
}

export const ESTIMATE_PACKAGES_SQL = "supabase/migrations/20260831140000_estimate_packages.sql";

export function isMissingEstimatePackages(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("package_mode") ||
    message.includes("selected_package") ||
    message.includes("select_shared_estimate_package") ||
    (message.includes("package") && message.includes("estimate_lines")) ||
    (message.includes("package") && message.includes("estimate_template_lines")) ||
    (message.includes("'package'") && message.includes("column")) ||
    (message.includes('"package"') && message.includes("column"))
  );
}

export function missingEstimatePackagesMessage() {
  return `Saved in this browser. Run ${ESTIMATE_PACKAGES_SQL} in the SQL editor so proposal options stay on the estimate.`;
}

export const ESTIMATE_TEMPLATE_PACKAGES_SQL =
  "supabase/migrations/20260921120000_estimate_template_packages.sql";

export function isMissingEstimateTemplatePackages(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const mentionsTemplate =
    message.includes("estimate_template") ||
    message.includes("estimate_templates") ||
    message.includes("estimate_template_lines");
  if (!mentionsTemplate && !isMissingEstimatePackages(error)) return false;
  return (
    message.includes("package_mode") ||
    message.includes("selected_package") ||
    (message.includes("package") && message.includes("estimate_template_lines")) ||
    (message.includes("'package'") && message.includes("column")) ||
    (message.includes('"package"') && message.includes("column"))
  );
}

export function missingEstimateTemplatePackagesMessage() {
  return `Saved in this browser. Run ${ESTIMATE_TEMPLATE_PACKAGES_SQL} in the SQL editor so Good / Better / Best stays on the template.`;
}

export const ESTIMATE_OPTIONS_SQL = "supabase/migrations/20260915160000_estimate_options.sql";

export function isRestrictedEstimatePackage(error: { message?: string; code?: string } | null | undefined) {
  const message = error?.message ?? "";
  return /estimate_lines_package_check|estimates_selected_package_check/i.test(message);
}

export function restrictedEstimatePackageMessage() {
  return `Named options need a database update. Run ${ESTIMATE_OPTIONS_SQL} in the SQL editor.`;
}

export const ESTIMATE_LUMP_SUM_SQL = "supabase/migrations/20260906010000_estimate_lump_sum_pricing.sql";

export function isMissingEstimateLumpSum(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("subtotal_override") ||
    message.includes("hide_line_prices")
  );
}

export function missingEstimateLumpSumMessage() {
  return `Saved in this browser. Run ${ESTIMATE_LUMP_SUM_SQL} in the SQL editor so lump-sum subtotals and hidden line prices persist.`;
}

export const ESTIMATE_MARGIN_SQL = "supabase/migrations/20260906180000_estimate_margin_percent.sql";

export function isMissingEstimateMargin(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("margin_percent") && message.includes("estimates");
}

export function missingEstimateMarginMessage() {
  return `Saved in this browser. Run ${ESTIMATE_MARGIN_SQL} in the SQL editor so whole-estimate margin persists.`;
}

export const DISCOUNT_DESCRIPTION_SQL = "supabase/migrations/20261208191500_discount_description.sql";

export function isMissingDiscountDescription(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("discount_description");
}

export function missingDiscountDescriptionMessage() {
  return `Saved in this browser. Run ${DISCOUNT_DESCRIPTION_SQL} in the SQL editor so discount labels persist.`;
}

export const SHARE_TOKEN_SQL = "supabase/migrations/20260819300000_share_tokens.sql";
export const PROJECT_FINANCIALS_SQL = "supabase/migrations/20260819340000_project_financials.sql";
export const ORIGINATOR_SQL = "supabase/migrations/20260820120000_opportunity_originator.sql";
export const CLIENT_PORTAL_SQL = "supabase/migrations/20260906020000_client_portal.sql";
export const REALTOR_PORTAL_SQL = "supabase/migrations/20260906030000_realtor_portal.sql";

export function isMissingShareToken(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("second_share_token")) return false;
  return message.includes("share_token");
}

export function isMissingClientPortal(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("portal_invites") ||
    message.includes("portal_referrals") ||
    message.includes("shared_portal") ||
    message.includes("submit_portal_referral")
  );
}

export function missingClientPortalMessage() {
  return `Saved in this browser. Run ${CLIENT_PORTAL_SQL} in the SQL editor so client portal invites and referrals persist.`;
}

export function isMissingRealtorPortal(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("realtor_portal_invites") ||
    message.includes("realtor_listings") ||
    message.includes("listing_watch_url") ||
    message.includes("listing_watch_enabled") ||
    message.includes("shared_realtor_portal")
  );
}

export function missingRealtorPortalMessage() {
  return `Saved in this browser. Run ${REALTOR_PORTAL_SQL} in the SQL editor so realtor portal invites, listing watches, and PM alerts persist.`;
}

export function isMissingFinancials(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("qb_status") ||
    message.includes("receipt_url") ||
    message.includes("expenses") ||
    message.includes("extracted_by_ai")
  );
}

export function missingFinancialsMessage() {
  return `Saved in this browser. Run ${PROJECT_FINANCIALS_SQL} in the SQL editor to keep receipts and the QuickBooks queue in Postgres.`;
}

export const FORECASTED_EXPENSES_SQL = "supabase/migrations/20260928240000_forecasted_expenses.sql";

export function isMissingForecastedExpenses(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("forecasted_expenses")
  );
}

export function missingForecastedExpensesMessage() {
  return `Saved in this browser. Run ${FORECASTED_EXPENSES_SQL} in the SQL editor so forecasted expenses stay on the job.`;
}

export const PROJECTED_MARGIN_SQL = "supabase/migrations/20260930160000_job_projected_margin.sql";

export function isMissingProjectedMargin(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (!message.includes("projected_margin_percent")) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("could not find") ||
    message.includes("does not exist")
  );
}

export function missingProjectedMarginMessage() {
  return `Saved in this browser. Run ${PROJECTED_MARGIN_SQL} in the SQL editor so the average margin stays on the job.`;
}

export const JOB_INSURANCE_SQL = "supabase/migrations/20260929180000_job_insurance.sql";
export const JOB_INSURANCE_ADJUSTER_SQL = "supabase/migrations/20260929182000_job_insurance_adjuster.sql";
export const JOB_INSURANCE_SCOPE_SQL = "supabase/migrations/20261207210000_job_insurance_scope.sql";
export const INSURANCE_SCOPE_REVIEW_SQL = "supabase/migrations/20261208010000_insurance_scope_review.sql";
export const JOB_PHOTO_AI_SQL = "supabase/migrations/20261208020000_job_photo_ai.sql";
export const ROOF_ACCESSORY_COUNTS_SQL = "supabase/migrations/20261208030000_roof_accessory_counts.sql";

export function isMissingJobInsurance(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("job_insurance") ||
    message.includes("line_items") ||
    message.includes("documents")
  );
}

export function missingJobInsuranceMessage() {
  return `Saved in this browser. Run ${JOB_INSURANCE_SQL}, then ${JOB_INSURANCE_ADJUSTER_SQL}, then ${JOB_INSURANCE_SCOPE_SQL}, in the SQL editor so the claim, adjuster, scope lines, and documents stay on the job.`;
}

export const JOB_PAY_AT_CLOSE_SQL = "supabase/migrations/20261122120000_job_pay_at_close.sql";
export const JOB_PAY_AT_CLOSE_HOMEOWNER_SQL = "supabase/migrations/20261123090000_pay_at_close_homeowner_link.sql";

export function isMissingJobPayAtClose(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("job_pay_at_close")
  );
}

export function missingJobPayAtCloseMessage() {
  return `Saved in this browser. Run ${JOB_PAY_AT_CLOSE_SQL}, then ${JOB_PAY_AT_CLOSE_HOMEOWNER_SQL}, in the SQL editor so the pay-at-close file stays on the job.`;
}

export const JOB_LIENS_SQL = "supabase/migrations/20261209190000_job_liens.sql";
export const JOB_LIEN_TILE_SQL = "supabase/migrations/20261209220000_job_lien_tile.sql";

export function isMissingJobLiens(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("job_liens") ||
    message.includes("lien_waivers")
  );
}

export function missingJobLiensMessage() {
  return `Saved in this browser. Run ${JOB_LIENS_SQL}, then ${JOB_LIEN_TILE_SQL}, in the SQL editor so the lien file stays on the job.`;
}

export const COMMISSION_CLOSEOUT_SQL = "supabase/migrations/20261012120000_commission_closeouts.sql";
export const COMMISSION_CLOSEOUT_ADJUSTMENTS_SQL =
  "supabase/migrations/20261014160000_closeout_expense_adjustments.sql";
export const COMMISSION_CLOSEOUT_VENTS_SQL = "supabase/migrations/20261027120000_closeout_vent_pipes.sql";

export function isMissingCommissionCloseouts(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("commission_closeouts")
  );
}

export function missingCommissionCloseoutsMessage() {
  return `Saved in this browser. Run ${COMMISSION_CLOSEOUT_SQL}, then ${COMMISSION_CLOSEOUT_ADJUSTMENTS_SQL}, then ${COMMISSION_CLOSEOUT_VENTS_SQL}, in the SQL editor so commission closeouts stay on the job.`;
}

export const REFUND_REQUESTS_SQL = "supabase/migrations/20261022120000_refund_requests.sql";

export function isMissingRefundRequests(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("refund_requests")
  );
}

export function missingRefundRequestsMessage() {
  return `Saved in this browser. Run ${REFUND_REQUESTS_SQL} in the SQL editor so refund requests stay on the job.`;
}

export const CHANGE_ORDERS_SQL = "supabase/migrations/20261126120000_change_orders.sql";

export function isMissingChangeOrders(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("change_orders") ||
    message.includes("change_order_lines")
  );
}

export function missingChangeOrdersMessage() {
  return `Saved in this browser. Run ${CHANGE_ORDERS_SQL} in the SQL editor so change orders stay on the job and the homeowner can sign them.`;
}

export function isMissingOriginator(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the") ||
    message.includes("originator_staff_id")
  );
}

export function missingOriginatorMessage() {
  return `Saved in this browser. Run ${ORIGINATOR_SQL} in the SQL editor so sourced-by stays on the lead after you assign it.`;
}

export function isRequiredClientId(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    (error.code === "23502" && message.includes("client_id")) ||
    message.includes('null value in column "client_id"')
  );
}

export function requiredClientIdMessage() {
  return `Homeowners do not have a company. Run ${NULLABLE_COMPANY_SQL} in the SQL editor, then reset demo data.`;
}

export function isInvalidEnumValue(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return error.code === "22P02" || message.includes("invalid input value for enum");
}

export function isUuidSyntaxError(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  return (error.message ?? "").toLowerCase().includes("invalid input syntax for type uuid");
}

export function looksLikeUuid(value: string | null | undefined) {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Live payments/expenses.created_by is uuid in some projects; prefer the auth user, then the seat. */
export function actorUuid(user: { id: string; staffId: string }) {
  if (looksLikeUuid(user.id)) return user.id;
  if (looksLikeUuid(user.staffId)) return user.staffId;
  return null;
}

export function missingResidentialEnumsMessage() {
  return `Run ${RESIDENTIAL_ENUMS_SQL} in the SQL editor so fixed-price, insurance claims, and residential work types store correctly.`;
}

export function isMissingPrimaryContactColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  return /primary_contact_id/i.test(error.message ?? "");
}

export function missingPrimaryContactMessage() {
  return `Saved. Run ${RESIDENTIAL_ENUMS_SQL} in the SQL editor so the homeowner stays on the job in Postgres.`;
}

export function missingJobOverviewMessage() {
  return `Saved in this browser. Run ${JOB_OVERVIEW_SQL} in the SQL editor to keep it in Postgres.`;
}

export const JOB_MARKET_SQL = "supabase/migrations/20260821160000_job_market.sql";

export function isMissingMarketColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    (error.code === "PGRST204" || error.code === "PGRST205" || message.includes("schema cache") || message.includes("Could not find the")) &&
    message.toLowerCase().includes("market")
  );
}

export function missingMarketMessage() {
  return `Saved in this browser. Run ${JOB_MARKET_SQL} in the SQL editor so residential vs commercial persists.`;
}

export const JOB_TRADES_SQL = "supabase/migrations/20261001140000_job_trades.sql";

export function isMissingTradesColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("Could not find the")) &&
    /\btrades\b/i.test(message)
  );
}

export function missingTradesMessage() {
  return `Saved in this browser. Run ${JOB_TRADES_SQL} in the SQL editor so trades involved stay on the job.`;
}

export const JOB_PRIMARY_PHOTO_SQL = "supabase/migrations/20260914140000_job_primary_photo.sql";

export function isMissingPrimaryPhotoColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("Could not find the")) &&
    message.toLowerCase().includes("primary_photo_id")
  );
}

export function missingPrimaryPhotoMessage() {
  return `Saved in this browser. Run ${JOB_PRIMARY_PHOTO_SQL} in the SQL editor so the primary project photo stays in Postgres.`;
}

export const COMPANY_LOGO_SQL = "supabase/migrations/20260821180000_company_logo.sql";

export function isMissingLogoColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("Could not find the")) &&
    message.toLowerCase().includes("logo")
  );
}

export function missingLogoMessage() {
  return `Saved in this browser. Run ${COMPANY_LOGO_SQL} in the SQL editor so the logo persists and prints on documents.`;
}

export const DOCUMENT_TERMS_SQL = "supabase/migrations/20260825130000_document_terms.sql";

export function isMissingCompanyDocumentTermsColumns(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("default_estimate_terms") || message.includes("default_invoice_terms");
}

export function isMissingInvoiceTermsColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("default_estimate_terms") || message.includes("default_invoice_terms")) return false;
  return message.includes("terms") && (message.includes("invoice") || message.includes("'terms'"));
}

export function missingDocumentTermsMessage() {
  return `Saved in this browser. Run ${DOCUMENT_TERMS_SQL} in the SQL editor so company default terms and invoice terms persist.`;
}

export const CONTRACT_TYPES_SQL = "supabase/migrations/20260921160000_contract_types.sql";

export function isMissingCompanyContractTypes(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("invoice_contract_types")) return false;
  return message.includes("contract_types");
}

export function isMissingInvoiceContractTypes(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("invoice_contract_types");
}

export function isMissingEstimateContractType(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("contract_types")) return false;
  if (message.includes("invoice")) return false;
  return message.includes("contract_type_id");
}

export function isMissingInvoiceContractType(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("invoice_contract_types")) return false;
  return message.includes("contract_type_id") && message.includes("invoice");
}

export const INVOICE_CONTRACT_TYPES_SQL = "supabase/migrations/20261208180000_invoice_contract_types.sql";

export function missingInvoiceContractTypesMessage() {
  return `Saved in this browser. Run ${INVOICE_CONTRACT_TYPES_SQL} in the SQL editor so invoice contracts persist.`;
}

export function missingContractTypesMessage() {
  return `Saved in this browser. Run ${CONTRACT_TYPES_SQL} in the SQL editor so company contract types persist.`;
}

export const ESTIMATE_SIGNATURE_SQL = "supabase/migrations/20260821200000_estimate_signature.sql";

export function isMissingSignatureColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  if (message.includes("signature_name") || message.includes("signature_image")) return true;
  return (
    message.includes("sign_shared_estimate") &&
    (error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("Could not find the"))
  );
}

export function missingSignatureMessage() {
  return `Saved in this browser. Run ${ESTIMATE_SIGNATURE_SQL} in the SQL editor so the client signature stays on the estimate and PDF.`;
}

export const SIGNED_CONTRACT_SQL = "supabase/migrations/20261203143000_estimate_signed_contract.sql";

export function isMissingSignedContractColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (!message.includes("signed_contract_file_id")) return false;
  return !message.includes("foreign key") && !message.includes("violates");
}

export function missingSignedContractMessage() {
  return `Saved in this browser. Run ${SIGNED_CONTRACT_SQL} in the SQL editor so the signed contract stays on the proposal.`;
}

export function isSignedContractFileMissing(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = String(error.code ?? "");
  return (
    message.includes("signed_contract_file_id") &&
    (code === "23503" || message.includes("foreign key") || message.includes("violates"))
  );
}

export const SIGN_ESTIMATE_JOB_ID_SQL = "supabase/migrations/20260825150000_fix_sign_shared_estimate_job_id.sql";

export function isAmbiguousSignJobId(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("job_id") && message.includes("ambiguous");
}

export function ambiguousSignJobIdMessage() {
  return `Run ${SIGN_ESTIMATE_JOB_ID_SQL} in the SQL editor so signing a proposal can attach the job.`;
}

export const ESTIMATE_SIGNER_LINKS_SQL = "supabase/migrations/20260825180000_estimate_signer_links.sql";
export const SHARE_LINK_SENDER_SQL = "supabase/migrations/20260825190000_share_link_sender.sql";

export function isMissingSignerLinks(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("second_share_token") ||
    message.includes("second_signature_name") ||
    message.includes("second_signature_image") ||
    message.includes("select_shared_estimate_line")
  );
}

export function missingSignerLinksMessage() {
  return `Saved in this browser. Run ${ESTIMATE_SIGNER_LINKS_SQL} in the SQL editor so each homeowner gets a unique signing link.`;
}

export const STAFF_PROFILE_PHONE_SQL = "supabase/migrations/20260825160000_staff_profile_phone.sql";

export function isMissingStaffPhoneColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("phone") && (message.includes("team_members") || error.code === "PGRST204");
}

export function missingStaffPhoneMessage() {
  return `Saved in this browser. Run ${STAFF_PROFILE_PHONE_SQL} in the SQL editor so a teammate's direct line prints on estimates and invoices.`;
}

export const JOB_FILES_SQL = "supabase/migrations/20260825170000_job_files.sql";

export function isMissingJobFiles(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable = message.includes("job_files") || message.includes("job_file");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingJobFilesMessage() {
  return `Could not save that file to the job. Run ${JOB_FILES_SQL} in the SQL editor if this keeps happening.`;
}

export const ESTIMATE_FILES_SQL = "supabase/migrations/20260905220000_estimate_files.sql";

export function isMissingEstimateFiles(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable = message.includes("estimate_files") || message.includes("estimate_file");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingEstimateFilesMessage() {
  return `Could not save that file to the estimate. Run ${ESTIMATE_FILES_SQL} in the SQL editor if this keeps happening.`;
}

export const INVOICE_FILES_SQL = "supabase/migrations/20260923200000_invoice_files.sql";

export function isMissingInvoiceFiles(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable = message.includes("invoice_files") || message.includes("invoice_file");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingInvoiceFilesMessage() {
  return `Could not save that file to the invoice. Run ${INVOICE_FILES_SQL} in the SQL editor if this keeps happening.`;
}

export const COMPANY_FILES_SQL = "supabase/migrations/20260904170000_company_files.sql";

export function isMissingCompanyFiles(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable = message.includes("company_files") || message.includes("company_file");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingCompanyFilesMessage() {
  return `Could not save that file to the company directory. Run ${COMPANY_FILES_SQL} in the SQL editor if this keeps happening.`;
}

export const JOB_SOFT_DELETE_SQL = "supabase/migrations/20260821220000_job_soft_delete.sql";

export function isMissingDeletedColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("deleted_at") ||
    message.includes("deleted_reason") ||
    message.includes("deleted_by")
  );
}

export function missingDeletedColumnMessage() {
  return `Saved in this browser. Run ${JOB_SOFT_DELETE_SQL} in the SQL editor so deleted jobs stay in Postgres and can be restored.`;
}

export const JOB_PHOTO_CREATED_BY_SQL = "supabase/migrations/20260821230000_job_photo_created_by.sql";

export function isMissingPhotoCreatedBy(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("created_by");
}

export function missingPhotoCreatedByMessage() {
  return `Saved in this browser. Run ${JOB_PHOTO_CREATED_BY_SQL} in the SQL editor so the Photos feed can show who took each shot.`;
}

export const JOB_PHOTO_NOTES_SQL = "supabase/migrations/20261118170000_job_photo_notes.sql";

export function isMissingPhotoNotes(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("could not find the 'notes' column") ||
    (message.includes("notes") &&
      (message.includes("schema cache") || message.includes("job_photos")) &&
      (message.includes("column") || message.includes("schema cache")))
  );
}

export function missingPhotoNotesMessage() {
  return `Saved in this browser. Run ${JOB_PHOTO_NOTES_SQL} in the SQL editor so photo notes persist.`;
}

export const PHOTO_TRASHCAN_SQL = "supabase/migrations/20260904190000_photo_trashcan.sql";

export function isMissingPhotoTrashcan(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("deleted_at") ||
    message.includes("deleted_by") ||
    message.includes("photo_audit_events") ||
    error.code === "PGRST205" ||
    message.includes("could not find the table")
  );
}

export function missingPhotoTrashcanMessage() {
  return `Saved in this browser. Run ${PHOTO_TRASHCAN_SQL} in the SQL editor so the Project Trashcan and photo audit log persist.`;
}

export const COMPANY_AUDIT_SQL = "supabase/migrations/20260904200000_company_audit_events.sql";

export function isMissingCompanyAudit(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("company_audit_events") ||
    ((error.code === "PGRST205" || message.includes("could not find the table")) &&
      message.includes("company_audit"))
  );
}

export function missingCompanyAuditMessage() {
  return `Saved in this browser. Run ${COMPANY_AUDIT_SQL} in the SQL editor so the company audit trail and revert history persist.`;
}

export const MESSAGES_SQL = "supabase/migrations/20260825120000_messages.sql";

export function isMissingMessages(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST204" ||
    error.code === "PGRST205" ||
    message.includes("schema cache") ||
    message.includes("Could not find the")
  ) && message.toLowerCase().includes("messages");
}

export function missingMessagesMessage() {
  return `Saved in this browser. Run ${MESSAGES_SQL} in the SQL editor so texts stay on the job and in Messages.`;
}

export const MESSAGE_THREAD_SQL = "supabase/migrations/20260924120000_message_thread_opens.sql";

export function isMissingThreadMembers(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("could not find the")) &&
    message.includes("message_thread_members")
  );
}

export function isMissingThreadOpens(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("could not find the")) &&
    message.includes("message_thread_opens")
  );
}

export const GMAIL_SQL = "supabase/migrations/20260901120000_gmail.sql";
export const GMAIL_SEND_SQL = "supabase/migrations/20260901140000_gmail_send.sql";

export function isMissingGmail(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    (error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("could not find the")) &&
    (message.includes("gmail_messages") ||
      message.includes("gmail_accounts") ||
      message.includes("save_gmail_tokens") ||
      message.includes("gmail_credentials") ||
      message.includes("disconnect_gmail") ||
      message.includes("related_contact_ids") ||
      message.includes("cc_email"))
  );
}

export function missingGmailMessage() {
  return `Saved in this browser. Run ${GMAIL_SQL} and ${GMAIL_SEND_SQL} in the SQL editor so Gmail stays linked, send works, and tagged mail stays on the job and contact.`;
}

export function missingPrimaryContactHint() {
  return `Run ${RESIDENTIAL_ENUMS_SQL} in the SQL editor so jobs can store a homeowner, then try again.`;
}

export function legacyDeliveryMethod(value: string): DeliveryMethod {
  if (value === "insurance_claim" || value === "fixed_price") return "design_bid_build";
  if (value === "time_and_materials") return "design_build";
  return value as DeliveryMethod;
}

export function legacyProjectType(value: string): ProjectType {
  if (value === "remodel") return "tenant_improvement";
  if (
    value === "restoration" ||
    value === "roofing" ||
    value === "exterior" ||
    value === "addition"
  ) {
    return "commercial";
  }
  return value as ProjectType;
}

export function legacyClientType(value: string): ClientType {
  if (value === "insurance") return "owner";
  if (value === "realtor" || value === "trade_partner") return "architect";
  return value as ClientType;
}

export const QBWC_SQL = "supabase/migrations/20260825210000_qbwc.sql";
export const QBWC_PGCRYPTO_SQL = "supabase/migrations/20260825220000_qbwc_pgcrypto.sql";
export const QBWC_QUEUE_SQL = "supabase/migrations/20260825230000_qbwc_queue.sql";
export const QBWC_EXPENSES_SQL = "supabase/migrations/20260825240000_qbwc_expenses_payments.sql";
export const QBWC_CUSTOMER_ALIAS_SQL = "supabase/migrations/20260825250000_qbwc_customer_alias.sql";
export const QBWC_VENDORS_SQL = "supabase/migrations/20260825260000_qb_vendors.sql";
export const QB_REVIEW_SQL = "supabase/migrations/20260825270000_qb_review.sql";
export const QB_REVIEW_MENTIONS_SQL = "supabase/migrations/20260827010000_qb_review_mentions.sql";
export const ACTIVITY_MENTIONS_SQL = "supabase/migrations/20261208190000_activity_mentions.sql";
export const QBWC_EXPENSE_JOB_SQL = "supabase/migrations/20260827020000_qbwc_expense_job.sql";
export const QBWC_JOB_BILL_SQL = "supabase/migrations/20260930120000_qbwc_job_bill_chart_accounts.sql";
export const EXPENSE_CATEGORIES_SQL = "supabase/migrations/20261022160000_expense_category_accounts.sql";

export function isMissingExpenseCategories(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions = message.includes("expense_categories") || message.includes("qb_chart_accounts");
  return (
    mentions &&
    (code === "pgrst205" ||
      code === "42p01" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist"))
  );
}

export function missingExpenseCategoriesMessage() {
  return `Saved in this browser. Run ${EXPENSE_CATEGORIES_SQL} in the SQL editor so expense categories and their QuickBooks accounts persist.`;
}

export function isMissingQbReview(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions = message.includes("qb_review_comments") || message.includes("qb_review");
  return (
    (code === "pgrst205" && mentions) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentions)
  );
}

export function missingQbReviewMessage() {
  return `Saved in this browser. Run ${QB_REVIEW_SQL} in the SQL editor so review comments stay on the invoice, expense, or payment.`;
}

export function isMissingQbReviewMentions(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("mentioned_staff_ids");
}

export function missingQbReviewMentionsMessage() {
  return `Tagged in this browser. Run ${QB_REVIEW_MENTIONS_SQL} in the SQL editor so @mentions on review comments persist.`;
}

export function isMissingActivityMentions(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("mentioned_staff_ids") || message.includes("author_staff_id");
}

export function missingActivityMentionsMessage() {
  return `Tagged in this browser. Run ${ACTIVITY_MENTIONS_SQL} in the SQL editor so @mentions on activity notes persist.`;
}

export function isMissingQbwcPgcrypto(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("gen_salt") ||
    message.includes("function crypt(") ||
    (error.code === "42883" && (message.includes("crypt") || message.includes("gen_salt")))
  );
}

export function missingQbwcPgcryptoMessage() {
  return `pgcrypto is not on the password function search path. Paste ${QBWC_PGCRYPTO_SQL} in the SQL editor, then create the connector password again.`;
}

export function isMissingQbwc(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  if (isMissingQbwcPgcrypto(error)) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    error.code === "PGRST202" ||
    error.code === "PGRST205" ||
    message.includes("qbwc_") ||
    message.includes("could not find the function") ||
    message.includes("could not find the table")
  );
}

export function missingQbwcMessage() {
  return `Run ${QBWC_SQL} in the SQL editor (or a fresh bootstrap) so the Web Connector can sign in and post invoices. Expenses and payments also need ${QBWC_EXPENSES_SQL}. Job expenses posting onto Customer:Job need ${QBWC_EXPENSE_JOB_SQL}. Bills on the numbered chart accounts (not a stray expense account) need ${QBWC_JOB_BILL_SQL}. If a job parent is already a vendor, run ${QBWC_CUSTOMER_ALIAS_SQL} so the connector can create a customer and hang the job under it. Expense vendor dropdowns need ${QBWC_VENDORS_SQL} so the connector can pull the vendor list from QuickBooks.`;
}

export const QBO_SQL = "supabase/migrations/20261207120000_qbo_online.sql";

export function isMissingQbo(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("qbo_connections") ||
    message.includes("qbo_tokens") ||
    message.includes("qbo_entity_maps") ||
    message.includes("save_qbo_tokens") ||
    message.includes("qbo_credentials") ||
    message.includes("disconnect_qbo") ||
    message.includes("upsert_qbo_entity_map");
  return (
    mentions &&
    (code === "pgrst202" ||
      code === "pgrst205" ||
      code === "42p01" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist"))
  );
}

export function missingQboMessage() {
  return `Run ${QBO_SQL} in the SQL editor (or a fresh bootstrap) so QuickBooks Online can store OAuth tokens and entity maps. Host still needs INTUIT_CLIENT_ID and INTUIT_CLIENT_SECRET.`;
}

export const MATERIAL_ORDERS_SQL = "supabase/migrations/20260828120000_material_orders.sql";

export function isMissingMaterialOrders(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable =
    message.includes("material_orders") ||
    message.includes("material_order_lines") ||
    message.includes("material_order");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingMaterialOrdersMessage() {
  return `Saved in this browser. Run ${MATERIAL_ORDERS_SQL} in the SQL editor (or a fresh bootstrap) so material orders persist for the office and the field.`;
}

export const MATERIAL_ORDER_WORKFLOW_SQL = "supabase/migrations/20261109180000_material_order_workflow.sql";
export const MATERIAL_ORDER_LIFECYCLE_SQL = "supabase/migrations/20261207213000_material_order_lifecycle.sql";
export const MATERIAL_ORDER_NUMBERS_SQL = "supabase/migrations/20261207215000_material_order_numbers.sql";

export function isMissingMaterialOrderNumberTrigger(
  error: { message?: string; code?: string } | null | undefined,
) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  if (code === "23502" && message.includes("number")) return true;
  if (message.includes("material_orders") && message.includes("number") && message.includes("null")) {
    return true;
  }
  if (message.includes("assign_material_order_number") || message.includes("material_order_counters")) {
    return message.includes("does not exist") || message.includes("schema cache") || message.includes("function");
  }
  return false;
}

export function missingMaterialOrderNumberTriggerMessage() {
  return `Saved with a browser-built number. Run ${MATERIAL_ORDER_NUMBERS_SQL} in the SQL editor so material order numbers are assigned once for web and mobile.`;
}

export function isMaterialOrderIdConflict(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "23505" &&
    (message.includes("material_orders_pkey") ||
      message.includes("(id)") ||
      (message.includes("material_orders") && message.includes("id")))
  );
}

export function isMissingMaterialOrderLifecycle(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const specific = ["estimate_id", "confirmed_at", "delivered_at", "returned_at"];
  if (!specific.some((column) => message.includes(column))) return false;
  return message.includes("schema cache") || message.includes("column") || message.includes("material_orders");
}

export function missingMaterialOrderLifecycleMessage() {
  return `Saved in this browser. Run ${MATERIAL_ORDER_LIFECYCLE_SQL} in the SQL editor so material orders keep estimate links and confirmed / delivered / returned times.`;
}

export function isMissingMaterialOrderWorkflow(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const specific = ["delivery_window", "on_calendar", "quick_notes", "sent_at", "account_number", "fulfillment"];
  const mentionsColumn =
    specific.some((column) => message.includes(column)) ||
    (message.includes("material_orders") && (message.includes("'status'") || message.includes("'branch'")));
  if (!mentionsColumn) return false;
  return message.includes("schema cache") || message.includes("column") || message.includes("material_orders");
}

export function missingMaterialOrderWorkflowMessage() {
  return `Saved in this browser. Run ${MATERIAL_ORDER_WORKFLOW_SQL} in the SQL editor so material order status, delivery windows, and supplier notes persist for the office.`;
}

export const VENDOR_PROFILES_SQL = "supabase/migrations/20260923120000_vendor_profiles.sql";

export function isMissingVendorProfiles(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable =
    message.includes("vendor_profiles") ||
    message.includes("vendor_feedback") ||
    message.includes("vendor_prices") ||
    message.includes("vendor_profile");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable)
  );
}

export function missingVendorProfilesMessage() {
  return `Saved in this browser. Run ${VENDOR_PROFILES_SQL} in the SQL editor (or a fresh bootstrap) so vendor notes, feedback, and pricing stay on the company book.`;
}

export const PAPER_ARCHIVE_SQL = "supabase/migrations/20260916140000_paper_archive.sql";

export function isMissingPaperArchive(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("archived_at");
}

export function missingPaperArchiveMessage() {
  return `Saved in this browser. Run ${PAPER_ARCHIVE_SQL} in the SQL editor so archived estimates, invoices, and material orders stay off the job.`;
}

export const CATALOG_DESCRIPTION_SQL = "supabase/migrations/20260915120000_catalog_item_description.sql";

export function isMissingCatalogDescription(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (!message.includes("description")) return false;
  return message.includes("catalog_items") || message.includes("catalog_item");
}

export function missingCatalogDescriptionMessage() {
  return `Saved in this browser. Run ${CATALOG_DESCRIPTION_SQL} in the SQL editor so price book descriptions copy onto proposals.`;
}

export const CATALOG_MARGIN_SQL = "supabase/migrations/20260828140000_catalog_margin.sql";

export function isMissingCatalogMargin(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (message.includes("estimates")) return false;
  return message.includes("margin_percent") || message.includes("minimum_margin_percent");
}

export function missingCatalogMarginMessage() {
  return `Saved in this browser. Run ${CATALOG_MARGIN_SQL} in the SQL editor (or a fresh bootstrap) so catalog margin and the company minimum persist.`;
}

export const EAGLEVIEW_SQL = "supabase/migrations/20260903220000_eagleview.sql";

export function isMissingEagleview(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("eagleview_orders") ||
    message.includes("eagleview_connections") ||
    message.includes("eagleview_ingest_webhook") ||
    message.includes("eagleview");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingEagleviewMessage() {
  return `Run ${EAGLEVIEW_SQL} in the SQL editor so EagleView orders and credentials persist.`;
}

export const COMPANYCAM_SQL = "supabase/migrations/20260928130000_companycam.sql";
export const COMPANYCAM_AZURE_SQL = "supabase/migrations/20261130180000_companycam_azure_photos.sql";

export function isMissingCompanyCam(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("companycam_connections") ||
    message.includes("companycam_job_links") ||
    message.includes("companycam_ingest_photo") ||
    message.includes("companycam_photo_target") ||
    message.includes("companycam_store_photo") ||
    message.includes("companycam_remove_photo") ||
    message.includes("companycam_photo_id") ||
    message.includes("companycam");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingCompanyCamMessage() {
  return `Run ${COMPANYCAM_SQL} in the SQL editor so each company can connect its own CompanyCam account. Run ${COMPANYCAM_AZURE_SQL} so pulled photos are stored here.`;
}

export const CRM_IMPORT_SQL = "supabase/migrations/20261029120000_crm_import.sql";

export function isMissingCrmImport(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const mentions =
    message.includes("imported_at") || message.includes("external_source") || message.includes("external_id");
  return (
    mentions &&
    (message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find") ||
      error.code === "PGRST204" ||
      error.code === "42703")
  );
}

export function missingCrmImportMessage() {
  return `Run ${CRM_IMPORT_SQL} in the SQL editor first. It adds the import columns and keeps automations off imported leads.`;
}

export const CONTACT_IMPORT_SQL = "supabase/migrations/20261029150000_contact_import_ids.sql";

/** contacts.external_id is newer than the rest of the import columns. */
export function isMissingContactImportId(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("external_id") &&
    message.includes("contacts") &&
    (message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find") ||
      error.code === "PGRST204" ||
      error.code === "42703")
  );
}

export function missingContactImportMessage() {
  return `Run ${CONTACT_IMPORT_SQL} in the SQL editor first. It lets imported contacts remember their HubSpot Record ID.`;
}

export const CLIENT_PARENT_SQL = "supabase/migrations/20261029180000_client_parent.sql";

/** clients.parent_client_id groups offices under one parent brand. */
export function isMissingClientParent(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("parent_client_id") &&
    (message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find") ||
      error.code === "PGRST204" ||
      error.code === "42703")
  );
}

export function missingClientParentMessage() {
  return `Run ${CLIENT_PARENT_SQL} in the SQL editor first. It lets a company roll up under a parent brand like Keller Williams or eXp Realty.`;
}

export const PHOTON_SQL = "supabase/migrations/20260930120000_photon_connections.sql";
export const PHOTON_WEBHOOK_SQL = "supabase/migrations/20261001140000_photon_company_webhooks.sql";

export function isMissingPhoton(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("photon_connections") ||
    message.includes("photon_company_status") ||
    message.includes("photon_company_save") ||
    message.includes("photon_outbound_config") ||
    message.includes("photon");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingPhotonMessage() {
  return `Run ${PHOTON_SQL} in the SQL editor. Paste that file, not a chat transcript. A buffer that starts with "New Chat" fails with syntax error 42601.`;
}

export const COMPANY_STRIPE_SQL = "supabase/migrations/20260916050000_company_stripe_keys.sql";

export function isMissingCompanyStripe(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("company_stripe_accounts") ||
    message.includes("stripe_company_status") ||
    message.includes("stripe_company_set_keys") ||
    message.includes("stripe_company_request_revoke") ||
    message.includes("stripe_secret_for_token") ||
    message.includes("stripe_enabled_for_token") ||
    message.includes("stripe_match_webhook") ||
    message.includes("stripe_verify_company_webhook") ||
    message.includes("webhook_token");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingCompanyStripeMessage() {
  return `Run ${COMPANY_STRIPE_SQL} in the SQL editor so company Stripe keys can be saved.`;
}

export const EMAIL_SIGNATURES_SQL = "supabase/migrations/20260901150000_email_signatures.sql";

export function isMissingEmailSignatureColumns(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("default_email_signature") || message.includes("email_signature");
}

export function missingEmailSignatureMessage() {
  return `Saved in this browser. Run ${EMAIL_SIGNATURES_SQL} in the SQL editor (or a fresh bootstrap) so email signatures persist.`;
}

export const EMAIL_TEMPLATES_SQL = "supabase/migrations/20260929210000_email_templates.sql";

export function isMissingEmailTemplates(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("email_templates") || message.includes("company_email_templates");
}

export function missingEmailTemplatesMessage() {
  return `Saved in this browser. Run ${EMAIL_TEMPLATES_SQL} in the SQL editor (or a fresh bootstrap) so email templates persist.`;
}

export const PRICE_LISTS_SQL = "supabase/migrations/20260828150000_price_lists.sql";

export function isMissingPriceLists(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentionsTable = message.includes("price_lists") || message.includes("price_list_id");
  return (
    (code === "pgrst205" && mentionsTable) ||
    ((message.includes("schema cache") || message.includes("could not find the")) && mentionsTable) ||
    message.includes("price_list_id")
  );
}

export function missingPriceListsMessage() {
  return `Saved in this browser. Run ${PRICE_LISTS_SQL} in the SQL editor (or a fresh bootstrap) so dated price lists persist. Old lists stay in the book when you outdate them.`;
}

export const PRICE_LIST_SUPPLIER_SQL = "supabase/migrations/20261118180000_price_list_supplier.sql";

export function isMissingPriceListSupplier(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  if (!message.includes("vendor")) return false;
  return message.includes("price_lists") || message.includes("price_list");
}

export function missingPriceListSupplierMessage() {
  return `Saved in this browser. Run ${PRICE_LIST_SUPPLIER_SQL} in the SQL editor (or a fresh bootstrap) so each price list keeps its supplier. Material orders still filter by supplier here.`;
}

export const ESTIMATE_OPENED_NOTIFY_SQL =
  "supabase/migrations/20260929200000_estimate_opened_notify.sql";

export function isMissingEstimateOpenedNotify(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions = message.includes("log_estimate_opened");
  return (
    mentions &&
    (code === "pgrst205" ||
      code === "pgrst202" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist"))
  );
}

export const ESTIMATE_SIGNATURE_AUDIT_SQL =
  "supabase/migrations/20260829120000_estimate_signature_audit.sql";

export function isMissingSignatureAudit(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("estimate_signature_events") ||
    message.includes("record_estimate_share_event") ||
    message.includes("shared_estimate_audit");
  return (
    mentions &&
    (code === "pgrst205" ||
      code === "pgrst202" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist"))
  );
}

export function missingSignatureAuditMessage() {
  return `The signature is on the proposal. Run ${ESTIMATE_SIGNATURE_AUDIT_SQL} in the SQL editor (or a fresh bootstrap) so IP address, consent, and the document hash stay in the office certificate.`;
}

export const RETURNING_CLIENT_LEADS_SQL = "supabase/migrations/20260830120000_returning_client_leads.sql";
export const RETURNING_CLIENT_NOTICE_FLOW_SQL =
  "supabase/migrations/20260830130000_returning_client_notice_flow.sql";

export function isMissingReturningClientLeads(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions = message.includes("returning_client_leads");
  return (
    mentions &&
    (code === "pgrst205" ||
      code === "pgrst202" ||
      code === "pgrst204" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist") ||
      message.includes("status_check") ||
      message.includes("violates check constraint"))
  );
}

export function missingReturningClientLeadsMessage() {
  return `Lead opened. Run ${RETURNING_CLIENT_LEADS_SQL} then ${RETURNING_CLIENT_NOTICE_FLOW_SQL} in the SQL editor so the previous project manager is asked first.`;
}

export const BUSINESS_CARDS_SQL = "supabase/migrations/20260831130000_business_cards.sql";

export function isMissingCompanySlug(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("slug") &&
    (error.code === "PGRST204" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("column"))
  );
}

export function isMissingCardSlug(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("card_slug") &&
    (error.code === "PGRST204" ||
      message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("column"))
  );
}

export function isReservedCompanySlugError(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("company slug is reserved") || message.includes("slug is reserved");
}

export function isDuplicateCardSlug(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  return (
    (code === "23505" || message.includes("duplicate")) &&
    (message.includes("slug") || message.includes("card_slug") || message.includes("_uidx"))
  );
}

export function missingBusinessCardsMessage() {
  return `Saved in this browser. Run ${BUSINESS_CARDS_SQL} in the SQL editor so public cards at /c/first.last stay in Postgres.`;
}

export const CARD_PHOTOS_SQL = "supabase/migrations/20260903150000_card_photos.sql";

export function isMissingCardPhotoColumns(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("card_logo_url") ||
    message.includes("card_logo_storage_path") ||
    message.includes("photo_url") ||
    message.includes("photo_storage_path")
  );
}

export function missingCardPhotoMessage() {
  return `Saved in this browser. Run ${CARD_PHOTOS_SQL} in the SQL editor (or a fresh bootstrap) so card logos and seat photos persist.`;
}

export const CARD_HEADER_SQL = "supabase/migrations/20261130120000_card_header_images.sql";

export function isMissingCardHeaderColumns(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("card_header_url") || message.includes("card_header_storage_path");
}

export function missingCardHeaderMessage() {
  return `Saved in this browser. Run ${CARD_HEADER_SQL} in the SQL editor (or a fresh bootstrap) so card header images persist.`;
}

export const PAYMENTS_REVIEWS_SQL = "supabase/migrations/20260903170000_payments_reviews.sql";
export const GOOGLE_LOCATIONS_SQL = "supabase/migrations/20260903190000_google_locations.sql";

export function isMissingPaymentReviewColumns(
  error: { message?: string; code?: string } | null | undefined,
) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("payment_") ||
    message.includes("social_") ||
    message.includes("google_review_url") ||
    message.includes("google_location_id") ||
    message.includes("google_locations")
  );
}

export function missingPaymentReviewMessage() {
  return `Saved in this browser. Run ${PAYMENTS_REVIEWS_SQL} and ${GOOGLE_LOCATIONS_SQL} in the SQL editor (or a fresh bootstrap) so payment options and Google locations persist.`;
}

export {
  CARD_SLUG_TRIGGER_SQL,
  cardSlugPrivilegeMessage,
  isCardSlugPrivilegeError,
} from "@/lib/supabase/card-slug-error";

export const TASK_DESK_SQL = "supabase/migrations/20260920140000_task_desk.sql";

export function isMissingTaskDeskColumns(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("reminded_at") ||
    (message.includes("notes") && message.includes("tasks"))
  );
}

export function missingTaskDeskMessage() {
  return `Saved without notes or reminders. Run ${TASK_DESK_SQL} in the SQL editor so task notes and due-date emails persist.`;
}

export const TASK_ASSIGNEES_SQL = "supabase/migrations/20261110200000_task_assignees.sql";

export function isMissingTaskAssigneesColumn(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  return (error.message ?? "").toLowerCase().includes("assignees");
}

export function missingTaskAssigneesMessage() {
  return `Saved on one task. Run ${TASK_ASSIGNEES_SQL} in the SQL editor so several people can share it and each get the due-date email.`;
}

export const VOICE_AGENTS_SQL = "supabase/migrations/20260922190000_voice_agents.sql";

export function isMissingVoiceAgents(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("voice_agents") ||
    message.includes("voice_agent_intake") ||
    message.includes("voice_agent_lookup") ||
    message.includes("voice_agent_book") ||
    message.includes("voice_agent_log");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingVoiceAgentsMessage() {
  return `Run ${VOICE_AGENTS_SQL} in the SQL editor so each project manager can have their own ElevenLabs agent.`;
}

export const STORM_MAP_SQL = "supabase/migrations/20260923120000_storm_map.sql";

export function isMissingJobCoords(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("geocode_query") ||
    ((message.includes("'lat'") || message.includes('"lat"') || message.includes("column lat")) &&
      (message.includes("jobs") || message.includes("schema cache") || message.includes("could not find"))) ||
    ((message.includes("'lng'") || message.includes('"lng"')) && message.includes("jobs"))
  );
}

export function isMissingStaffDeviceLocations(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions = message.includes("staff_device_locations");
  return (
    (code === "pgrst205" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingStormMapMessage() {
  return `Run ${STORM_MAP_SQL} in the SQL editor so the field map can keep job pins and live crew locations.`;
}

export const SCHEDULE_GUEST_INVITES_SQL = "supabase/migrations/20260929190000_schedule_guest_invites.sql";

export function isMissingScheduleGuestInvites(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("guest_emails") ||
    message.includes("google_event_id") ||
    message.includes("google_organizer_staff_id")
  );
}

export function missingScheduleGuestInvitesMessage() {
  return `Saved in this browser. Run ${SCHEDULE_GUEST_INVITES_SQL} in the SQL editor so guest emails and Google Calendar invites persist.`;
}

export const SCHEDULE_DISPATCH_SQL = "supabase/migrations/20261207010000_schedule_dispatch.sql";

export function isMissingScheduleDispatch(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  return (
    message.includes("assignee_staff_id") ||
    message.includes("team_id") ||
    message.includes("reminder_hours_before") ||
    message.includes("customer_reminded_at") ||
    message.includes("sync_to_google") ||
    message.includes("timesheet_entries") ||
    (message.includes("event_kind") && message.includes("repair"))
  );
}

export function missingScheduleDispatchMessage() {
  return `Saved in this browser. Run ${SCHEDULE_DISPATCH_SQL} in the SQL editor for crew dispatch, reminders, timesheets, and Google sync fields.`;
}

export const CALLING_SQL = "supabase/migrations/20261001180000_calling.sql";
export const CALLING_COMPLIANCE_SQL =
  "supabase/migrations/20261207211000_calling_compliance_recordings.sql";

export function isMissingCalling(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("calling_settings") ||
    message.includes("call_endpoints") ||
    message.includes("call_queues") ||
    message.includes("call_routes") ||
    message.includes("call_sessions") ||
    message.includes("call_legs") ||
    message.includes("calling_company_") ||
    message.includes("calling_cancel_leg") ||
    message.includes("calling_");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingCallingMessage() {
  return `Run ${CALLING_SQL} (and ${CALLING_COMPLIANCE_SQL} for consent/recording fields) in the SQL editor so Photon + LiveKit calling tables and RPCs exist.`;
}

export const CASSIO_LINE_SQL = "supabase/migrations/20261117170000_cassio_zerosettle_lines.sql";
export const CASSIO_BOOK_SQL = "supabase/migrations/20261117180000_cassio_book.sql";
export const CASSIO_ACTIONS_SQL = "supabase/migrations/20261117190000_cassio_actions.sql";
export const CASSIO_DRAFT_SQL = "supabase/migrations/20261117210000_cassio_draft_estimate.sql";
export const CASSIO_CRM_SQL = "supabase/migrations/20261208220000_cassio_crm.sql";
export const CASSIO_SENDER_SQL = "supabase/migrations/20261208233000_cassio_sender.sql";
export const CASSIO_LUMP_SQL = "supabase/migrations/20261209013000_cassio_lump_estimate.sql";

export function isMissingCassioLine(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("cassio_lines") ||
    message.includes("cassio_line_secrets") ||
    message.includes("cassio_line_status") ||
    message.includes("cassio_line_save") ||
    message.includes("cassio_line_disconnect") ||
    message.includes("cassio_line_secret") ||
    message.includes("cassio_line_set_book") ||
    message.includes("cassio_estimate_activity") ||
    message.includes("cassio_recent_updates") ||
    message.includes("book_ready") ||
    message.includes("cassio_mcp_context") ||
    message.includes("cassio_seed_issue") ||
    message.includes("cassio_action_commit") ||
    message.includes("cassio_job_notes") ||
    message.includes("cassio_draft_estimate") ||
    message.includes("cassio_lump_estimate") ||
    message.includes("cassio_crm_read") ||
    message.includes("cassio_crm_apply") ||
    message.includes("cassio_acting_member") ||
    message.includes("seed_chat_id");
  return (
    (code === "pgrst205" && mentions) ||
    (code === "pgrst202" && mentions) ||
    ((message.includes("schema cache") ||
      message.includes("could not find the") ||
      message.includes("does not exist")) &&
      mentions)
  );
}

export function missingCassioLineMessage() {
  return `Run ${CASSIO_LINE_SQL} in the SQL editor so each person can connect a ZeroSettle number for Cassio.`;
}

export function missingCassioBookMessage() {
  return `Run ${CASSIO_BOOK_SQL}, ${CASSIO_ACTIONS_SQL}, ${CASSIO_DRAFT_SQL}, ${CASSIO_CRM_SQL}, ${CASSIO_SENDER_SQL}, and ${CASSIO_LUMP_SQL} in the SQL editor so Cassio can look up this seat's book, match the phone that is texting, and save leads, job changes, estimates, invoices, and costs.`;
}
