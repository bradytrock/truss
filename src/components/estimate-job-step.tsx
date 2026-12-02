"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AddressStreetField } from "@/components/address-street-field";
import { PhoneInput } from "@/components/phone-input";
import { QuickLabel } from "@/components/quick-action-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCrm } from "@/lib/crm-store";
import {
  ESTIMATE_JOB_TYPES,
  ESTIMATE_JOB_TYPE_LABELS,
  deliveryForEstimateJobType,
  emptyEstimateSeed,
  estimateSeedNotes,
  previewEstimateJobCodeFromRecords,
  seedSite,
  splitHomeownerName,
  visibleEstimateJobs,
  type EstimateJobChoice,
  type EstimateJobType,
  type EstimateSeedInput,
} from "@/lib/estimate-job-gate";
import { formatPhone, localYmd } from "@/lib/format";
import { isLeadSource, LEAD_SOURCE_LABELS, LEAD_SOURCES } from "@/lib/lead-sources";
import {
  leadContactTitle,
  leadNeedsReferrer,
  leadRecordName,
  leadReferrerAllowsFreeText,
  matchReferralPartners,
  resolveLeadReferrer,
} from "@/lib/leads";
import { phonesMatch } from "@/lib/job-messages";
import { projectTypeForMarket } from "@/lib/market";
import {
  assignsToPreviousPm,
  emailsMatch,
  findReturningClient,
  returningClientBannerTitle,
  returningClientWhen,
} from "@/lib/returning-client";
import { SEAT_ROLE_LABELS } from "@/lib/types";
import { companyLeadAssignees } from "@/lib/visibility";
import { cn } from "@/lib/utils";

const badgeTone = {
  ready: "bg-emerald-50 text-emerald-700",
  ordered: "bg-amber-50 text-amber-800",
  sent: "bg-sky-50 text-sky-700",
  failed: "bg-rose-50 text-rose-700",
  muted: "bg-muted text-muted-foreground",
} as const;

