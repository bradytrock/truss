import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PERMIT_THRESHOLDS,
  calendarDaysBetween,
  defaultPermitAssigneeId,
  defaultPermitNotificationSettings,
  filterInternalDeliveries,
  internalMailboxFor,
  isExpiringSoon,
  isInternalPermitMailbox,
  jobCloseoutBlock,
  PERMIT_TYPE_LABELS,
  activePermitNeededByPreset,
  defaultPermitNeededBy,
  emptyPermitRequestDetails,
  filterPermitAssignees,
  formatPermitNeededBy,
  jurisdictionFromAddress,
  normalizePermitRequestDetails,
  permitCityRequirements,
  nextExpirationReminder,
  openPermitCount,
  permitAssigneeCaption,
  permitJurisdictionSuggestion,
  permitPacketFiles,
  permitRequestSummary,
  permitThisWeekDay,
  nextInactivityReminder,
  nextPermitNumber,
  normalizePermitNotificationSettings,
  permitBlocksJobCloseout,
  permitStatusChangeError,
  planPermitSubmissionDeliveries,
  planPermitSweep,
  planStatusDeliveries,
  resolvePermitRecipients,
  type PermitStaff,
  type SweepCompany,
  type SweepPermit,
} from "./permits.ts";

const today = "2026-12-09";

function staff(partial: Partial<PermitStaff> & Pick<PermitStaff, "id" | "role">): PermitStaff {
  return {
    name: partial.name ?? partial.id,
    title: partial.title ?? "",
    email: partial.email ?? `${partial.id}@roofing.test`,
    profileId: partial.profileId === undefined ? `profile-${partial.id}` : partial.profileId,
    locked: partial.locked ?? false,
    ...partial,
  };
}

const admin = staff({ id: "admin", name: "Avery Admin", role: "company_admin" });
const accounting = staff({ id: "acct", name: "Blair Books", role: "accountant", title: "Controller" });
const office = staff({ id: "office", name: "Casey Office", role: "project_manager", title: "Office coordinator" });
const pm = staff({ id: "pm", name: "Drew Field", role: "project_manager", title: "Project manager" });
const lockedAdmin = staff({ id: "old-admin", name: "Former Admin", role: "company_admin", locked: true });
const people = [admin, accounting, office, pm, lockedAdmin];

const issuedFields = {
  permitNumber: "BP-100",
  issuedOn: "2026-06-01",
  expiresOn: "2026-12-01",
  feeAmount: 185,
  permitPdfPath: "permits/p1/card.pdf",
  finalDocumentPath: "",
  inspections: [] as Array<{ inspectedOn: string; type: string; result: string; createdAt?: string }>,
  today,
};

assert.deepEqual(PERMIT_THRESHOLDS.reminderLeadDays, [30, 14, 7, 1]);
assert.deepEqual(PERMIT_THRESHOLDS.escalationLeadDays, [7, 1]);
assert.equal(PERMIT_THRESHOLDS.inactivityDays, 150);
assert.equal(PERMIT_THRESHOLDS.expiringSoonDays, 30);

assert.equal(nextPermitNumber(["PRM-0002", "note", "PRM-9"]), "PRM-0010");
assert.equal(jurisdictionFromAddress({ city: "Plano", state: "TX", location: "1 Main, Dallas, TX" }), "Plano, TX");
assert.equal(jurisdictionFromAddress({ city: "", state: "", location: "100 Main St, Frisco, TX 75034" }), "Frisco, TX");
assert.equal(defaultPermitAssigneeId(people), "acct");
assert.equal(defaultPermitAssigneeId([pm, office]), "office");
assert.equal(defaultPermitAssigneeId([staff({ id: "dir", name: "Dana Director", role: "director" })]), "dir");
assert.equal(isInternalPermitMailbox("blair@roofing.test"), true);
assert.equal(isInternalPermitMailbox("555-0100"), false);
assert.equal(isInternalPermitMailbox(""), false);

