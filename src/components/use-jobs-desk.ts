"use client";

import { useMemo } from "react";
import { useCrm } from "@/lib/crm-store";
import { boardEstimateTags } from "@/lib/estimate-totals";
import {
  activityAgeLabel,
  activityIndex,
  closedJobCount,
  jobsDeskLensCounts,
  jobsDeskPasses,
  jobSourceLine,
  latestActivityAt,
  openBookStats,
  type JobsDeskLens,
  type JobsDeskQuery,
  type JobsDeskRow,
} from "@/lib/jobs-desk";
import { unweightedContractValue } from "@/lib/pipeline-path";
import { dedupeJobsByOpportunity, isDeletedJob } from "@/lib/job-record";
import { LEAD_SOURCES } from "@/lib/lead-sources";
import { leadSourceLabel } from "@/lib/leads";
import { workMarket } from "@/lib/market";
import { phoneQueryMatches } from "@/lib/phone";
import { initials } from "@/lib/format";
import { boardCardAddress, boardCardCue, boardCardDetails, boardCardName, workColumnFor } from "@/lib/work-board";
import { canDeleteJobs, jobMatchesOwnerFilter, jobPipelineOwnerId } from "@/lib/visibility";
import { estimatesForJob } from "@/lib/won";
import type { Job, JobMarket, Opportunity } from "@/lib/types";

export type { JobsDeskRow };

function matchesQuery(
  crm: {
    customerName: (job: Job) => string;
    book: { contacts: { id: string; phone?: string }[] };
  },
  job: Job,
  opportunity: Opportunity | undefined,
  query: string,
) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const customer = crm.customerName(job);
  const linkedPhones = [job.primaryContactId, ...job.relatedContactIds].map((id) =>
    id ? crm.book.contacts.find((contact) => contact.id === id)?.phone : undefined,
  );
  if (opportunity?.primaryContactId) {
    linkedPhones.push(crm.book.contacts.find((contact) => contact.id === opportunity.primaryContactId)?.phone);
  }
  if (linkedPhones.some((phone) => phoneQueryMatches(phone, query))) return true;
  const source = jobSourceLine(job.leadSource || opportunity?.leadSource || "", opportunity?.referralName);
  return (
    (job.code ?? "").toLowerCase().includes(needle) ||
    (job.name ?? "").toLowerCase().includes(needle) ||
    (job.location ?? "").toLowerCase().includes(needle) ||
    (job.street ?? "").toLowerCase().includes(needle) ||
    (job.city ?? "").toLowerCase().includes(needle) ||
    (job.state ?? "").toLowerCase().includes(needle) ||
    (job.postalCode ?? "").toLowerCase().includes(needle) ||
    customer.toLowerCase().includes(needle) ||
    (job.projectManager ?? "").toLowerCase().includes(needle) ||
    (job.salesRep ?? "").toLowerCase().includes(needle) ||
    source.toLowerCase().includes(needle) ||
    (opportunity?.code.toLowerCase().includes(needle) ?? false)
  );
}

export function useJobsDesk(input: {
  query: string;
  ownerIds?: Set<string> | null;
  lens: JobsDeskLens;
  source: string;
  market: "" | JobMarket;
  trade: string;
}) {
  const crm = useCrm();
  const canTrash = canDeleteJobs(crm.viewer) && !crm.impersonatedStaff;
  const viewerId = crm.effectiveStaff?.id ?? "";

  return useMemo(() => {
    const index = activityIndex(crm.activities ?? []);
    const searched: JobsDeskRow[] = [];
    for (const job of dedupeJobsByOpportunity(crm.jobs ?? [])) {
      if (!canTrash && isDeletedJob(job)) continue;
      const opportunity = job.opportunityId ? crm.getOpportunity(job.opportunityId) : undefined;
      if (!jobMatchesOwnerFilter(job, opportunity, input.ownerIds, crm.book.staff)) continue;
      if (!matchesQuery(crm, job, opportunity, input.query)) continue;
      const column = workColumnFor(job, opportunity);
      const activityAt = latestActivityAt(
        index,
        job.id,
        job.opportunityId,
        job.startDate || opportunity?.createdAt || null,
      );
      const estimate = boardEstimateTags(estimatesForJob(job, crm.estimates ?? []))[0] ?? null;
      const cue = boardCardCue({
        column,
        openedAt: activityAt,
        startedAt: activityAt,
        estimate,
      });
      const contract = unweightedContractValue({
        job,
        opportunity,
        estimates: crm.estimates ?? [],
        lines: crm.estimateLines ?? [],
      });
      const customer = crm.customerName(job);
      const details = boardCardDetails({
        title: job.name,
        customerName: customer,
        location: job.location,
        street: job.street,
        city: job.city,
        state: job.state,
        postalCode: job.postalCode,
      });
      const owner =
        crm.book.staff.find((member) => member.id && member.id === job.ownerStaffId) ??
        crm.book.staff.find((member) => {
          const staffName = member.name.trim();
          return Boolean(staffName) && (staffName === job.projectManager || staffName === job.salesRep);
        });
      const sourceKey = job.leadSource || opportunity?.leadSource || "";
      searched.push({
        job,
        column,
        value: contract,
        cue,
        activityAt,
        ownerId: jobPipelineOwnerId(job, opportunity, crm.book.staff),
        sourceKey,
        market: workMarket(job, opportunity),
        trades: job.trades ?? [],
        deleted: isDeletedJob(job),
        name: boardCardName(customer, details.title || job.name),
        address: boardCardAddress({
          street: job.street || details.streetLine,
          city: job.city || details.locality.split(",")[0]?.trim(),
          state: job.state,
          location: details.location || job.location,
        }),
        source: jobSourceLine(sourceKey, opportunity?.referralName),
        repMark: (owner?.initials || initials(owner?.name || job.projectManager || job.salesRep)).slice(0, 2),
        repName: owner?.name || job.projectManager || job.salesRep || "",
        activityLabel: activityAgeLabel(activityAt),
      });
    }

    const deskQuery: JobsDeskQuery = {
      lens: input.lens,
      viewerId,
      ownerIds: null,
      source: input.source,
      market: input.market,
      trade: input.trade,
    };
    const inScope = searched.filter((row) => jobsDeskPasses(row, { ...deskQuery, lens: "all" }));
    const rows = inScope.filter((row) => jobsDeskPasses(row, deskQuery));
    const open = openBookStats(inScope);
    const presentSources = new Set(searched.map((row) => row.sourceKey).filter(Boolean));
    const sourceOptions = [
      ...LEAD_SOURCES.filter((value) => presentSources.has(value)).map((value) => ({
        value,
        label: leadSourceLabel(value),
      })),
      ...[...presentSources]
        .filter((value) => !(LEAD_SOURCES as readonly string[]).includes(value))
        .map((value) => ({ value, label: leadSourceLabel(value) || value })),
    ];
    if (searched.some((row) => !row.sourceKey)) {
      sourceOptions.push({ value: "__none", label: "Not set" });
    }

    return {
      rows,
      openCount: open.count,
      openValue: open.value,
      closedCount: closedJobCount(rows),
      lensCounts: jobsDeskLensCounts(searched, deskQuery),
      sourceOptions,
    };
  }, [canTrash, crm, input.lens, input.market, input.ownerIds, input.query, input.source, input.trade, viewerId]);
}
