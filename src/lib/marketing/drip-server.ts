import { appOrigin } from "@/lib/app-origin";
import { loadProfileCompany } from "@/lib/eagleview-server";
import { applyMarketingMerge, buildMarketingMerge } from "@/lib/marketing/merge";
import { MARKETING_DRIP_SEEDS } from "@/lib/marketing/templates";
import { emailCampaignHtml, emailCampaignText } from "@/lib/marketing/email-campaigns";
import { formatResendFrom, sendResendEmail } from "@/lib/resend-mail";
import { looksLikeEmail } from "@/lib/share-text";
import { looksLikePhone } from "@/lib/phone";
import { sendOfficeText } from "@/lib/photon-server";
import { marketingDb } from "@/lib/marketing/db";
import { createAnonClient } from "@/lib/supabase/anon";
import { mapCompany, mapContact, mapJob, mapStaff } from "@/lib/supabase/mappers";
import { createClient } from "@/lib/supabase/server";

export type DripSequenceRecord = {
  id: string;
  name: string;
  audience: string;
  active: boolean;
  steps: Array<{
    id: string;
    stepOrder: number;
    delayDays: number;
    channel: "email" | "sms";
    subject: string;
    body: string;
  }>;
  enrollmentCount: number;
  createdAt: string;
};

async function marketingAuth() {
  const raw = await createClient();
  const supabase = marketingDb(raw);
  const { profile, error } = await loadProfileCompany(raw);
  if (!profile?.company_id) {
    return { supabase, error: error || "Sign in to continue.", status: 401 as const };
  }
  return { supabase, profile, error: null, status: 200 as const };
}

function seedSteps(seedId: string) {
  const seed = MARKETING_DRIP_SEEDS.find((item) => item.id === seedId);
  if (!seed) return [];
  return [
    {
      stepOrder: 0,
      delayDays: 0,
      channel: seed.channel as "email" | "sms",
      subject: seed.subject,
      body: seed.body,
    },
  ];
}

