"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { EstimateStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCrmOptional } from "@/lib/crm-store";
import { documentProjectManager, letterheadCompanyForRecord, type ProjectManagerContact } from "@/lib/document-owner";
import { billingEstimate, workMarket } from "@/lib/market";
import {
  discountLineLabel,
  estimateTotals,
  groupEstimateLines,
  lineAmount,
  lineIncluded,
  proposalHidesLinePrices,
  toClientFacingProposal,
  totalsForPackage,
} from "@/lib/estimate-totals";
import {
  gbbPrintSections,
  isGbbEstimate,
  listEstimateOptions,
  resolveSelectedPackage,
  scopedEstimateLines,
  type EstimatePackage,
} from "@/lib/estimate-packages";
import { formatDate, formatMoney } from "@/lib/format";
import { isSignaturePng } from "@/lib/estimate-signature";
import { withSignedContractName } from "@/lib/signed-contract";
import { estimateSignatureLines } from "@/lib/estimate-signers";
import { customerContactDetails, coOwnerContact } from "@/lib/parties";
import { EstimatePhotoThumb } from "@/components/estimate-line-photos";
import { PackagePicker } from "@/components/package-picker";
import { photosForEstimateLine } from "@/lib/estimate-line-photos";
import type { SharedEstimateFile } from "@/lib/share";
import type { CompanySettings, Estimate, EstimateLine, EstimateLinePhoto, JobMarket, JobPhoto } from "@/lib/types";
import { companyEstimateTermsFor } from "@/lib/contract-types";
import { estimateTermsValues, liveEstimateTerms } from "@/lib/document-terms";
import { DocumentFileLinks } from "@/components/document-files-panel";
import { DocumentNotesBlock } from "@/components/document-notes";
import { DocumentTermsFields } from "@/components/document-terms-fields";
import { FormattedLineText } from "@/components/formatted-line-text";
import { lineHeading, shouldShowLineDescription } from "@/lib/line-format";
import {
  paperAuthorizationCopy,
  paperEstimateMeta,
  paperIssuedAt,
  paperManagerSignatureDetail,
  paperOptionChoiceCopy,
  paperPreparedForCard,
  paperQtyLabel,
  paperRescissionCopy,
  paperSignatureCaption,
  paperSiteTitle,
} from "@/lib/document-paper";
import {
  PaperCoverHeader,
  PaperFooter,
  PaperMetaRow,
  PaperPageTitle,
  PaperPartyCards,
  PaperSheet,
  PaperSignCue,
  PaperSiteTitle,
  PaperTableHead,
  PaperTableRow,
  PaperTermsColumns,
  PaperTotals,
  paperManagerCard,
} from "@/components/document-paper-chrome";
import { cn } from "@/lib/utils";

export function EstimateTotals({
  estimate,
  lines,
  className,
}: {
  estimate: Estimate;
  lines: EstimateLine[];
  className?: string;
}) {
  const totals = estimateTotals(estimate, lines);
  const options = isGbbEstimate(estimate) ? listEstimateOptions(lines) : [];
  if (options.length > 0) {
    return (
      <div className={cn("space-y-3", className)}>
        <PaperTotals
          rows={options.map((option) => ({
            label: option.name,
            value: formatMoney(totalsForPackage(estimate, lines, option.key).total),
          }))}
          pill={{ label: "TOTAL", value: formatMoney(totals.total) }}
        />
        <p className="text-xs text-muted-foreground">
          Check one option. That option’s price is the contract total.
        </p>
        {estimate.depositKind === "percent" && estimate.depositValue > 0 ? (
          <p className="text-xs text-muted-foreground">
            Deposit due is {estimate.depositValue}% of the option you check.
          </p>
        ) : totals.deposit > 0 ? (
          <p className="text-xs text-muted-foreground">Deposit due {formatMoney(totals.deposit)}</p>
        ) : null}
      </div>
    );
  }
  const rows: Array<{ label: string; value: string }> = [];
  if (totals.discount > 0 || totals.tax > 0) {
    rows.push({ label: "Subtotal", value: formatMoney(totals.subtotal) });
  }
  if (totals.discount > 0) {
    rows.push({
      label: discountLineLabel(estimate),
      value: `−${formatMoney(totals.discount)}`,
    });
  }
  if (totals.tax > 0) {
    rows.push({ label: `Tax (${estimate.taxRate}%)`, value: formatMoney(totals.tax) });
  }
  if (totals.deposit > 0) {
    rows.push({
      label: estimate.depositKind === "percent" ? `Deposit due (${estimate.depositValue}%)` : "Deposit due",
      value: formatMoney(totals.deposit),
    });
  }
  return (
    <div className={cn("space-y-3", className)}>
      <PaperTotals rows={rows} pill={{ label: "TOTAL", value: formatMoney(totals.total) }} />
      {totals.optionalCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          {proposalHidesLinePrices(estimate)
            ? `${totals.optionalCount} optional item${totals.optionalCount === 1 ? "" : "s"} not in this total.`
            : `${formatMoney(totals.optionalTotal)} in optional work is not in this total.`}
        </p>
      ) : null}
    </div>
  );
}

