export const SUPPLIER_PROVIDERS = ["abc_supply", "srs_roof_hub", "beacon_pro"] as const;
export type SupplierProvider = (typeof SUPPLIER_PROVIDERS)[number];

export type SupplierCredentialField = {
  key: "accountNumber" | "branch" | "username" | "apiKey";
  label: string;
  kind: "text" | "password";
  required: boolean;
  help: string;
};

export type SupplierProviderDefinition = {
  id: SupplierProvider;
  name: string;
  shortName: string;
  mark: string;
  href: string;
  detail: string;
  emptyState: string;
  partnerNeeds: string[];
  credentials: SupplierCredentialField[];
  /** Vendor name fragments used to match QuickBooks / order supplier names. */
  vendorHints: string[];
  /** Live portal submit is not wired until Brady has a partner account. */
  apiReady: boolean;
};

export const SUPPLIER_PROVIDER_DEFINITIONS: SupplierProviderDefinition[] = [
  {
    id: "abc_supply",
    name: "ABC Supply",
    shortName: "ABC",
    mark: "ABC",
    href: "/settings/integrations/abc-supply",
    detail: "Push material orders into ABC Supply for the job account and branch.",
    emptyState:
      "Orders still email the PDF. Connect an ABC Supply partner account when Brady has credentials, then orders for ABC vendors can submit in their portal.",
    partnerNeeds: [
      "ABC Supply customer / account number for this company",
      "Preferred branch location (city or branch code)",
      "ABC eBusiness or partner API username",
      "API key or password from ABC Supply partnership / IT",
      "Confirmation that API ordering is enabled for this account (not just portal login)",
    ],
    credentials: [
      {
        key: "accountNumber",
        label: "Account number",
        kind: "text",
        required: true,
        help: "The ABC customer account this office orders under.",
      },
      {
        key: "branch",
        label: "Branch",
        kind: "text",
        required: false,
        help: "Default branch or city when the order does not override it.",
      },
      {
        key: "username",
        label: "Username",
        kind: "text",
        required: true,
        help: "eBusiness / partner portal username.",
      },
      {
        key: "apiKey",
        label: "API key or password",
        kind: "password",
        required: true,
        help: "Partner API secret. Stored for this company only.",
      },
    ],
    vendorHints: ["abc supply", "abc"],
    apiReady: false,
  },
  {
    id: "srs_roof_hub",
    name: "SRS / Roof Hub",
    shortName: "SRS",
    mark: "SRS",
    href: "/settings/integrations/srs-roof-hub",
    detail: "Send material lists through SRS Roof Hub once the dealer account is linked.",
    emptyState:
      "Orders still email the PDF. Save SRS Roof Hub credentials when available; live submit stays off until the partner API is approved.",
    partnerNeeds: [
      "SRS Distribution dealer / account number",
      "Roof Hub branch or location code",
      "Roof Hub username for this office",
      "API key or client secret from SRS / Roof Hub partner onboarding",
      "Written OK from SRS that this CRM may place orders (not browser-only login)",
    ],
    credentials: [
      {
        key: "accountNumber",
        label: "Account number",
        kind: "text",
        required: true,
        help: "SRS dealer account number.",
      },
      {
        key: "branch",
        label: "Branch / location",
        kind: "text",
        required: false,
        help: "Default Roof Hub branch for will-call or delivery.",
      },
      {
        key: "username",
        label: "Username",
        kind: "text",
        required: true,
        help: "Roof Hub login for this company.",
      },
      {
        key: "apiKey",
        label: "API key",
        kind: "password",
        required: true,
        help: "Partner API key from SRS onboarding.",
      },
    ],
    vendorHints: ["srs", "roof hub", "roofhub", "srs distribution"],
    apiReady: false,
  },
  {
    id: "beacon_pro",
    name: "Beacon PRO+",
    shortName: "Beacon",
    mark: "B",
    href: "/settings/integrations/beacon-pro",
    detail: "Place orders in Beacon PRO+ for matching Beacon Roofing Supply vendors.",
    emptyState:
      "Orders still email the PDF. Connect Beacon PRO+ when Brady has an API-enabled account; until then the empty state stays honest.",
    partnerNeeds: [
      "Beacon customer account number",
      "Default branch / PRO+ location",
      "Beacon PRO+ username",
      "API key or OAuth client credentials from Beacon partnership",
      "Confirmation PRO+ ordering API is enabled (portal login alone is not enough)",
    ],
    credentials: [
      {
        key: "accountNumber",
        label: "Account number",
        kind: "text",
        required: true,
        help: "Beacon customer account.",
      },
      {
        key: "branch",
        label: "Branch",
        kind: "text",
        required: false,
        help: "Default PRO+ branch for this office.",
      },
      {
        key: "username",
        label: "Username",
        kind: "text",
        required: true,
        help: "Beacon PRO+ username.",
      },
      {
        key: "apiKey",
        label: "API key",
        kind: "password",
        required: true,
        help: "Partner API secret for PRO+ ordering.",
      },
    ],
    vendorHints: ["beacon", "beacon roofing", "beacon pro"],
    apiReady: false,
  },
];