const defaults = defaultPermitNotificationSettings();
assert.deepEqual(defaults.requestRoles, ["company_admin", "accountant"]);
assert.deepEqual(defaults.feeRoles, ["accountant"]);

const requestRecipients = resolvePermitRecipients(people, defaults, "request").map((member) => member.id);
assert.deepEqual(requestRecipients, ["admin", "acct"]);
const feeRecipients = resolvePermitRecipients(people, defaults, "fee").map((member) => member.id);
assert.deepEqual(feeRecipients, ["acct"]);

const withEstimator = normalizePermitNotificationSettings({
  requestRoles: ["company_admin"],
  requestStaffIds: ["pm"],
  feeRoles: [],
  feeStaffIds: ["office"],
});
assert.deepEqual(
  resolvePermitRecipients(people, withEstimator, "request").map((member) => member.id),
  ["admin", "pm"],
);
assert.deepEqual(
  resolvePermitRecipients(people, withEstimator, "fee").map((member) => member.id),
  ["office"],
);
assert.equal(internalMailboxFor(people, "pm"), "pm@roofing.test");
assert.equal(internalMailboxFor(people, "missing"), null);
assert.equal(internalMailboxFor([{ ...pm, email: "555-1212" }], "pm"), null);

const outsider: PermitStaff = staff({ id: "adjuster-contact", role: "accountant", email: "pat@carrier.test" });
assert.equal(
  filterInternalDeliveries(
    [
      {
        staffId: outsider.id,
        channel: "email",
        kind: "request",
        dedupeKey: "x",
        subject: "nope",
        body: "nope",
        href: "/permits",
      },
    ],
    people,
  ).length,
  0,
);

assert.equal(
  permitStatusChangeError({
    from: null,
    to: "issued",
    ...issuedFields,
  }),
  "A new permit starts as Requested.",
);

assert.equal(
  permitStatusChangeError({
    from: "requested",
    to: "submitted",
    ...issuedFields,
    permitNumber: "",
    issuedOn: null,
    expiresOn: null,
    feeAmount: null,
    permitPdfPath: "",
  }),
  null,
);

assert.match(
  permitStatusChangeError({
    from: "submitted",
    to: "issued",
    ...issuedFields,
    permitNumber: "",
    permitPdfPath: "notes.txt",
    feeAmount: null,
  }) ?? "",
  /permit number/,
);
assert.match(
  permitStatusChangeError({
    from: "submitted",
    to: "issued",
    ...issuedFields,
    permitPdfPath: "card.PDF",
    feeAmount: 0,
  }) ?? "",
  /^$/,
);
assert.equal(
  permitStatusChangeError({
    from: "submitted",
    to: "issued",
    ...issuedFields,
    feeAmount: 0,
  }),
  null,
);