export async function createEstimateSeed(crm: ReturnType<typeof useCrm>, input: EstimateSeedInput) {
  if (!isLeadSource(input.leadSource)) throw new Error("Pick a lead source.");
  const source = input.leadSource;
  const referral = resolveLeadReferrer({
    source,
    contactId: input.referralContactId,
    contactName: input.referralContactName,
    text: input.referralText,
  });
  if ("error" in referral) throw new Error(referral.error);

  const { first, last } = splitHomeownerName(input.homeownerName);
  const fullName = `${first} ${last}`.trim();
  const site = seedSite(input);
  const owner = crm.book.staff.find((member) => member.id === input.assigneeId);
  const ownerId = owner?.id || crm.user.staffId;
  const ownerName = owner?.name || crm.user.name;
  const phone = input.phone.trim();
  const email = input.email.trim();
  const returning =
    phone || email
      ? findReturningClient({
          phone,
          email,
          contacts: crm.book.contacts,
          jobs: crm.book.jobs,
          opportunities: crm.book.opportunities,
          staff: crm.book.staff,
          estimates: crm.book.estimates,
        })
      : null;
  const existing =
    returning?.contact ??
    (phone ? crm.book.contacts.find((contact) => phonesMatch(contact.phone, phone)) : undefined) ??
    (email ? crm.book.contacts.find((contact) => emailsMatch(contact.email, email)) : undefined);

  let contact = existing;
  if (!contact) {
    contact = await crm.addContact({
      clientId: null,
      name: fullName,
      title: leadContactTitle(null),
      email,
      phone,
      ownerStaffId: ownerId,
      isReferralPartner: false,
      listingWatchUrl: "",
      listingWatchEnabled: false,
    });
  } else {
    await crm.updateContact(contact.id, {
      email: email || contact.email,
      phone: phone || contact.phone,
      ownerStaffId: ownerId || contact.ownerStaffId,
    });
  }

  const notes = estimateSeedNotes(input);
  const opportunity = await crm.addOpportunity({
    name: leadRecordName({ first, last, site: site || input.city.trim() }),
    clientId: contact.clientId,
    primaryContactId: contact.id,
    stage: "pursuing",
    value: 0,
    bidDueAt: null,
    preBidWalkAt: null,
    location: site || input.city.trim() || "Address TBD",
    projectType: projectTypeForMarket("residential"),
    market: "residential",
    deliveryMethod: deliveryForEstimateJobType(input.jobType),
    estimator: ownerName,
    ownerStaffId: ownerId,
    originatorStaffId: crm.user.staffId,
    nextStep: "Write and send the proposal.",
    leadSource: source,
    referralContactId: referral.contactId,
    referralName: referral.name,
    street: input.street.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    postalCode: input.postalCode.trim(),
    notes,
  });

  const jobId = opportunity.costingJob?.id ?? "";
  if (!jobId) {
    throw new Error("The seed opened, but it has no job yet. Open it from Jobs before writing an estimate.");
  }

  void crm.addActivity({
    entityType: "opportunity",
    entityId: opportunity.id,
    type: "note",
    body: [
      `Seed opened for ${fullName} while starting an estimate. Lead source: ${LEAD_SOURCE_LABELS[source]}.`,
      notes,
      referral.name ? `Referred by ${referral.name}.` : "",
      input.orderEagleview ? "EagleView report requested." : "",
      returning
        ? `Returning client: ${returning.contact.name}. ${returningClientWhen(returning)}.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  });
  void crm.addTask({
    title: `Call ${fullName} back`,
    dueAt: localYmd(new Date()),
    relatedType: "opportunity",
    relatedId: opportunity.id,
    assignee: ownerName,
  });
  if (returning) {
    void crm
      .fileReturningClientNotice({
        opportunityId: opportunity.id,
        jobId,
        contactId: contact.id,
        previous: returning,
        assigneeId: ownerId,
      })
      .catch(() => undefined);
  }

  return {
    jobId,
    opportunityId: opportunity.id,
    contactId: contact.id,
    clientId: contact.clientId,
    code: opportunity.code,
    name: fullName,
    address: site,
    returningNote:
      returning && assignsToPreviousPm(returning, ownerId)
        ? ` Assigned to ${returning.previousStaffName}, who ran the last job.`
        : "",
  };
}

export function EstimateJobStep({
  jobs,
  selectedId,
  saving,
  onSelect,
  onContinue,
  onCreate,
  onCancel,
}: {
  jobs: EstimateJobChoice[];
  selectedId: string | null;
  saving: boolean;
  onSelect: (id: string) => void;
  onContinue: () => void;
  onCreate: (input: EstimateSeedInput) => void;
  onCancel: () => void;
}) {
  const crm = useCrm();
  const people = companyLeadAssignees(crm.viewer, crm.book.staff, crm.user.staffId);
  const defaultAssignee = people.find((member) => member.id === crm.user.staffId)?.id ?? people[0]?.id ?? "";
  const [mode, setMode] = useState<"existing" | "seed">("existing");
  const [query, setQuery] = useState("");
  const [seed, setSeed] = useState(() => emptyEstimateSeed(defaultAssignee));

  const visible = useMemo(() => visibleEstimateJobs(jobs, query), [jobs, query]);
  const selected = jobs.find((job) => job.id === selectedId) ?? null;
  const assignee = people.find((member) => member.id === seed.assigneeId);
  const previewCode = previewEstimateJobCodeFromRecords(
    assignee?.name || crm.user.name,
    [...crm.jobs, ...crm.opportunities],
  );
  const returning = useMemo(() => {
    if (!seed.phone.trim() && !seed.email.trim()) return null;
    return findReturningClient({
      phone: seed.phone,
      email: seed.email,
      contacts: crm.book.contacts,
      jobs: crm.book.jobs,
      opportunities: crm.book.opportunities,
      staff: crm.book.staff,
      estimates: crm.book.estimates,
    });
  }, [crm.book, seed.email, seed.phone]);
  const referralMatches = useMemo(
    () => (leadNeedsReferrer(seed.leadSource) ? matchReferralPartners(crm.book.contacts, seed.referralText) : []),
    [crm.book.contacts, seed.leadSource, seed.referralText],
  );

  function patch(partial: Partial<EstimateSeedInput>) {
    setSeed((current) => ({ ...current, ...partial }));
  }

  function chooseSource(next: string) {
    patch({
      leadSource: next,
      referralContactId: null,
      referralContactName: "",
      referralText: "",
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        <div className="grid grid-cols-2 rounded-lg bg-[#f3f2ef] p-1">
          <button
            type="button"
            className={cn(
              "h-9 rounded-md text-sm font-medium",
              mode === "existing" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground",
            )}
            aria-pressed={mode === "existing"}
            onClick={() => setMode("existing")}
          >
            Existing job
          </button>
          <button
            type="button"
            className={cn(
              "h-9 rounded-md text-sm font-medium",
              mode === "seed" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground",
            )}
            aria-pressed={mode === "seed"}
            onClick={() => setMode("seed")}
          >
            + New seed
          </button>
        </div>

        {mode === "existing" ? (
          <div className="mt-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name, address, or job code"
                className="h-10 rounded-lg bg-white pl-8"
                aria-label="Search jobs"
              />
            </div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              {query.trim() ? "Matching jobs" : "Your recent jobs"}
            </p>
            {visible.length === 0 ? (
              <p className="rounded-lg border px-3 py-6 text-center text-sm text-muted-foreground">
                {jobs.length === 0
                  ? "No open jobs yet. Create a seed and this estimate will belong to it."
                  : "No jobs match that search."}
              </p>
            ) : (
              <ul className="max-h-72 space-y-1 overflow-y-auto" role="radiogroup" aria-label="Existing jobs">
                {visible.map((job) => {
                  const on = job.id === selectedId;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onSelect(job.id)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left",
                          on ? "bg-muted/70" : "hover:bg-muted/40",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                            on ? "border-primary" : "border-muted-foreground/40",
                          )}
                        >
                          {on ? <span className="size-2 rounded-full bg-primary" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            <span className="font-medium">{job.title}</span>
                            {job.code ? (
                              <span className="ml-2 text-xs text-muted-foreground">{job.code}</span>
                            ) : null}
                          </span>
                          {job.address ? (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{job.address}</span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {job.statusLabel}
                          </span>
                          {job.badges.map((badge) => (
                            <span
                              key={badge.label}
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                                badgeTone[badge.tone],
                              )}
                            >
                              {badge.label}
                            </span>
                          ))}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted-foreground">
              A seed creates the lead job record first, so this estimate, its photos, and its EagleView report all live
              in one place.
            </p>
            <div>
              <QuickLabel htmlFor="seed-homeowner" required>
                Homeowner name
              </QuickLabel>
              <Input
                id="seed-homeowner"
                value={seed.homeownerName}
                onChange={(event) => patch({ homeownerName: event.target.value })}
                placeholder="Jordan Ellis"
                className="h-10 rounded-lg bg-white"
                autoComplete="name"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <QuickLabel htmlFor="seed-phone">Mobile phone</QuickLabel>
                <PhoneInput
                  id="seed-phone"
                  value={seed.phone}
                  onValueChange={(phone) => patch({ phone })}
                  placeholder="(000) 000-0000"
                  className="h-10 rounded-lg bg-white"
                />
              </div>
              <div>
                <QuickLabel htmlFor="seed-email">Email</QuickLabel>
                <Input
                  id="seed-email"
                  type="email"
                  value={seed.email}
                  onChange={(event) => patch({ email: event.target.value })}
                  placeholder="name@email.com"
                  className="h-10 rounded-lg bg-white"
                  autoComplete="email"
                />
              </div>
            </div>
            {returning ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">
                {returningClientBannerTitle(returning)}
                {returning.job?.code ? ` · ${returning.job.code}` : ""}
              </p>
            ) : null}
            <div>
              <QuickLabel htmlFor="seed-street" required>
                Property address
              </QuickLabel>
              <AddressStreetField
                id="seed-street"
                street={seed.street}
                city={seed.city}
                state={seed.state}
                withPin
                placeholder="604 Wichita Trl, Flower Mound, TX"
                onStreetChange={(street) => patch({ street })}
                onPick={(address) =>
                  patch({
                    street: address.street,
                    city: address.city,
                    state: address.state || seed.state,
                    postalCode: address.postalCode,
                  })
                }
              />
            </div>
            <div className="grid grid-cols-[1fr_4.5rem_6rem] gap-3">
              <div>
                <QuickLabel htmlFor="seed-city">City</QuickLabel>
                <Input
                  id="seed-city"
                  value={seed.city}
                  onChange={(event) => patch({ city: event.target.value })}
                  placeholder="City"
                  className="h-10 rounded-lg bg-white"
                  autoComplete="address-level2"
                />
              </div>
              <div>
                <QuickLabel htmlFor="seed-state">State</QuickLabel>
                <Input
                  id="seed-state"
                  value={seed.state}
                  onChange={(event) => patch({ state: event.target.value.toUpperCase().slice(0, 2) })}
                  placeholder="ST"
                  className="h-10 rounded-lg bg-white"
                  autoComplete="address-level1"
                />
              </div>
              <div>
                <QuickLabel htmlFor="seed-zip">ZIP</QuickLabel>
                <Input
                  id="seed-zip"
                  value={seed.postalCode}
                  onChange={(event) => patch({ postalCode: event.target.value })}
                  placeholder="75028"
                  className="h-10 rounded-lg bg-white"
                  autoComplete="postal-code"
                />
              </div>
            </div>
            <div>
              <QuickLabel>Job type</QuickLabel>
              <div role="radiogroup" aria-label="Job type" className="grid grid-cols-3 gap-2">
                {ESTIMATE_JOB_TYPES.map((jobType) => {
                  const on = seed.jobType === jobType;
                  return (
                    <button
                      key={jobType}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => patch({ jobType: jobType as EstimateJobType })}
                      className={cn(
                        "h-9 rounded-lg border bg-white text-sm font-medium",
                        on ? "border-primary text-primary" : "border-border text-foreground hover:bg-muted/40",
                      )}
                    >
                      {ESTIMATE_JOB_TYPE_LABELS[jobType]}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <QuickLabel required>Lead source</QuickLabel>
                <Select
                  value={seed.leadSource || null}
                  onValueChange={(value) => chooseSource(String(value ?? ""))}
                  items={LEAD_SOURCES.map((source) => ({ value: source, label: LEAD_SOURCE_LABELS[source] }))}
                >
                  <SelectTrigger className="h-10 w-full rounded-lg bg-white data-[size=default]:h-10">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_SOURCES.map((source) => (
                      <SelectItem key={source} value={source}>
                        {LEAD_SOURCE_LABELS[source]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <QuickLabel>Assign to</QuickLabel>
                <Select
                  value={seed.assigneeId || null}
                  onValueChange={(value) => patch({ assigneeId: String(value ?? "") })}
                  items={people.map((member) => ({
                    value: member.id,
                    label: `${member.name}${member.id === crm.user.staffId ? " (you)" : ""} · ${SEAT_ROLE_LABELS[member.role]}`,
                  }))}
                >
                  <SelectTrigger className="h-10 w-full rounded-lg bg-white data-[size=default]:h-10">
                    <SelectValue placeholder="Assign someone" />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                        {member.id === crm.user.staffId ? " (you)" : ""} · {SEAT_ROLE_LABELS[member.role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {leadNeedsReferrer(seed.leadSource) ? (
              <div>
                <QuickLabel htmlFor="seed-referral" required>
                  {leadReferrerAllowsFreeText(seed.leadSource) ? "Referral" : "Who sent this referral"}
                </QuickLabel>
                {seed.referralContactId && seed.referralContactName ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-2.5 py-2">
                    <p className="truncate text-sm font-medium">{seed.referralContactName}</p>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => patch({ referralContactId: null, referralContactName: "", referralText: "" })}
                    >
                      Change
                    </Button>
                  </div>
                ) : (
                  <>
                    <Input
                      id="seed-referral"
                      value={seed.referralText}
                      onChange={(event) =>
                        patch({ referralText: event.target.value, referralContactId: null, referralContactName: "" })
                      }
                      placeholder={
                        leadReferrerAllowsFreeText(seed.leadSource)
                          ? "Name, company, or group"
                          : "Search referral partners"
                      }
                      className="h-10 rounded-lg bg-white"
                    />
                    {referralMatches.length > 0 ? (
                      <ul className="mt-2 max-h-32 divide-y overflow-y-auto rounded-lg border">
                        {referralMatches.slice(0, 6).map((contact) => (
                          <li key={contact.id}>
                            <button
                              type="button"
                              className="flex w-full flex-col items-start px-2.5 py-2 text-left hover:bg-muted/60"
                              onClick={() =>
                                patch({
                                  referralContactId: contact.id,
                                  referralContactName: contact.name,
                                  referralText: contact.name,
                                })
                              }
                            >
                              <span className="text-sm font-medium">{contact.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {contact.title || "Referral partner"}
                                {contact.phone ? ` · ${formatPhone(contact.phone)}` : ""}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
            <div>
              <QuickLabel>Door knock</QuickLabel>
              <div role="radiogroup" aria-label="Door knock" className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: true, label: "Yes" },
                    { value: false, label: "No" },
                  ] as const
                ).map((option) => {
                  const on = seed.doorKnock === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => patch({ doorKnock: option.value })}
                      className={cn(
                        "h-9 rounded-lg border bg-white text-sm font-medium",
                        on ? "border-primary text-primary" : "border-border text-foreground hover:bg-muted/40",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-start gap-3 rounded-lg border px-3 py-3">
              <Checkbox
                checked={seed.orderEagleview}
                onCheckedChange={(value) => patch({ orderEagleview: Boolean(value) })}
                className="mt-0.5"
              />
              <span>
                <span className="block text-sm font-medium">Order an EagleView report for this address</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Quantities fill automatically once the report is ready.
                </span>
              </span>
            </label>
            <p className="text-xs text-muted-foreground">
              Job code <span className="font-medium text-foreground">{previewCode}</span> will be assigned when the seed
              is saved.
            </p>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-muted/40 px-5 py-3">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {mode === "existing" ? (selected ? `${selected.code} · ${selected.title}` : "Select a job to continue") : ""}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-lg bg-white px-4"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </Button>
          {mode === "existing" ? (
            <Button
              type="button"
              className="h-9 rounded-lg px-4"
              disabled={!selected || saving}
              onClick={onContinue}
            >
              Continue
            </Button>
          ) : (
            <Button type="button" className="h-9 rounded-lg px-4" disabled={saving} onClick={() => onCreate(seed)}>
              {saving ? "Creating…" : "Create seed & continue"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