function ProposalLineList({
  lines,
  estimate,
  selectable,
  onToggleOptional,
  photos,
}: {
  lines: EstimateLine[];
  estimate: Estimate;
  selectable?: boolean;
  onToggleOptional?: (line: EstimateLine, selected: boolean) => void;
  photos: JobPhoto[];
}) {
  return (
    <div className="divide-y">
      {lines.map((line) => {
        const included = lineIncluded(line);
        return (
          <PaperTableRow
            key={line.id}
            muted={!included}
            hidePrices={proposalHidesLinePrices(estimate)}
            heading={
              <div className="flex flex-wrap items-center gap-2">
                {line.optional && selectable && onToggleOptional ? (
                  <Checkbox
                    checked={line.selected}
                    onCheckedChange={(value) => onToggleOptional(line, Boolean(value))}
                    aria-label={`Include ${lineHeading(line)}`}
                  />
                ) : null}
                <p>{lineHeading(line)}</p>
                {line.optional ? (
                  <Badge variant="secondary">{included ? "Selected" : "Optional"}</Badge>
                ) : null}
              </div>
            }
            detail={
              shouldShowLineDescription(line) ? (
                <FormattedLineText text={line.description} className="mt-0.5 text-sm text-muted-foreground" />
              ) : null
            }
            extra={<ProposalLinePhotos line={line} gallery={photos} />}
            qty={paperQtyLabel(line.quantity)}
            unit={line.unit || ""}
            rate={formatMoney(line.unitCost)}
            amount={formatMoney(lineAmount(line))}
          />
        );
      })}
    </div>
  );
}

