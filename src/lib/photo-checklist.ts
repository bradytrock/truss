import { TRADES, type PhotoCategory, type Trade } from "@/lib/types";

/** Stable key for the seeded roof replacement template. Keep the SQL seed in sync. */
export const ROOF_REPLACEMENT_SEED_KEY = "roof_replacement";

export const PHOTO_CHECKLIST_MIGRATION = "supabase/migrations/20261209120000_photo_checklists.sql";

/**
 * Shots a roof replacement needs for quality and insurance files.
 * Names match the seed in supabase/migrations/20261209120000_photo_checklists.sql.
 */
export const ROOF_REPLACEMENT_TEMPLATE = {
  seedKey: ROOF_REPLACEMENT_SEED_KEY,
  name: "Roof replacement",
  description: "Photos the crew captures on a roof replacement for quality and insurance files.",
  trade: "roofing" as const,
  items: [
    { name: "Front elevation", description: "Street view of the front of the house.", required: true },
    { name: "Each roof slope before", description: "Every slope before tear-off.", required: true },
    { name: "Decking", description: "Exposed deck after tear-off, including damaged areas.", required: true },
    { name: "Ice & water", description: "Ice and water shield at eaves, valleys, and penetrations.", required: true },
    { name: "Underlayment", description: "Underlayment across the deck.", required: true },
    { name: "Flashing and valleys", description: "Step flashing, wall flashing, and open valleys.", required: true },
    { name: "Ridge vent", description: "Ridge vent before the cap shingles go on.", required: true },
    { name: "Each slope after", description: "Every slope after the new roof is on.", required: true },
    { name: "Dumpster and cleanup", description: "Dumpster on site and the yard after cleanup.", required: true },
    { name: "Address and house number", description: "House number readable in the frame.", required: true },
  ],
};

export type ChecklistItemStatus = "missing" | "captured" | "na";

export const CHECKLIST_STATUS_LABELS: Record<ChecklistItemStatus, string> = {
  missing: "Missing",
  captured: "Captured",
  na: "N/A",
};

export type PhotoChecklistTemplateItem = {
  id: string;
  name: string;
  description: string;
  required: boolean;
  sortOrder: number;
};

export type PhotoChecklistTemplate = {
  id: string;
  name: string;
  description: string;
  trade: Trade | null;
  seedKey: string | null;
  items: PhotoChecklistTemplateItem[];
};

export type JobChecklistItem = {
  id: string;
  jobId: string;
  templateId: string | null;
  templateItemId: string | null;
  name: string;
  description: string;
  required: boolean;
  sortOrder: number;
  naReason: string;
  naAt: string | null;
};

export type ChecklistPhotoLink = {
  id: string;
  jobId: string;
  itemId: string;
  photoId: string;
};

export type ChecklistApplication = {
  id: string;
  jobId: string;
  templateId: string;
  dismissed: boolean;
};

export type ChecklistItemDraft = {
  templateId: string;
  templateItemId: string;
  name: string;
  description: string;
  required: boolean;
  sortOrder: number;
};

export type ChecklistProgress = {
  total: number;
  required: number;
  satisfied: number;
  captured: number;
  missing: number;
  na: number;
  requiredNa: number;
  optionalOpen: number;
  hasItems: boolean;
  /** Every required shot is captured or marked N/A. A list with nothing required is not "complete". */
  complete: boolean;
};

export type ChecklistBadge = {
  label: string;
  tone: "complete" | "missing" | "idle";
};

const NAME_MAX = 120;
const TEMPLATE_NAME_MAX = 80;
const REASON_MAX = 500;

export function parseChecklistTrade(value: string | null | undefined): Trade | null {
  if (!value || value === "any") return null;
  const key = value.trim().toLowerCase();
  return (TRADES as readonly string[]).includes(key) ? (key as Trade) : null;
}

