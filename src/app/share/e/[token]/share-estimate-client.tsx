"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ProposalDocument } from "@/components/proposal-document";
import { EstimateDepositPayPanel } from "@/components/document-pay-panel";
import { CollectSignatureDialog } from "@/components/signature-pad";
import {
  ShareFrame,
  ShareLoading,
  ShareMissing,
  SharePdfButton,
  type ShareDocumentChrome,
} from "@/components/share-frame";
import { downloadEstimatePdf } from "@/lib/document-pdf";
import { useCrm } from "@/lib/crm-store";
import { documentProjectManager, letterheadCompanyForRecord } from "@/lib/document-owner";
import { estimateTotals, fillEstimate, linesForEstimate, toClientFacingProposal } from "@/lib/estimate-totals";
import { formatMoney } from "@/lib/format";
import { formatJobSite } from "@/lib/leads";
import { collectedTowardDeposit } from "@/lib/payment-posting";
import {
  homeownerHasSigned,
  signerRoleForToken,
  type HomeownerSigner,
} from "@/lib/estimate-signers";
import {
  browserTimeZone,
  ESIGN_CONSENT_TEXT,
} from "@/lib/estimate-signature-audit";
import { billingEstimate, workMarket } from "@/lib/market";
import { coOwnerContact, customerContactDetails } from "@/lib/parties";
import { parseSharedEstimate, type ShareSender, type SharedEstimatePayload } from "@/lib/share";
import { withSignedContractName } from "@/lib/signed-contract";
import { SHARE_FETCH, useRemoteShare } from "@/lib/use-remote-share";
import type { EstimateLine } from "@/lib/types";
import { isGbbEstimate, type EstimatePackage } from "@/lib/estimate-packages";

function estimateChrome(
  number: string,
  status: string,
  viewerSigned: boolean,
): ShareDocumentChrome {
  if (viewerSigned || status === "accepted") {
    return { kind: "estimate", number, statusLabel: "Signed", tone: "done" };
  }
  if (status === "declined") {
    return { kind: "estimate", number, statusLabel: "Declined", tone: "alert" };
  }
  return { kind: "estimate", number, statusLabel: "Awaiting signature", tone: "ready" };
}

function payloadError(data: unknown, fallback: string) {
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
    return data.error;
  }
  return fallback;
}

