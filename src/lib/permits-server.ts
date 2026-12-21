import type { SupabaseClient } from "@supabase/supabase-js";
import type { Json } from "@/lib/supabase/database.types";
import type { Database } from "@/lib/supabase/database.types";
import { appOrigin } from "@/lib/app-origin";
import { deliverPermitEmails } from "@/lib/permits-send";
import {
  isNotificationGroupKey,
  permitGroupAssignees,
  permitSubmissionRecipients,
  type NotificationGroupKey,
} from "@/lib/notification-groups";
import {
  defaultPermitNotificationSettings,
  filterInternalDeliveries,
  internalMailboxFor,
  isInternalPermitMailbox,
  isPermitPdfPath,
  mapPermit,
  mapPermitEvent,
  mapPermitInspection,
  nextPermitNumber,
  normalizePermitNotificationSettings,
  normalizePermitRequestDetails,
  parseInspectionResult,
  parsePermitStatus,
  parsePermitType,
  permitStatusChangeError,
  planPermitSubmissionDeliveries,
  planStatusDeliveries,
  statusForInspectionResult,
  utcDay,
  type PermitAttachment,
  type PermitDelivery,
  type PermitNotificationSettings,
  type PermitStaff,
  type PermitStatus,
} from "@/lib/permits";

type Client = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string) {
  return UUID.test(value);
}

type Actor = {
  companyId: string;
  staffId: string | null;
  name: string;
  role: string;
};

function attachment(value: unknown): PermitAttachment | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const path = typeof row.path === "string" ? row.path.trim() : "";
  if (!name || !path || path.includes("..")) return null;
  return { name: name.slice(0, 180), path: path.slice(0, 500), url: typeof row.url === "string" ? row.url.slice(0, 800) : "" };
}

function dayOrNull(value: unknown) {
  if (typeof value !== "string") return null;
  const day = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

async function loadActor(supabase: Client): Promise<{ actor: Actor | null; error: string | null }> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { actor: null, error: "Sign in to continue." };
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, company_id, full_name, role, staff_id")
    .eq("id", user.id)
    .maybeSingle();
  if (error || !profile?.company_id) return { actor: null, error: "Your account is missing a company." };
  return {
    actor: {
      companyId: profile.company_id,
      staffId: profile.staff_id,
      name: profile.full_name?.trim() || "Teammate",
      role: profile.role,
    },
    error: null,
  };
}

async function loadNotificationGroups(supabase: Client, companyId: string) {
  const result = await supabase
    .from("notification_group_members")
    .select("staff_id, group_key")
    .eq("company_id", companyId);
  const groups = new Map<string, NotificationGroupKey[]>();
  if (result.error) return groups;
  for (const row of result.data ?? []) {
    if (!isNotificationGroupKey(row.group_key)) continue;
    const current = groups.get(row.staff_id) ?? [];
    current.push(row.group_key);
    groups.set(row.staff_id, current);
  }
  return groups;
}

function assigneeInPermitGroup(staff: PermitStaff[], groups: Map<string, NotificationGroupKey[]>, staffId: string) {
  return permitGroupAssignees(
    staff.map((member) => ({
      ...member,
      notificationGroups: groups.get(member.id) ?? [],
    })),
  ).some((member) => member.id === staffId);
}

async function loadStaff(supabase: Client, companyId: string): Promise<PermitStaff[]> {
  const [{ data: members }, { data: profiles }] = await Promise.all([
    supabase.from("team_members").select("id, name, role, title, email, locked").eq("company_id", companyId),
    supabase.from("profiles").select("id, staff_id").eq("company_id", companyId),
  ]);
  const profileByStaff = new Map<string, string>();
  for (const profile of profiles ?? []) {
    if (profile.staff_id) profileByStaff.set(profile.staff_id, profile.id);
  }
  return (members ?? []).map((member) => ({
    id: member.id,
    name: member.name,
    role: member.role,
    title: member.title,
    email: member.email,
    profileId: profileByStaff.get(member.id) ?? null,
    locked: member.locked,
  }));
}

