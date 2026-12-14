import { lineAmount } from "@/lib/estimate-totals";
import {
  ESTIMATE_PACKAGES,
  gbbCardIdentity,
  gbbPriceNote,
  isClassicPackage,
  listEstimateOptions,
  parseLinePackage,
  recommendedOptionKey,
  type EstimateOption,
} from "@/lib/estimate-packages";
import { formatMoney } from "@/lib/format";
import { customerUnitLabel, lineHeading } from "@/lib/line-format";

/**
 * View model for the Good / Better / Best estimate PDF:
 * comparison cards, shared inclusions, and one priced section per option.
 */

export type GbbPdfTone = "plain" | "value" | "premium";

export type GbbPdfSpec = { label: string; value: string };

export type GbbPdfLine = {
  title: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
};

export type GbbPdfOption = {
  key: string;
  grade: string;
  product: string;
  /** Section heading on the line-item pages, e.g. "Landmark AR + Shadow Ridge". */
  detailTitle: string;
  total: number;
  tone: GbbPdfTone;
  /** "Best value" on the highlighted middle option. */
  badge: string | null;
  priceNote: string;
  priceNoteEmphasis: boolean;
  specs: GbbPdfSpec[];
  selectLabel: string;
  /** Short line under the grade on the check-one list. */
  subtitle: string;
  lines: GbbPdfLine[];
};

export type GbbPdfModel = {
  heading: string;
  roofing: boolean;
  squares: number | null;
  optionCount: number;
  included: string[];
  options: GbbPdfOption[];
};

type SourceLine = {
  title?: string | null;
  description?: string | null;
  quantity: number;
  unit?: string | null;
  unitCost: number;
  optional?: boolean | null;
  selected?: boolean | null;
  package?: string | null;
  groupName?: string | null;
  sortOrder?: number | null;
};

type Item = {
  title: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  category: string | null;
  sort: number;
};

const COUNT_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

const SPEC_PRIORITY = ["Hip & ridge", "Underlayment", "Fasteners", "Warranty", "Ventilation", "Decking"];

const INCLUDED_ORDER = [
  "Ice & water",
  "Starter",
  "Drip edge",
  "Valleys",
  "Touch-up",
  "Delivery",
  "Tear-off",
  "Decking",
  "Ventilation",
  "Warranty",
];

const BRAND = /^(?:certainteed|gaf|owens corning|tamko|iko|malarkey|atlas|tribuit|beacon\/qxo|beacon|qxo)\s+/i;

function countWord(count: number) {
  return COUNT_WORDS[count] ?? String(count);
}