export function checklistItemStatus(
  item: Pick<JobChecklistItem, "id" | "naAt" | "naReason">,
  links: readonly Pick<ChecklistPhotoLink, "itemId" | "photoId">[],
  livePhotoIds: ReadonlySet<string>,
): ChecklistItemStatus {
  const captured = links.some((link) => link.itemId === item.id && livePhotoIds.has(link.photoId));
  if (captured) return "captured";
  if (item.naAt && item.naReason.trim()) return "na";
  return "missing";
}

export function checklistProgress(
  items: readonly JobChecklistItem[],
  links: readonly Pick<ChecklistPhotoLink, "itemId" | "photoId">[],
  livePhotoIds: ReadonlySet<string>,
): ChecklistProgress {
  let required = 0;
  let satisfied = 0;
  let captured = 0;
  let missing = 0;
  let na = 0;
  let requiredNa = 0;
  let optionalOpen = 0;
  for (const item of items) {
    const status = checklistItemStatus(item, links, livePhotoIds);
    if (status === "captured") captured += 1;
    if (status === "na") na += 1;
    if (!item.required) {
      if (status === "missing") optionalOpen += 1;
      continue;
    }
    required += 1;
    if (status === "missing") missing += 1;
    else satisfied += 1;
    if (status === "na") requiredNa += 1;
  }
  return {
    total: items.length,
    required,
    satisfied,
    captured,
    missing,
    na,
    requiredNa,
    optionalOpen,
    hasItems: items.length > 0,
    complete: required > 0 && missing === 0,
  };
}

export function photoChecklistBadge(progress: ChecklistProgress): ChecklistBadge {
  if (!progress.hasItems || progress.required === 0) {
    return {
      label: progress.hasItems ? "No required photos" : "No photo checklist",
      tone: "idle",
    };
  }
  if (progress.complete) return { label: "Photos complete", tone: "complete" };
  return { label: `Photos ${progress.satisfied}/${progress.required}`, tone: "missing" };
}

export function photoChecklistDetail(progress: ChecklistProgress): string {
  if (!progress.hasItems) return "No checklist on this job yet.";
  if (progress.required === 0) return "Nothing on this checklist is required.";
  if (progress.complete) {
    return progress.requiredNa > 0
      ? `Every required photo is in. ${progress.requiredNa} marked N/A.`
      : "Every required photo is in.";
  }
  const noun = progress.missing === 1 ? "photo is" : "photos are";
  return `${progress.missing} required ${noun} still missing.`;
}

/** Moving to Complete warns. It does not block the move. Other columns stay quiet. */
export function missingRequiredPhotoWarning(
  column: string,
  progress: Pick<ChecklistProgress, "missing" | "satisfied" | "required"> | null | undefined,
): string | null {
  if (column !== "complete") return null;
  if (!progress || progress.missing <= 0 || progress.required <= 0) return null;
  const noun = progress.missing === 1 ? "photo is" : "photos are";
  return `${progress.missing} required ${noun} still missing (${progress.satisfied}/${progress.required}). Move this job to Complete anyway? This is a reminder, not a block.`;
}

export function naReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "Add a reason for N/A.";
  if (trimmed.length > REASON_MAX) return "Keep the reason under 500 characters.";
  return null;
}

export function templateDraftError(draft: {
  name: string;
  description?: string;
  items: readonly { name: string; description?: string }[];
}): string | null {
  const name = draft.name.trim();
  if (!name) return "Name the checklist.";
  if (name.length > TEMPLATE_NAME_MAX) return "Keep the checklist name under 80 characters.";
  if ((draft.description ?? "").trim().length > 2000) return "Keep the description shorter.";
  if (draft.items.length === 0) return "Add at least one photo.";
  if (draft.items.some((item) => !item.name.trim())) return "Every photo needs a name.";
  if (draft.items.some((item) => item.name.trim().length > NAME_MAX)) {
    return "Keep each photo name under 120 characters.";
  }
  if (draft.items.some((item) => (item.description ?? "").trim().length > 500)) {
    return "Keep each photo note under 500 characters.";
  }
  const names = draft.items.map((item) => item.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) return "Photo names on a checklist have to be unique.";
  return null;
}