assert.match(
  permitStatusChangeError({
    from: "issued",
    to: "closed",
    ...issuedFields,
    finalDocumentPath: "final.pdf",
    inspections: [{ inspectedOn: "2026-11-01", type: "Final", result: "failed" }],
  }) ?? "",
  /passed final inspection/,
);
assert.equal(
  permitStatusChangeError({
    from: "inspection_passed",
    to: "closed",
    ...issuedFields,
    finalDocumentPath: "final.pdf",
    inspections: [
      { inspectedOn: "2026-10-01", type: "Final", result: "failed", createdAt: "2026-10-01T00:00:00Z" },
      { inspectedOn: "2026-11-02", type: "Final building", result: "passed", createdAt: "2026-11-02T00:00:00Z" },
    ],
  }),
  null,
);
assert.match(
  permitStatusChangeError({
    from: "inspection_passed",
    to: "closed",
    ...issuedFields,
    finalDocumentPath: "",
    inspections: [{ inspectedOn: "2026-11-02", type: "final", result: "passed" }],
  }) ?? "",
  /final document/,
);
assert.match(
  permitStatusChangeError({
    from: "inspection_passed",
    to: "closed",
    ...issuedFields,
    finalDocumentPath: "final.pdf",
    inspections: [
      { inspectedOn: "2026-11-02", type: "final", result: "passed" },
      { inspectedOn: "2026-11-20", type: "Final", result: "failed" },
    ],
  }) ?? "",
  /passed final inspection/,
);
assert.equal(
  permitStatusChangeError({
    from: "issued",
    to: "expired",
    ...issuedFields,
    expiresOn: "2026-12-09",
  }),
  "A permit is marked Expired only after its expiration date.",
);
assert.equal(
  permitStatusChangeError({
    from: "issued",
    to: "expired",
    ...issuedFields,
    expiresOn: "2026-12-08",
  }),
  null,
);
assert.match(
  permitStatusChangeError({
    from: "closed",
    to: "requested",
    ...issuedFields,
    finalDocumentPath: "final.pdf",
  }) ?? "",
  /cannot change/,
);
assert.equal(permitStatusChangeError({ from: "denied", to: "denied", ...issuedFields }), null);

assert.equal(permitBlocksJobCloseout("closed"), false);
assert.equal(permitBlocksJobCloseout("cancelled"), false);
assert.equal(permitBlocksJobCloseout("denied"), false);
assert.equal(permitBlocksJobCloseout("expired"), true);
assert.equal(permitBlocksJobCloseout("requested"), true);

const clear = jobCloseoutBlock([
  { id: "p-closed", number: "PRM-0001", status: "closed" },
  { id: "p-denied", number: "PRM-0002", status: "denied" },
  { id: "p-cancel", number: "PRM-0003", status: "cancelled" },
]);
assert.equal(clear, null);

const blocked = jobCloseoutBlock([
  { id: "p-open", number: "PRM-0004", status: "requested" },
  { id: "p-old", number: "PRM-0005", status: "expired" },
  { id: "p-done", number: "PRM-0001", status: "closed" },
]);
assert.ok(blocked);
assert.match(blocked.message, /PRM-0004 \(Requested\)/);
assert.match(blocked.message, /PRM-0005 \(Expired\)/);
assert.equal(blocked.permits[0]?.href, "/permits?permit=p-open");
assert.equal(blocked.permits.length, 2);

assert.equal(nextExpirationReminder(31, []), null);
assert.deepEqual(nextExpirationReminder(30, []), { kind: "expire_30", leadDays: 30, escalate: false });
assert.deepEqual(nextExpirationReminder(14, ["expire_30"]), { kind: "expire_14", leadDays: 14, escalate: false });
assert.deepEqual(nextExpirationReminder(7, ["expire_30", "expire_14"]), {
  kind: "expire_7",
  leadDays: 7,
  escalate: true,
});
assert.equal(nextExpirationReminder(6, ["expire_7"]), null);
assert.deepEqual(nextExpirationReminder(1, ["expire_7"]), { kind: "expire_1", leadDays: 1, escalate: true });
assert.equal(nextExpirationReminder(0, ["expire_1"]), null);
assert.equal(nextExpirationReminder(-1, []), null);

const custom = nextExpirationReminder(3, [], {
  reminderLeadDays: [3],
  escalationLeadDays: [3],
  inactivityDays: 5,
  expiringSoonDays: 3,
});
assert.deepEqual(custom, { kind: "expire_3", leadDays: 3, escalate: true });
assert.equal(
  nextInactivityReminder(
    { status: "issued", lastInspectionOn: "2026-12-01", issuedOn: "2026-11-01", requestedAt: "2026-10-01" },
    today,
    [],
    { ...PERMIT_THRESHOLDS, inactivityDays: 5 },
  )?.kind,
  "inactivity_2026-12-01",
);

