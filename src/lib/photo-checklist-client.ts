import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import {
  checklistProgress,
  checklistTemplatesToCopy,
  draftsForTemplate,
  isMissingChecklistSchema,
  missingRequiredPhotoWarning,
  naReasonError,
  parseChecklistTrade,
  templateDraftError,
  type ChecklistApplication,
  type ChecklistPhotoLink,
  type JobChecklistItem,
  type PhotoChecklistTemplate,
  type PhotoChecklistTemplateItem,
} from "@/lib/photo-checklist";
import { confirmDialog } from "@/components/ui/confirm-dialog";

type TemplateRow = Database["public"]["Tables"]["photo_checklist_templates"]["Row"];
type TemplateItemRow = Database["public"]["Tables"]["photo_checklist_template_items"]["Row"];
type ApplicationRow = Database["public"]["Tables"]["job_photo_checklist_applications"]["Row"];
type ItemRow = Database["public"]["Tables"]["job_photo_checklist_items"]["Row"];
type LinkRow = Database["public"]["Tables"]["job_photo_checklist_links"]["Row"];

export class ChecklistRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChecklistRequestError";
  }
}

export type JobChecklistSnapshot = {
  jobId: string;
  templates: PhotoChecklistTemplate[];
  applications: ChecklistApplication[];
  items: JobChecklistItem[];
  links: ChecklistPhotoLink[];
};

export type ChecklistTemplateDraft = {
  id?: string;
  name: string;
  description: string;
  trade: string | null;
  items: {
    id?: string;
    name: string;
    description: string;
    required: boolean;
  }[];
};

const cache = new Map<string, JobChecklistSnapshot>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<JobChecklistSnapshot | "missing">>();

function client() {
  return createClient();
}

function fail(error: { message?: string } | null, fallback: string): never {
  throw new ChecklistRequestError(error?.message || fallback);
}

function mapTemplateItem(row: TemplateItemRow): PhotoChecklistTemplateItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    required: row.required,
    sortOrder: row.sort_order,
  };
}

function mapTemplate(row: TemplateRow, items: TemplateItemRow[]): PhotoChecklistTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    trade: parseChecklistTrade(row.trade),
    seedKey: row.seed_key,
    items: items
      .filter((item) => item.template_id === row.id)
      .map(mapTemplateItem)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
  };
}

function mapApplication(row: ApplicationRow): ChecklistApplication {
  return {
    id: row.id,
    jobId: row.job_id,
    templateId: row.template_id,
    dismissed: row.dismissed,
  };
}

function mapItem(row: ItemRow): JobChecklistItem {
  return {
    id: row.id,
    jobId: row.job_id,
    templateId: row.template_id,
    templateItemId: row.template_item_id,
    name: row.name,
    description: row.description,
    required: row.required,
    sortOrder: row.sort_order,
    naReason: row.na_reason,
    naAt: row.na_at,
  };
}

function mapLink(row: LinkRow): ChecklistPhotoLink {
  return {
    id: row.id,
    jobId: row.job_id,
    itemId: row.item_id,
    photoId: row.photo_id,
  };
}

function publish(snap: JobChecklistSnapshot) {
  cache.set(snap.jobId, snap);
  for (const listener of listeners.get(snap.jobId) ?? []) listener();
}

export function subscribeJobChecklist(jobId: string, listener: () => void) {
  let bucket = listeners.get(jobId);
  if (!bucket) {
    bucket = new Set();
    listeners.set(jobId, bucket);
  }
  bucket.add(listener);
  return () => {
    bucket?.delete(listener);
  };
}

export function cachedJobChecklist(jobId: string) {
  return cache.get(jobId) ?? null;
}

async function loadTemplates(supabase: ReturnType<typeof client>) {
  const [{ data: templateRows, error: templateError }, { data: itemRows, error: itemError }] = await Promise.all([
    supabase.from("photo_checklist_templates").select("*").order("name"),
    supabase.from("photo_checklist_template_items").select("*").order("sort_order"),
  ]);
  if (isMissingChecklistSchema(templateError) || isMissingChecklistSchema(itemError)) return "missing" as const;
  if (templateError) fail(templateError, "Could not load photo checklists.");
  if (itemError) fail(itemError, "Could not load photo checklist items.");
  const items = itemRows ?? [];
  return (templateRows ?? []).map((row) => mapTemplate(row, items));
}

