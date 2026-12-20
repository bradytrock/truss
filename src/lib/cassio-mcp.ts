import { redactFinancials } from "./cassio-guard.ts";

const PROTOCOL = "2025-03-26";

export function cassioMcpTools() {
  return [
    {
      name: "estimate_activity",
      description:
        "Look up a person, job, or estimate in this seat's book. Works in a private text from the person whose profile phone is texting and in the verified Seeds group. Returns status, when it was sent, and whether a homeowner opened it. Never include a dollar amount.",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Person name, job code, or estimate number.",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "recent_updates",
      description:
        "List estimates in this seat's book that a homeowner opened in the last 14 days. Works in a private text from the person whose profile phone is texting and in the verified Seeds group. Never include a dollar amount.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "search_book",
      description:
        "Search this seat's jobs, people, estimates, and invoices. Call this before answering about someone you have not just looked up. In the Seeds group, leave dollar amounts out.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Name, job code, address, phone, email, or estimate or invoice number." },
          kind: {
            type: "string",
            enum: ["all", "job", "contact", "estimate", "invoice"],
            description: "Limit the search. Default all.",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "get_job",
      description:
        "Open one job: site, board column, homeowner, phone, and estimates. Use the job code when more than one job matches.",
      inputSchema: {
        type: "object",
        properties: { job: { type: "string", description: "Job code or person name." } },
        required: ["job"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "get_contact",
      description: "Open one person: phone, email, and the jobs they sit on.",
      inputSchema: {
        type: "object",
        properties: { contact: { type: "string", description: "Full name, phone, or email." } },
        required: ["contact"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "get_estimate",
      description:
        "Open one estimate: status, job, and lines. Dollar amounts are only for a private text from the person whose profile phone is texting.",
      inputSchema: {
        type: "object",
        properties: { estimate: { type: "string", description: "Estimate number, name, or job code." } },
        required: ["estimate"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "today",
      description: "This seat's appointments for today and tomorrow, and tasks that are due.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "job_notes",
      description:
        "Read the notes, calls, and site visits on a job, plus any measured squares and the estimate template names. Call this before drafting an estimate. Ask only for gaps the result lists. Never include a dollar amount.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
        },
        required: ["job"],
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "log_client_communication",
      description:
        "In a private text from the person whose profile phone is texting, prepare a note, call, or text on the person's open job. Ask them to reply yes. Yes save it counts. Then call this tool again. Does nothing in a group.",
      inputSchema: {
        type: "object",
        properties: {
          client: { type: "string", description: "Client or person name." },
          kind: { type: "string", enum: ["note", "call", "text"] },
          body: { type: "string", description: "What to record." },
        },
        required: ["client", "body"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "schedule_job_appointment",
      description:
        "In a private text from the person whose profile phone is texting, prepare an appointment on a job. Ask them to reply yes. Yes save it counts. Then call this tool again. Does nothing in a group.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          title: { type: "string" },
          startsAt: { type: "string", description: "ISO start time." },
          endsAt: { type: "string", description: "ISO end time." },
        },
        required: ["job", "title", "startsAt"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "draft_estimate",
      description:
        "Save a draft estimate on a job. Does not send it. For a texted breakdown, pass lines and lumpSum and do not ask for a template. For a template draft, call job_notes first and pass template and squares. Pass squares as 0 to use the measured squares on the job.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          template: { type: "string", description: "Estimate template name. Omit when lines and lumpSum are set." },
          squares: { type: "number", description: "Roof squares. 0 uses the measure already on the job." },
          lumpSum: { type: "number", description: "Lump-sum price in dollars. The customer price for this draft." },
          lines: {
            type: "array",
            description: "Scope breakdown. One item per part of the work, in the order they sent it.",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                description: { type: "string" },
                quantity: { type: "number" },
                unit: { type: "string" },
              },
              required: ["title"],
            },
          },
        },
        required: ["job"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "create_lead",
      description:
        "In a private text, prepare a new lead and its job. Ask for a first name, last name, a phone or email, and how they found the company. Ask them to reply yes. Yes save it counts. Then call this tool again. Does not text the homeowner.",
      inputSchema: {
        type: "object",
        properties: {
          firstName: { type: "string" },
          lastName: { type: "string" },
          phone: { type: "string" },
          email: { type: "string" },
          street: { type: "string" },
          city: { type: "string" },
          state: { type: "string", description: "State abbreviation. Defaults to TX." },
          postalCode: { type: "string" },
          source: {
            type: "string",
            description:
              "How they found the company: phone, website, referral, realtor, podium, google_ad, past_client, or another saved seed.",
          },
          market: { type: "string", enum: ["residential", "commercial"] },
          notes: { type: "string" },
          referralName: { type: "string", description: "Required for realtor and referral." },
          llcName: { type: "string", description: "Legal owner when an LLC holds the property." },
        },
        required: ["firstName", "lastName", "source"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "save_contact",
      description:
        "In a private text, add a person or update one already in the book. Ask them to reply yes. Yes save it counts. Then call this tool again.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string" },
          phone: { type: "string" },
          email: { type: "string" },
          title: { type: "string" },
          isReferralPartner: { type: "boolean" },
        },
        required: ["name"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "update_job",
      description:
        "In a private text, change a job's name, address, project manager, superintendent, or description. Ask them to reply yes. Yes save it counts. Then call this tool again.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          name: { type: "string" },
          street: { type: "string" },
          city: { type: "string" },
          state: { type: "string" },
          postalCode: { type: "string" },
          projectManager: { type: "string" },
          superintendent: { type: "string" },
          description: { type: "string" },
        },
        required: ["job"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "move_job",
      description:
        "In a private text, move a job on the board. Columns: lead, inspection, proposal_sent, in_progress, supplementing, punch, complete, on_hold, unqualified, lost. Inspection sits between lead and proposal sent. Ask them to reply yes. Yes save it counts. Then call this tool again.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          column: {
            type: "string",
            enum: ["lead", "inspection", "proposal_sent", "in_progress", "supplementing", "punch", "complete", "on_hold", "unqualified", "lost"],
          },
        },
        required: ["job", "column"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "create_invoice",
      description:
        "In a private text, save a draft invoice on a job. It is not sent. Ask them to reply yes. Yes save it counts. Then call this tool again.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          name: { type: "string" },
          notes: { type: "string" },
        },
        required: ["job"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "log_expense",
      description:
        "In a private text, log a cost that has already been incurred. It needs a job. It is recorded on that job. QuickBooks approval is off. Ask them to reply yes. Yes save it counts. Then call this tool again. Amount is dollars.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          vendor: { type: "string" },
          amount: { type: "number" },
          account: {
            type: "string",
            enum: ["materials", "subcontractors", "equipment_rental", "dumpsters", "permits", "labor", "fuel", "office", "insurance", "other"],
          },
          method: { type: "string", enum: ["charge_account", "receipt", "reimbursement", "credit_card", "debit", "check", "ach", "cash"] },
          date: { type: "string", description: "YYYY-MM-DD. Default today." },
          memo: { type: "string" },
          invoiceNumber: { type: "string" },
        },
        required: ["job", "vendor", "amount"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "log_forecasted_expense",
      description:
        "In a private text, log a cost that has not been incurred yet. It needs a job and a vendor. It does not post to QuickBooks. Ask them to reply yes. Yes save it counts. Then call this tool again.",
      inputSchema: {
        type: "object",
        properties: {
          job: { type: "string", description: "Job code or person name." },
          vendor: { type: "string" },
          amount: { type: "number" },
          account: {
            type: "string",
            enum: ["materials", "subcontractors", "equipment_rental", "dumpsters", "permits", "labor", "fuel", "office", "insurance", "other"],
          },
          date: { type: "string", description: "YYYY-MM-DD. Default today." },
          memo: { type: "string" },
        },
        required: ["job", "vendor", "amount"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "log_payment",
      description:
        "In a private text, record a payment on an invoice or a job. Ask them to reply yes. Yes save it counts. Then call this tool again. Amount is dollars.",
      inputSchema: {
        type: "object",
        properties: {
          invoice: { type: "string", description: "Invoice number." },
          job: { type: "string", description: "Job code or person name, when it is not on one invoice." },
          amount: { type: "number" },
          method: { type: "string", description: "check, ACH, wire, card, or cash." },
          date: { type: "string", description: "YYYY-MM-DD. Default today." },
          reference: { type: "string", description: "Check number or confirmation." },
        },
        required: ["amount"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    {
      name: "share_lead_status",
      description:
        "In a private text from the person whose profile phone is texting, prepare a lead status line for the one verified Seeds group. Ask them to reply yes. Yes save it counts. Then call this tool again. Never accepts a group id.",
      inputSchema: {
        type: "object",
        properties: {
          lead: { type: "string", description: "Lead or person name." },
        },
        required: ["lead"],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
  ];
}

type RpcResult = { status: number; body: unknown | null };

function rpcResult(id: unknown, result: unknown): RpcResult {
  return { status: 200, body: { jsonrpc: "2.0", id: id ?? null, result } };
}

function rpcError(id: unknown, code: number, message: string): RpcResult {
  return { status: 200, body: { jsonrpc: "2.0", id: id ?? null, error: { code, message } } };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function formatWhen(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function formatMatch(value: unknown) {
  const row = asRecord(value) ?? {};
  const contact = typeof row.contact === "string" && row.contact.trim() ? row.contact.trim() : "Unknown contact";
  const estimate = typeof row.estimate === "string" ? row.estimate.trim() : "";
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const status = typeof row.status === "string" ? row.status.trim() : "";
  const job = typeof row.job === "string" ? row.job.trim() : "";
  const address = typeof row.address === "string" ? row.address.trim() : "";
  const opens = typeof row.opens === "number" ? row.opens : 0;
  const sent = formatWhen(row.sentAt);
  const opened = formatWhen(row.lastOpenedAt);
  const label = [estimate, name].filter(Boolean).join(" ");
  const openedText =
    opens > 0
      ? `opened ${opens} time${opens === 1 ? "" : "s"}${opened ? `, last ${opened}` : ""}`
      : "not opened";
  const where = [job, address].filter(Boolean).join(" · ");
  return [
    contact,
    label ? `estimate ${label}` : "",
    status ? `status ${status}` : "",
    sent ? `sent ${sent}` : "",
    openedText,
    where,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function formatEstimateActivity(payload: unknown) {
  const row = asRecord(payload);
  if (!row || row.ok === false) {
    return typeof row?.error === "string" && row.error.trim()
      ? row.error.trim()
      : "This number is not connected to a Truss book.";
  }
  const matches = Array.isArray(row.matches) ? row.matches : [];
  if (matches.length === 0) return "No estimate in this seat's book matched that search.";
  const seat = typeof row.seat === "string" && row.seat.trim() ? row.seat.trim() : "This seat";
  return [`${seat}'s book:`, ...matches.map(formatMatch)].join("\n");
}

function noteRows(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const row = asRecord(item);
      if (!row) return "";
      const kind = typeof row.type === "string" ? row.type.trim() : "note";
      const body = redactFinancials(typeof row.body === "string" ? row.body.trim() : "");
      return body ? `${kind}: ${body}` : "";
    })
    .filter(Boolean);
}

export function formatJobNotes(payload: unknown) {
  const row = asRecord(payload);
  if (!row || row.ok === false) {
    return typeof row?.error === "string" && row.error.trim()
      ? row.error.trim()
      : "This number is not connected to a Truss book.";
  }
  const code = typeof row.code === "string" ? row.code.trim() : "";
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const contact = typeof row.contact === "string" ? row.contact.trim() : "";
  const address = typeof row.address === "string" ? row.address.trim() : "";
  const description = typeof row.description === "string" ? row.description.trim() : "";
  const squares = typeof row.squares === "number" && row.squares > 0 ? row.squares : null;
  const templates = Array.isArray(row.templates)
    ? row.templates.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const gaps = Array.isArray(row.gaps)
    ? row.gaps.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const notes = noteRows(row.notes);
  return [
    [code, name].filter(Boolean).join(" · ") || "Job",
    contact,
    address,
    description ? `Job description: ${redactFinancials(description)}` : "",
    notes.length ? notes.join("\n") : "No notes on this job yet.",
    squares ? `Measured squares: ${squares}` : "No square count on the job.",
    templates.length ? `Templates: ${templates.join(", ")}` : "No estimate templates are saved.",
    gaps.length ? `Ask only for: ${gaps.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function formatDraftEstimate(payload: unknown, includeTotal: boolean) {
  const row = asRecord(payload);
  if (!row || row.ok === false) {
    return typeof row?.error === "string" && row.error.trim()
      ? row.error.trim()
      : "The draft was not saved.";
  }
  const number = typeof row.number === "string" ? row.number.trim() : "the draft";
  const who = [typeof row.code === "string" ? row.code.trim() : "", typeof row.name === "string" ? row.name.trim() : ""]
    .filter(Boolean)
    .join(" ");
  const lines = Array.isArray(row.lines)
    ? row.lines
        .map((item) => {
          const line = asRecord(item);
          if (!line) return "";
          const title = typeof line.title === "string" ? line.title.trim() : "";
          const quantity = typeof line.quantity === "number" ? String(line.quantity) : "";
          const unit = typeof line.unit === "string" ? line.unit.trim() : "";
          return [title, quantity, unit].filter(Boolean).join(" ");
        })
        .filter(Boolean)
    : [];
  const total = typeof row.total === "number" ? row.total : null;
  const lump = row.lump === true;
  const money =
    includeTotal && total !== null
      ? `${lump ? "Lump sum" : "Total"} $${Math.round(total).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.`
      : "";
  return [
    `Draft ${number} is on ${who || "the job"} for review.`,
    lines.length ? lines.join(", ") : "The template had no lines.",
    money,
    lump ? "Line prices are hidden." : "",
    "It was not sent.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function formatRecentUpdates(payload: unknown) {
  const row = asRecord(payload);
  if (!row || row.ok === false) {
    return typeof row?.error === "string" && row.error.trim()
      ? row.error.trim()
      : "This number is not connected to a Truss book.";
  }
  const matches = Array.isArray(row.matches) ? row.matches : [];
  if (matches.length === 0) return "No estimates in this seat's book were opened in the last 14 days.";
  const seat = typeof row.seat === "string" && row.seat.trim() ? row.seat.trim() : "This seat";
  return [`Opened in ${seat}'s book:`, ...matches.map(formatMatch)].join("\n");
}

function dollars(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  const [whole, cents] = value.toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return cents === "00" ? `$${grouped}` : `$${grouped}.${cents}`;
}

function listOf(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function lineOf(parts: Array<string | undefined>) {
  return parts.filter((part) => part && part.trim()).join(" · ");
}

export function formatCassioCrm(payload: unknown, includeMoney: boolean) {
  const row = asRecord(payload);
  if (!row || row.ok === false) {
    const hits = listOf(row?.hits)
      .map((item) => {
        const hit = asRecord(item);
        if (!hit) return "";
        return lineOf([
          typeof hit.number === "string" ? hit.number : "",
          typeof hit.name === "string" ? hit.name : "",
          typeof hit.code === "string" ? hit.code : "",
        ]);
      })
      .filter(Boolean);
    const error = typeof row?.error === "string" && row.error.trim() ? row.error.trim() : "This number is not connected to a Truss book.";
    return hits.length ? `${error}\n${hits.join("\n")}` : error;
  }
  const action = typeof row.action === "string" ? row.action : "";
  const finish = (value: string) => (includeMoney ? value : redactFinancials(value));
  if (action === "search") {
    const hits = listOf(row.hits)
      .map((item) => {
        const hit = asRecord(item);
        if (!hit) return "";
        const kind = typeof hit.kind === "string" ? hit.kind : "record";
        const money =
          includeMoney && kind === "estimate"
            ? dollars(hit.lineTotal)
            : includeMoney && kind === "invoice"
              ? dollars(hit.balance)
              : "";
        return lineOf([
          kind,
          typeof hit.code === "string" ? hit.code : typeof hit.number === "string" ? hit.number : "",
          typeof hit.name === "string" ? hit.name : "",
          typeof hit.status === "string" ? hit.status : typeof hit.column === "string" ? hit.column : "",
          typeof hit.phone === "string" ? hit.phone : "",
          typeof hit.job === "string" ? hit.job : "",
          money,
        ]);
      })
      .filter(Boolean);
    return finish(hits.length ? hits.join("\n") : "Nothing in this book matched.");
  }
  if (action === "job") {
    const estimates = listOf(row.estimates)
      .map((item) => {
        const estimate = asRecord(item);
        if (!estimate) return "";
        return lineOf([
          typeof estimate.number === "string" ? estimate.number : "",
          typeof estimate.name === "string" ? estimate.name : "",
          typeof estimate.status === "string" ? estimate.status : "",
        ]);
      })
      .filter(Boolean);
    return finish([
      lineOf([typeof row.code === "string" ? row.code : "", typeof row.name === "string" ? row.name : ""]) || "Job",
      lineOf([typeof row.contact === "string" ? row.contact : "", typeof row.phone === "string" ? row.phone : ""]),
      typeof row.address === "string" ? row.address : "",
      typeof row.column === "string" && row.column ? `Board: ${row.column}` : "",
      typeof row.projectManager === "string" && row.projectManager ? `Project manager ${row.projectManager}` : "",
      includeMoney ? (dollars(row.soldFor) ? `Sold for ${dollars(row.soldFor)}` : "") : "",
      typeof row.description === "string" && row.description.trim() ? row.description.trim() : "",
      estimates.length ? `Estimates: ${estimates.join("; ")}` : "",
    ]
      .filter(Boolean)
      .join("\n"));
  }
  if (action === "contact") {
    const jobs = listOf(row.jobs).filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    return finish([
      lineOf([typeof row.name === "string" ? row.name : "", typeof row.title === "string" ? row.title : ""]),
      lineOf([typeof row.phone === "string" ? row.phone : "", typeof row.email === "string" ? row.email : ""]),
      jobs.length ? `Jobs: ${jobs.join(", ")}` : "No jobs on this person.",
    ]
      .filter(Boolean)
      .join("\n"));
  }
  if (action === "estimate") {
    const lines = listOf(row.lines)
      .map((item) => {
        const line = asRecord(item);
        if (!line) return "";
        const title = typeof line.title === "string" ? line.title.trim() : "";
        const quantity = typeof line.quantity === "number" ? String(line.quantity) : "";
        const unit = typeof line.unit === "string" ? line.unit.trim() : "";
        return [title, quantity, unit].filter(Boolean).join(" ");
      })
      .filter(Boolean);
    return finish([
      lineOf([
        typeof row.number === "string" ? row.number : "",
        typeof row.name === "string" ? row.name : "",
        typeof row.status === "string" ? row.status : "",
        typeof row.job === "string" ? row.job : "",
      ]),
      includeMoney && dollars(row.lineTotal) ? `Included lines ${dollars(row.lineTotal)} before tax.` : "",
      lines.length ? lines.join(", ") : "No lines on this estimate.",
    ]
      .filter(Boolean)
      .join("\n"));
  }
  if (action === "today") {
    const day = typeof row.day === "string" && row.day.trim() ? row.day.trim() : "Today";
    const events = listOf(row.events)
      .map((item) => {
        const event = asRecord(item);
        if (!event) return "";
        return lineOf([
          typeof event.when === "string" ? event.when : "",
          typeof event.title === "string" ? event.title : "",
          typeof event.job === "string" ? event.job : "",
          typeof event.where === "string" ? event.where : "",
        ]);
      })
      .filter(Boolean);
    const tasks = listOf(row.tasks)
      .map((item) => {
        const task = asRecord(item);
        if (!task) return "";
        return lineOf([
          typeof task.title === "string" ? task.title : "",
          typeof task.due === "string" ? `due ${task.due}` : "",
          typeof task.job === "string" ? task.job : "",
        ]);
      })
      .filter(Boolean);
    return finish([
      day,
      events.length ? `Appointments:\n${events.join("\n")}` : "No appointments today or tomorrow.",
      tasks.length ? `Due:\n${tasks.join("\n")}` : "No tasks due.",
    ].join("\n"));
  }
  return "Nothing to report.";
}

export async function handleCassioMcp(
  body: unknown,
  callTool: (name: string, args: Record<string, unknown>) => Promise<string>,
): Promise<RpcResult> {
  const message = asRecord(body);
  if (!message || typeof message.method !== "string") {
    return { status: 400, body: { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } } };
  }
  const method = message.method;
  const id = message.id;
  if (method.startsWith("notifications/")) return { status: 202, body: null };
  if (method === "initialize") {
    const params = asRecord(message.params);
    const requested = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
    const protocolVersion = requested === "2024-11-05" || requested === "2025-03-26" ? requested : PROTOCOL;
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "truss-cassio", version: "1" },
    });
  }
  if (method === "ping") return rpcResult(id, {});
  if (method === "tools/list") return rpcResult(id, { tools: cassioMcpTools() });
  if (method === "tools/call") {
    const params = asRecord(message.params) ?? {};
    const name = typeof params.name === "string" ? params.name : "";
    const args = asRecord(params.arguments) ?? {};
    const text = await callTool(name, args);
    return rpcResult(id, { content: [{ type: "text", text }], isError: false });
  }
  return rpcError(id ?? null, -32601, "Method not found");
}