function sweepPermit(partial: Partial<SweepPermit> & Pick<SweepPermit, "id" | "expiresOn" | "status">): SweepPermit {
  return {
    companyId: "co",
    jobId: "job",
    jobCode: "RJ-1",
    jobName: "Alvarez",
    number: partial.number ?? partial.id.toUpperCase(),
    jurisdiction: "Plano, TX",
    assigneeStaffId: "pm",
    issuedOn: "2026-06-01",
    requestedAt: "2026-06-01T00:00:00Z",
    lastInspectionOn: "2026-12-01",
    sentKinds: [],
    ...partial,
  };
}

function company(permits: SweepPermit[], settings = defaultPermitNotificationSettings()): SweepCompany {
  return {
    companyId: "co",
    companyName: "Northline",
    companyEmail: "office@roofing.test",
    settings,
    staff: people,
    permits,
  };
}

const firstPass = planPermitSweep({
  today,
  companies: [company([sweepPermit({ id: "p30", number: "PRM-0030", status: "issued", expiresOn: "2027-01-08" })])],
});
assert.equal(firstPass.length, 1);
assert.equal(firstPass[0]?.kind, "expire_30");
assert.deepEqual(
  firstPass[0]?.deliveries.map((delivery) => `${delivery.staffId}:${delivery.channel}`).sort(),
  ["pm:email", "pm:in_app"],
);
const again = planPermitSweep({
  today,
  companies: [
    company([
      sweepPermit({
        id: "p30",
        number: "PRM-0030",
        status: "issued",
        expiresOn: "2027-01-08",
        sentKinds: ["expire_30"],
      }),
    ]),
  ],
});
assert.equal(again.length, 0);

const escalated = planPermitSweep({
  today,
  companies: [company([sweepPermit({ id: "p7", number: "PRM-0007", status: "issued", expiresOn: "2026-12-16" })])],
});
assert.equal(escalated[0]?.kind, "expire_7");
const escalatedIds = [...new Set(escalated[0]?.deliveries.map((delivery) => delivery.staffId))].sort();
assert.deepEqual(escalatedIds, ["acct", "admin", "pm"]);
assert.ok(escalated[0]?.deliveries.every((delivery) => delivery.channel === "email" || delivery.channel === "in_app"));
assert.equal(JSON.stringify(escalated).includes("phone"), false);
assert.equal(JSON.stringify(escalated).includes("sms"), false);

const expired = planPermitSweep({
  today,
  companies: [company([sweepPermit({ id: "old", number: "PRM-0009", status: "issued", expiresOn: "2026-12-08" })])],
});
assert.equal(expired.length, 1);
assert.equal(expired[0]?.type, "expire");
assert.equal(expired[0]?.kind, "status:expired");
const alreadyExpired = planPermitSweep({
  today,
  companies: [company([sweepPermit({ id: "old", status: "expired", expiresOn: "2026-12-08" })])],
});
assert.equal(alreadyExpired.length, 0);

const quiet = planPermitSweep({
  today,
  companies: [
    company([
      sweepPermit({
        id: "quiet",
        number: "PRM-0150",
        status: "issued",
        expiresOn: "2027-06-01",
        issuedOn: "2026-06-01",
        requestedAt: "2026-06-01T00:00:00Z",
        lastInspectionOn: "2026-07-12",
      }),
    ]),
  ],
});
assert.equal(quiet.length, 1);
assert.equal(quiet[0]?.type, "inactivity");
assert.equal(quiet[0]?.kind, "inactivity_2026-07-12");
const quietAgain = planPermitSweep({
  today,
  companies: [
    company([
      sweepPermit({
        id: "quiet",
        status: "issued",
        expiresOn: "2027-06-01",
        lastInspectionOn: "2026-07-12",
        sentKinds: ["inactivity_2026-07-12"],
      }),
    ]),
  ],
});
assert.equal(quietAgain.length, 0);