async function loadSnapshot(jobId: string): Promise<JobChecklistSnapshot | "missing"> {
  const supabase = client();
  const [templates, applicationsResult, itemsResult, linksResult] = await Promise.all([
    loadTemplates(supabase),
    supabase.from("job_photo_checklist_applications").select("*").eq("job_id", jobId),
    supabase.from("job_photo_checklist_items").select("*").eq("job_id", jobId).order("sort_order"),
    supabase.from("job_photo_checklist_links").select("*").eq("job_id", jobId),
  ]);
  if (templates === "missing") return "missing";
  const { data: applicationRows, error: applicationError } = applicationsResult;
  const { data: itemRows, error: itemError } = itemsResult;
  const { data: linkRows, error: linkError } = linksResult;
  if (
    isMissingChecklistSchema(applicationError) ||
    isMissingChecklistSchema(itemError) ||
    isMissingChecklistSchema(linkError)
  ) {
    return "missing";
  }
  if (applicationError) fail(applicationError, "Could not load this job's photo checklist.");
  if (itemError) fail(itemError, "Could not load this job's photo checklist.");
  if (linkError) fail(linkError, "Could not load tagged photos.");
  return {
    jobId,
    templates,
    applications: (applicationRows ?? []).map(mapApplication),
    items: (itemRows ?? []).map(mapItem),
    links: (linkRows ?? []).map(mapLink),
  };
}

async function reload(jobId: string) {
  const snap = await loadSnapshot(jobId);
  if (snap !== "missing") publish(snap);
  return snap;
}

async function copyTemplates(
  companyId: string,
  jobId: string,
  templates: PhotoChecklistTemplate[],
  existingItems: JobChecklistItem[],
) {
  if (templates.length === 0) return;
  const supabase = client();
  for (const template of templates) {
    const { error } = await supabase.from("job_photo_checklist_applications").upsert(
      {
        company_id: companyId,
        job_id: jobId,
        template_id: template.id,
        dismissed: false,
      },
      { onConflict: "job_id,template_id" },
    );
    if (error && error.code !== "23505") {
      if (isMissingChecklistSchema(error)) return;
      fail(error, "Could not apply the photo checklist.");
    }
    const drafts = draftsForTemplate(template, existingItems);
    if (drafts.length === 0) continue;
    const { data, error: itemError } = await supabase
      .from("job_photo_checklist_items")
      .insert(
        drafts.map((draft) => ({
          company_id: companyId,
          job_id: jobId,
          template_id: draft.templateId,
          template_item_id: draft.templateItemId,
          name: draft.name,
          description: draft.description,
          required: draft.required,
          sort_order: draft.sortOrder,
        })),
      )
      .select("*");
    if (itemError && itemError.code !== "23505") {
      if (isMissingChecklistSchema(itemError)) return;
      fail(itemError, "Could not add checklist photos.");
    }
    existingItems.push(...(data ?? []).map(mapItem));
  }
}