export function ShareEstimateClient({
  token,
  initial,
  initialSender,
}: {
  token: string;
  initial: SharedEstimatePayload | null;
  initialSender: ShareSender | null;
}) {
  const crm = useCrm();
  const [signing, setSigning] = useState(false);
  const [signOpen, setSignOpen] = useState(false);

  const fromStore = useMemo(
    () =>
      crm.estimates.find(
        (estimate) =>
          estimate.shareToken === token ||
          (Boolean(estimate.secondShareToken) && estimate.secondShareToken === token),
      ),
    [crm.estimates, token],
  );
  const storeSigner: HomeownerSigner = fromStore
    ? signerRoleForToken(fromStore, token) ?? "primary"
    : "primary";
  const { remote, remoteState, sender, setRemote } = useRemoteShare({
    token,
    hasLocal: Boolean(fromStore),
    path: "/api/share/estimate/",
    parse: parseSharedEstimate,
    initial,
    initialSender,
  });

  useEffect(() => {
    if (fromStore?.status === "sent") void crm.markEstimateViewed(fromStore.id);
  }, [crm.markEstimateViewed, fromStore]);

  async function signFromStore(input: { name: string; image: string; consented: true }) {
    if (!fromStore) return;
    setSigning(true);
    try {
      const status = await crm.acceptEstimate(fromStore.id, input, storeSigner);
      if (!status) return;
      setSignOpen(false);
      toast.success(
        status === "accepted"
          ? "Thank you. This proposal is signed."
          : "Your signature is saved. Waiting on the other homeowner.",
      );
    } finally {
      setSigning(false);
    }
  }

  async function signRemote(input: { name: string; image: string; consented: true }) {
    setSigning(true);
    try {
      const response = await fetch(`/api/share/estimate/${encodeURIComponent(token)}`, {
        ...SHARE_FETCH,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signerName: input.name,
          signature: input.image,
          consented: true,
          consentText: ESIGN_CONSENT_TEXT,
          timeZone: browserTimeZone(),
        }),
      });
      const data: unknown = response.ok ? await response.json() : await response.json().catch(() => null);
      const parsed = parseSharedEstimate(data);
      if (!parsed) {
        toast.error(
          payloadError(
            data,
            "Could not sign this proposal. Ask the contractor to collect a signature in Truss.",
          ),
        );
        return;
      }
      setRemote(parsed);
      setSignOpen(false);
      toast.success("Thank you. This proposal is signed.");
    } finally {
      setSigning(false);
    }
  }

  async function toggleRemoteOptional(line: EstimateLine, selected: boolean) {
    const response = await fetch(`/api/share/estimate/${encodeURIComponent(token)}`, {
      ...SHARE_FETCH,
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineId: line.id, selected }),
    });
    const data: unknown = response.ok ? await response.json() : await response.json().catch(() => null);
    const parsed = parseSharedEstimate(data);
    if (!parsed) {
      toast.error(payloadError(data, "Could not update that optional item."));
      return;
    }
    setRemote(parsed);
  }

  async function selectRemotePackage(pkg: EstimatePackage) {
    const response = await fetch(`/api/share/estimate/${encodeURIComponent(token)}`, {
      ...SHARE_FETCH,
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ package: pkg }),
    });
    const data: unknown = response.ok ? await response.json() : await response.json().catch(() => null);
    const parsed = parseSharedEstimate(data);
    if (!parsed) {
      toast.error(payloadError(data, "Could not update the package."));
      return;
    }
    setRemote(parsed);
  }

  if (fromStore) {
    const lines = linesForEstimate(crm.estimateLines, fromStore.id);
    const customer = crm.customerName(fromStore);
    const job = fromStore.jobId ? crm.jobs.find((item) => item.id === fromStore.jobId) : undefined;
    const opportunity = fromStore.opportunityId
      ? crm.opportunities.find((item) => item.id === fromStore.opportunityId)
      : undefined;
    const letterhead = letterheadCompanyForRecord({
      company: crm.company,
      job,
      opportunity,
      staff: crm.staff,
      fallbackStaffId: crm.user.staffId,
      inBook: true,
    });
    const projectManager = documentProjectManager({
      job,
      opportunity,
      staff: crm.staff,
      fallbackStaffId: crm.user.staffId,
      companyPhone: letterhead.phone,
    });
    const optionalOpen =
      fromStore.status === "draft" || fromStore.status === "sent" || fromStore.status === "viewed";
    const viewerSigned = homeownerHasSigned(fromStore, storeSigner);
    const canSign = fromStore.status !== "declined" && !viewerSigned;
    const clientContact = customerContactDetails(fromStore, crm);
    const primaryName = crm.getContact(fromStore.contactId)?.name || customer;
    const secondName =
      (fromStore.secondContactId ? crm.getContact(fromStore.secondContactId)?.name : null) ||
      coOwnerContact(job, crm.contacts, fromStore.contactId)?.name ||
      null;
    const facing = toClientFacingProposal(billingEstimate(fromStore, workMarket(job, opportunity)), lines);
    const signTotal = formatMoney(estimateTotals(facing.estimate, facing.lines).total);
    const signAddress =
      formatJobSite({
        street: fromStore.street,
        city: fromStore.city,
        state: fromStore.state,
        postalCode: fromStore.postalCode,
      }) ||
      job?.location?.trim() ||
      "";
    const signName = storeSigner === "second" ? secondName || "" : primaryName === "—" ? "" : primaryName;
    return (
      <ShareFrame
        wide={isGbbEstimate(fromStore)}
        document={estimateChrome(fromStore.number, fromStore.status, viewerSigned)}
        actions={
          <>
            <SharePdfButton
              disabled={lines.length === 0}
              onClick={() =>
                void downloadEstimatePdf({
                  estimate: withSignedContractName(
                    billingEstimate(fromStore, workMarket(job, opportunity)),
                    crm.jobFiles ?? [],
                  ),
                  lines,
                  company: letterhead,
                  customer,
                  customerPhone: clientContact.phone,
                  customerEmail: clientContact.email,
                  secondCustomerPhone: clientContact.secondPhone,
                  secondCustomerEmail: clientContact.secondEmail,
                  projectManager,
                  primaryCustomer: primaryName,
                  secondCustomer: secondName,
                  photos: crm.photos,
                  jobCode: job?.code,
                  files: (crm.estimateFiles ?? []).filter((file) => file.estimateId === fromStore.id),
                }).catch(() => toast.error("Could not build the PDF."))
              }
            />
            {canSign ? (
              <Button disabled={signing} onClick={() => setSignOpen(true)}>
                Review & sign
              </Button>
            ) : null}
          </>
        }
      >
        {viewerSigned ? (
          <p className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3.5 text-sm text-green-800">
            {fromStore.status === "accepted"
              ? `This proposal is signed. ${fromStore.signatureName || customer} accepted ${fromStore.number}.`
              : "Your signature is on this proposal. Waiting on the other homeowner."}
          </p>
        ) : null}
        <ProposalDocument
          company={crm.company}
          estimate={fromStore}
          lines={lines}
          photos={crm.photos}
          customer={customer}
          selectable={optionalOpen}
          showStatus={false}
          primaryCustomer={primaryName}
          secondCustomer={secondName}
          files={(crm.estimateFiles ?? [])
            .filter((file) => file.estimateId === fromStore.id)
            .map((file) => ({
              id: file.id,
              name: file.name,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
              url: file.url,
              createdAt: file.createdAt,
            }))}
          onToggleOptional={(line, selected) => void crm.updateEstimateLine(line.id, { selected })}
          onSelectPackage={
            optionalOpen
              ? (pkg) => void crm.updateEstimate(fromStore.id, { selectedPackage: pkg })
              : undefined
          }
        />
        {fromStore.status === "accepted" ? (
          <EstimateDepositPayPanel
            token={token}
            deposit={estimateTotals(fromStore, lines).deposit}
            collected={collectedTowardDeposit(fromStore.id, crm.payments)}
            company={crm.company}
          />
        ) : null}
        <CollectSignatureDialog
          open={signOpen}
          onOpenChange={setSignOpen}
          defaultName={
            storeSigner === "second"
              ? secondName || ""
              : fromStore.signatureName || (primaryName === "—" ? "" : primaryName)
          }
          homeownerName={signName}
          propertyAddress={signAddress}
          totalLabel={signTotal}
          estimateNumber={fromStore.number}
          pending={signing}
          onSubmit={signFromStore}
        />
      </ShareFrame>
    );
  }

  if (!remote) {
    if (!crm.hydrated || remoteState !== "missing") {
      return <ShareLoading kind="estimate" />;
    }
    return <ShareMissing kind="estimate" sender={sender} />;
  }

  const estimate = fillEstimate(remote.estimate);
  const viewer = remote.viewerSigner ?? "primary";
  const viewerSigned = homeownerHasSigned(estimate, viewer);
  const optionalOpen =
    estimate.status === "draft" || estimate.status === "sent" || estimate.status === "viewed";
  const canSignRemote = estimate.status !== "declined" && !viewerSigned;
  const signerName =
    viewer === "second"
      ? remote.secondCustomer || estimate.secondSignatureName
      : remote.primaryCustomer || remote.estimate.signatureName || remote.customer;
  const facing = toClientFacingProposal(billingEstimate(estimate, remote.market), remote.lines);
  const signTotal = formatMoney(estimateTotals(facing.estimate, facing.lines).total);
  const signAddress = formatJobSite({
    street: estimate.street,
    city: estimate.city,
    state: estimate.state,
    postalCode: estimate.postalCode,
  });

  return (
    <ShareFrame
      wide={isGbbEstimate(estimate)}
      document={estimateChrome(estimate.number, estimate.status, viewerSigned)}
      actions={
        <>
          <SharePdfButton
            disabled={remote.lines.length === 0}
            onClick={() =>
              void downloadEstimatePdf({
                estimate: withSignedContractName(billingEstimate(estimate, remote.market), []),
                lines: remote.lines,
                company: remote.company,
                customer: remote.customer,
                customerPhone: remote.customerPhone,
                customerEmail: remote.customerEmail,
                secondCustomerPhone: remote.secondCustomerPhone,
                secondCustomerEmail: remote.secondCustomerEmail,
                projectManager: remote.projectManager,
                primaryCustomer: remote.primaryCustomer,
                secondCustomer: remote.secondCustomer || estimate.secondSignatureName,
                files: remote.files,
              }).catch(() => toast.error("Could not build the PDF."))
            }
          />
          {canSignRemote ? (
            <Button disabled={signing} onClick={() => setSignOpen(true)}>
              Review & sign
            </Button>
          ) : null}
        </>
      }
    >
      {viewerSigned ? (
        <p className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3.5 text-sm text-green-800">
          {estimate.status === "accepted"
            ? "This proposal is signed. Thank you."
            : "Your signature is on this proposal. Waiting on the other homeowner."}
        </p>
      ) : null}
      <ProposalDocument
        company={remote.company}
        estimate={estimate}
        lines={remote.lines}
        customer={remote.customer}
        customerPhone={remote.customerPhone}
        customerEmail={remote.customerEmail}
        secondCustomerPhone={remote.secondCustomerPhone}
        secondCustomerEmail={remote.secondCustomerEmail}
        market={remote.market}
        showStatus={false}
        selectable={optionalOpen}
        projectManager={remote.projectManager}
        primaryCustomer={remote.primaryCustomer}
        secondCustomer={remote.secondCustomer}
        files={remote.files}
        onToggleOptional={(line, selected) => void toggleRemoteOptional(line, selected)}
        onSelectPackage={optionalOpen ? (pkg) => void selectRemotePackage(pkg) : undefined}
      />
      {estimate.status === "accepted" ? (
        <EstimateDepositPayPanel
          token={token}
          deposit={estimateTotals(billingEstimate(estimate, remote.market), remote.lines).deposit}
          collected={collectedTowardDeposit(estimate.id, remote.payments ?? [])}
          company={remote.company}
        />
      ) : null}
      <CollectSignatureDialog
        open={signOpen}
        onOpenChange={setSignOpen}
        defaultName={signerName || remote.customer}
        homeownerName={signerName}
        propertyAddress={signAddress}
        totalLabel={signTotal}
        estimateNumber={remote.estimate.number}
        pending={signing}
        onSubmit={signRemote}
      />
    </ShareFrame>
  );
}