export type SupplierConnectionPublic = {
  provider: SupplierProvider;
  accountNumber: string;
  branch: string;
  username: string;
  apiKeyHint: string;
  notes: string;
  linked: boolean;
  linkedAt: string | null;
  linkedBy: string;
  updatedAt: string | null;
};

export function supplierProviderDefinition(id: string | null | undefined) {
  return SUPPLIER_PROVIDER_DEFINITIONS.find((item) => item.id === id) ?? null;
}

export function parseSupplierProvider(value: unknown): SupplierProvider | null {
  return SUPPLIER_PROVIDERS.includes(value as SupplierProvider) ? (value as SupplierProvider) : null;
}

export function matchSupplierProvider(vendor: string) {
  const key = vendor.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return null;
  for (const provider of SUPPLIER_PROVIDER_DEFINITIONS) {
    if (provider.vendorHints.some((hint) => key === hint || key.includes(hint))) {
      return provider;
    }
  }
  return null;
}

export function supplierConnectionReady(connection: Pick<SupplierConnectionPublic, "linked"> | null | undefined) {
  return Boolean(connection?.linked);
}

/** What the material-order writer should say about portal submit for this vendor. */
export function supplierSubmitState(input: {
  vendor: string;
  connection?: SupplierConnectionPublic | null;
}) {
  const provider = matchSupplierProvider(input.vendor);
  if (!provider) {
    return {
      provider: null,
      mode: "email" as const,
      message: "Orders email the PDF to the supplier.",
    };
  }
  if (!supplierConnectionReady(input.connection)) {
    return {
      provider,
      mode: "email" as const,
      message: `${provider.shortName} is not connected. Orders email the PDF. Connect it under Settings → Integrations when credentials are ready.`,
    };
  }
  if (!provider.apiReady) {
    return {
      provider,
      mode: "email_until_api" as const,
      message: `${provider.name} credentials are saved, but live portal submit is waiting on partner API access. Orders still email the PDF.`,
    };
  }
  return {
    provider,
    mode: "api" as const,
    message: `Submit through ${provider.name}.`,
  };
}

export function supplierCredentialGaps(
  definition: SupplierProviderDefinition,
  values: Partial<Record<SupplierCredentialField["key"], string>>,
) {
  return definition.credentials
    .filter((field) => field.required && !(values[field.key] ?? "").trim())
    .map((field) => field.label);
}

export const SUPPLIER_CONNECTIONS_SQL = "supabase/migrations/20261207130000_supplier_connections.sql";

export function missingSupplierConnectionsMessage() {
  return `Saved in this browser. Run ${SUPPLIER_CONNECTIONS_SQL} in the SQL editor (or a fresh bootstrap) so supplier portal credentials persist for the office.`;
}

export function isMissingSupplierConnections(error: { message?: string; code?: string } | null | undefined) {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const code = (error.code ?? "").toLowerCase();
  const mentions =
    message.includes("supplier_connections") || message.includes("supplier_connection");
  return (
    (code === "pgrst205" && mentions) ||
    ((message.includes("schema cache") || message.includes("could not find the") || message.includes("does not exist")) &&
      mentions)
  );
}