export function ProposalDocument({
  estimate,
  lines,
  customer,
  company,
  market,
  photos,
  onToggleOptional,
  selectable,
  showStatus = true,
  projectManager,
  primaryCustomer,
  secondCustomer,
  customerPhone,
  customerEmail,
  secondCustomerPhone,
  secondCustomerEmail,
  contractorName,
  onTermsChange,
  onSelectPackage,
  files,
}: {
  estimate: Estimate;
  lines: EstimateLine[];
  customer: string;
  company?: CompanySettings;
  market?: JobMarket | "" | null;
  photos?: JobPhoto[];
  onToggleOptional?: (line: EstimateLine, selected: boolean) => void;
  selectable?: boolean;
  showStatus?: boolean;
  projectManager?: ProjectManagerContact | null;
  primaryCustomer?: string;
  secondCustomer?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  secondCustomerPhone?: string | null;
  secondCustomerEmail?: string | null;
  contractorName?: string;
  onTermsChange?: (terms: string) => void;
  onSelectPackage?: (pkg: EstimatePackage) => void;
  files?: SharedEstimateFile[];
}) {
  const crm = useCrmOptional();
  const job = estimate.jobId && crm ? crm.jobs.find((item) => item.id === estimate.jobId) : undefined;
  const opportunity =
    estimate.opportunityId && crm
      ? crm.opportunities.find((item) => item.id === estimate.opportunityId)
      : undefined;
  const letterhead = letterheadCompanyForRecord({
    company: company ?? crm?.company,
    job,
    opportunity,
    staff: crm?.staff ?? [],
    fallbackStaffId: crm?.user.staffId,
    inBook: Boolean(crm?.estimates.some((item) => item.id === estimate.id)),
  });
  const billed = toClientFacingProposal(
    billingEstimate(
      estimate,
      market || (job || opportunity ? workMarket(job, opportunity) : undefined),
    ),
    lines,
  );
  const gbb = isGbbEstimate(estimate);
  const gbbOptions = gbb ? listEstimateOptions(billed.lines) : [];
  const visibleLines = gbb ? billed.lines : scopedEstimateLines(billed.estimate, billed.lines);
  const groups = groupEstimateLines(visibleLines);
  const printSections = gbb
    ? gbbPrintSections(visibleLines)
    : groups.map((group) => ({
        kind: "shared" as const,
        key: "",
        name: groups.length > 1 ? group.name : "",
        lines: group.lines,
      }));
  const manager =
    projectManager ??
    documentProjectManager({
      job,
      opportunity,
      staff: crm?.staff ?? [],
      fallbackStaffId: crm?.user.staffId,
      companyPhone: letterhead.phone,
    });
  const terms = liveEstimateTerms({
    estimate,
    companyDefault: companyEstimateTermsFor(letterhead, estimate.contractTypeId),
  });
  const fromBook = crm
    ? customerContactDetails(estimate, {
        clients: crm.clients,
        contacts: crm.contacts,
        jobs: crm.jobs,
        opportunities: crm.opportunities,
      })
    : null;
  const preparedFor = paperPreparedForCard({
    customer,
    primary: primaryCustomer,
    second: secondCustomer,
    phone: customerPhone || fromBook?.phone,
    email: customerEmail || fromBook?.email,
    secondPhone: secondCustomerPhone || fromBook?.secondPhone,
    secondEmail: secondCustomerEmail || fromBook?.secondEmail,
  });
  const attachments =
    files ??
    (crm?.estimateFiles ?? [])
      .filter((file) => file.estimateId === estimate.id)
      .map((file) => ({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        url: file.url,
        createdAt: file.createdAt,
      }));
  const site = paperSiteTitle({
    street: estimate.street,
    city: estimate.city,
    state: estimate.state,
    postalCode: estimate.postalCode,
    name: estimate.name,
    kindTitle: "Estimate",
  });
  return (
    <PaperSheet className="space-y-6 p-5 sm:p-7">
      <PaperCoverHeader
        company={letterhead}
        kind="estimate"
        number={estimate.number}
        phone={manager?.phone}
        email={manager?.email}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <PaperSiteTitle title={site.title} locality={site.locality} />
        {showStatus ? <EstimateStatusBadge status={estimate.status} /> : null}
      </div>
      <PaperMetaRow
        items={paperEstimateMeta({
          number: estimate.number,
          issuedAt: paperIssuedAt(estimate),
          validUntil: estimate.validUntil,
          jobCode: job?.code,
        })}
      />
      <PaperPartyCards left={preparedFor} right={paperManagerCard(manager)} />
      {estimate.intro && gbbOptions.length === 0 ? (
        <FormattedLineText text={estimate.intro} className="text-sm leading-relaxed" />
      ) : null}
      {gbbOptions.length > 0 ? (
        <PackagePicker
          estimate={billed.estimate}
          lines={billed.lines}
          locked={!selectable || !onSelectPackage}
          onSelect={onSelectPackage}
          note={estimate.intro}
          manager={manager}
        />
      ) : gbb && printSections.some((section) => section.kind === "option") ? (
        <p className="text-sm text-muted-foreground">{paperOptionChoiceCopy()}</p>
      ) : null}
      {visibleLines.length === 0 ? (
        <p className="text-sm text-muted-foreground">No line items on this proposal yet.</p>
      ) : (
        <div className="min-w-0 space-y-5">
          <PaperTableHead hidePrices={proposalHidesLinePrices(estimate)} />
          {printSections.map((section) => (
            <section key={section.key || section.name || "items"}>
              {section.kind === "option" ? (
                gbbOptions.length > 0 ? (
                  <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] uppercase">
                    {section.name}
                  </h3>
                ) : (
                  <label className="mb-2 flex items-center gap-2.5">
                    <Checkbox
                      checked={
                        selectable && onSelectPackage
                          ? resolveSelectedPackage(billed.estimate, billed.lines) === section.key
                          : false
                      }
                      disabled={!selectable || !onSelectPackage}
                      onCheckedChange={(value) => {
                        if (value) onSelectPackage?.(section.key);
                      }}
                      aria-label={`Choose ${section.name}`}
                    />
                    <h3 className="min-w-0 flex-1 text-[11px] font-semibold tracking-[0.16em] uppercase">
                      {section.name}
                    </h3>
                    <span className="text-[15px] font-medium tabular-nums">
                      {formatMoney(totalsForPackage(billed.estimate, billed.lines, section.key).total)}
                    </span>
                  </label>
                )
              ) : section.name ? (
                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.16em] uppercase">
                  {section.name}
                </h3>
              ) : null}
              <ProposalLineList
                lines={section.lines}
                estimate={estimate}
                selectable={selectable}
                onToggleOptional={onToggleOptional}
                photos={photos ?? crm?.photos ?? []}
              />
            </section>
          ))}
        </div>
      )}
      <EstimateTotals estimate={billed.estimate} lines={visibleLines} />
      <PaperSignCue pageLabel="the authorization page" />
      <DocumentNotesBlock notes={estimate.notes} />
      <ProposalAttachments files={attachments} />
      <div className="break-inside-auto space-y-2">
        <PaperPageTitle>TERMS</PaperPageTitle>
        <PaperTermsColumns>
          <DocumentTermsFields
            value={terms}
            values={estimateTermsValues({
              estimate: billed.estimate,
              lines: visibleLines,
              customer,
              company: letterhead,
            })}
            disabled={!onTermsChange}
            emptyLabel="No terms on this proposal."
            hint=""
            onCommit={onTermsChange ?? (() => {})}
          />
        </PaperTermsColumns>
      </div>
      <ProposalSignature
        estimate={withSignedContractName(estimate, crm?.jobFiles ?? [])}
        companyName={letterhead.name}
        total={formatMoney(estimateTotals(billed.estimate, visibleLines).total)}
        contractorName={contractorName || manager?.name || letterhead.name}
        primaryName={
          primaryCustomer ||
          crm?.getContact(estimate.contactId)?.name ||
          customer
        }
        secondName={
          secondCustomer ??
          (estimate.secondContactId ? crm?.getContact(estimate.secondContactId)?.name : null) ??
          (estimate.status === "accepted" || estimate.status === "declined"
            ? null
            : coOwnerContact(job, crm?.contacts ?? [], estimate.contactId)?.name) ??
          null
        }
        manager={manager}
      />
      <PaperFooter company={letterhead} />
    </PaperSheet>
  );
}