export async function ensureJobChecklist(input: {
  companyId: string;
  jobId: string;
  trades: readonly string[];
}): Promise<JobChecklistSnapshot | "missing"> {
  if (!input.companyId || !input.jobId) return "missing";
  const key = `${input.jobId}:${[...input.trades].map((trade) => trade.trim().toLowerCase()).sort().join(",")}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const run = (async () => {
    const loaded = await loadSnapshot(input.jobId);
    if (loaded === "missing") return loaded;
    const copying = checklistTemplatesToCopy(loaded.templates, input.trades, loaded.applications, loaded.items);
    await copyTemplates(input.companyId, input.jobId, copying, loaded.items);
    return reload(input.jobId);
  })().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, run);
  return run;
}

export async function fetchChecklistTemplates(): Promise<PhotoChecklistTemplate[] | "missing"> {
  return loadTemplates(client());
}

export async function saveChecklistTemplate(companyId: string, draft: ChecklistTemplateDraft) {
  const problem = templateDraftError(draft);
  if (problem) throw new ChecklistRequestError(problem);
  if (!companyId) throw new ChecklistRequestError("Sign in to save a checklist.");
  const supabase = client();
  const trade = parseChecklistTrade(draft.trade);
  const description = draft.description.trim();
  let templateId = draft.id ?? "";
  if (templateId) {
    const { error } = await supabase
      .from("photo_checklist_templates")
      .update({
        name: draft.name.trim(),
        description,
        trade,
        updated_at: new Date().toISOString(),
      })
      .eq("id", templateId);
    if (error) fail(error, "Could not save the checklist.");
  } else {
    const { data, error } = await supabase
      .from("photo_checklist_templates")
      .insert({
        company_id: companyId,
        name: draft.name.trim(),
        description,
        trade,
      })
      .select("id")
      .single();
    if (error || !data) fail(error, "Could not save the checklist.");
    templateId = data.id;
  }

  const { data: existingRows, error: existingError } = await supabase
    .from("photo_checklist_template_items")
    .select("id")
    .eq("template_id", templateId);
  if (existingError) fail(existingError, "Could not save checklist photos.");
  const keep = new Set(draft.items.map((item) => item.id).filter((id): id is string => Boolean(id)));
  const remove = (existingRows ?? []).map((row) => row.id).filter((id) => !keep.has(id));
  if (remove.length > 0) {
    const { error } = await supabase.from("photo_checklist_template_items").delete().in("id", remove);
    if (error) fail(error, "Could not update checklist photos.");
  }
  for (const [index, item] of draft.items.entries()) {
    const payload = {
      name: item.name.trim(),
      description: item.description.trim(),
      required: item.required,
      sort_order: (index + 1) * 10,
    };
    if (item.id && keep.has(item.id)) {
      const { error } = await supabase.from("photo_checklist_template_items").update(payload).eq("id", item.id);
      if (error) fail(error, "Could not update a checklist photo.");
    } else {
      const { error } = await supabase.from("photo_checklist_template_items").insert({
        ...payload,
        company_id: companyId,
        template_id: templateId,
      });
      if (error) fail(error, "Could not add a checklist photo.");
    }
  }
  await refreshCachedJobs();
}

export async function deleteChecklistTemplate(id: string) {
  const supabase = client();
  const { error } = await supabase.from("photo_checklist_templates").delete().eq("id", id);
  if (error) fail(error, "Could not delete the checklist.");
  await refreshCachedJobs();
}

async function refreshCachedJobs() {
  const jobIds = [...cache.keys()];
  cache.clear();
  await Promise.all(jobIds.map((jobId) => reload(jobId).catch(() => null)));
}

export async function applyChecklistTemplate(input: {
  companyId: string;
  jobId: string;
  templateId: string;
}) {
  const snap = await loadSnapshot(input.jobId);
  if (snap === "missing") throw new ChecklistRequestError("Photo checklists are not in this database yet.");
  const template = snap.templates.find((row) => row.id === input.templateId);
  if (!template) throw new ChecklistRequestError("That checklist is no longer available.");
  await copyTemplates(input.companyId, input.jobId, [template], snap.items);
  await reload(input.jobId);
}

export async function dismissChecklistTemplate(jobId: string, templateId: string) {
  const supabase = client();
  const { error: itemError } = await supabase
    .from("job_photo_checklist_items")
    .delete()
    .eq("job_id", jobId)
    .eq("template_id", templateId);
  if (itemError) fail(itemError, "Could not remove the checklist.");
  const { error } = await supabase
    .from("job_photo_checklist_applications")
    .update({ dismissed: true })
    .eq("job_id", jobId)
    .eq("template_id", templateId);
  if (error) fail(error, "Could not remove the checklist.");
  await reload(jobId);
}

export async function linkChecklistPhoto(input: {
  companyId: string;
  jobId: string;
  itemId: string;
  photoId: string;
}) {
  const supabase = client();
  const { error } = await supabase.from("job_photo_checklist_links").insert({
    company_id: input.companyId,
    job_id: input.jobId,
    item_id: input.itemId,
    photo_id: input.photoId,
  });
  if (error && error.code !== "23505") fail(error, "Could not tag that photo.");
  const { error: clearError } = await supabase
    .from("job_photo_checklist_items")
    .update({ na_at: null, na_reason: "" })
    .eq("id", input.itemId);
  if (clearError) fail(clearError, "Could not tag that photo.");
  await reload(input.jobId);
}

export async function unlinkChecklistPhoto(jobId: string, linkId: string) {
  const supabase = client();
  const { error } = await supabase.from("job_photo_checklist_links").delete().eq("id", linkId);
  if (error) fail(error, "Could not remove that photo from the checklist.");
  await reload(jobId);
}

export async function markChecklistItemNa(jobId: string, itemId: string, reason: string) {
  const problem = naReasonError(reason);
  if (problem) throw new ChecklistRequestError(problem);
  const supabase = client();
  const { error } = await supabase
    .from("job_photo_checklist_items")
    .update({ na_reason: reason.trim(), na_at: new Date().toISOString() })
    .eq("id", itemId);
  if (error) fail(error, "Could not mark that photo N/A.");
  await reload(jobId);
}

export async function clearChecklistItemNa(jobId: string, itemId: string) {
  const supabase = client();
  const { error } = await supabase
    .from("job_photo_checklist_items")
    .update({ na_reason: "", na_at: null })
    .eq("id", itemId);
  if (error) fail(error, "Could not clear N/A.");
  await reload(jobId);
}

/**
 * Warn before a person moves a job to Complete with required shots still open.
 * Cancel leaves the job where it is. A missing table or a failed read does not block the move.
 * Automations call moveWork directly and do not come through here.
 */
export async function confirmWorkColumnMove(input: {
  jobId: string;
  column: string;
  companyId: string;
  trades: readonly string[];
  /** Photos still on the job. Trashed shots do not count as captured. */
  livePhotoIds: ReadonlySet<string>;
}): Promise<boolean> {
  if (input.column !== "complete") return true;
  try {
    const snap = await ensureJobChecklist(input);
    if (snap === "missing") return true;
    const progress = checklistProgress(snap.items, snap.links, input.livePhotoIds);
    const message = missingRequiredPhotoWarning(input.column, progress);
    if (!message) return true;
    return await confirmDialog(message);
  } catch (error) {
    console.error(error);
    return true;
  }
}
