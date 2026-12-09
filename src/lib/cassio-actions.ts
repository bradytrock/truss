import { CASSIO_SILENCE, guardToolText, isCassioYes, publicSeedLine, redactFinancials, type CassioAudience } from "./cassio-guard.ts";
import { formatCassioCrm, formatDraftEstimate, formatJobNotes } from "./cassio-mcp.ts";
import { isPickableLeadSource } from "./lead-sources.ts";

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function askYes(summary: string) {
  return `Reply YES to save this: ${summary}`;
}

function numberArg(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function estimateLines(value: unknown) {
  if (!Array.isArray(value)) return [];
  const lines: { title: string; description: string; quantity: number; unit: string }[] = [];
  for (const item of value) {
    if (typeof item === "string") {
      const title = item.trim();
      if (title) lines.push({ title, description: "", quantity: 1, unit: "LS" });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const title = text(row.title) || text(row.name);
    const description = text(row.description);
    const label = title || description;
    if (!label) continue;
    const quantity = typeof row.quantity === "number" && row.quantity > 0 ? row.quantity : 1;
    lines.push({
      title: title || description,
      description: title && description && description !== title ? description : "",
      quantity,
      unit: text(row.unit) || "LS",
    });
  }
  return lines.slice(0, 40);
}

const WRITE_KIND: Record<string, string> = {
  log_client_communication: "communication",
  schedule_job_appointment: "appointment",
  share_lead_status: "seed",
  create_lead: "lead",
  save_contact: "contact",
  update_job: "job",
  move_job: "move",
  create_invoice: "invoice",
  log_expense: "expense",
  log_forecasted_expense: "forecast",
  log_payment: "payment",
};

async function remember(rpc: Rpc, token: string, kind: string, payload: Record<string, unknown>, summary: string) {
  const saved = asRecord(await rpc("cassio_action_remember", {
    p_token: token,
    p_kind: kind,
    p_payload: payload,
    p_summary: summary,
  }));
  if (!saved || saved.ok === false) return text(saved?.error) || "That could not be prepared.";
  return askYes(text(saved.summary) || summary);
}

export async function runCassioAction(input: {
  name: string;
  args: Record<string, unknown>;
  token: string;
  audience: CassioAudience;
  latestText: string;
  seedChatId: string;
  rpc: Rpc;
  sendSeed: (line: string) => Promise<boolean>;
  readBook: (name: string, args: Record<string, unknown>) => Promise<string>;
  senderPhone?: string;
  includeMoney?: boolean;
}) {
  const senderPhone = input.senderPhone ?? "";
  const includeMoney = input.includeMoney ?? input.audience === "owner_dm";
  const call: Rpc = (name, args) => input.rpc(name, { ...args, p_phone: senderPhone });
  const show = (value: string) => {
    if (!includeMoney && input.audience === "owner_dm") {
      const redacted = redactFinancials(value);
      return redacted || "That amount stays off this text.";
    }
    return guardToolText(input.audience, value);
  };
  if (input.audience !== "owner_dm" && input.audience !== "seeds") return CASSIO_SILENCE;

  const yes = isCassioYes(input.latestText);
  const kind = WRITE_KIND[input.name] ?? "";
  if (input.audience !== "owner_dm" && (yes || kind)) {
    return "Saving a change happens in a private text to this number.";
  }
  if (yes) {
    const committed = asRecord(await call("cassio_action_commit", { p_token: input.token, p_kind: kind }));
    if (!committed || committed.ok === false) {
      return `${text(committed?.error) || "That was not saved."} Do not ask for another yes.`;
    }
    const summary = text(committed.summary);
    if (committed.kind === "seed") {
      const line = publicSeedLine(summary);
      if (!line || !input.seedChatId) return "That update was not posted. Do not ask for another yes.";
      const sent = await input.sendSeed(line);
      return sent ? "Posted to the Seeds group." : "The Seeds group did not accept the update. Do not ask for another yes.";
    }
    if (committed.kind === "appointment") {
      const line = publicSeedLine(summary.replace(/^Booked /, "Appointment set: "));
      if (line && input.seedChatId) await input.sendSeed(line);
    }
    return show(summary ? `Saved. ${summary}` : "Saved.");
  }

  if (input.name === "estimate_activity" || input.name === "recent_updates") {
    return show(await input.readBook(input.name, input.args));
  }

  if (input.name === "search_book" || input.name === "get_job" || input.name === "get_contact" || input.name === "get_estimate" || input.name === "today") {
    const query =
      text(input.args.query) ||
      text(input.args.job) ||
      text(input.args.contact) ||
      text(input.args.estimate);
    const action =
      input.name === "search_book"
        ? "search"
        : input.name === "get_job"
          ? "job"
          : input.name === "get_contact"
            ? "contact"
            : input.name === "get_estimate"
              ? "estimate"
              : "today";
    const found = await call("cassio_crm_read", {
      p_token: input.token,
      p_action: action,
      p_query: query,
      p_kind: text(input.args.kind) || "all",
    });
    return show(formatCassioCrm(found, includeMoney));
  }

  if (input.name === "job_notes") {
    const job = text(input.args.job) || text(input.args.query);
    if (!job) return "Name the job.";
    const found = await call("cassio_job_notes", { p_token: input.token, p_query: job });
    return show(redactFinancials(formatJobNotes(found)));
  }

  if (input.name === "draft_estimate") {
    const job = text(input.args.job) || text(input.args.query);
    const lines = estimateLines(input.args.lines);
    const lump = numberArg(input.args.lumpSum);
    if (lines.length > 0 || lump !== null) {
      if (!job) return "Name the job.";
      if (!lines.length) return "Send the breakdown of what goes on the estimate.";
      if (lump === null || lump <= 0) return "Send the lump-sum price.";
      const found = await call("cassio_lump_estimate", {
        p_token: input.token,
        p_query: job,
        p_lines: lines,
        p_lump: lump,
      });
      const summary = formatDraftEstimate(found, includeMoney);
      return show(includeMoney ? summary : redactFinancials(summary));
    }
    const template = text(input.args.template);
    const squares = typeof input.args.squares === "number" ? input.args.squares : 0;
    if (!job || !template) return "Name the job and the estimate template.";
    const found = await call("cassio_draft_estimate", {
      p_token: input.token,
      p_query: job,
      p_template: template,
      p_squares: squares,
    });
    const summary = formatDraftEstimate(found, includeMoney);
    return show(includeMoney ? summary : redactFinancials(summary));
  }

  if (input.name === "log_client_communication") {
    const client = text(input.args.client);
    const body = text(input.args.body);
    const kind = text(input.args.kind) || "note";
    if (!client || !body) return "Name the client and what to record.";
    const found = asRecord(await call("cassio_visible_client", { p_token: input.token, p_query: client }));
    if (!found || found.ok === false) return text(found?.error) || "No client in this book matched.";
    const jobCode = text(found.openJobCode);
    const where = jobCode ? `job ${jobCode}` : text(found.name) || client;
    const summary = `Log a ${kind} on ${where}.`;
    return remember(call, input.token, "communication", {
      clientId: found.clientId,
      name: found.name,
      jobId: text(found.openJobId),
      kind,
      body,
    }, summary);
  }

  if (input.name === "schedule_job_appointment") {
    const job = text(input.args.job);
    const title = text(input.args.title);
    const startsAt = text(input.args.startsAt);
    if (!job || !title || !startsAt) return "Name the job, a title, and a start time.";
    const found = asRecord(await call("cassio_visible_job", { p_token: input.token, p_query: job }));
    if (!found || found.ok === false) return text(found?.error) || "No job in this book matched.";
    const who = text(found.contact) || text(found.code) || text(found.name);
    const summary = `Book ${title} on ${who}.`;
    return remember(call, input.token, "appointment", {
      jobId: found.jobId,
      code: found.code,
      clientId: found.clientId,
      opportunityId: found.opportunityId,
      location: found.location,
      title,
      startsAt,
      endsAt: text(input.args.endsAt),
    }, summary);
  }

  if (input.name === "share_lead_status") {
    const lead = text(input.args.lead);
    if (!lead) return "Name the lead.";
    if (!input.seedChatId) return "Verify the Seeds group in settings before posting an update.";
    const found = asRecord(await call("cassio_lead_status", { p_token: input.token, p_query: lead }));
    if (!found || found.ok === false) return text(found?.error) || "No lead in this book matched.";
    const line = publicSeedLine(
      ["Lead update:", text(found.name), text(found.stage), text(found.where)].filter(Boolean).join(" · "),
    );
    if (!line) return "That update was not posted.";
    return remember(call, input.token, "seed", { line }, line);
  }

  async function visibleJob(query: string): Promise<{ error: string } | { job: Record<string, unknown> }> {
    const found = asRecord(await call("cassio_visible_job", { p_token: input.token, p_query: query }));
    if (!found || found.ok === false) return { error: text(found?.error) || "No job in this book matched." };
    return { job: found };
  }

  if (input.name === "create_lead") {
    const firstName = text(input.args.firstName);
    const lastName = text(input.args.lastName);
    const phone = text(input.args.phone);
    const email = text(input.args.email);
    const source = text(input.args.source);
    if (!firstName || !lastName) return "A lead needs a first and last name.";
    if (!phone && !email) return "A lead needs a phone or an email.";
    if (!isPickableLeadSource(source)) return "Pick a seed such as phone, website, referral, or realtor.";
    if ((source === "realtor" || source === "referral") && !text(input.args.referralName)) return "Name who sent them.";
    const who = `${firstName} ${lastName}`;
    return remember(call, input.token, "lead", {
      firstName,
      lastName,
      phone,
      email,
      street: text(input.args.street),
      city: text(input.args.city),
      state: text(input.args.state),
      postalCode: text(input.args.postalCode),
      source,
      market: text(input.args.market) || "residential",
      notes: text(input.args.notes),
      referralName: text(input.args.referralName),
      llcName: text(input.args.llcName),
    }, `Open a lead for ${who}.`);
  }

  if (input.name === "save_contact") {
    const name = text(input.args.name);
    if (!name) return "Name the person.";
    const found = asRecord(await call("cassio_crm_read", {
      p_token: input.token,
      p_action: "contact",
      p_query: name,
      p_kind: "contact",
    }));
    const missing = !found || found.ok === false;
    const ambiguous = missing && text(found?.error).toLowerCase().includes("more than one");
    if (ambiguous) return text(found?.error) || "More than one person matched. Use the full name.";
    const contactId = missing ? "" : text(found.id);
    const summary = contactId ? `Update ${text(found?.name) || name}.` : `Add ${name}.`;
    return remember(call, input.token, "contact", {
      contactId,
      name,
      phone: text(input.args.phone),
      email: text(input.args.email),
      title: text(input.args.title),
      ...(typeof input.args.isReferralPartner === "boolean" ? { isReferralPartner: input.args.isReferralPartner } : {}),
    }, summary);
  }

  if (input.name === "update_job") {
    const job = text(input.args.job);
    if (!job) return "Name the job.";
    const found = await visibleJob(job);
    if ("error" in found) return found.error;
    const fields = ["name", "street", "city", "state", "postalCode", "projectManager", "superintendent", "description"] as const;
    if (!fields.some((field) => text(input.args[field]))) return "Say what to change on the job.";
    return remember(call, input.token, "job", {
      jobId: found.job.jobId,
      name: text(input.args.name),
      street: text(input.args.street),
      city: text(input.args.city),
      state: text(input.args.state),
      postalCode: text(input.args.postalCode),
      projectManager: text(input.args.projectManager),
      superintendent: text(input.args.superintendent),
      description: text(input.args.description),
    }, `Update ${text(found.job.code) || text(found.job.name) || "the job"}.`);
  }

  if (input.name === "move_job") {
    const job = text(input.args.job);
    const column = text(input.args.column).toLowerCase().replaceAll(" ", "_").replace("estimating", "supplementing");
    if (!job || !column) return "Name the job and the board column.";
    const found = await visibleJob(job);
    if ("error" in found) return found.error;
    return remember(call, input.token, "move", {
      jobId: found.job.jobId,
      column,
    }, `Move ${text(found.job.code) || "the job"} to ${column.replaceAll("_", " ")}.`);
  }

  if (input.name === "create_invoice") {
    const job = text(input.args.job);
    if (!job) return "Name the job.";
    const found = await visibleJob(job);
    if ("error" in found) return found.error;
    return remember(call, input.token, "invoice", {
      jobId: found.job.jobId,
      name: text(input.args.name),
      notes: text(input.args.notes),
    }, `Save a draft invoice on ${text(found.job.code) || "the job"}. It will not be sent.`);
  }

  if (input.name === "log_expense" || input.name === "log_forecasted_expense") {
    const vendor = text(input.args.vendor);
    const amount = numberArg(input.args.amount);
    const account = text(input.args.account) || "materials";
    if (!vendor || amount === null || amount <= 0) return "Name the vendor and the amount.";
    const job = text(input.args.job);
    const overhead = account === "office" || account === "insurance";
    if (!job && (input.name === "log_forecasted_expense" || !overhead)) return "Name the job this cost belongs on.";
    let jobId = "";
    let code = "";
    if (job) {
      const found = await visibleJob(job);
      if ("error" in found) return found.error;
      jobId = text(found.job.jobId);
      code = text(found.job.code);
    }
    const forecast = input.name === "log_forecasted_expense";
    return remember(call, input.token, forecast ? "forecast" : "expense", {
      jobId,
      vendor,
      amount,
      account,
      method: text(input.args.method),
      date: text(input.args.date),
      memo: text(input.args.memo),
      invoiceNumber: text(input.args.invoiceNumber),
    }, `${forecast ? "Log a forecast" : "Log a cost"} of $${amount} for ${vendor}${code ? ` on ${code}` : ""}.`);
  }

  if (input.name === "log_payment") {
    const amount = numberArg(input.args.amount);
    const invoice = text(input.args.invoice);
    const job = text(input.args.job);
    if (amount === null || amount <= 0) return "A payment needs an amount.";
    if (!invoice && !job) return "Name the invoice or the job.";
    let jobId = "";
    let code = invoice;
    if (job) {
      const found = await visibleJob(job);
      if ("error" in found) return found.error;
      jobId = text(found.job.jobId);
      code = text(found.job.code) || invoice;
    }
    return remember(call, input.token, "payment", {
      invoice,
      jobId,
      amount,
      method: text(input.args.method),
      date: text(input.args.date),
      reference: text(input.args.reference),
    }, `Record a $${amount} payment${code ? ` on ${code}` : ""}.`);
  }

  return "That tool is not on this number.";
}
