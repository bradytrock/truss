import { formatPhone } from "@/lib/format";

/** Copy on the red bar of a texted card link preview. The arrow is drawn beside it. */
export const CARD_PREVIEW_SAVE_LABEL = "Tap to save my contact";

const NAME_MAX_WIDTH = 640;
const COMPANY_MAX_WIDTH = 660;
const TITLE_MAX_WIDTH = 660;

export type CardPreviewSource = {
  available?: boolean;
  company?: { name?: string | null } | null;
  person?: {
    name?: string | null;
    title?: string | null;
    initials?: string | null;
    phone?: string | null;
    photoUrl?: string | null;
  } | null;
} | null;

export type CardPreviewContent = {
  available: boolean;
  company: string;
  name: string;
  title: string;
  initials: string;
  phone: string;
  photoUrl: string;
};

function clean(value: string | null | undefined) {
  return (value ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim();
}

function initialsFor(name: string, explicit: string) {
  const given = clean(explicit);
  if (given) return [...given].slice(0, 3).join("").toUpperCase();
  const parts = name.split(" ").filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => [...part][0] ?? "")
    .join("")
    .toUpperCase();
}

const MAX_PHOTO_BYTES = 5_000_000;

/** PNG, JPEG, GIF, or WebP from the file bytes. A lying Content-Type is ignored. */
export function cardPreviewPhotoMime(bytes: Uint8Array) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return "";
}

/**
 * Headshot safe to paint into the unfurl. A missing or non-image URL becomes ""
 * so the circle falls back to initials instead of a blank ring.
 */
export async function cardPreviewPhotoSrc(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(trimmed)) return trimmed;
  if (!/^https?:\/\//i.test(trimmed)) return "";
  try {
    const response = await fetch(trimmed, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return "";
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return "";
    const mime = cardPreviewPhotoMime(bytes);
    if (!mime) return "";
    return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return "";
  }
}

/** One line of ExtraBold type that fits the text column. */
export function cardPreviewNameSize(name: string) {
  const length = Math.max([...name].length, 1);
  const fitted = Math.floor(NAME_MAX_WIDTH / (length * 0.62));
  return Math.max(42, Math.min(112, fitted));
}

/** Uppercase company line. Tracking loosens only while the line still fits. */
export function cardPreviewCompanyType(company: string) {
  const length = Math.max([...company].length, 1);
  const width = (size: number, tracking: number) => length * size * 0.7 + Math.max(0, length - 1) * tracking;
  if (width(24, 1.4) <= COMPANY_MAX_WIDTH) return { fontSize: 24, letterSpacing: 1.4 };
  if (width(20, 0.8) <= COMPANY_MAX_WIDTH) return { fontSize: 20, letterSpacing: 0.8 };
  const fontSize = Math.max(16, Math.min(22, Math.floor(COMPANY_MAX_WIDTH / (length * 0.72))));
  return { fontSize, letterSpacing: 0.4 };
}

export function cardPreviewTitleSize(title: string) {
  const length = Math.max([...title].length, 1);
  const fitted = Math.floor(TITLE_MAX_WIDTH / (length * 0.52));
  return Math.max(28, Math.min(46, fitted));
}

/**
 * Words on the unfurl image for a digital card link.
 * Missing cards stay quiet: no save bar, no phone.
 */
export function cardPreviewContent(card: CardPreviewSource): CardPreviewContent {
  const company = clean(card?.company?.name).toUpperCase();
  const person = card?.available ? card.person : null;
  if (!person) {
    return {
      available: false,
      company,
      name: "This card isn’t available",
      title: "",
      initials: "",
      phone: "",
      photoUrl: "",
    };
  }

  const name = clean(person.name) || company || "Digital card";
  const phone = formatPhone(person.phone);
  return {
    available: true,
    company,
    name,
    title: clean(person.title),
    initials: initialsFor(name, person.initials ?? ""),
    phone: phone === "—" ? "" : phone,
    photoUrl: clean(person.photoUrl),
  };
}
