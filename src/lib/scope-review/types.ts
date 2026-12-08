export const SCOPE_RULE_KEYS = [
  "field_shingles",
  "starter",
  "ridge_cap",
  "drip_edge",
  "ice_water_eaves",
  "ice_water_valleys",
  "underlayment",
  "step_flashing",
  "counter_flashing",
  "pipe_jacks",
  "vents",
  "box_vents",
  "turbines",
  "ridge_vent",
  "power_vents",
  "exhaust_caps",
  "skylights",
  "chimneys",
  "satellite_dishes",
  "solar_panels",
  "steep_charge",
  "high_roof",
  "tear_off",
  "overhead_profit",
] as const;

export type ScopeRuleKey = (typeof SCOPE_RULE_KEYS)[number];

export type CitationKind = "code" | "manufacturer" | "company";

export type ScopeCitation = {
  kind: CitationKind;
  source: string;
  text: string;
};

export type ScopeRule = {
  key: ScopeRuleKey;
  enabled: boolean;
  label: string;
  code: string;
  description: string;
  unit: string;
  expectedMaterial: string;
  matchHints: string[];
  rejectTerms: string[];
  companyPrice: number | null;
  citation: ScopeCitation;
  params: Record<string, number | boolean | string>;
};

export type ScopeMeasurementInput = {
  squares: number;
  areaSqFt: number;
  wastePercent: number;
  pitchRise: number;
  pitchSummary: string;
  stories: number;
  ridgeLf: number;
  hipLf: number;
  valleyLf: number;
  eaveLf: number;
  rakeLf: number;
  dripLf: number;
  stepFlashingLf: number;
  flashingLf: number;
  pipeJacks: number;
  vents: number;
  boxVents: number;
  turbines: number;
  ridgeVentLf: number;
  powerVents: number;
  exhaustCaps: number;
  skylights: number;
  chimneys: number;
  satelliteDishes: number;
  solarPanels: number;
  tearOffLayers: number;
  /** Where penetrations and accessory counts came from. */
  penetrationSource: "measurement" | "ai_accepted" | "user" | "none";
  reportLabel: string;
};

export type ShouldBeLine = {
  ruleKey: ScopeRuleKey;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  expectedMaterial: string;
  matchHints: string[];
  rejectTerms: string[];
  companyPrice: number | null;
  citation: ScopeCitation;
  measurementLabel: string;
  measurementDetail: string;
  /** Percent of other priced gaps. Quantity is the percent points (10 + 10 = 20). */
  pricing: "quantity" | "percent";
};

export type CarrierScopeLine = {
  id: string;
  code: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  total: number | null;
  rcv: number;
  acv: number;
  depreciation: number;
  op: boolean;
};

export type GapFlag = "missing" | "short" | "wrong_material" | "ok";
export type PriceSource = "carrier" | "company" | "blank";
export type ItemStatus = "outstanding" | "partial" | "approved" | "excluded";
export type JustificationOrigin = "template" | "ai" | "edited";
export type PhotoMatchState = "suggested" | "confirmed" | "none";

export type ScopeGap = {
  id: string;
  ruleKey: ScopeRuleKey;
  lineType: string;
  code: string;
  description: string;
  unit: string;
  shouldQty: number;
  carrierQty: number;
  requestedQty: number;
  approvedQty: number;
  unitPrice: number | null;
  priceSource: PriceSource;
  carrierMaterial: string;
  expectedMaterial: string;
  flag: GapFlag;
  included: boolean;
  status: ItemStatus;
  justification: string;
  justificationOrigin: JustificationOrigin;
  citation: ScopeCitation;
  measurementLabel: string;
  measurementDetail: string;
  photoIds: string[];
  photoMatch: PhotoMatchState;
  requestedAmount: number | null;
  approvedAmount: number | null;
  recoveredAmount: number;
};

export type GapSummary = {
  included: number;
  requested: number;
  unpriced: number;
  approved: number;
  recovered: number;
};