assert.equal(calendarDaysBetween("2026-07-12", today), 150);
assert.equal(isExpiringSoon({ expiresOn: "2027-01-08", status: "issued", today }), true);
assert.equal(isExpiringSoon({ expiresOn: "2027-02-01", status: "issued", today }), false);
assert.equal(isExpiringSoon({ expiresOn: "2026-12-01", status: "expired", today }), false);

const created = planStatusDeliveries({
  permitId: "new",
  number: "PRM-0008",
  assigneeStaffId: "pm",
  from: null,
  to: "requested",
  feeAmount: null,
  staff: people,
  settings: defaults,
  actorName: "Casey",
});
assert.ok(created.some((delivery) => delivery.kind === "request" && delivery.staffId === "admin" && delivery.channel === "email"));
assert.ok(created.some((delivery) => delivery.kind === "request" && delivery.staffId === "acct" && delivery.channel === "in_app"));
assert.ok(created.some((delivery) => delivery.staffId === "pm"));
assert.equal(created.some((delivery) => delivery.staffId === "old-admin"), false);
assert.equal(created.some((delivery) => delivery.channel !== "email" && delivery.channel !== "in_app"), false);

const submission = planPermitSubmissionDeliveries({
  permitId: "new",
  number: "PRM-0008",
  jobLabel: "RJ-1",
  actorName: "Casey",
  staff: people,
  recipients: [pm, admin],
});
assert.deepEqual(
  submission.map((delivery) => `${delivery.staffId}:${delivery.channel}`).sort(),
  ["admin:email", "admin:in_app", "pm:email", "pm:in_app"],
);
assert.equal(submission.some((delivery) => delivery.staffId === "acct"), false);
assert.match(submission[0]?.subject ?? "", /RJ-1/);

const issued = planStatusDeliveries({
  permitId: "issued",
  number: "PRM-0008",
  assigneeStaffId: "pm",
  from: "submitted",
  to: "issued",
  feeAmount: 240,
  staff: people,
  settings: defaults,
  actorName: "Casey",
});
assert.ok(issued.some((delivery) => delivery.kind === "fee_due" && delivery.staffId === "acct"));
assert.equal(issued.some((delivery) => delivery.kind === "fee_due" && delivery.staffId === "admin"), false);
assert.equal(issued.some((delivery) => delivery.kind === "fee_due" && delivery.staffId === "pm"), false);

const noFee = planStatusDeliveries({
  permitId: "issued",
  number: "PRM-0008",
  assigneeStaffId: "pm",
  from: "submitted",
  to: "issued",
  feeAmount: 0,
  staff: people,
  settings: defaults,
  actorName: "Casey",
});
assert.equal(noFee.some((delivery) => delivery.kind === "fee_due"), false);

assert.equal(PERMIT_TYPE_LABELS.new_construction, "Decking / structural");
assert.equal(PERMIT_TYPE_LABELS.reroof, "Reroof");

assert.equal(
  permitJurisdictionSuggestion({ city: "Trinidad", state: "TX", location: "410 Shady Oaks Ln, Trinidad, TX" }),
  "City of Trinidad, TX",
);
assert.equal(permitJurisdictionSuggestion({ city: "", state: "", location: "100 Main St, Frisco, TX 75034" }), "Frisco, TX");

assert.equal(permitThisWeekDay("2026-12-09"), "2026-12-11");
assert.equal(permitThisWeekDay("2026-12-11"), "2026-12-11");
assert.equal(permitThisWeekDay("2026-12-12"), "2026-12-18");
assert.equal(permitThisWeekDay("2026-12-13"), "2026-12-18");
assert.equal(defaultPermitNeededBy("2026-12-14T08:00:00"), "2026-12-14");
assert.equal(defaultPermitNeededBy(""), "");
assert.equal(formatPermitNeededBy("2026-12-14"), "Mon, Dec 14");
assert.equal(activePermitNeededByPreset("2026-12-14", "2026-12-09", "2026-12-14"), "before_build");
assert.equal(activePermitNeededByPreset("2026-12-11", "2026-12-09", "2026-12-14"), "this_week");
assert.equal(activePermitNeededByPreset("2026-12-09", "2026-12-09", "2026-12-14"), "asap");
assert.equal(activePermitNeededByPreset("2026-12-09", "2026-12-09", "2026-12-09"), "before_build");
assert.equal(activePermitNeededByPreset("2026-12-20", "2026-12-09", "2026-12-14"), null);