/** Ensure the seeded drip sequences exist for this company. */
export async function ensureDefaultDripSequences(companyId: string) {
  const auth = await marketingAuth();
  if (!auth.profile || auth.profile.company_id !== companyId) {
    return { error: auth.error || "Wrong company.", status: auth.status };
  }
  for (const seed of MARKETING_DRIP_SEEDS) {
    const { data: existing } = await auth.supabase
      .from("marketing_drip_sequences")
      .select("id")
      .eq("id", seed.id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (existing) continue;
    const { error } = await auth.supabase.from("marketing_drip_sequences").insert({
      id: seed.id,
      company_id: companyId,
      name: seed.name,
      audience: seed.audience,
      active: true,
    });
    if (error && !/duplicate|unique/i.test(error.message)) {
      return { error: error.message, status: 400 as const };
    }
    const steps = seedSteps(seed.id);
    if (steps.length) {
      await auth.supabase.from("marketing_drip_steps").upsert(
        steps.map((step) => ({
          company_id: companyId,
          sequence_id: seed.id,
          step_order: step.stepOrder,
          delay_days: step.delayDays,
          channel: step.channel,
          subject: step.subject,
          body: step.body,
        })),
        { onConflict: "sequence_id,step_order" },
      );
    }
  }
  return { status: 200 as const, ok: true };
}

export async function listDripSequences() {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  await ensureDefaultDripSequences(auth.profile.company_id);

  const [{ data: sequences, error }, { data: steps }, { data: enrollments }] = await Promise.all([
    auth.supabase
      .from("marketing_drip_sequences")
      .select("*")
      .eq("company_id", auth.profile.company_id)
      .order("created_at", { ascending: true }),
    auth.supabase
      .from("marketing_drip_steps")
      .select("*")
      .eq("company_id", auth.profile.company_id)
      .order("step_order", { ascending: true }),
    auth.supabase
      .from("marketing_drip_enrollments")
      .select("sequence_id")
      .eq("company_id", auth.profile.company_id)
      .eq("status", "active"),
  ]);
  if (error) {
    return {
      status: 200 as const,
      sequences: [] as DripSequenceRecord[],
      schemaReady: !/relation|does not exist|schema cache/i.test(error.message),
      schemaError: error.message,
    };
  }

  const counts = new Map<string, number>();
  for (const row of enrollments ?? []) {
    const id = String((row as { sequence_id?: string }).sequence_id || "");
    counts.set(id, (counts.get(id) || 0) + 1);
  }

  const bySequence = new Map<string, DripSequenceRecord["steps"]>();
  for (const row of steps ?? []) {
    const sequenceId = String((row as { sequence_id?: string }).sequence_id || "");
    const list = bySequence.get(sequenceId) ?? [];
    list.push({
      id: String((row as { id?: string }).id || ""),
      stepOrder: Number((row as { step_order?: number }).step_order || 0),
      delayDays: Number((row as { delay_days?: number }).delay_days || 0),
      channel: (row as { channel?: string }).channel === "sms" ? "sms" : "email",
      subject: String((row as { subject?: string }).subject || ""),
      body: String((row as { body?: string }).body || ""),
    });
    bySequence.set(sequenceId, list);
  }

  return {
    status: 200 as const,
    schemaReady: true,
    sequences: ((sequences ?? []) as Record<string, unknown>[]).map((row) => {
      const id = String(row.id || "");
      return {
        id,
        name: String(row.name || ""),
        audience: String(row.audience || ""),
        active: Boolean(row.active),
        steps: bySequence.get(id) ?? [],
        enrollmentCount: counts.get(id) || 0,
        createdAt: String(row.created_at || ""),
      } satisfies DripSequenceRecord;
    }),
  };
}

export async function setDripSequenceActive(sequenceId: string, active: boolean) {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const { error } = await auth.supabase
    .from("marketing_drip_sequences")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", sequenceId)
    .eq("company_id", auth.profile.company_id);
  if (error) return { error: error.message, status: 400 as const };
  return { status: 200 as const, ok: true };
}

export async function enrollContactsInDrip(input: {
  sequenceId: string;
  contactIds: string[];
  jobId?: string | null;
}) {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const contactIds = [...new Set(input.contactIds.filter(Boolean))];
  if (!contactIds.length) return { error: "Pick at least one contact.", status: 400 as const };

  const { data: sequence } = await auth.supabase
    .from("marketing_drip_sequences")
    .select("id, active")
    .eq("id", input.sequenceId)
    .eq("company_id", auth.profile.company_id)
    .maybeSingle();
  if (!sequence) return { error: "That drip sequence is not on this company.", status: 404 as const };

  const rows = contactIds.map((contactId) => ({
    company_id: auth.profile!.company_id,
    sequence_id: input.sequenceId,
    contact_id: contactId,
    job_id: input.jobId || null,
    status: "active",
    current_step: 0,
    next_run_at: new Date().toISOString(),
  }));
  const { error } = await auth.supabase.from("marketing_drip_enrollments").upsert(rows, {
    onConflict: "company_id,sequence_id,contact_id",
  });
  if (error) {
    return {
      error: /relation|does not exist|schema cache/i.test(error.message)
        ? "Apply the marketing drips migration before enrolling contacts."
        : error.message,
      status: 400 as const,
    };
  }
  return { status: 200 as const, ok: true, enrolled: contactIds.length };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function processDueDripEnrollments(limit = 40) {
  const supabase = marketingDb(createAnonClient());
  const { data, error } = await supabase.rpc("claim_due_marketing_drip_enrollments", {
    p_limit: limit,
  });
  if (error) return { ok: false, error: error.message, processed: 0 };

  const rows = Array.isArray(data) ? data : [];
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    const enrollmentId = String((row as { id?: string }).id || "");
    const { data: contextRaw, error: contextError } = await supabase.rpc("marketing_drip_send_context", {
      p_enrollment_id: enrollmentId,
    });
    if (contextError || !contextRaw) {
      failed += 1;
      continue;
    }
    const context = asRecord(contextRaw) ?? {};
    const step = asRecord(context.step);
    if (!step) {
      await supabase.rpc("finalize_marketing_drip_send", {
        p_enrollment_id: enrollmentId,
        p_step_id: null,
        p_channel: "email",
        p_send_status: "skipped",
        p_error: "No more steps",
        p_provider_id: "",
        p_enrollment_status: "completed",
        p_next_step: Number(context.currentStep || 0),
        p_next_run_at: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }

    const channel = step.channel === "sms" ? "sms" : "email";
    const stepId = String(step.id || "");
    const bodyTemplate = String(step.body || "");
    const subjectTemplate = String(step.subject || "");
    const contactEmail = String(context.contactEmail || "");
    const contactPhone = String(context.contactPhone || "");
    const contactName = String(context.contactName || "");
    const companyName = String(context.companyName || "");
    const companyPhone = String(context.companyPhone || "");
    const unsubscribed = Boolean(context.unsubscribed);
    const currentStep = Number(context.currentStep || 0);
    const stepCount = Number(context.stepCount || 0);
    const companyId = String(context.companyId || "");

    const mergeCtx = {
      companyName,
      companyPhone,
      companyEmail: "",
      companyWebsite: "",
      companyLicense: "",
      companyLogoUrl: "",
      staffName: companyName,
      staffTitle: "",
      staffPhone: companyPhone,
      staffEmail: "",
      staffCardUrl: "",
      jobName: "",
      jobCode: "",
      jobAddress: "",
      jobCity: "",
      jobScope: "roofing project",
      contactName,
      contactPhone,
      partnerName: contactName,
      partnerTitle: "",
      reviewUrl: "",
      portalHint: "Share your client portal link to send a referral.",
    };
    const body = applyMarketingMerge(bodyTemplate, mergeCtx);
    const subject = applyMarketingMerge(subjectTemplate, mergeCtx) || companyName;

    if (channel === "email" && unsubscribed) {
      await supabase.rpc("finalize_marketing_drip_send", {
        p_enrollment_id: enrollmentId,
        p_step_id: stepId,
        p_channel: channel,
        p_send_status: "skipped",
        p_error: "Unsubscribed",
        p_provider_id: "",
        p_enrollment_status: "unsubscribed",
        p_next_step: currentStep,
        p_next_run_at: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }

    let sendStatus = "failed";
    let sendError = "";
    let providerId = "";

    try {
      if (channel === "email") {
        if (!looksLikeEmail(contactEmail)) {
          throw new Error("Contact has no email.");
        }
        const { data: token } = await supabase.rpc("ensure_email_unsubscribe_token", {
          p_company_id: companyId,
          p_email: contactEmail,
        });
        const unsubscribeUrl = token
          ? `${await appOrigin()}/unsubscribe/${String(token)}`
          : `${await appOrigin()}/unsubscribe/missing`;
        const html = emailCampaignHtml({
          company: companyName,
          subject,
          body,
          staffName: companyName,
          staffPhone: companyPhone,
          unsubscribeUrl,
        });
        const text = emailCampaignText({ body, staffName: companyName, staffPhone: companyPhone, unsubscribeUrl });
        const result = await sendResendEmail({
          to: contactEmail,
          subject,
          html,
          text,
          from: formatResendFrom({ senderName: companyName, companyName }),
        });
        if (!result.ok) throw new Error(result.error);
        sendStatus = result.mocked ? "mocked" : "sent";
        providerId = result.id || "";
      } else {
        if (!looksLikePhone(contactPhone)) throw new Error("Contact has no phone.");
        const result = await sendOfficeText({ to: contactPhone, content: body });
        if (!result.ok) throw new Error(result.error);
        sendStatus = result.mocked ? "mocked" : "sent";
        providerId = result.handle || "";
      }
      sent += 1;
    } catch (error) {
      sendStatus = "failed";
      sendError = error instanceof Error ? error.message : "Send failed.";
      failed += 1;
    }

    const nextStep = currentStep + 1;
    const completed = nextStep >= stepCount || sendStatus === "failed";
    // Look up next delay from context when available — default 2 days between steps.
    const nextDelayDays = 2;
    const nextRunAt = completed
      ? new Date().toISOString()
      : new Date(Date.now() + nextDelayDays * 24 * 60 * 60 * 1000).toISOString();

    await supabase.rpc("finalize_marketing_drip_send", {
      p_enrollment_id: enrollmentId,
      p_step_id: stepId,
      p_channel: channel,
      p_send_status: sendStatus,
      p_error: sendError,
      p_provider_id: providerId,
      p_enrollment_status: sendStatus === "failed" ? "failed" : completed ? "completed" : "active",
      p_next_step: completed ? currentStep : nextStep,
      p_next_run_at: nextRunAt,
    });
  }

  return { ok: true, processed: rows.length, sent, skipped, failed };
}

export async function previewDripForContact(input: {
  sequenceId: string;
  contactId: string;
  jobId?: string | null;
}) {
  const auth = await marketingAuth();
  if (!auth.profile) return { error: auth.error, status: auth.status };
  const [{ data: contactRow }, { data: jobRow }, { data: companyRow }, { data: staffRow }, { data: steps }] =
    await Promise.all([
      auth.supabase.from("contacts").select("*").eq("id", input.contactId).maybeSingle(),
      input.jobId
        ? auth.supabase.from("jobs").select("*").eq("id", input.jobId).maybeSingle()
        : Promise.resolve({ data: null }),
      auth.supabase.from("companies").select("*").eq("id", auth.profile.company_id).maybeSingle(),
      auth.profile.staff_id
        ? auth.supabase.from("team_members").select("*").eq("id", auth.profile.staff_id).maybeSingle()
        : Promise.resolve({ data: null }),
      auth.supabase
        .from("marketing_drip_steps")
        .select("*")
        .eq("sequence_id", input.sequenceId)
        .eq("company_id", auth.profile.company_id)
        .order("step_order", { ascending: true }),
    ]);
  if (!contactRow || !companyRow) return { error: "Contact or company missing.", status: 400 as const };
  const merge = buildMarketingMerge({
    company: mapCompany(companyRow),
    staff: staffRow ? mapStaff(staffRow) : null,
    contact: mapContact(contactRow),
    job: jobRow ? mapJob(jobRow) : null,
    origin: await appOrigin(),
  });
  return {
    status: 200 as const,
    steps: ((steps ?? []) as Record<string, unknown>[]).map((row) => ({
      id: String(row.id || ""),
      channel: row.channel === "sms" ? "sms" as const : "email" as const,
      subject: applyMarketingMerge(String(row.subject || ""), merge),
      body: applyMarketingMerge(String(row.body || ""), merge),
      delayDays: Number(row.delay_days || 0),
    })),
  };
}