async function loadSettings(supabase: Client, companyId: string): Promise<PermitNotificationSettings> {
  const { data } = await supabase
    .from("permit_notification_settings")
    .select("request_roles, request_staff_ids, fee_roles, fee_staff_ids")
    .eq("company_id", companyId)
    .maybeSingle();
  if (!data) return defaultPermitNotificationSettings();
  return normalizePermitNotificationSettings({
    requestRoles: data.request_roles,
    requestStaffIds: data.request_staff_ids,
    feeRoles: data.fee_roles,
    feeStaffIds: data.fee_staff_ids,
  });
}

async function loadCompanyEmail(supabase: Client, companyId: string) {
  const { data } = await supabase.from("companies").select("name, email").eq("id", companyId).maybeSingle();
  return { name: data?.name?.trim() || "TheRoofingCRM", email: data?.email?.trim() || "" };
}

async function notify(input: {
  supabase: Client;
  companyId: string;
  staff: PermitStaff[];
  deliveries: PermitDelivery[];
  fromName: string;
  companyEmail: string;
}) {
  const fresh = filterInternalDeliveries(input.deliveries, input.staff);
  if (!fresh.length) return { emailed: 0 };
  const keys = fresh.map((delivery) => delivery.dedupeKey);
  const existing = await input.supabase.from("permit_deliveries").select("dedupe_key").in("dedupe_key", keys);
  const seen = new Set((existing.data ?? []).map((row) => row.dedupe_key));
  const pending = fresh.filter((delivery) => !seen.has(delivery.dedupeKey));
  if (!pending.length) return { emailed: 0 };

  const inserted = pending
    .map((delivery) => ({
      company_id: input.companyId,
      permit_id: delivery.dedupeKey.split(":")[0] ?? "",
      staff_id: delivery.staffId,
      channel: delivery.channel,
      kind: delivery.kind,
      dedupe_key: delivery.dedupeKey,
      subject: delivery.subject,
      body: delivery.body,
      href: delivery.href,
      sent_at: new Date().toISOString(),
    }))
    .filter((row) => isUuid(row.permit_id));
  if (inserted.length) {
    await input.supabase.from("permit_deliveries").upsert(inserted, { onConflict: "dedupe_key", ignoreDuplicates: true });
  }

  for (const delivery of pending.filter((item) => item.channel === "in_app")) {
    const member = input.staff.find((item) => item.id === delivery.staffId);
    if (!member?.profileId) continue;
    await input.supabase.rpc("leave_staff_notice", {
      p_company: input.companyId,
      p_profile: member.profileId,
      p_kind: "permit",
      p_body: delivery.body,
      p_href: delivery.href,
    });
  }

  const allowed = new Set(
    input.staff.map((member) => internalMailboxFor(input.staff, member.id)).filter((email): email is string => Boolean(email)),
  );
  const origin = await appOrigin();
  const replyTo = isInternalPermitMailbox(input.companyEmail) ? input.companyEmail : "";
  const messages = pending
    .filter((delivery) => delivery.channel === "email")
    .map((delivery) => {
      const to = internalMailboxFor(input.staff, delivery.staffId);
      if (!to) return null;
      return { to, subject: delivery.subject, body: delivery.body, href: delivery.href, replyTo };
    })
    .filter((message): message is NonNullable<typeof message> => Boolean(message));
  const result = await deliverPermitEmails({
    messages,
    allowed,
    origin: origin || "https://crmtrock.com",
    fromName: input.fromName,
  });
  return { emailed: result.sent };
}

async function inspectionsFor(supabase: Client, permitId: string) {
  const { data } = await supabase
    .from("permit_inspections")
    .select("inspected_on, inspection_type, result, created_at")
    .eq("permit_id", permitId);
  return (data ?? []).map((row) => ({
    inspectedOn: row.inspected_on,
    type: row.inspection_type,
    result: row.result,
    createdAt: row.created_at,
  }));
}