assert.equal(
  permitRequestSummary("Hailey Overby", 2),
  "Goes to the permits queue as Requested, assigned to Hailey Overby. 2 files attached.",
);
assert.equal(permitRequestSummary("Hailey Overby", 1), "Goes to the permits queue as Requested, assigned to Hailey Overby. 1 file attached.");
assert.equal(permitRequestSummary("", 0), "Goes to the permits queue as Requested, unassigned. No files attached.");
assert.equal(permitCityRequirements(""), null);
assert.equal(permitCityRequirements("City of Trinidad, TX")?.heading, "City of Trinidad requirements");
assert.equal(permitCityRequirements("City of Trinidad, TX")?.notice, null);
assert.match(permitCityRequirements("City of Dallas, TX")?.notice ?? "", /Dump receipt required/);
assert.equal(permitCityRequirements("Dallas")?.heading, "Dallas requirements");
const details = normalizePermitRequestDetails({
  roofInstallOn: "2026-09-04",
  totalSqFt: "32 sq",
  valueOfWork: "$18500.00",
  shingles: "Owens Corning Duration, Onyx Black",
  layers: "add_layer",
  hasGas: true,
  hasTankless: false,
  buildingCount: "2",
  storyCount: "0",
  homestead: false,
});
assert.equal(details.roofInstallOn, "2026-09-04");
assert.equal(details.totalSqFt, "32");
assert.equal(details.valueOfWork, "18500.00");
assert.equal(details.layers, "add_layer");
assert.equal(details.hasGas, true);
assert.equal(details.buildingCount, "2");
assert.equal(details.storyCount, "1");
assert.equal(details.homestead, false);
assert.equal(normalizePermitRequestDetails(null).layers, "tear_off");
assert.deepEqual(
  filterPermitAssignees(
    [
      { name: "Hailey Overby" },
      { name: "Lacey Overby" },
      { name: "Aaron Sadler" },
    ],
    "overby",
  ).map((person) => person.name),
  ["Hailey Overby", "Lacey Overby"],
);
assert.equal(filterPermitAssignees([{ name: "Hailey Overby" }], "  ").length, 1);
assert.equal(emptyPermitRequestDetails().homestead, true);
assert.equal(permitAssigneeCaption({ office: true, title: "Controller", openCount: 2, roleLabel: "Accounting" }), "Office · 2 open");
assert.equal(permitAssigneeCaption({ office: false, title: "Production", openCount: 4, roleLabel: "Project manager" }), "Production");
assert.equal(openPermitCount([{ assigneeStaffId: "hailey", status: "requested" }, { assigneeStaffId: "hailey", status: "closed" }, { assigneeStaffId: "kyle", status: "issued" }], "hailey"), 1);

const packet = permitPacketFiles({
  signedContractFileIds: ["contract"],
  measurementFileIds: ["measure"],
  files: [
    { id: "photo", name: "front.jpg", mimeType: "image/jpeg", path: "jobs/front.jpg", url: "" },
    { id: "wind", name: "Windstorm product approval.pdf", mimeType: "application/pdf", path: "jobs/wind.pdf", url: "https://files/wind" },
    { id: "measure", name: "EagleView.pdf", mimeType: "application/pdf", path: "jobs/ev.pdf", url: "https://files/ev" },
    { id: "contract", name: "Dana Whitfield signed.pdf", mimeType: "application/pdf", path: "jobs/contract.pdf", url: "https://files/contract" },
    { id: "skip", name: "notes.txt", mimeType: "text/plain", path: "../secret", url: "" },
  ],
});
assert.deepEqual(
  packet.map((file) => ({ id: file.id, label: file.label, checked: file.checked })),
  [
    { id: "contract", label: "Signed contract", checked: true },
    { id: "measure", label: "Roof measurement report", checked: true },
    { id: "wind", label: "Windstorm / product approval sheet", checked: false },
  ],
);