export function ProposalSignature({
  estimate,
  contractorName,
  primaryName,
  secondName,
  companyName,
  total,
  manager,
}: {
  estimate: Estimate;
  contractorName?: string;
  primaryName?: string;
  secondName?: string | null;
  companyName?: string;
  total?: string;
  manager?: ProjectManagerContact | null;
}) {
  const lines = estimateSignatureLines(estimate, {
    contractor: contractorName,
    primary: primaryName || "Homeowner",
    second: secondName,
  });
  const homeowners = lines.filter((line) => line.party === "homeowner");
  const contractor = lines.find((line) => line.party === "contractor");
  const pmName = manager?.name.trim() || contractor?.name || contractorName || companyName || "";
  const pmCaption = paperSignatureCaption(
    manager?.title || (contractor?.caption === "Prepared by" ? "" : contractor?.caption),
  );
  const pmDetail = paperManagerSignatureDetail(manager, companyName || "");
  return (
    <div className="space-y-4">
      <PaperPageTitle>AUTHORIZATION</PaperPageTitle>
      {total ? (
        <div className="flex items-center justify-between gap-4 rounded-md bg-[#f5f5f5] px-3.5 py-3">
          <p className="text-[10px] font-semibold tracking-[0.14em] text-[#6e6e6e] uppercase">Contract total</p>
          <p className="text-lg font-semibold tabular-nums">{total}</p>
        </div>
      ) : null}
      <p className="text-sm leading-relaxed">{paperAuthorizationCopy(companyName || "the contractor")}</p>
      <p className="text-sm leading-relaxed text-muted-foreground">{paperRescissionCopy()}</p>
      <div className="grid gap-6">
        {homeowners.map((line) => (
          <SignatureLineCell key={line.role} line={line} />
        ))}
        <SignatureLineCell
          line={{
            ...(contractor ?? {
              role: "contractor",
              party: "contractor",
              name: pmName,
              caption: pmCaption,
              signedAt: null,
              image: "",
              paper: false,
              paperFileName: "",
            }),
            name: pmName,
            caption: pmCaption,
          }}
          detail={pmDetail}
        />
      </div>
    </div>
  );
}

