import { LEAD_SOURCES } from "@/lib/lead-sources";
import type { StaffMember } from "@/lib/types";
import { canDeleteJobs } from "@/lib/visibility";
import { isBusinessDevelopment } from "@/lib/bd";

export type ToolGate = "any" | "ops" | "admin";

export type JsonSchema = {
  type: "object";
  properties: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
};

export type AssistantToolDef = {
  name: string;
  description: string;
  parameters: JsonSchema;
  gate: ToolGate;
  confirm?: boolean;
  status: string;
};

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const bool = (description: string) => ({ type: "boolean", description });

function object(
  properties: JsonSchema["properties"],
  required: string[] = [],
): JsonSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

export const ASSISTANT_TOOLS: AssistantToolDef[] = [
  {
    name: "search_book",
    description: "Search jobs, contacts, estimates, invoices, and mail the current seat can see.",
    status: "Searching the book…",
    gate: "any",
    parameters: object(
      {
        query: str("Name, job code, address, phone, email, estimate/invoice number, or mail subject"),
        kind: {
          type: "string",
          enum: ["all", "job", "contact", "estimate", "invoice", "mail"],
          description: "Limit the search. Default all.",
        },
      },
      ["query"],
    ),
  },
  {
    name: "get_job",
    description: "Get a job summary: site, status, homeowner, what it sold for, and related estimates.",
    status: "Opening the job…",
    gate: "any",
    parameters: object({ job: str("Job id or job code such as BJ081926-A") }, ["job"]),
  },
  {
    name: "get_contact",
    description: "Get a person: phone, email, company, and jobs they sit on.",
    status: "Opening the contact…",
    gate: "any",
    parameters: object({ contact: str("Contact id or full name") }, ["contact"]),
  },
  {
    name: "get_estimate",
    description: "Get an estimate: status, total, job, and line count.",
    status: "Opening the estimate…",
    gate: "any",
    parameters: object({ estimate: str("Estimate id or number") }, ["estimate"]),
  },
  {
    name: "get_invoice",
    description: "Get an invoice: status, total, balance, and job.",
    status: "Opening the invoice…",
    gate: "ops",
    parameters: object({ invoice: str("Invoice id or number") }, ["invoice"]),
  },
  {
    name: "search_catalog",
    description: "Search the company price book to add lines onto an estimate. Returns unit cost and the proposal price after margin.",
    status: "Searching the price book…",
    gate: "ops",
    parameters: object({ query: str("Product or labor name, e.g. architectural shingle") }, ["query"]),
  },
  {
    name: "open_record",
    description: "Navigate the user to a job, contact, estimate, invoice, or mail thread in the app.",
    status: "Opening the record…",
    gate: "any",
    parameters: object(
      {
        kind: { type: "string", enum: ["job", "contact", "estimate", "invoice", "mail"] },
        id: str("Record id"),
      },
      ["kind", "id"],
    ),
  },
  {
    name: "create_lead",
    description:
      "Open a new lead: homeowner, job site, seed, and residential vs commercial. Creates the costing job. Reuse an existing contact when the phone, email, or unique partial phone already matches. If that person is a returning client, create the job anyway. Company admins and directors are notified that it came from the previous project manager's book. Set assignToPreviousPm true only when the user explicitly wants that project manager to own it. For a rental or commercial property owned by an LLC, set llcName so the LLC is the customer on the job, and set relatedContactName when a property manager, tenant, or other person is also on the project. The UI confirms the fields before anything is saved.",
    status: "Opening a lead…",
    gate: "any",
    confirm: true,
    parameters: object(
      {
        firstName: str("Homeowner first name"),
        lastName: str("Homeowner last name"),
        phone: str("Mobile or home phone"),
        email: str("Email"),
        street: str("Job site street"),
        city: str("City"),
        state: str("State abbreviation. Defaults to TX."),
        postalCode: str("ZIP"),
        source: {
          type: "string",
          enum: [...LEAD_SOURCES],
          description: "How the lead found you (seed).",
        },
        market: { type: "string", enum: ["residential", "commercial"], description: "Default residential." },
        notes: str("Anything the caller said"),
        referralContactId: str(
          "Required when source is realtor. Optional when source is referral — id of a partner already in the book.",
        ),
        referralName: str(
          "Who sent a referral seed when they are not a contact: a person or a group. Required for referral when referralContactId is omitted.",
        ),
        assignToPreviousPm: bool(
          "Optional. True assigns the lead to the previous project manager. Otherwise the job stays with you and company admins are notified.",
        ),
        llcName: str(
          "Optional. Legal owner when the property is held by an LLC. The LLC becomes the customer on the job. Use for rentals and commercial properties.",
        ),
        relatedContactName: str(
          "Optional. Someone else on the project, such as a property manager or tenant. Added as a related contact.",
        ),
        relatedContactPhone: str("Phone for the related contact."),
        relatedContactEmail: str("Email for the related contact."),
        relatedContactTitle: str(
          "Role for the related contact. Property manager, Tenant, Leasing agent, or Owner. Defaults to Property manager.",
        ),
      },
      ["firstName", "lastName", "source"],
    ),
  },
  {
    name: "create_or_update_contact",
    description: "Add a person or update an existing one. Homeowners do not need a company.",
    status: "Saving the contact…",
    gate: "any",
    parameters: object(
      {
        contactId: str("Existing id when updating"),
        name: str("Full name"),
        title: str("Title, e.g. Homeowner or Adjuster"),
        phone: str("Phone"),
        email: str("Email"),
        isReferralPartner: bool("True for realtors, adjusters, and other referral partners"),
      },
      ["name"],
    ),
  },
  {
    name: "update_job",
    description: "Update a job’s site, name, crew names, or notes.",
    status: "Updating the job…",
    gate: "any",
    parameters: object({
      job: str("Job id or code"),
      name: str("Job name"),
      street: str("Street"),
      city: str("City"),
      state: str("State"),
      postalCode: str("ZIP"),
      projectManager: str("Project manager name"),
      superintendent: str("Superintendent name"),
      description: str("Job description / notes on the record"),
    }),
  },
  {
    name: "move_job",
    description: "Move a job on the board. Order: lead, inspection, proposal_sent, supplementing, in_progress, punch, complete, on_hold, unqualified, lost. Inspection sits between lead and proposal sent and keeps the job in preconstruction. Unqualified is not a delete and does not count against close rate. Supplementing is the combined estimating and supplementing column, immediately before In progress.",
    status: "Moving the job…",
    gate: "any",
    parameters: object(
      {
        job: str("Job id or code"),
        column: {
          type: "string",
          enum: ["lead", "inspection", "proposal_sent", "supplementing", "in_progress", "punch", "complete", "on_hold", "unqualified", "lost"],
        },
      },
      ["job", "column"],
    ),
  },
  {
    name: "create_estimate",
    description: "Start a draft estimate on a job. Add lines next with add_estimate_line.",
    status: "Starting an estimate…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or code"),
        name: str("Estimate title. Default the job name."),
        notes: str("Notes that print after the total on the proposal"),
        packageMode: {
          type: "string",
          enum: ["", "gbb"],
          description: "Pass gbb to start a proposal with exclusive options.",
        },
        selectedPackage: {
          type: "string",
          description: "Default selected option key when the estimate has options.",
        },
      },
      ["job"],
    ),
  },
  {
    name: "add_estimate_line",
    description: "Add a price-book or custom line to an estimate. Search the catalog first when you can.",
    status: "Adding an estimate line…",
    gate: "ops",
    parameters: object(
      {
        estimate: str("Estimate id or number"),
        catalogItemId: str("Price book id from search_catalog"),
        title: str("Custom line title when not using the catalog"),
        quantity: num("Quantity. Default 1."),
        unitCost: num("Unit price for a custom line"),
        unit: str("Unit, e.g. SQ or LS"),
        groupName: str("Section name, e.g. Roofing"),
        optional: bool("True if this is optional work"),
        package: {
          type: "string",
          description:
            "Option key for this line. Empty is shared / in every option. Use the option section key (opt_1) to put the line on one option.",
        },
      },
      ["estimate"],
    ),
  },
  {
    name: "update_estimate_line",
    description: "Change quantity, price, title, optional flag, or option assignment on a line.",
    status: "Updating the line…",
    gate: "ops",
    parameters: object(
      {
        lineId: str("Estimate line id"),
        quantity: num("Quantity"),
        unitCost: num("Unit price"),
        title: str("Title"),
        optional: bool("Optional work"),
        selected: bool("Whether an optional line is included"),
        package: {
          type: "string",
          description: "Empty for shared work, or the option key (opt_1, good, better, best).",
        },
      },
      ["lineId"],
    ),
  },
  {
    name: "update_estimate",
    description: "Turn exclusive options on or off, or pick which option is selected.",
    status: "Updating the estimate…",
    gate: "ops",
    parameters: object(
      {
        estimate: str("Estimate id or number"),
        packageMode: {
          type: "string",
          enum: ["", "gbb"],
          description: "gbb offers mutually exclusive options. Empty is a single-scope proposal.",
        },
        selectedPackage: {
          type: "string",
          description: "Which option is selected for preview, signing, and convert-to-invoice.",
        },
      },
      ["estimate"],
    ),
  },
  {
    name: "create_invoice",
    description:
      "Create a blank draft invoice on a job. If they are billing an existing estimate, use convert_estimate_to_invoice instead. Do not ask them to name the invoice; omit name to use the job name.",
    status: "Creating an invoice…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or code"),
        name: str("Optional invoice title. Omit to use the job name. Do not ask the user for this."),
        notes: str("Notes that print after the total on the invoice. Omit unless they already gave notes."),
      },
      ["job"],
    ),
  },
  {
    name: "review_pay_at_close",
    description:
      "Run or refresh the Pay at Close risk review on a job: pull public property records for the job site (owner of record, recorded loans, liens, AVM), estimate seller net after loans, liens, and closing costs, score the risk, and save the report on the job. Use when a homeowner wants repairs paid from the sale proceeds at closing. Pass the pay-at-close amount, list or contract price, listing status, expected closing date, and who signs when the user gives them.",
    status: "Reviewing the property…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or job code"),
        contractValue: num("Dollars this company collects at closing. Omit to keep what is on file or use the job contract value."),
        depositAmount: num("Dollars collected up front."),
        listPrice: num("Current list price in dollars."),
        contractPrice: num("Agreed sale price in dollars once under contract."),
        listingStatus: {
          type: "string",
          enum: ["not_listed", "coming_soon", "active", "pending", "under_contract", "sold", "off_market"],
          description: "Where the sale stands.",
        },
        expectedCloseDate: str("Expected closing date YYYY-MM-DD."),
        signerNames: str("Who signs our agreement, checked against the owner of record."),
        titleCompany: str("Title or escrow company."),
        refreshRecords: bool("True to pull public records again instead of re-scoring the saved record. Default true when no record exists."),
      },
      ["job"],
    ),
  },
  {
    name: "answer_pay_at_close_interview",
    description:
      "Work through the Pay at Close qualification interview on a job. Call with no answers to get the next unanswered questions (id, prompt, kind, options). Call with answers to record them; the tool saves them on the job and returns what is still required. Ask the user one or two questions at a time in plain language, then record their answers. Set submit true once the required questions are answered to submit the request to a company admin.",
    status: "Working through the qualification…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or job code"),
        answers: {
          type: "object",
          description:
            "Question id to answer. yes_no questions take true/false, money and amounts take a number of dollars, dates take YYYY-MM-DD, select questions take the option value, text takes a string. Use null to clear.",
          additionalProperties: true,
        },
        submit: bool("True to submit the interview for company admin approval after recording the answers."),
      },
      ["job"],
    ),
  },
  {
    name: "send_pay_at_close_application",
    description:
      "Mint the homeowner's short Pay at Close link on a job and mark it sent. The homeowner answers the sale, title, debt, and closing-contact questions from their phone, may add a mortgage statement, and OKs contacting their agent and title company. Returns the link to text or email. Always confirm first.",
    status: "Preparing the homeowner application…",
    gate: "ops",
    confirm: true,
    parameters: object(
      {
        job: str("Job id or job code"),
        to: str("Who it is going to (phone or email), for the file. Optional."),
      },
      ["job"],
    ),
  },
  {
    name: "get_pay_at_close",
    description: "Read the saved Pay at Close file on a job: status, amount due at closing, expected closing, coverage, recommendation, flags, checklist, interview, and what the homeowner has answered from their link.",
    status: "Opening the pay-at-close file…",
    gate: "ops",
    parameters: object({ job: str("Job id or job code") }, ["job"]),
  },
  {
    name: "convert_estimate_to_invoice",
    description:
      "Turn an existing estimate’s included lines into a draft invoice. Only after both homeowners have signed, or a signed contract is on file. The invoice keeps the estimate name. Do not ask them to rename it or to fill in template, contract, or measurement fields.",
    status: "Converting the estimate…",
    gate: "ops",
    parameters: object({ estimate: str("Estimate id or number") }, ["estimate"]),
  },
  {
    name: "log_expense",
    description:
      "Log an expense on a job. A job is required. QuickBooks approval is off, so the cost lands on the job immediately. If the user attached a photo, it will be read and stored on the expense. Amount is dollars.",
    status: "Logging the expense…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or code. Required."),
        vendor: str("Vendor name"),
        invoiceNumber: str("Vendor invoice or receipt number printed on the slip"),
        amount: num("Amount in dollars"),
        account: {
          type: "string",
          enum: [
            "materials",
            "subcontractors",
            "equipment_rental",
            "dumpsters",
            "permits",
            "labor",
            "fuel",
            "office",
            "insurance",
            "other",
          ],
        },
        method: {
          type: "string",
          enum: ["charge_account", "receipt", "reimbursement", "credit_card", "debit", "check", "ach", "cash"],
        },
        date: str("YYYY-MM-DD. Default today."),
        memo: str("What it was for"),
      },
      ["job", "vendor", "amount"],
    ),
  },
  {
    name: "log_forecasted_expense",
    description:
      "Log a forecasted estimate of a job cost that has not been incurred yet. It shows under Forecasted expenses on the job financials and rolls into the projected column. No receipt. It does not post to QuickBooks. Amount is dollars. The job is required.",
    status: "Logging the forecasted expense…",
    gate: "ops",
    parameters: object(
      {
        job: str("Job id or code. Required."),
        vendor: str("Vendor you expect to pay"),
        amount: num("Expected amount in dollars"),
        account: {
          type: "string",
          enum: [
            "materials",
            "subcontractors",
            "equipment_rental",
            "dumpsters",
            "permits",
            "labor",
            "fuel",
            "office",
            "insurance",
            "other",
          ],
        },
        date: str("Expected date YYYY-MM-DD. Default today."),
        memo: str("What the cost is for"),
      },
      ["job", "vendor", "amount"],
    ),
  },
  {
    name: "log_payment",
    description: "Record a payment against an invoice or job. Confirm with the user unless a check photo was just attached.",
    status: "Recording the payment…",
    gate: "ops",
    confirm: true,
    parameters: object(
      {
        invoice: str("Invoice id or number"),
        job: str("Job id or code when not on a specific invoice"),
        amount: num("Amount in dollars"),
        method: str("check, ACH, wire, card, cash"),
        date: str("YYYY-MM-DD. Default today."),
        reference: str("Check number or confirmation"),
      },
      ["amount"],
    ),
  },
  {
    name: "add_job_photo",
    description: "Attach the photo from this chat onto a job. Requires an attached image.",
    status: "Adding the photo…",
    gate: "any",
    parameters: object(
      {
        job: str("Job id or code"),
        caption: str("What the photo shows"),
        category: { type: "string", enum: ["before", "progress", "after", "issue"] },
      },
      ["job"],
    ),
  },
  {
    name: "schedule_event",
    description: "Put a field event on the Truss calendar.",
    status: "Scheduling the event…",
    gate: "ops",
    parameters: object(
      {
        title: str("Event title"),
        kind: {
          type: "string",
          enum: ["site_walk", "pre_bid", "inspection", "production", "repair", "meeting", "punch"],
        },
        startsAt: str("ISO or YYYY-MM-DDTHH:mm local start"),
        endsAt: str("ISO or YYYY-MM-DDTHH:mm local end"),
        job: str("Related job id or code"),
        location: str("Address or meet-up"),
        notes: str("Notes"),
      },
      ["title", "startsAt"],
    ),
  },
  {
    name: "add_activity",
    description: "Write a note on a job.",
    status: "Saving the note…",
    gate: "any",
    parameters: object(
      {
        job: str("Job id or code"),
        body: str("The note"),
      },
      ["job", "body"],
    ),
  },
  {
    name: "send_estimate",
    description:
      "Mark an estimate sent and mint a client link. Someone assigned to the job must already have signed it on the estimate. Always confirm first.",
    status: "Sending the estimate…",
    gate: "ops",
    confirm: true,
    parameters: object({ estimate: str("Estimate id or number") }, ["estimate"]),
  },
  {
    name: "send_invoice",
    description: "Mark an invoice sent and mint a client link. Always confirm first.",
    status: "Sending the invoice…",
    gate: "ops",
    confirm: true,
    parameters: object({ invoice: str("Invoice id or number") }, ["invoice"]),
  },
  {
    name: "void_invoice",
    description: "Void an invoice. Always confirm first.",
    status: "Voiding the invoice…",
    gate: "ops",
    confirm: true,
    parameters: object({ invoice: str("Invoice id or number") }, ["invoice"]),
  },
  {
    name: "accept_estimate",
    description: "Mark an estimate signed in the office (no drawn signature). Always confirm first.",
    status: "Accepting the estimate…",
    gate: "ops",
    confirm: true,
    parameters: object({ estimate: str("Estimate id or number") }, ["estimate"]),
  },
  {
    name: "delete_job",
    description: "Soft-delete a job into the Deleted column. Company admin or director only. Always confirm first.",
    status: "Deleting the job…",
    gate: "admin",
    confirm: true,
    parameters: object(
      {
        job: str("Job id or code"),
        reason: str("Why it is being deleted"),
      },
      ["job", "reason"],
    ),
  },
  {
    name: "review_mail",
    description:
      "Read this seat’s Gmail threads. Match From/To/Cc to homeowners and referral partners, suggest jobs to tag, and summarize each chain. Use when the user asks to review, file, or tag mail.",
    status: "Reading the inbox…",
    gate: "any",
    parameters: object({
      thread: str("Optional thread id from Mail, or a subject snippet"),
      untaggedOnly: bool("If true, only threads that are not tagged to a job yet"),
    }),
  },
  {
    name: "tag_mail",
    description:
      "Tag a Gmail thread to a job and to people in the book. Put the homeowner on contact. Put referral partners (realtor, adjuster, architect) on relatedContacts.",
    status: "Tagging mail…",
    gate: "any",
    parameters: object(
      {
        thread: str("Thread id from review_mail, or the subject"),
        job: str("Job id or code to attach. Empty string clears the job tag."),
        contact: str("Primary person — usually the homeowner"),
        relatedContacts: str("Comma-separated names or ids of referral partners also on the chain"),
      },
      ["thread"],
    ),
  },
  {
    name: "send_mail",
    description:
      "Send an email from the linked Gmail account. Confirm with the user in the UI. Use a job and contact when the thread belongs on a record.",
    status: "Sending email…",
    gate: "any",
    confirm: true,
    parameters: object(
      {
        to: str("Recipient email"),
        subject: str("Subject"),
        body: str("Plain-text body"),
        thread: str("Optional existing thread id to reply on"),
        job: str("Optional job id or code to log this send on"),
        contact: str("Optional contact id or name"),
      },
      ["to", "subject", "body"],
    ),
  },
];

export function toolsForSeat(viewer: StaffMember | undefined) {
  const bd = isBusinessDevelopment(viewer?.role);
  const admin = canDeleteJobs(viewer);
  return ASSISTANT_TOOLS.filter((tool) => {
    if (tool.gate === "admin") return admin;
    if (tool.gate === "ops") return !bd;
    return true;
  });
}

export function toolByName(name: string) {
  return ASSISTANT_TOOLS.find((tool) => tool.name === name);
}

export function toolNeedsConfirm(name: string) {
  return Boolean(toolByName(name)?.confirm);
}

export function toolStatus(name: string) {
  return toolByName(name)?.status ?? "Working…";
}

export function toOpenAiTools(tools: AssistantToolDef[]) {
  return tools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}
