import {
  ANTHROPIC_RECEIPT_MODELS,
  anthropicFileBlock,
  anthropicUserError,
  parseReceiptDataUrl,
  shouldRetryAnthropicModel,
} from "../receipt-extract.ts";

/**
 * Scope review uses the host's existing OPENAI_API_KEY, then ANTHROPIC_API_KEY.
 * Keys are never hardcoded.
 *
 * Cost: one text call to parse a carrier scope, one text call to match photos to
 * lines, and one text call to draft justifications. Photo analysis is one vision
 * call per photo. A drone accessory count is one vision call for the selected
 * set (up to 8 photos). Nothing is sent to an adjuster.
 */

export type AiJsonResult =
  | { ok: true; data: Record<string, unknown>; model: string }
  | { ok: false; error: string; missingKey?: boolean };

const TEXT_MODELS = ["gpt-4o-mini", "gpt-4o"];
const VISION_MODELS = ["gpt-4o-mini", "gpt-4o"];

export function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  return null;
}

function openaiError(status: number, detail: string) {
  const text = detail.toLowerCase();
  if (status === 401 || text.includes("invalid_api_key") || text.includes("incorrect api key")) {
    return "OPENAI_API_KEY on this host is not valid.";
  }
  if (status === 429) return "OpenAI is rate-limiting. Try again in a moment.";
  return "OpenAI could not complete that request.";
}

async function readError(response: Response) {
  const body = await response.text();
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") return parsed.error;
    return parsed.error?.message || body.slice(0, 300);
  } catch {
    return body.slice(0, 300);
  }
}

export async function completeJson(input: {
  prompt: string;
  images?: Array<{ mediaType: string; data: string }>;
}): Promise<AiJsonResult> {
  const images = input.images ?? [];
  const openai = await completeWithOpenAi(input.prompt, images);
  if (openai.ok) return openai;
  if (openai.missingKey || images.length > 0 || openai.error) {
    const anthropic = await completeWithAnthropic(input.prompt, images);
    if (anthropic.ok) return anthropic;
    if (openai.missingKey && anthropic.missingKey) {
      return { ok: false, missingKey: true, error: "No AI key is configured on this host (OPENAI_API_KEY, or ANTHROPIC_API_KEY as a fallback)." };
    }
    if (openai.missingKey) return anthropic;
    if (anthropic.missingKey) return openai;
    return { ok: false, error: anthropic.error || openai.error };
  }
  return openai;
}

async function completeWithOpenAi(prompt: string, images: Array<{ mediaType: string; data: string }>): Promise<AiJsonResult> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return { ok: false, missingKey: true, error: "OPENAI_API_KEY is not set on this host." };
  const models = images.length ? VISION_MODELS : TEXT_MODELS;
  let last = "OpenAI could not complete that request.";
  for (const model of models) {
    const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    for (const image of images) {
      content.push({
        type: "image_url",
        image_url: { url: `data:${image.mediaType};base64,${image.data}` },
      });
    }
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: images.length ? 1200 : 4000,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content }],
      }),
    });
    if (!response.ok) {
      last = openaiError(response.status, await readError(response));
      if (response.status === 404) continue;
      if (response.status >= 500) continue;
      return { ok: false, error: last };
    }
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = payload.choices?.[0]?.message?.content ?? "";
    const data = parseJsonObject(text);
    if (!data) {
      last = "OpenAI returned a response that was not JSON.";
      continue;
    }
    return { ok: true, data, model };
  }
  return { ok: false, error: last };
}