function SignatureLineCell({
  line,
  detail,
}: {
  line: ReturnType<typeof estimateSignatureLines>[number];
  detail?: string;
}) {
  const signed = Boolean(line.signedAt);
  const drawn = isSignaturePng(line.image);
  return (
    <div>
      {drawn ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={line.image}
          alt={`Signature of ${line.name}`}
          className="mb-1 h-14 w-full max-w-xs object-contain object-left"
        />
      ) : line.paper ? (
        <div className="flex h-16 max-w-xs flex-col justify-end border-b">
          <p className="text-sm font-medium">Signed on paper</p>
          {line.paperFileName ? <p className="truncate text-xs text-muted-foreground">{line.paperFileName}</p> : null}
        </div>
      ) : (
        <div className="h-7" />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-start gap-4">
        <div className="border-t border-[#d0d0d0] pt-1">
          <p className="text-[11px] text-[#6e6e6e]">
            {line.caption}
            {signed ? ` · ${formatDate(line.signedAt)}` : ""}
          </p>
          <p className="mt-1 text-sm font-semibold">{line.name}</p>
          {detail ? <p className="text-[11px] text-[#6e6e6e]">{detail}</p> : null}
        </div>
        <div className="border-t border-[#d0d0d0] pt-1">
          <p className="text-[11px] text-[#6e6e6e]">Date</p>
        </div>
      </div>
    </div>
  );
}

function ProposalAttachments({ files }: { files: SharedEstimateFile[] }) {
  const visible = files.filter((file) => file.name.trim() && file.url.trim());
  if (!visible.length) return null;
  return (
    <div className="break-inside-auto space-y-2">
      <h3 className="text-[11px] font-semibold tracking-[0.16em] uppercase">Attachments</h3>
      <DocumentFileLinks files={visible} />
    </div>
  );
}

function ProposalLinePhotos({
  line,
  gallery,
}: {
  line: EstimateLine;
  gallery: JobPhoto[];
}) {
  const photos = photosForEstimateLine(line, gallery);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const fallbackAlt = line.title?.trim() || "Line photo";
  if (!photos.length) return null;
  return (
    <>
      <ul
        className={cn(
          "mt-2 grid gap-2.5 sm:gap-3",
          photos.length === 1 ? "max-w-xl grid-cols-1" : "grid-cols-2",
        )}
      >
        {photos.map((photo, index) => {
          const label = photo.caption?.trim() || fallbackAlt;
          return (
            <li key={photo.id} className="min-w-0">
              <button
                type="button"
                className="block w-full cursor-zoom-in overflow-hidden rounded-md border bg-[#f3f3f3] text-left outline-none focus-visible:ring-2 focus-visible:ring-[#1c1c1c]/30"
                aria-label={`View ${label} larger`}
                onClick={() => setOpenIndex(index)}
              >
                <EstimatePhotoThumb
                  src={photo.imageUrl}
                  alt={label}
                  className="aspect-[4/3] w-full object-cover"
                />
              </button>
            </li>
          );
        })}
      </ul>
      <ProposalPhotoDialog
        photos={photos}
        openIndex={openIndex}
        fallbackAlt={fallbackAlt}
        onOpenIndex={setOpenIndex}
      />
    </>
  );
}

function ProposalPhotoDialog({
  photos,
  openIndex,
  fallbackAlt,
  onOpenIndex,
}: {
  photos: EstimateLinePhoto[];
  openIndex: number | null;
  fallbackAlt: string;
  onOpenIndex: (index: number | null) => void;
}) {
  const count = photos.length;
  const safeIndex = openIndex !== null && openIndex >= 0 && openIndex < count ? openIndex : null;
  const photo = safeIndex !== null ? photos[safeIndex] : null;
  const label = photo?.caption?.trim() || fallbackAlt;

  useEffect(() => {
    if (safeIndex === null || count < 2) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      onOpenIndex(((safeIndex ?? 0) + delta + count) % count);
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [count, onOpenIndex, safeIndex]);

  return (
    <Dialog
      open={photo !== null}
      onOpenChange={(open) => {
        if (!open) onOpenIndex(null);
      }}
    >
      <DialogContent className="max-h-[min(94dvh,56rem)] gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug text-balance">{label}</DialogTitle>
          {count > 1 && safeIndex !== null ? (
            <DialogDescription className="tabular-nums">
              {safeIndex + 1} of {count}
            </DialogDescription>
          ) : (
            <DialogDescription className="sr-only">Full size photo</DialogDescription>
          )}
        </DialogHeader>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.imageUrl}
            alt={label}
            className="max-h-[min(70dvh,44rem)] w-full rounded-md bg-[#111] object-contain"
          />
        ) : null}
        {count > 1 && safeIndex !== null ? (
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenIndex((safeIndex + count - 1) % count)}
            >
              <ChevronLeft />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenIndex((safeIndex + 1) % count)}
            >
              Next
              <ChevronRight />
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
