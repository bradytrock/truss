import type {
  ScopeCitation,
  ScopeMeasurementInput,
  ScopeRule,
  ScopeRuleKey,
  ShouldBeLine,
} from "./types.ts";
import { SCOPE_RULE_KEYS } from "./types.ts";

function cite(kind: ScopeCitation["kind"], source: string, text: string): ScopeCitation {
  return { kind, source, text };
}

function rule(partial: ScopeRule): ScopeRule {
  return partial;
}

/** Company-editable defaults. Quantities are computed in buildShouldBeScope, not guessed. */
export function defaultScopeRules(): ScopeRule[] {
  return [
    rule({
      key: "field_shingles",
      enabled: true,
      label: "Field shingles",
      code: "RFG|300",
      description: "Architectural laminate shingles",
      unit: "SQ",
      expectedMaterial: "architectural laminate",
      matchHints: ["architectural shingle", "laminate shingle", "composition shingle", "laminate comp", "field shingle"],
      rejectTerms: ["3-tab", "3 tab", "three tab"],
      companyPrice: null,
      citation: cite(
        "manufacturer",
        "Shingle manufacturer installation instructions",
        "Field shingles follow the measured squares plus the waste factor from the measurement report or the company standard.",
      ),
      params: { useMeasurementWaste: true, defaultWastePercent: 15 },
    }),
    rule({
      key: "starter",
      enabled: true,
      label: "Starter",
      code: "RFG|STRTR",
      description: "Starter strip",
      unit: "LF",
      expectedMaterial: "starter strip",
      matchHints: ["starter"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "manufacturer",
        "Shingle manufacturer installation instructions",
        "Starter is required along the eaves and, under the company standard, along the rakes.",
      ),
      params: { includeRakes: true },
    }),
    rule({
      key: "ridge_cap",
      enabled: true,
      label: "Ridge cap",
      code: "RFG|RIDGC",
      description: "Hip and ridge cap",
      unit: "LF",
      expectedMaterial: "hip and ridge cap",
      matchHints: ["ridge cap", "hip and ridge", "hip & ridge", "hip/ridge"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "manufacturer",
        "Shingle manufacturer hip and ridge instructions",
        "Hip and ridge cap covers the measured hip and ridge length.",
      ),
      params: {},
    }),
    rule({
      key: "drip_edge",
      enabled: true,
      label: "Drip edge",
      code: "RFG|DRIP",
      description: "Drip edge",
      unit: "LF",
      expectedMaterial: "drip edge",
      matchHints: ["drip edge", "drip"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "code",
        "IRC R905.2.8.5",
        "IRC R905.2.8.5 calls for a drip edge at the eaves and rakes of asphalt shingle roofs. This line is the measured length.",
      ),
      params: { wastePercent: 0 },
    }),
    rule({
      key: "ice_water_eaves",
      enabled: true,
      label: "Ice and water at eaves",
      code: "RFG|IWS",
      description: "Ice and water shield at eaves",
      unit: "SF",
      expectedMaterial: "ice and water shield",
      matchHints: ["ice and water", "ice & water", "ice barrier", "ice shield"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "code",
        "IRC R905.1.2",
        "Where the jurisdiction requires an ice barrier, IRC R905.1.2 applies at the eaves. The company standard uses a 6 ft width unless edited.",
      ),
      params: { widthFt: 6 },
    }),
    rule({
      key: "ice_water_valleys",
      enabled: true,
      label: "Ice and water in valleys",
      code: "RFG|IWSV",
      description: "Ice and water shield in valleys",
      unit: "SF",
      expectedMaterial: "ice and water shield",
      matchHints: ["ice and water", "ice & water", "valley"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "manufacturer",
        "Shingle manufacturer valley detail",
        "Valley ice and water follows the measured valley length at the company width, 6 ft unless edited.",
      ),
      params: { widthFt: 6 },
    }),
    rule({
      key: "underlayment",
      enabled: true,
      label: "Underlayment",
      code: "RFG|FELT",
      description: "Synthetic underlayment",
      unit: "SQ",
      expectedMaterial: "synthetic underlayment",
      matchHints: ["underlayment", "synthetic felt", "felt"],
      rejectTerms: ["15 lb", "15lb", "15#"],
      companyPrice: null,
      citation: cite(
        "code",
        "IRC R905.1.1",
        "Underlayment covers the waste-adjusted field squares. IRC R905.1.1 is the code citation the company records with this line.",
      ),
      params: { useMeasurementWaste: true, defaultWastePercent: 15 },
    }),
    rule({
      key: "step_flashing",
      enabled: true,
      label: "Step flashing",
      code: "RFG|STEP",
      description: "Step flashing",
      unit: "LF",
      expectedMaterial: "step flashing",
      matchHints: ["step flashing", "step flash"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "code",
        "IRC R905.2.8.3",
        "Step flashing follows the measured step-flashing length. IRC R905.2.8.3 is the code citation.",
      ),
      params: {},
    }),
    rule({
      key: "counter_flashing",
      enabled: true,
      label: "Counter flashing",
      code: "RFG|CFLG",
      description: "Counter flashing",
      unit: "LF",
      expectedMaterial: "counter flashing",
      matchHints: ["counter flashing", "counterflashing", "wall flashing"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company flashing standard",
        "Counter flashing follows the measured wall-flashing length on the report.",
      ),
      params: {},
    }),
    rule({
      key: "pipe_jacks",
      enabled: true,
      label: "Pipe jacks",
      code: "RFG|PIPE",
      description: "Pipe jack / boot",
      unit: "EA",
      expectedMaterial: "pipe jack",
      matchHints: ["pipe jack", "pipe boot", "lead jack", "pipe flashing"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "manufacturer",
        "Pipe flashing manufacturer instructions",
        "One pipe jack per penetration counted on the measurement report or the accepted overhead count.",
      ),
      params: {},
    }),
    rule({
      key: "vents",
      enabled: true,
      label: "Roof vents",
      code: "RFG|VENT",
      description: "Roof vent",
      unit: "EA",
      expectedMaterial: "roof vent",
      matchHints: ["roof vent", "static vent"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company ventilation standard",
        "Generic vent count is used only when specific vent accessories were not counted.",
      ),
      params: {},
    }),
    rule({
      key: "box_vents",
      enabled: true,
      label: "Box vents",
      code: "RFG|BVNT",
      description: "Box vent",
      unit: "EA",
      expectedMaterial: "box vent",
      matchHints: ["box vent", "turtle vent", "louver"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company ventilation standard", "Box vents follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "turbines",
      enabled: true,
      label: "Turbines",
      code: "RFG|TURB",
      description: "Turbine vent",
      unit: "EA",
      expectedMaterial: "turbine vent",
      matchHints: ["turbine"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company ventilation standard", "Turbines follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "ridge_vent",
      enabled: true,
      label: "Ridge vent",
      code: "RFG|RVNT",
      description: "Ridge vent",
      unit: "LF",
      expectedMaterial: "ridge vent",
      matchHints: ["ridge vent"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("manufacturer", "Ridge vent manufacturer instructions", "Ridge vent length follows the accepted overhead estimate."),
      params: {},
    }),
    rule({
      key: "power_vents",
      enabled: true,
      label: "Power vents",
      code: "RFG|PVNT",
      description: "Power vent",
      unit: "EA",
      expectedMaterial: "power vent",
      matchHints: ["power vent", "power attic"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company ventilation standard", "Power vents follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "exhaust_caps",
      enabled: true,
      label: "Exhaust caps",
      code: "RFG|EXHT",
      description: "Exhaust cap",
      unit: "EA",
      expectedMaterial: "exhaust cap",
      matchHints: ["exhaust cap", "dryer vent", "bath vent"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company accessory standard", "Exhaust caps follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "skylights",
      enabled: true,
      label: "Skylights",
      code: "RFG|SKYL",
      description: "Skylight",
      unit: "EA",
      expectedMaterial: "skylight",
      matchHints: ["skylight", "sky light"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("manufacturer", "Skylight manufacturer flashing kit", "Skylights follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "chimneys",
      enabled: true,
      label: "Chimneys",
      code: "RFG|CHIM",
      description: "Chimney flashing",
      unit: "EA",
      expectedMaterial: "chimney flashing",
      matchHints: ["chimney"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company chimney flashing standard", "Chimney count follows the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "satellite_dishes",
      enabled: true,
      label: "Satellite dishes",
      code: "RFG|DISH",
      description: "Detach and reset satellite dish",
      unit: "EA",
      expectedMaterial: "satellite dish",
      matchHints: ["satellite", "dish"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company detach-and-reset standard", "Satellite dishes follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "solar_panels",
      enabled: true,
      label: "Solar panels",
      code: "RFG|SOLR",
      description: "Detach and reset solar panel",
      unit: "EA",
      expectedMaterial: "solar panel",
      matchHints: ["solar panel", "solar"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite("company", "Company solar detach-and-reset standard", "Solar panels follow the accepted overhead count."),
      params: {},
    }),
    rule({
      key: "steep_charge",
      enabled: true,
      label: "Steep roof charge",
      code: "RFG|STEEP",
      description: "Steep roof charge",
      unit: "SQ",
      expectedMaterial: "",
      matchHints: ["steep", "high pitch", "7/12", "10/12"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company steep-roof labor standard",
        "A steep charge applies at 7/12 and above. 10/12 and above is recorded as the steeper tier. Pitch comes from the measurement report.",
      ),
      params: { minPitch: 7, severePitch: 10 },
    }),
    rule({
      key: "high_roof",
      enabled: true,
      label: "High roof charge",
      code: "RFG|HIGH",
      description: "Two-story roof charge",
      unit: "SQ",
      expectedMaterial: "",
      matchHints: ["2 story", "two story", "high roof", "story charge", "2-story"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company story-height labor standard",
        "A high-roof charge applies when the job is two stories or taller.",
      ),
      params: { minStories: 2 },
    }),
    rule({
      key: "tear_off",
      enabled: true,
      label: "Tear-off",
      code: "RFG|TEAR",
      description: "Tear off existing shingles",
      unit: "SQ",
      expectedMaterial: "",
      matchHints: ["tear off", "tear-off", "remove shingle", "remove laminate", "remove composition"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company tear-off standard",
        "Tear-off quantity is measured squares times the number of existing layers, without waste.",
      ),
      params: {},
    }),
    rule({
      key: "overhead_profit",
      enabled: true,
      label: "Overhead and profit",
      code: "O&P",
      description: "Overhead and profit",
      unit: "%",
      expectedMaterial: "",
      matchHints: ["overhead and profit", "overhead & profit", "o&p", "o & p"],
      rejectTerms: [],
      companyPrice: null,
      citation: cite(
        "company",
        "Company overhead and profit standard",
        "Overhead and profit is included when the scope has at least the company minimum number of components. Default is 10% overhead and 10% profit.",
      ),
      params: { overheadPercent: 10, profitPercent: 10, minComponents: 3 },
    }),
  ];
}

export function emptyMeasurements(partial?: Partial<ScopeMeasurementInput>): ScopeMeasurementInput {
  return {
    squares: 0,
    areaSqFt: 0,
    wastePercent: 0,
    pitchRise: 0,
    pitchSummary: "",
    stories: 1,
    ridgeLf: 0,
    hipLf: 0,
    valleyLf: 0,
    eaveLf: 0,
    rakeLf: 0,
    dripLf: 0,
    stepFlashingLf: 0,
    flashingLf: 0,
    pipeJacks: 0,
    vents: 0,
    boxVents: 0,
    turbines: 0,
    ridgeVentLf: 0,
    powerVents: 0,
    exhaustCaps: 0,
    skylights: 0,
    chimneys: 0,
    satelliteDishes: 0,
    solarPanels: 0,
    tearOffLayers: 1,
    penetrationSource: "none",
    reportLabel: "",
    ...partial,
  };
}

export function pitchRiseFromSummary(summary: string | null | undefined) {
  const match = String(summary ?? "").match(/(\d+(?:\.\d+)?)\s*\/\s*12/);
  if (!match) return 0;
  const rise = Number(match[1]);
  return Number.isFinite(rise) ? rise : 0;
}

export function isScopeRuleKey(value: string): value is ScopeRuleKey {
  return (SCOPE_RULE_KEYS as readonly string[]).includes(value);
}

function numParam(ruleItem: ScopeRule, key: string, fallback: number) {
  const value = ruleItem.params[key];
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(amount) ? amount : fallback;
}

function boolParam(ruleItem: ScopeRule, key: string, fallback: boolean) {
  const value = ruleItem.params[key];
  return typeof value === "boolean" ? value : fallback;
}

function roundQty(value: number, unit: string) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (unit === "EA" || unit === "%") return Math.round(value);
  return Math.round(value * 100) / 100;
}

function wastePercentFor(ruleItem: ScopeRule, input: ScopeMeasurementInput) {
  if (boolParam(ruleItem, "useMeasurementWaste", true) && input.wastePercent > 0) return input.wastePercent;
  return numParam(ruleItem, "defaultWastePercent", 15);
}

function withWaste(squares: number, wastePercent: number) {
  return squares * (1 + wastePercent / 100);
}

function feet(value: number) {
  return `${roundQty(value, "LF").toLocaleString("en-US")} ft`;
}

function lineFrom(
  ruleItem: ScopeRule,
  quantity: number,
  measurementLabel: string,
  measurementDetail: string,
  description = ruleItem.description,
  pricing: ShouldBeLine["pricing"] = "quantity",
): ShouldBeLine | null {
  const qty = roundQty(quantity, ruleItem.unit);
  if (qty <= 0) return null;
  return {
    ruleKey: ruleItem.key,
    code: ruleItem.code,
    description,
    unit: ruleItem.unit,
    quantity: qty,
    expectedMaterial: ruleItem.expectedMaterial,
    matchHints: ruleItem.matchHints,
    rejectTerms: ruleItem.rejectTerms,
    companyPrice: ruleItem.companyPrice,
    citation: ruleItem.citation,
    measurementLabel,
    measurementDetail,
    pricing,
  };
}

function specificVents(input: ScopeMeasurementInput) {
  return input.boxVents + input.turbines + input.powerVents + input.exhaustCaps > 0 || input.ridgeVentLf > 0;
}

/**
 * Deterministic should-be scope. Rules supply factors and citations.
 * Measurements supply the quantities. Nothing here is an AI guess.
 */
export function buildShouldBeScope(input: ScopeMeasurementInput, rules: ScopeRule[]): ShouldBeLine[] {
  const byKey = new Map(rules.map((item) => [item.key, item]));
  const lines: ShouldBeLine[] = [];
  const take = (key: ScopeRuleKey) => {
    const item = byKey.get(key);
    return item?.enabled ? item : null;
  };

  const field = take("field_shingles");
  const fieldWaste = field ? wastePercentFor(field, input) : 0;
  if (field) {
    const qty = withWaste(input.squares, fieldWaste);
    const built = lineFrom(
      field,
      qty,
      "Field squares",
      `${roundQty(input.squares, "SQ")} SQ measured, ${fieldWaste}% waste`,
    );
    if (built) lines.push(built);
  }

  const starter = take("starter");
  if (starter) {
    const includeRakes = boolParam(starter, "includeRakes", true);
    const qty = input.eaveLf + (includeRakes ? input.rakeLf : 0);
    const built = lineFrom(
      starter,
      qty,
      "Starter",
      includeRakes ? `Eaves ${feet(input.eaveLf)} + rakes ${feet(input.rakeLf)}` : `Eaves ${feet(input.eaveLf)}`,
    );
    if (built) lines.push(built);
  }

  const ridge = take("ridge_cap");
  if (ridge) {
    const built = lineFrom(ridge, input.ridgeLf + input.hipLf, "Hip and ridge", `Ridge ${feet(input.ridgeLf)} + hips ${feet(input.hipLf)}`);
    if (built) lines.push(built);
  }

  const drip = take("drip_edge");
  if (drip) {
    const base = input.dripLf > 0 ? input.dripLf : input.eaveLf + input.rakeLf;
    const waste = numParam(drip, "wastePercent", 0);
    const built = lineFrom(
      drip,
      base * (1 + waste / 100),
      "Drip edge",
      input.dripLf > 0 ? `Measured drip edge ${feet(input.dripLf)}` : `Eaves ${feet(input.eaveLf)} + rakes ${feet(input.rakeLf)}`,
    );
    if (built) lines.push(built);
  }

  const iceEave = take("ice_water_eaves");
  if (iceEave) {
    const width = numParam(iceEave, "widthFt", 6);
    const built = lineFrom(iceEave, input.eaveLf * width, "Ice and water at eaves", `${feet(input.eaveLf)} of eave × ${width} ft`);
    if (built) lines.push(built);
  }

  const iceValley = take("ice_water_valleys");
  if (iceValley) {
    const width = numParam(iceValley, "widthFt", 6);
    const built = lineFrom(iceValley, input.valleyLf * width, "Ice and water in valleys", `${feet(input.valleyLf)} of valley × ${width} ft`);
    if (built) lines.push(built);
  }

  const under = take("underlayment");
  if (under) {
    const waste = wastePercentFor(under, input);
    const built = lineFrom(under, withWaste(input.squares, waste), "Underlayment", `${roundQty(input.squares, "SQ")} SQ, ${waste}% waste`);
    if (built) lines.push(built);
  }

  const step = take("step_flashing");
  if (step) {
    const built = lineFrom(step, input.stepFlashingLf, "Step flashing", `Measured step flashing ${feet(input.stepFlashingLf)}`);
    if (built) lines.push(built);
  }

  const counter = take("counter_flashing");
  if (counter) {
    const built = lineFrom(counter, input.flashingLf, "Counter flashing", `Measured wall flashing ${feet(input.flashingLf)}`);
    if (built) lines.push(built);
  }

  const pipes = take("pipe_jacks");
  if (pipes) {
    const built = lineFrom(pipes, input.pipeJacks, "Pipe jacks", `${input.pipeJacks} counted (${input.penetrationSource})`);
    if (built) lines.push(built);
  }

  const genericVents = take("vents");
  if (genericVents && !specificVents(input)) {
    const built = lineFrom(genericVents, input.vents, "Roof vents", `${input.vents} counted`);
    if (built) lines.push(built);
  }

  const accessory: Array<[ScopeRuleKey, number, string]> = [
    ["box_vents", input.boxVents, "Box vents"],
    ["turbines", input.turbines, "Turbines"],
    ["ridge_vent", input.ridgeVentLf, "Ridge vent"],
    ["power_vents", input.powerVents, "Power vents"],
    ["exhaust_caps", input.exhaustCaps, "Exhaust caps"],
    ["skylights", input.skylights, "Skylights"],
    ["chimneys", input.chimneys, "Chimneys"],
    ["satellite_dishes", input.satelliteDishes, "Satellite dishes"],
    ["solar_panels", input.solarPanels, "Solar panels"],
  ];
  for (const [key, qty, label] of accessory) {
    const item = take(key);
    if (!item) continue;
    const built = lineFrom(item, qty, label, `${qty} from ${input.penetrationSource === "none" ? "the count" : input.penetrationSource}`);
    if (built) lines.push(built);
  }

  const steep = take("steep_charge");
  if (steep && input.squares > 0) {
    const minPitch = numParam(steep, "minPitch", 7);
    const severe = numParam(steep, "severePitch", 10);
    if (input.pitchRise >= minPitch) {
      const waste = fieldWaste || numParam(steep, "defaultWastePercent", 0);
      const tier = input.pitchRise >= severe ? `${severe}/12 and greater` : `${minPitch}/12 to under ${severe}/12`;
      const built = lineFrom(
        steep,
        withWaste(input.squares, waste),
        "Steep roof",
        `Predominant pitch ${input.pitchSummary || `${input.pitchRise}/12`} (${tier})`,
        `Steep roof charge, ${tier}`,
      );
      if (built) lines.push(built);
    }
  }

  const high = take("high_roof");
  if (high && input.squares > 0 && input.stories >= numParam(high, "minStories", 2)) {
    const waste = fieldWaste || 0;
    const built = lineFrom(
      high,
      withWaste(input.squares, waste),
      "Stories",
      `${input.stories} stories`,
      input.stories === 2 ? "Two-story roof charge" : `${input.stories}-story roof charge`,
    );
    if (built) lines.push(built);
  }

  const tear = take("tear_off");
  if (tear && input.tearOffLayers > 0) {
    const built = lineFrom(
      tear,
      input.squares * input.tearOffLayers,
      "Tear-off layers",
      `${roundQty(input.squares, "SQ")} SQ × ${input.tearOffLayers} layer${input.tearOffLayers === 1 ? "" : "s"}, no waste`,
      input.tearOffLayers > 1 ? `Tear off ${input.tearOffLayers} layers` : tear.description,
    );
    if (built) lines.push(built);
  }

  const op = take("overhead_profit");
  if (op) {
    const minComponents = numParam(op, "minComponents", 3);
    const percent = numParam(op, "overheadPercent", 10) + numParam(op, "profitPercent", 10);
    if (lines.length >= minComponents && percent > 0) {
      const built = lineFrom(
        op,
        percent,
        "Overhead and profit",
        `${lines.length} components, minimum ${minComponents}. ${numParam(op, "overheadPercent", 10)}% overhead + ${numParam(op, "profitPercent", 10)}% profit.`,
        "Overhead and profit",
        "percent",
      );
      if (built) lines.push(built);
    }
  }

  return lines;
}

function asStringList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
}

function asParams(value: unknown): ScopeRule["params"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const params: ScopeRule["params"] = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === "number" && Number.isFinite(raw)) params[key] = raw;
    else if (typeof raw === "boolean") params[key] = raw;
    else if (typeof raw === "string") params[key] = raw;
  }
  return params;
}

/** Overlay a saved company document onto the defaults so new rules still appear. */
export function parseScopeRules(value: unknown): ScopeRule[] {
  const defaults = defaultScopeRules();
  const saved = new Map<string, Record<string, unknown>>();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const key = typeof row.key === "string" ? row.key : "";
      if (isScopeRuleKey(key)) saved.set(key, row);
    }
  }
  return defaults.map((item) => {
    const row = saved.get(item.key);
    if (!row) return item;
    const citation = row.citation && typeof row.citation === "object" ? (row.citation as Record<string, unknown>) : {};
    const kind = citation.kind === "code" || citation.kind === "manufacturer" || citation.kind === "company" ? citation.kind : item.citation.kind;
    const companyPrice = typeof row.companyPrice === "number" && Number.isFinite(row.companyPrice) && row.companyPrice > 0 ? row.companyPrice : null;
    return {
      ...item,
      enabled: typeof row.enabled === "boolean" ? row.enabled : item.enabled,
      label: typeof row.label === "string" && row.label.trim() ? row.label.trim() : item.label,
      code: typeof row.code === "string" ? row.code.trim() : item.code,
      description: typeof row.description === "string" && row.description.trim() ? row.description.trim() : item.description,
      unit: typeof row.unit === "string" && row.unit.trim() ? row.unit.trim().toUpperCase() : item.unit,
      expectedMaterial: typeof row.expectedMaterial === "string" ? row.expectedMaterial.trim() : item.expectedMaterial,
      matchHints: asStringList(row.matchHints).length ? asStringList(row.matchHints) : item.matchHints,
      rejectTerms: Array.isArray(row.rejectTerms) ? asStringList(row.rejectTerms) : item.rejectTerms,
      companyPrice,
      citation: {
        kind,
        source: typeof citation.source === "string" && citation.source.trim() ? citation.source.trim() : item.citation.source,
        text: typeof citation.text === "string" && citation.text.trim() ? citation.text.trim() : item.citation.text,
      },
      params: { ...item.params, ...asParams(row.params) },
    };
  });
}