async function completeWithAnthropic(prompt: string, images: Array<{ mediaType: string; data: string }>): Promise<AiJsonResult> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return { ok: false, missingKey: true, error: "ANTHROPIC_API_KEY is not set on this host." };
  let last = "Anthropic could not complete that request.";
  for (const model of ANTHROPIC_RECEIPT_MODELS) {
    const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    for (const image of images) {
      const upload = parseReceiptDataUrl(`data:${image.mediaType};base64,${image.data}`);
      if (!upload.ok) continue;
      content.push(anthropicFileBlock(upload));
    }
    const body: Record<string, unknown> = {
      model,
      max_tokens: images.length ? 1200 : 4000,
      messages: [{ role: "user", content }],
    };
    if (model === "claude-sonnet-5" || model.startsWith("claude-sonnet-5-")) body.thinking = { type: "disabled" };
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await readError(response);
      last = anthropicUserError(response.status, detail);
      if (shouldRetryAnthropicModel(response.status, detail)) continue;
      return { ok: false, error: last };
    }
    const payload = (await response.json()) as { content?: Array<{ text?: string }> };
    const text = payload.content?.map((block) => block.text ?? "").join("\n") ?? "";
    const data = parseJsonObject(text);
    if (!data) {
      last = "Anthropic returned a response that was not JSON.";
      continue;
    }
    return { ok: true, data, model };
  }
  return { ok: false, error: last };
}

export function scopeParsePrompt(text: string) {
  return [
    "Extract line items from this carrier estimate. It is usually a Xactimate PDF printout.",
    "Return JSON only: {\"lines\":[{\"code\":\"RFG|300\",\"description\":\"\",\"quantity\":0,\"unit\":\"SQ\",\"unitPrice\":0,\"total\":0,\"rcv\":0,\"acv\":0,\"depreciation\":0}]}",
    "Use only prices printed in the text. Do not invent prices from a price list. Leave unitPrice as 0 when no price is printed.",
    "Include overhead and profit when it is printed. code is the category and selector when shown, joined with |.",
    "Do not discuss coverage.",
    "",
    text.slice(0, 60000),
  ].join("\n");
}

export function justificationPrompt(items: Array<{ id: string; description: string; facts: string; photos: string }>) {
  return [
    "Draft a concise justification for each item of a roofing contractor's own scope of work.",
    "Use only the facts and photo notes given. Two to four sentences. Professional and specific.",
    "Do not discuss coverage, do not use the word negotiate, and do not demand payment.",
    "Return JSON only: {\"items\":[{\"id\":\"\",\"text\":\"\"}]}",
    JSON.stringify(items),
  ].join("\n");
}

export function photoMatchPrompt(input: {
  items: Array<{ id: string; description: string; ruleKey: string }>;
  photos: Array<{ id: string; caption: string; notes: string; component: string; tags: string[] }>;
}) {
  return [
    "Match job photos to scope items. A drip edge close-up belongs with drip edge. A pipe boot belongs with pipe jacks.",
    "Use only the ids provided. Return JSON only: {\"matches\":[{\"itemId\":\"\",\"photoIds\":[]}]}",
    "Leave photoIds empty when nothing supports the item.",
    JSON.stringify(input),
  ].join("\n");
}

export function photoAnalysisPrompt() {
  return [
    "Look at this roofing job photo and draft a note for the contractor.",
    "Return JSON only:",
    "{\"notes\":\"\",\"component\":\"drip_edge|shingles|ridge|hip|valley|eave|rake|pipe_jack|vent|flashing|step_flashing|skylight|chimney|satellite|solar|overview|other\",\"damage\":[\"hail\",\"wind_crease\",\"missing_shingles\",\"granule_loss\",\"damaged_vent\",\"damaged_flashing\",\"lifted\",\"wear\"],\"condition\":\"damaged|fair|good|unknown\"}",
    "notes is one to three sentences about what is visible: the component, visible damage, and condition.",
    "Do not invent damage that is not visible. Do not discuss insurance coverage.",
  ].join("\n");
}

export function accessoryPrompt(photoIds: string[]) {
  return [
    "These are overhead or drone photos of one roof, in the order given.",
    "Estimate a rough count of accessories that are actually visible. This is an estimate for the contractor to verify, not a measurement.",
    "Return JSON only: {\"items\":[{\"key\":\"pipeJacks|boxVents|turbines|ridgeVentLf|powerVents|exhaustCaps|skylights|chimneys|satelliteDishes|solarPanels\",\"count\":0,\"confidence\":0,\"photoIds\":[]}]}",
    "ridgeVentLf is approximate length in feet. confidence is 0 to 1. photoIds must be from this list:",
    photoIds.join(", "),
    "Use 0 when an accessory is not visible. Do not guess a count you cannot see.",
  ].join("\n");
}