export async function handlePermitRequest(supabase: Client, body: Record<string, unknown>) {
  const loaded = await loadActor(supabase);
  if (!loaded.actor) return { status: 401, body: { error: loaded.error } };
  const actor = loaded.actor;
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "settings") {
    if (actor.role !== "company_admin") {
      return { status: 403, body: { error: "A company admin updates permit notifications." } };
    }
    const settings = normalizePermitNotificationSettings(body);
    const saved = await supabase.from("permit_notification_settings").upsert({
      company_id: actor.companyId,
      request_roles: settings.requestRoles,
      request_staff_ids: settings.requestStaffIds.filter(isUuid),
      fee_roles: settings.feeRoles,
      fee_staff_ids: settings.feeStaffIds.filter(isUuid),
    });
    if (saved.error) return { status: 400, body: { error: saved.error.message } };
    return { status: 200, body: { ok: true, settings } };
  }

  if (action === "create") {
    const jobId = typeof body.jobId === "string" ? body.jobId : "";
    const assigneeStaffId = typeof body.assigneeStaffId === "string" ? body.assigneeStaffId : "";
    if (!isUuid(jobId) || !isUuid(assigneeStaffId)) {
      return { status: 400, body: { error: "Choose a job and an assignee." } };
    }
    const job = await supabase
      .from("jobs")
      .select("id, code, name, assigned, project_manager")
      .eq("id", jobId)
      .eq("company_id", actor.companyId)
      .maybeSingle();
    if (job.error || !job.data) return { status: 400, body: { error: "That job is not in this company." } };
    const [staff, groups] = await Promise.all([
      loadStaff(supabase, actor.companyId),
      loadNotificationGroups(supabase, actor.companyId),
    ]);
    if (!assigneeInPermitGroup(staff, groups, assigneeStaffId)) {
      return { status: 400, body: { error: "Assign this permit to someone in the Permits group." } };
    }
    const existing = await supabase.from("permits").select("number").eq("company_id", actor.companyId);
    const number = nextPermitNumber((existing.data ?? []).map((row) => row.number));
    const attachments = Array.isArray(body.attachments) ? body.attachments.map(attachment).filter((item): item is PermitAttachment => Boolean(item)) : [];
    const inserted = await supabase
      .from("permits")
      .insert({
        company_id: actor.companyId,
        job_id: jobId,
        number,
        permit_type: parsePermitType(typeof body.type === "string" ? body.type : ""),
        status: "requested",
        jurisdiction: typeof body.jurisdiction === "string" ? body.jurisdiction.trim().slice(0, 160) : "",
        needed_by: dayOrNull(body.neededBy),
        notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 4000) : "",
        request_details: normalizePermitRequestDetails(body.details) as unknown as Json,
        assignee_staff_id: assigneeStaffId,
        requested_by: actor.staffId && isUuid(actor.staffId) ? actor.staffId : null,
        requested_by_name: actor.name,
        attachments: attachments as unknown as Json,
      })
      .select("*")
      .single();
    if (inserted.error || !inserted.data) return { status: 400, body: { error: inserted.error?.message ?? "Could not request the permit." } };
    const permit = mapPermit(inserted.data as unknown as Record<string, unknown>);
    const company = await loadCompanyEmail(supabase, actor.companyId);
    const roster = staff.map((member) => ({
      ...member,
      notificationGroups: groups.get(member.id) ?? [],
    }));
    const recipients = permitSubmissionRecipients(
      {
        assigned: Array.isArray(job.data.assigned) ? job.data.assigned : [],
        projectManager: job.data.project_manager,
      },
      roster,
    );
    const recipientIds = new Set(recipients.map((member) => member.id));
    const jobLabel = [job.data.code, job.data.name].filter((part) => part?.trim()).join(" · ");
    const deliveries = permit
      ? planPermitSubmissionDeliveries({
          permitId: permit.id,
          number: permit.number,
          jobLabel,
          actorName: actor.name,
          staff,
          recipients: staff.filter((member) => recipientIds.has(member.id)),
        })
      : [];
    const notice = await notify({
      supabase,
      companyId: actor.companyId,
      staff,
      deliveries,
      fromName: company.name,
      companyEmail: company.email,
    });
    return { status: 200, body: { ok: true, permit, emailed: notice.emailed } };
  }

  if (action === "status" || action === "inspection") {
    const permitId = typeof body.permitId === "string" ? body.permitId : "";
    if (!isUuid(permitId)) return { status: 400, body: { error: "Missing permit." } };
    const current = await supabase.from("permits").select("*").eq("id", permitId).eq("company_id", actor.companyId).maybeSingle();
    if (current.error || !current.data) return { status: 400, body: { error: "That permit is not in this company." } };
    const permit = mapPermit(current.data as unknown as Record<string, unknown>);
    if (!permit) return { status: 400, body: { error: "That permit could not be read." } };

    let inspections = await inspectionsFor(supabase, permit.id);
    let pendingInspection: {
      inspectedOn: string;
      type: string;
      result: "scheduled" | "passed" | "failed";
      notes: string;
    } | null = null;
    if (action === "inspection") {
      const result = parseInspectionResult(typeof body.result === "string" ? body.result : "");
      const inspectedOn = dayOrNull(body.inspectedOn);
      const type = typeof body.inspectionType === "string" ? body.inspectionType.trim().slice(0, 80) : "";
      if (!result || !inspectedOn || !type) {
        return { status: 400, body: { error: "An inspection needs a date, a type, and a result." } };
      }
      pendingInspection = {
        inspectedOn,
        type,
        result,
        notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : "",
      };
      inspections = [
        ...inspections,
        { inspectedOn, type, result, createdAt: new Date().toISOString() },
      ];
      body = { ...body, status: statusForInspectionResult(result) };
    }

    const nextStatus = parsePermitStatus(typeof body.status === "string" ? body.status : "");
    if (!nextStatus) return { status: 400, body: { error: "Choose a permit status." } };
    const pdf = attachment(body.permitPdf);
    const finalDocument = attachment(body.finalDocument);
    const permitNumber = typeof body.permitNumber === "string" ? body.permitNumber.trim() : permit.permitNumber;
    const issuedOn = body.issuedOn === undefined ? permit.issuedOn : dayOrNull(body.issuedOn);
    const expiresOn = body.expiresOn === undefined ? permit.expiresOn : dayOrNull(body.expiresOn);
    const feeAmount =
      body.feeAmount === undefined || body.feeAmount === null || body.feeAmount === ""
        ? permit.feeAmount
        : typeof body.feeAmount === "number"
          ? body.feeAmount
          : Number(body.feeAmount);
    const permitPdfPath = pdf?.path || permit.permitPdfPath;
    const finalDocumentPath = finalDocument?.path || permit.finalDocumentPath;
    if (pdf && !isPermitPdfPath(pdf.path)) {
      return { status: 400, body: { error: "The issued permit file has to be a PDF." } };
    }
    const statusError = permitStatusChangeError({
      from: permit.status,
      to: nextStatus,
      permitNumber,
      issuedOn,
      expiresOn,
      feeAmount: Number.isFinite(feeAmount) ? feeAmount : null,
      permitPdfPath,
      finalDocumentPath,
      inspections,
      today: utcDay(),
    });
    if (statusError) return { status: 400, body: { error: statusError } };
    const nextAssigneeId =
      typeof body.assigneeStaffId === "string" && isUuid(body.assigneeStaffId) && body.assigneeStaffId !== permit.assigneeStaffId
        ? body.assigneeStaffId
        : null;
    if (nextAssigneeId) {
      const [assigneeStaff, assigneeGroups] = await Promise.all([
        loadStaff(supabase, actor.companyId),
        loadNotificationGroups(supabase, actor.companyId),
      ]);
      if (!assigneeInPermitGroup(assigneeStaff, assigneeGroups, nextAssigneeId)) {
        return { status: 400, body: { error: "Assign this permit to someone in the Permits group." } };
      }
    }

    if (pendingInspection) {
      const saved = await supabase.from("permit_inspections").insert({
        company_id: actor.companyId,
        permit_id: permit.id,
        inspected_on: pendingInspection.inspectedOn,
        inspection_type: pendingInspection.type,
        result: pendingInspection.result,
        notes: pendingInspection.notes,
        created_by: actor.staffId && isUuid(actor.staffId) ? actor.staffId : null,
        created_by_name: actor.name,
      });
      if (saved.error) return { status: 400, body: { error: saved.error.message } };
    }

    const patch: Database["public"]["Tables"]["permits"]["Update"] = {
      status: nextStatus,
      permit_number: permitNumber,
      issued_on: issuedOn,
      expires_on: expiresOn,
      fee_amount: Number.isFinite(feeAmount) ? feeAmount : null,
      permit_pdf_name: pdf?.name || permit.permitPdfName,
      permit_pdf_path: permitPdfPath,
      permit_pdf_url: pdf?.url || permit.permitPdfUrl,
      final_document_name: finalDocument?.name || permit.finalDocumentName,
      final_document_path: finalDocumentPath,
      final_document_url: finalDocument?.url || permit.finalDocumentUrl,
      deny_reason: typeof body.denyReason === "string" ? body.denyReason.trim().slice(0, 1000) : permit.denyReason,
    };
    if (nextAssigneeId) patch.assignee_staff_id = nextAssigneeId;
    if (typeof body.notes === "string" && action === "status") patch.notes = body.notes.trim().slice(0, 4000);
    const updated = await supabase.from("permits").update(patch).eq("id", permit.id).select("*").single();
    if (updated.error || !updated.data) return { status: 400, body: { error: updated.error?.message ?? "Could not update the permit." } };
    const savedPermit = mapPermit(updated.data as unknown as Record<string, unknown>);
    let emailed = 0;
    if (permit.status !== nextStatus && savedPermit) {
      const staff = await loadStaff(supabase, actor.companyId);
      const settings = await loadSettings(supabase, actor.companyId);
      const company = await loadCompanyEmail(supabase, actor.companyId);
      const notice = await notify({
        supabase,
        companyId: actor.companyId,
        staff,
        deliveries: planStatusDeliveries({
          permitId: savedPermit.id,
          number: savedPermit.number,
          assigneeStaffId: savedPermit.assigneeStaffId,
          from: permit.status as PermitStatus,
          to: nextStatus,
          feeAmount: savedPermit.feeAmount,
          staff,
          settings,
          actorName: actor.name,
        }),
        fromName: company.name,
        companyEmail: company.email,
      });
      emailed = notice.emailed;
    }
    return { status: 200, body: { ok: true, permit: savedPermit, emailed } };
  }

  return { status: 400, body: { error: "Unknown permit action." } };
}

export async function loadPermitDetail(supabase: Client, permitId: string) {
  const loaded = await loadActor(supabase);
  if (!loaded.actor) return { status: 401, body: { error: loaded.error } };
  if (!isUuid(permitId)) return { status: 400, body: { error: "Missing permit." } };
  const [permitRes, inspectionRes, eventRes] = await Promise.all([
    supabase.from("permits").select("*").eq("id", permitId).eq("company_id", loaded.actor.companyId).maybeSingle(),
    supabase.from("permit_inspections").select("*").eq("permit_id", permitId).order("inspected_on", { ascending: false }),
    supabase.from("permit_events").select("*").eq("permit_id", permitId).order("created_at", { ascending: false }),
  ]);
  if (permitRes.error || !permitRes.data) return { status: 404, body: { error: "That permit is not in this company." } };
  return {
    status: 200,
    body: {
      permit: mapPermit(permitRes.data as unknown as Record<string, unknown>),
      inspections: (inspectionRes.data ?? []).map((row) => mapPermitInspection(row as unknown as Record<string, unknown>)).filter(Boolean),
      events: (eventRes.data ?? []).map((row) => mapPermitEvent(row as unknown as Record<string, unknown>)).filter(Boolean),
    },
  };
}