export function categoryForChecklistItem(name: string): PhotoCategory {
  const hay = name.toLowerCase();
  if (hay.includes("before")) return "before";
  if (hay.includes("after")) return "after";
  return "progress";
}

export function checklistPhotoLabel(photo: { caption: string; companycamPhotoId?: string | null }): string {
  const caption = photo.caption.trim() || "Untitled photo";
  return photo.companycamPhotoId ? `${caption} · CompanyCam` : caption;
}

/**
 * Templates to copy onto a job that has never received them.
 * A trade match applies. A template with no trade applies to every job.
 * A job with no trades gets company-wide templates, or the roofing list when that is all the company has.
 */
export function templatesToApply(
  templates: readonly PhotoChecklistTemplate[],
  trades: readonly string[],
  appliedTemplateIds: readonly string[],
): PhotoChecklistTemplate[] {
  const applied = new Set(appliedTemplateIds);
  const fresh = templates.filter((template) => !applied.has(template.id));
  const tradeSet = new Set(trades.map((trade) => trade.trim().toLowerCase()).filter(Boolean));
  if (tradeSet.size > 0) {
    return fresh.filter((template) => template.trade == null || tradeSet.has(template.trade));
  }
  const universal = fresh.filter((template) => template.trade == null);
  if (universal.length > 0) return universal;
  return fresh.filter((template) => template.trade === "roofing");
}

/** First-time copies, plus a template that was applied but never received its shots. Dismissed lists stay off. */
export function checklistTemplatesToCopy(
  templates: readonly PhotoChecklistTemplate[],
  trades: readonly string[],
  applications: readonly Pick<ChecklistApplication, "templateId" | "dismissed">[],
  items: readonly Pick<JobChecklistItem, "templateId">[],
): PhotoChecklistTemplate[] {
  const fresh = templatesToApply(
    templates,
    trades,
    applications.map((row) => row.templateId),
  );
  const seen = new Set(fresh.map((template) => template.id));
  const healed = templates.filter((template) => {
    if (seen.has(template.id)) return false;
    const application = applications.find((row) => row.templateId === template.id);
    if (!application || application.dismissed) return false;
    return !items.some((item) => item.templateId === template.id);
  });
  return [...fresh, ...healed];
}

export function draftsForTemplate(
  template: PhotoChecklistTemplate,
  existingItems: readonly Pick<JobChecklistItem, "templateItemId" | "sortOrder">[],
): ChecklistItemDraft[] {
  const present = new Set(
    existingItems.map((item) => item.templateItemId).filter((id): id is string => Boolean(id)),
  );
  const start = existingItems.reduce((max, item) => Math.max(max, item.sortOrder), 0);
  return [...template.items]
    .filter((item) => !present.has(item.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((item, index) => ({
      templateId: template.id,
      templateItemId: item.id,
      name: item.name.trim(),
      description: item.description.trim(),
      required: item.required,
      sortOrder: start + (index + 1) * 10,
    }));
}

export function orderedChecklistItems(items: readonly JobChecklistItem[]): JobChecklistItem[] {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

export function groupJobChecklist(
  items: readonly JobChecklistItem[],
  templates: readonly Pick<PhotoChecklistTemplate, "id" | "name">[],
): { templateId: string | null; label: string; items: JobChecklistItem[] }[] {
  const names = new Map(templates.map((template) => [template.id, template.name]));
  const groups: { templateId: string | null; label: string; items: JobChecklistItem[] }[] = [];
  for (const item of orderedChecklistItems(items)) {
    const templateId = item.templateId;
    const existing = groups.find((group) => group.templateId === templateId);
    if (existing) {
      existing.items.push(item);
      continue;
    }
    groups.push({
      templateId,
      label: (templateId && names.get(templateId)) || "Checklist",
      items: [item],
    });
  }
  return groups;
}

export function isMissingChecklistSchema(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  const message = error.message ?? "";
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    (/photo_checklist/i.test(message) && /schema cache|does not exist|could not find/i.test(message))
  );
}