for (const relative of ["permits-server.ts", "permits-send.ts", "../app/api/permits/route.ts", "../app/api/cron/permits/route.ts"]) {
  const text = readFileSync(new URL(`./${relative}`, import.meta.url), "utf8");
  assert.doesNotMatch(text, /send_sms|notifyStaffByText|twilio|photon|sendText|imessage/i, relative);
  assert.doesNotMatch(text, /adjuster/i, relative);
}

const cronRoute = readFileSync(new URL("../app/api/cron/permits/route.ts", import.meta.url), "utf8");
assert.match(cronRoute, /CRON_SECRET/);
assert.match(cronRoute, /staffAuthorized/);
assert.match(cronRoute, /status: 401/);
assert.match(cronRoute, /SUPABASE_SERVICE_ROLE_KEY/);
assert.match(cronRoute, /permit_sweep_context/);
assert.match(cronRoute, /permit_commit_sweep/);
assert.doesNotMatch(cronRoute, /createAnonClient/);
assert.doesNotMatch(cronRoute, /getSupabaseKey\(/);
assert.match(cronRoute, /SUPABASE_SERVICE_ROLE_KEY is not set/);

const lockdownPath = new URL("../../supabase/migrations/20261209230000_permit_sweep_lockdown.sql", import.meta.url);
const lockdown = readFileSync(lockdownPath, "utf8");
const bootstrap = readFileSync(new URL("../../supabase/bootstrap.sql", import.meta.url), "utf8");
const lockedFromApi = [
  "public.permit_sweep_context()",
  "public.permit_commit_sweep(jsonb)",
  "public.permit_closeout_block_message(uuid)",
  "public.permits_block_job_closeout()",
  "public.permits_validate()",
  "public.permits_audit()",
  "public.permit_inspections_guard()",
  "public.permit_settings_guard()",
  "public.permit_deliveries_guard()",
];
for (const signature of lockedFromApi) {
  const revoke = `revoke execute on function ${signature} from anon, authenticated, public;`;
  assert.ok(lockdown.includes(revoke), revoke);
  assert.ok(bootstrap.includes(revoke), `bootstrap missing ${revoke}`);
}
assert.match(lockdown, /grant execute on function public\.permit_sweep_context\(\) to service_role;/);
assert.match(lockdown, /grant execute on function public\.permit_commit_sweep\(jsonb\) to service_role;/);
assert.doesNotMatch(lockdown, /to anon/);
assert.doesNotMatch(lockdown, /grant execute on function public\.permit_sweep_context\(\) to authenticated/);
assert.doesNotMatch(lockdown, /grant execute on function public\.permit_commit_sweep\(jsonb\) to authenticated/);
assert.match(
  lockdown,
  /revoke execute on function public\.leave_staff_notice\(uuid, uuid, text, text, text\) from anon, public;/,
);
assert.match(
  lockdown,
  /grant execute on function public\.leave_staff_notice\(uuid, uuid, text, text, text\) to authenticated;/,
);
assert.equal(bootstrap.includes(lockdown.trim()), true);
const envExample = readFileSync(new URL("../../.env.example", import.meta.url), "utf8");
assert.match(envExample, /SUPABASE_SERVICE_ROLE_KEY/);
assert.match(envExample, /permit sweep/i);
assert.match(envExample, /Railway/);

console.log("permits.test.ts ok");