function formatSquares(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatQty(value: number) {
  if (!Number.isFinite(value)) return "";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function pluralUnit(unit: string, qty: number) {
  const label = customerUnitLabel(unit);
  if (!label || Math.abs(qty) === 1) return label;
  if (label.toLowerCase() === "box") return "boxes";
  if (/s$/i.test(label)) return label;
  return `${label}s`;
}

/** Drop pack-size asides. Keep product marks like (IR). */
function productTitle(title: string) {
  return title
    .replace(/\((?=[^)]*(?:\d+\s*(?:lf|sq|ft|in)\b|hip|ridge))[^)]*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactTitle(title: string) {
  return productTitle(title).replace(BRAND, "").replace(/\s+/g, " ").trim();
}

function lineCategory(title: string, unit: string): string | null {
  const text = title.toLowerCase();
  const u = unit.toLowerCase();
  if (/ridge vent/.test(text)) return "Ventilation";
  if (/hip|ridge cap|xt-25|shadow ridge|cedar crest/.test(text)) return "Hip & ridge";
  if (/underlayment|\bfelt\b|synthetic/.test(text) && !/nail/.test(text)) return "Underlayment";
  if (/nail|fastener|staple/.test(text)) return "Fasteners";
  if (/ice\s*(?:&|and)\s*water/.test(text)) return "Ice & water";
  if (/starter/.test(text)) return "Starter";
  if (/drip edge/.test(text)) return "Drip edge";
  if (/valley/.test(text)) return "Valleys";
  if (/delivery/.test(text)) return "Delivery";
  if (/paint|caulk|sealant/.test(text)) return "Touch-up";
  if (/warranty/.test(text)) return "Warranty";
  if (/vent/.test(text)) return "Ventilation";
  if (/deck/.test(text)) return "Decking";
  if (/tear[-\s]?off/.test(text)) return "Tear-off";
  if (u === "sq" || u === "square" || u === "squares" || /shingle|landmark|duration|heritage|timberline|climateflex/.test(text)) {
    return "Shingles";
  }
  return null;
}

function fractionSize(title: string) {
  return title
    .replace(/(\d)\s+1\/2\b/g, "$1½")
    .replace(/(\d)\s+1\/4\b/g, "$1¼")
    .replace(/(\d)\s+3\/4\b/g, "$1¾")
    .replace(/(\d+(?:[¼½¾])?)\s*["”″]/g, '$1"');
}

function fastenerPhrase(items: Item[]) {
  const phrases = items.map((item) => {
    const sized = fractionSize(item.title);
    const size = sized.match(/(\d+(?:[¼½¾])?)"/);
    if (/coil/i.test(sized)) return size ? `${size[1]}" coil nails` : "Coil nails";
    if (/plastic cap|cap nail/i.test(sized)) return size ? `${size[1]}" plastic cap nails` : "Plastic cap nails";
    return compactTitle(item.title);
  });
  const coil = phrases.filter((phrase) => /coil/i.test(phrase));
  const caps = phrases.filter((phrase) => /cap/i.test(phrase));
  const rest = phrases.filter((phrase) => !/coil|cap/i.test(phrase));
  const capLabel = coil.length ? caps.map(() => "cap nails") : caps;
  return [...coil, ...capLabel, ...rest].join(" + ");
}

function hipRidgePhrase(title: string) {
  if (/xt-?25/i.test(title)) return "XT-25 3-tab cut caps";
  if (/shadow ridge/i.test(title)) return "Shadow Ridge accessory caps";
  if (/cedar crest/i.test(title)) {
    const inch = title.match(/(\d+)\s*(?:in(?:ch)?\b|["”″])/i);
    return inch ? `Cedar Crest ${inch[1]}" high-profile` : "Cedar Crest high-profile";
  }
  const compact = compactTitle(title).replace(/\bhip\s*(?:&|and)\s*ridge\b/i, "").replace(/\s+/g, " ").trim();
  return compact || "Hip and ridge";
}

function underlaymentPhrase(items: Item[]) {
  const qty = items.reduce((sum, item) => sum + item.quantity, 0);
  const name = items.some((item) => /synthetic/i.test(item.title)) ? "Synthetic" : compactTitle(items[0]?.title ?? "") || "Underlayment";
  const unit = pluralUnit(items[0]?.unit ?? "roll", qty) || "rolls";
  return `${name} · ${formatQty(qty)} ${unit}`;
}

function specPhrase(category: string, items: Item[]) {
  if (!items.length) return "";
  if (category === "Hip & ridge") return items.map((item) => hipRidgePhrase(item.title)).join(" + ");
  if (category === "Underlayment") return underlaymentPhrase(items);
  if (category === "Fasteners") return fastenerPhrase(items);
  return items.map((item) => compactTitle(item.title)).filter(Boolean).join(" + ");
}

function dripEdgePhrase(title: string) {
  const painted = /paint/i.test(title);
  const size = title.match(/(\d+)\s*["”″]?\s*[x×]\s*(\d+)\s*["”″]?/i);
  const sizeLabel = size ? `${size[1]}"×${size[2]}"` : "";
  return [painted ? "Painted" : "", sizeLabel, "drip edge"].filter(Boolean).join(" ");
}

function includedPhrase(category: string, items: Item[], allTitles: string) {
  switch (category) {
    case "Ice & water":
      return "Ice & water shield";
    case "Starter":
      return "Starter strip on all eaves";
    case "Drip edge":
      return dripEdgePhrase(items[0]?.title ?? "");
    case "Valleys":
      return "Metal valleys";
    case "Touch-up": {
      const paint = /paint/i.test(allTitles);
      const seal = /caulk|sealant/i.test(allTitles);
      if (paint && seal) return "Paint & sealant touch-up";
      if (seal) return "Sealant touch-up";
      return "Paint touch-up";
    }
    case "Delivery":
      return "Material delivery";
    case "Tear-off":
      return compactTitle(items[0]?.title ?? "") || "Tear-off";
    case "Underlayment":
      return items.some((item) => /synthetic/i.test(item.title)) ? "Synthetic underlayment" : "Underlayment";
    case "Fasteners":
      return "Fasteners";
    case "Hip & ridge":
      return "Hip and ridge";
    default:
      return compactTitle(items[0]?.title ?? "") || category;
  }
}

function toItem(line: SourceLine, index: number): Item | null {
  if (line.optional && !line.selected) return null;
  const title = lineHeading(line);
  if (!title) return null;
  const unit = String(line.unit ?? "");
  return {
    title,
    quantity: line.quantity,
    unit,
    rate: line.unitCost,
    amount: lineAmount(line),
    category: lineCategory(title, unit),
    sort: line.sortOrder ?? index,
  };
}

function itemsForOption(lines: SourceLine[], key: string) {
  const items: Item[] = [];
  lines.forEach((line, index) => {
    const pkg = parseLinePackage(line.package);
    if (pkg !== "" && pkg !== key) return;
    const item = toItem(line, index);
    if (item) items.push(item);
  });
  return items;
}

function isRoofing(name: string, items: Item[][]) {
  if (items.some((group) => group.some((item) => item.category === "Shingles" || item.unit.toLowerCase() === "sq"))) {
    return true;
  }
  const blob = [name, ...items.flat().map((item) => item.title)].join("\n");
  return /roof|shingle|underlayment|drip edge|flashing/i.test(blob);
}

function squaresOf(items: Item[][]) {
  const shingles = items.flat().filter((item) => {
    const unit = item.unit.toLowerCase();
    return (unit === "sq" || unit === "square" || unit === "squares") && item.quantity > 0;
  });
  if (!shingles.length) return null;
  return Math.max(...shingles.map((item) => item.quantity));
}

function pickProduct(items: Item[]) {
  const shingles = items.filter((item) => item.category === "Shingles");
  const pool = shingles.length ? shingles : items.filter((item) => item.category !== "Delivery" && item.category !== "Fasteners" && item.category !== "Touch-up");
  const source = pool.length ? pool : items;
  return [...source].sort((a, b) => b.amount - a.amount || a.sort - b.sort)[0] ?? null;
}

function ridgeAddOn(phrase: string) {
  if (/shadow ridge/i.test(phrase)) return "Shadow Ridge";
  if (/cedar crest/i.test(phrase)) return "Cedar Crest";
  if (/xt-25/i.test(phrase)) return "XT-25";
  const compact = phrase.replace(/\s+(cut caps|accessory caps|high-profile)$/i, "").trim();
  return compact.split(/\s+/).slice(0, 3).join(" ");
}

function checkSubtitle(product: string, specs: GbbPdfSpec[]) {
  const left = compactTitle(product);
  const ridge = specs.find((spec) => spec.label === "Hip & ridge");
  if (!ridge) return left;
  let right = ridge.value;
  if (/xt-25/i.test(right)) right = "XT-25 3-tab ridge";
  else if (/shadow ridge/i.test(right)) right = "Shadow Ridge caps";
  else if (/cedar crest/i.test(right)) {
    const inch = right.match(/(\d+)"/);
    right = inch ? `Cedar Crest ${inch[1]}" caps` : "Cedar Crest caps";
  }
  return `${left} · ${right}`;
}

function displayOptions(options: EstimateOption[], totalFor: (key: string) => number) {
  if (options.length > 0 && options.every((option) => isClassicPackage(option.key))) {
    return [...options].sort(
      (a, b) => ESTIMATE_PACKAGES.indexOf(a.key as (typeof ESTIMATE_PACKAGES)[number]) - ESTIMATE_PACKAGES.indexOf(b.key as (typeof ESTIMATE_PACKAGES)[number]),
    );
  }
  return [...options].sort((a, b) => totalFor(a.key) - totalFor(b.key) || a.key.localeCompare(b.key));
}

function toneFor(key: string, ordered: EstimateOption[], totalFor: (key: string) => number): GbbPdfTone {
  if (ordered.length < 2) return "plain";
  if (key === "good") return "plain";
  if (key === "better") return "value";
  if (key === "best") return "premium";
  const recommended = recommendedOptionKey(ordered);
  if (recommended && key === recommended) return "value";
  let cheapest = ordered[0]!;
  let dearest = ordered[0]!;
  for (const option of ordered) {
    if (totalFor(option.key) < totalFor(cheapest.key)) cheapest = option;
    if (totalFor(option.key) > totalFor(dearest.key)) dearest = option;
  }
  if (key === dearest.key && key !== cheapest.key) return "premium";
  return "plain";
}

function priceNoteFor(
  tone: GbbPdfTone,
  key: string,
  product: string,
  items: Item[],
  ordered: EstimateOption[],
  totalFor: (key: string) => number,
) {
  const note = gbbPriceNote(key, ordered, totalFor);
  const tagline = gbbCardIdentity(key, [], ordered.find((option) => option.key === key)?.name).tagline;
  if (!note || note.kind === "start") return { text: "Starting option", emphasis: false };
  if (tone === "value" && note.kind === "delta") {
    return { text: `Only ${formatMoney(note.amount)} more than ${note.versus}`, emphasis: true };
  }
  const blob = `${product} ${items.map((item) => item.title).join(" ")}`;
  if (tone === "premium" && /impact|class\s*4|\(ir\)|climateflex/i.test(blob)) {
    return { text: "Impact-resistant upgrade", emphasis: false };
  }
  if (tone === "plain") return { text: "Starting option", emphasis: false };
  return { text: tagline, emphasis: false };
}

export function gbbPdfHeading(intro: string | null | undefined, roofing: boolean) {
  const text = String(intro ?? "").trim();
  if (text) {
    const parts = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (parts.length >= 2 && parts[0]!.length <= 72) return parts[0]!;
  }
  return roofing ? "Choose your roof" : "Choose your option";
}

export function gbbPdfLede(input: {
  intro?: string | null;
  count: number;
  squares: number | null;
  roofing: boolean;
  page: number;
}) {
  const text = String(input.intro ?? "").trim();
  let custom = "";
  if (text) {
    const parts = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    custom = parts.length >= 2 && parts[0]!.length <= 72 ? parts.slice(1).join(" ") : text;
  }
  const check = `check one on page ${input.page}`;
  if (custom) {
    if (/check one on page \d+/i.test(custom)) return custom;
    return `${custom} Each price is the full amount for that option - ${check}.`;
  }
  const word = countWord(input.count);
  const systems = input.roofing || input.squares != null;
  const noun = systems ? (input.count === 1 ? "system" : "systems") : input.count === 1 ? "option" : "options";
  const scope = input.squares != null ? ` for your ${formatSquares(input.squares)}-square roof` : "";
  return `${word} complete ${noun}${scope}. Each price is the full amount for that option - ${check}.`;
}

export function gbbReviewCue(input: { termsStart: number | null; termsEnd: number | null; signPage: number }) {
  const sign = `sign on page ${input.signPage} ->`;
  if (input.termsStart && input.termsEnd && input.termsEnd > input.termsStart) {
    return `Review terms on pages ${input.termsStart}-${input.termsEnd}, then ${sign}`;
  }
  if (input.termsStart) return `Review terms on page ${input.termsStart}, then ${sign}`;
  return `Sign on page ${input.signPage} ->`;
}

export function gbbAuthorizationCopy(companyName: string, selectionPage: number) {
  const name = companyName.trim() || "the contractor";
  return `By signing below I authorize ${name} to perform the work described in this estimate for the option checked on page ${selectionPage}. I have read and agree to the terms on the preceding pages.`;
}

export function buildGbbPdfModel(input: {
  estimateName?: string | null;
  intro?: string | null;
  lines: SourceLine[];
  totalFor: (key: string) => number;
}): GbbPdfModel {
  const options = listEstimateOptions(input.lines);
  const ordered = displayOptions(options, input.totalFor);
  const groups = new Map(ordered.map((option) => [option.key, itemsForOption(input.lines, option.key)]));
  const grouped = ordered.map((option) => groups.get(option.key) ?? []);
  const roofing = isRoofing(input.estimateName ?? "", grouped);
  const squares = squaresOf(grouped);
  const categories = new Set<string>();
  for (const items of grouped) {
    for (const item of items) {
      if (item.category) categories.add(item.category);
    }
  }
  const allTitles = grouped.flat().map((item) => item.title).join("\n");
  const phraseFor = (category: string, items: Item[]) =>
    SPEC_PRIORITY.includes(category) ? specPhrase(category, items) : includedPhrase(category, items, allTitles);

  const differing = [...categories].filter((category) => {
    if (category === "Shingles") return false;
    const phrases = grouped.map((items) => phraseFor(category, items.filter((item) => item.category === category)));
    return new Set(phrases).size > 1;
  });
  const specLabels = [
    ...SPEC_PRIORITY.filter((label) => differing.includes(label)),
    ...differing.filter((label) => !SPEC_PRIORITY.includes(label) && !INCLUDED_ORDER.includes(label)),
  ].slice(0, 3);

  const included = [...categories]
    .filter((category) => category !== "Shingles" && !specLabels.includes(category))
    .filter((category) => grouped.every((items) => items.some((item) => item.category === category)))
    .sort((a, b) => {
      const ai = INCLUDED_ORDER.indexOf(a);
      const bi = INCLUDED_ORDER.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b);
    })
    .map((category) => {
      const sample = grouped.flat().filter((item) => item.category === category);
      return includedPhrase(category, sample, allTitles);
    })
    .filter(Boolean);

  const uncategorized = new Map<string, { title: string; count: number }>();
  for (const items of grouped) {
    const seen = new Set<string>();
    for (const item of items) {
      if (item.category) continue;
      const key = item.title.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const current = uncategorized.get(key) ?? { title: compactTitle(item.title) || item.title, count: 0 };
      current.count += 1;
      uncategorized.set(key, current);
    }
  }
  for (const item of uncategorized.values()) {
    if (item.count === ordered.length && item.title) included.push(item.title);
  }

  return {
    heading: gbbPdfHeading(input.intro, roofing),
    roofing,
    squares,
    optionCount: ordered.length,
    included: [...new Set(included)],
    options: ordered.map((option) => {
      const items = groups.get(option.key) ?? [];
      const productItem = pickProduct(items);
      const product = productTitle(productItem?.title ?? option.name);
      const tone = toneFor(option.key, ordered, input.totalFor);
      const specs = specLabels
        .map((label) => ({
          label,
          value: specPhrase(label, items.filter((item) => item.category === label)),
        }))
        .filter((spec) => spec.value);
      const ridge = specs.find((spec) => spec.label === "Hip & ridge");
      const addOn = tone !== "plain" && ridge ? ridgeAddOn(ridge.value) : "";
      const detailTitle = addOn && !product.toLowerCase().includes(addOn.toLowerCase()) ? `${product} + ${addOn}` : product;
      const note = priceNoteFor(tone, option.key, product, items, ordered, input.totalFor);
      const lines = [...items]
        .sort((a, b) => b.amount - a.amount || a.sort - b.sort || a.title.localeCompare(b.title))
        .map((item) => ({
          title: item.title,
          quantity: item.quantity,
          unit: item.unit,
          rate: item.rate,
          amount: item.amount,
        }));
      return {
        key: option.key,
        grade: option.name,
        product,
        detailTitle,
        total: input.totalFor(option.key),
        tone,
        badge: tone === "value" ? "Best value" : null,
        priceNote: note.text,
        priceNoteEmphasis: note.emphasis,
        specs,
        selectLabel: `Select ${option.name}`,
        subtitle: checkSubtitle(product, specs),
        lines,
      };
    }),
  };
}
