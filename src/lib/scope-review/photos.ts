import type { ScopeRuleKey } from "./types.ts";

export const PHOTO_COMPONENTS = [
  "drip_edge",
  "shingles",
  "ridge",
  "hip",
  "valley",
  "eave",
  "rake",
  "pipe_jack",
  "vent",
  "flashing",
  "step_flashing",
  "skylight",
  "chimney",
  "satellite",
  "solar",
  "overview",
  "other",
] as const;

export type PhotoComponent = (typeof PHOTO_COMPONENTS)[number];

export const PHOTO_DAMAGE = [
  "hail",
  "wind_crease",
  "missing_shingles",
  "granule_loss",
  "damaged_vent",
  "damaged_flashing",
  "lifted",
  "wear",
] as const;

export type PhotoDamage = (typeof PHOTO_DAMAGE)[number];

export type PhotoAnalysisDraft = {
  notes: string;
  component: PhotoComponent;
  damageTypes: PhotoDamage[];
  condition: "damaged" | "fair" | "good" | "unknown";
  tags: string[];
};

const RULE_TAGS: Record<string, string[]> = {
  field_shingles: ["shingle", "shingles", "hail", "granule", "missing"],
  starter: ["starter", "eave"],
  ridge_cap: ["ridge cap", "hip and ridge", "ridge"],
  drip_edge: ["drip", "drip edge", "eave edge"],
  ice_water_eaves: ["ice", "eave", "underlayment"],
  ice_water_valleys: ["valley", "ice"],
  underlayment: ["underlayment", "felt"],
  step_flashing: ["step", "flashing"],
  counter_flashing: ["counter", "flashing", "wall"],
  pipe_jacks: ["pipe", "jack", "boot"],
  vents: ["vent"],
  box_vents: ["box vent", "turtle", "vent"],
  turbines: ["turbine", "vent"],
  ridge_vent: ["ridge vent"],
  power_vents: ["power vent", "vent"],
  exhaust_caps: ["exhaust", "cap"],
  skylights: ["skylight"],
  chimneys: ["chimney"],
  satellite_dishes: ["satellite", "dish"],
  solar_panels: ["solar"],
  steep_charge: ["pitch", "steep"],
  high_roof: ["story", "elevation", "overview"],
  tear_off: ["layers", "tear", "deck"],
  overhead_profit: [],
};

const COMPONENT_RULES: Partial<Record<PhotoComponent, ScopeRuleKey[]>> = {
  drip_edge: ["drip_edge"],
  shingles: ["field_shingles", "tear_off"],
  ridge: ["ridge_cap", "ridge_vent"],
  hip: ["ridge_cap"],
  valley: ["ice_water_valleys"],
  eave: ["drip_edge", "starter", "ice_water_eaves"],
  rake: ["drip_edge", "starter"],
  pipe_jack: ["pipe_jacks"],
  vent: ["vents", "box_vents", "turbines", "power_vents", "ridge_vent"],
  flashing: ["counter_flashing", "step_flashing"],
  step_flashing: ["step_flashing"],
  skylight: ["skylights"],
  chimney: ["chimneys"],
  satellite: ["satellite_dishes"],
  solar: ["solar_panels"],
};

export type MatchablePhoto = {
  id: string;
  caption: string;
  notes: string;
  tags: string[];
  component: string;
};

export type PhotoMatchSuggestion = {
  itemId: string;
  photoIds: string[];
  source: "tags" | "ai";
};

function haystack(photo: MatchablePhoto) {
  return `${photo.caption} ${photo.notes} ${photo.tags.join(" ")} ${photo.component}`.toLowerCase();
}

/** Tag and caption match used before, and as a fallback for, the model suggestion. */
export function suggestPhotoMatches(input: {
  items: Array<{ id: string; ruleKey: string; description: string }>;
  photos: MatchablePhoto[];
}): PhotoMatchSuggestion[] {
  return input.items.map((item) => {
    const tokens = RULE_TAGS[item.ruleKey] ?? [];
    const photoIds = input.photos
      .filter((photo) => {
        const text = haystack(photo);
        if (photo.component && (COMPONENT_RULES[photo.component as PhotoComponent] ?? []).includes(item.ruleKey as ScopeRuleKey)) {
          return true;
        }
        return tokens.some((token) => token && text.includes(token));
      })
      .map((photo) => photo.id);
    return { itemId: item.id, photoIds, source: "tags" as const };
  });
}

function asComponent(value: unknown): PhotoComponent {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (PHOTO_COMPONENTS as readonly string[]).includes(text) ? (text as PhotoComponent) : "other";
}

function asDamage(value: unknown): PhotoDamage[] {
  if (!Array.isArray(value)) return [];
  const picked = new Set<PhotoDamage>();
  for (const item of value) {
    const text = typeof item === "string" ? item.trim().toLowerCase().replace(/[\s-]+/g, "_") : "";
    if ((PHOTO_DAMAGE as readonly string[]).includes(text)) picked.add(text as PhotoDamage);
  }
  return [...picked];
}

export function parsePhotoAnalysis(value: unknown): PhotoAnalysisDraft | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const notes = typeof row.notes === "string" ? row.notes.trim() : "";
  const component = asComponent(row.component);
  const damageTypes = asDamage(row.damage ?? row.damageTypes);
  const conditionRaw = typeof row.condition === "string" ? row.condition.trim().toLowerCase() : "";
  const condition = conditionRaw === "damaged" || conditionRaw === "fair" || conditionRaw === "good" ? conditionRaw : "unknown";
  const tags = [component, ...damageTypes].filter((tag, index, all) => tag && tag !== "other" && all.indexOf(tag) === index);
  if (!notes && component === "other" && damageTypes.length === 0) return null;
  return { notes, component, damageTypes, condition, tags };
}

export function parsePhotoMatchResponse(value: unknown, itemIds: Set<string>, photoIds: Set<string>): PhotoMatchSuggestion[] {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const matches = Array.isArray(row.matches) ? row.matches : Array.isArray(value) ? value : [];
  const suggestions: PhotoMatchSuggestion[] = [];
  for (const item of matches) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const itemId = typeof record.itemId === "string" ? record.itemId : typeof record.id === "string" ? record.id : "";
    if (!itemIds.has(itemId)) continue;
    const rawIds = Array.isArray(record.photoIds) ? record.photoIds : [];
    const ids = rawIds.filter((id): id is string => typeof id === "string" && photoIds.has(id));
    suggestions.push({ itemId, photoIds: [...new Set(ids)], source: "ai" });
  }
  return suggestions;
}

export function mergePhotoMatches(deterministic: PhotoMatchSuggestion[], ai: PhotoMatchSuggestion[]): PhotoMatchSuggestion[] {
  const aiByItem = new Map(ai.map((item) => [item.itemId, item]));
  return deterministic.map((item) => {
    const suggested = aiByItem.get(item.itemId);
    if (!suggested || suggested.photoIds.length === 0) return item;
    return suggested;
  });
}
