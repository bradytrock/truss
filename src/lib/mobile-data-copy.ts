const CLAIM_STATUSES = [
  "intake",
  "inspected",
  "estimate_sent",
  "supplementing",
  "approved",
  "depreciation",
  "closed",
  "denied",
] as const;

const SUPPLEMENT_STATUSES = ["draft", "submitted", "approved", "partial", "denied"] as const;

export type MobileClaimStatus = (typeof CLAIM_STATUSES)[number];
export type MobileSupplementStatus = (typeof SUPPLEMENT_STATUSES)[number];

/** Map mobile insurance_claims.status into job_insurance.status. */
export function mapMobileClaimStatus(value: string | null | undefined): MobileClaimStatus {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if ((CLAIM_STATUSES as readonly string[]).includes(raw)) return raw as MobileClaimStatus;
  if (raw === "filed" || raw === "requested") return "intake";
  return "intake";
}

/** Map mobile claim_supplements.status into ClaimSupplement.status. */
export function mapMobileSupplementStatus(value: string | null | undefined): MobileSupplementStatus {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if ((SUPPLEMENT_STATUSES as readonly string[]).includes(raw)) return raw as MobileSupplementStatus;
  if (raw === "requested") return "submitted";
  return "submitted";
}
