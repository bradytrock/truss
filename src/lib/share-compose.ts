/** Editable text and email for a proposal send. Tokens survive “Save as template”. */

export type ShareComposeTokens = {
  name: string;
  address: string;
  number: string;
  link: string;
  company: string;
};

export type SavedShareTemplate = {
  id: string;
  label: string;
  text: string;
  /** Headline, a blank line, then the email paragraph. */
  email: string;
  subject: string;
};

const STORAGE_KEY = "truss.estimate-send-templates";

export function fillShareTokens(template: string, tokens: ShareComposeTokens) {
  return template
    .replaceAll("{{name}}", tokens.name)
    .replaceAll("{{address}}", tokens.address)
    .replaceAll("{{number}}", tokens.number)
    .replaceAll("{{link}}", tokens.link)
    .replaceAll("{{company}}", tokens.company);
}

export function tokenizeShareDraft(text: string, tokens: ShareComposeTokens) {
  const pairs: Array<[string, string]> = [
    [tokens.link, "{{link}}"],
    [tokens.address, "{{address}}"],
    [tokens.company, "{{company}}"],
    [tokens.number, "{{number}}"],
    [tokens.name, "{{name}}"],
  ];
  const usable = pairs
    .map(([value, token]) => [value.trim(), token] as const)
    .filter(([value, token]) => {
      if (token === "{{link}}") return value.length >= 8;
      if (token === "{{name}}") return value.length >= 2 && value.toLowerCase() !== "there";
      return value.length >= 3;
    })
    .sort((a, b) => b[0].length - a[0].length);
  let next = text;
  for (const [value, token] of usable) {
    next = next.split(value).join(token);
  }
  return next;
}

export function builtInShareTemplate(id: string): { text: string; email: string } | null {
  if (id === "short") {
    return {
      text: "Your roofing proposal is ready: {{link}}",
      email:
        "Hi {{name}}, your estimate from {{company}} is ready.\n\nYour roofing proposal is ready. Review it and sign from your phone.",
    };
  }
  if (id === "questions") {
    return {
      text: "Hi {{name}}, your proposal for {{address}} is ready. Reply here with any questions.\n{{link}}",
      email:
        "Hi {{name}}, your estimate from {{company}} is ready.\n\nYour proposal for {{address}} is ready. Reply if you have questions, or review and sign from your phone.",
    };
  }
  return null;
}

export function splitShareEmailDraft(value: string) {
  const trimmed = value.replace(/\r\n/g, "\n").trim();
  const gap = trimmed.indexOf("\n\n");
  if (gap === -1) return { headline: "", message: trimmed };
  return {
    headline: trimmed.slice(0, gap).trim(),
    message: trimmed.slice(gap + 2).trim(),
  };
}

export function joinShareEmailDraft(headline: string, message: string) {
  const head = headline.trim();
  const body = message.trim();
  if (head && body) return `${head}\n\n${body}`;
  return head || body;
}

/** Swap a recipient’s first name without rewriting it inside other words. */
export function personalizeShareDraft(draft: string, fromName: string, toName: string) {
  const from = fromName.trim();
  const to = toName.trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase() || from.toLowerCase() === "there") return draft;
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return draft.replace(new RegExp(`\\b${escaped}\\b`, "g"), to);
}

export function outboundShareText(input: {
  message: string;
  fromUrl: string;
  toUrl: string;
  pmNote?: string;
  includePmNote?: boolean;
  omitPmFromText?: boolean;
}) {
  const toUrl = input.toUrl.trim();
  const fromUrl = input.fromUrl.trim();
  let content = input.message;
  if (fromUrl && toUrl && fromUrl !== toUrl) content = content.replaceAll(fromUrl, toUrl);
  content = content.trim();
  const note = input.pmNote?.trim() ?? "";
  if (input.includePmNote && !input.omitPmFromText && note && !content.includes(note)) {
    if (toUrl && content.includes(toUrl)) {
      const at = content.indexOf(toUrl);
      content = [content.slice(0, at).trim(), note, content.slice(at).trim()].filter(Boolean).join("\n\n");
    } else {
      content = [content, note].filter(Boolean).join("\n\n");
    }
  }
  return content;
}

export function composeShareEmail(input: {
  headline: string;
  message: string;
  pmNote?: string;
  includePmNote?: boolean;
}) {
  const headline = input.headline.trim();
  let message = input.message.trim();
  const note = input.pmNote?.trim() ?? "";
  if (input.includePmNote && note && !message.includes(note)) {
    message = [message, note].filter(Boolean).join("\n\n");
  }
  return { headline, message };
}

export function sharePreviewHost(url: string, website = "") {
  const site = website
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./i, "");
  try {
    const host = new URL(url).hostname.replace(/^www\./i, "");
    if (host && !/^(localhost|127\.0\.0\.1)$/i.test(host)) return host;
  } catch {
    // The share link is not a URL yet. Fall back to the company site.
  }
  return site;
}

export function parseSavedShareTemplates(raw: unknown): SavedShareTemplate[] {
  if (!Array.isArray(raw)) return [];
  const templates: SavedShareTemplate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    const label = typeof row.label === "string" ? row.label.trim() : "";
    if (!id || !label) continue;
    templates.push({
      id,
      label: label.slice(0, 32),
      text: typeof row.text === "string" ? row.text : "",
      email: typeof row.email === "string" ? row.email : "",
      subject: typeof row.subject === "string" ? row.subject : "",
    });
    if (templates.length >= 8) break;
  }
  return templates;
}

export function readSavedShareTemplates(): SavedShareTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    return parseSavedShareTemplates(JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null"));
  } catch {
    return [];
  }
}

export function writeSavedShareTemplates(templates: SavedShareTemplate[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(templates.slice(0, 8)));
}
