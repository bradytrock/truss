/**
 * Calendar location search.
 * A client or homeowner name links the event to that person's job.
 * An address is saved on the event, and links the job when the address is a jobsite.
 */

const MIN_QUERY = 2;

const STREET_SUFFIX: Record<string, string> = {
  street: "st",
  st: "st",
  avenue: "ave",
  ave: "ave",
  av: "ave",
  boulevard: "blvd",
  blvd: "blvd",
  drive: "dr",
  dr: "dr",
  road: "rd",
  rd: "rd",
  lane: "ln",
  ln: "ln",
  court: "ct",
  ct: "ct",
  place: "pl",
  pl: "pl",
  trail: "trl",
  trl: "trl",
  terrace: "ter",
  ter: "ter",
  circle: "cir",
  cir: "cir",
  parkway: "pkwy",
  pkwy: "pkwy",
  highway: "hwy",
  hwy: "hwy",
  way: "way",
};

export type EventLocationJob = {
  id: string;
  name: string;
  clientId: string | null;
  primaryContactId: string | null;
  relatedContactIds?: string[];
  street?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  location?: string;
  deletedAt?: string | null;
};

export type EventLocationParty = {
  id: string;
  name: string;
};

export type EventLocationPlace = {
  jobId: string;
  clientId: string | null;
  /** Homeowner, company, and other people on the job. */
  names: string[];
  clientName: string;
  jobName: string;
  address: string;
  street: string;
  city: string;
};

export type EventLocationSuggestion = {
  key: string;
  kind: "job" | "address";
  title: string;
  subtitle: string;
  location: string;
  jobId: string | null;
  clientId: string | null;
};

export type ResolvedEventLink = {
  jobId: string;
  clientId: string | null;
  /** Jobsite to store when the typed text is a name or a partial address. */
  location: string | null;
};

type RankedPlace = {
  place: EventLocationPlace;
  nameScore: number;
  addressScore: number;
  title: string;
};

export function eventLocationPlaces(input: {
  jobs: EventLocationJob[];
  clients: EventLocationParty[];
  contacts: EventLocationParty[];
}): EventLocationPlace[] {
  const clientName = new Map(input.clients.map((client) => [client.id, client.name.trim()]));
  const contactName = new Map(input.contacts.map((contact) => [contact.id, contact.name.trim()]));
  const places: EventLocationPlace[] = [];

  for (const job of input.jobs) {
    if (job.deletedAt) continue;
    const primary = job.primaryContactId ? (contactName.get(job.primaryContactId) ?? "") : "";
    const company = job.clientId ? (clientName.get(job.clientId) ?? "") : "";
    const related = (job.relatedContactIds ?? [])
      .map((id) => contactName.get(id) ?? "")
      .filter(Boolean);
    const address = siteAddress(job);
    const street = job.street?.trim() || address.split(",")[0]?.trim() || "";
    places.push({
      jobId: job.id,
      clientId: job.clientId,
      names: unique([primary, company, ...related]),
      clientName: primary || company || job.name.trim(),
      jobName: job.name.trim(),
      address,
      street,
      city: job.city?.trim() || "",
    });
  }

  return places;
}

export function searchEventLocations(query: string, places: EventLocationPlace[]): EventLocationSuggestion[] {
  return rankPlaces(query, places)
    .slice(0, 6)
    .map((hit) => toSuggestion(hit));
}

export function resolveTypedEventLink(query: string, places: EventLocationPlace[]): ResolvedEventLink | null {
  const ranked = rankPlaces(query, places);
  const best = ranked[0];
  if (!best) return null;
  const bestScore = Math.max(best.nameScore, best.addressScore);
  if (bestScore < 78) return null;
  const second = ranked[1];
  if (second && Math.max(second.nameScore, second.addressScore) >= bestScore - 8) return null;

  const typed = norm(query);
  const wholeWord =
    typed.includes(" ") ||
    bestScore >= 100 ||
    ownsWholeWord(best, typed);
  if (!wholeWord || typed.length < 3) return null;

  return {
    jobId: best.place.jobId,
    clientId: best.place.clientId,
    location: best.place.address || null,
  };
}

export function suggestionFromLookup(
  address: {
    id: string;
    label: string;
    street: string;
    city: string;
    state: string;
    postalCode: string;
  },
  places: EventLocationPlace[],
): EventLocationSuggestion {
  const job = jobMatchingAddress(address, places);
  const locality = [[address.city, address.state].filter(Boolean).join(", "), address.postalCode]
    .filter(Boolean)
    .join(" ");
  return {
    key: `lookup:${address.id}`,
    kind: "address",
    title: address.street || address.label,
    subtitle: [locality, job?.jobName].filter(Boolean).join(" · "),
    location: address.label,
    jobId: job?.jobId ?? null,
    clientId: job?.clientId ?? null,
  };
}

export function mergeEventLocationSuggestions(
  book: EventLocationSuggestion[],
  lookedUp: EventLocationSuggestion[],
): EventLocationSuggestion[] {
  const merged = [...book];
  for (const row of lookedUp) {
    if (merged.some((item) => sameEventLocation(item.location, row.location))) continue;
    merged.push(row);
  }
  return merged;
}

export function jobMatchingAddress(
  address: { street?: string; city?: string; label?: string },
  places: EventLocationPlace[],
): EventLocationPlace | null {
  const street = normStreet(address.street || address.label?.split(",")[0] || "");
  const city = norm(address.city || "");
  if (street.length < 3) return null;
  const hits = places.filter((place) => streetsMatch(street, place) && citiesAllow(city, place.city));
  return hits.length === 1 ? hits[0] : null;
}

function toSuggestion(hit: RankedPlace): EventLocationSuggestion {
  const byName = hit.nameScore > 0 && hit.nameScore >= hit.addressScore;
  if (byName) {
    const subtitle = [hit.place.jobName, hit.place.address]
      .filter(Boolean)
      .filter((part) => norm(part) !== norm(hit.title))
      .join(" · ");
    return {
      key: `job:${hit.place.jobId}`,
      kind: "job",
      title: hit.title,
      subtitle,
      location: hit.place.address || hit.title,
      jobId: hit.place.jobId,
      clientId: hit.place.clientId,
    };
  }
  return {
    key: `address:${hit.place.jobId}`,
    kind: "address",
    title: hit.place.address || hit.place.street,
    subtitle: hit.place.jobName,
    location: hit.place.address || hit.place.street,
    jobId: hit.place.jobId,
    clientId: hit.place.clientId,
  };
}

function rankPlaces(query: string, places: EventLocationPlace[]): RankedPlace[] {
  const q = norm(query);
  if (q.length < MIN_QUERY) return [];
  const ranked: RankedPlace[] = [];
  for (const place of places) {
    const name = scoreName(place, q);
    const addressScore = scoreAddress(place, q);
    if (!name.score && !addressScore) continue;
    ranked.push({ place, nameScore: name.score, addressScore, title: name.title });
  }
  ranked.sort(
    (left, right) =>
      Math.max(right.nameScore, right.addressScore) - Math.max(left.nameScore, left.addressScore) ||
      left.title.localeCompare(right.title),
  );
  return ranked;
}

function scoreName(place: EventLocationPlace, query: string) {
  let score = 0;
  let title = place.clientName || place.jobName;
  for (const name of place.names) {
    const value = scoreText(norm(name), query);
    if (value > score) {
      score = value;
      title = name;
    }
  }
  const jobScore = scoreText(norm(place.jobName), query);
  const adjusted = jobScore > 0 ? Math.max(jobScore - 4, 1) : 0;
  if (adjusted > score) {
    score = adjusted;
    title = place.clientName || place.jobName;
  }
  return { score, title };
}

function scoreAddress(place: EventLocationPlace, query: string) {
  const q = normStreet(query);
  if (q.length < 3) return 0;
  const street = normStreet(place.street || place.address.split(",")[0] || "");
  if (!street) return 0;
  if (street === q || normStreet(place.address) === q) return 96;
  if (street.startsWith(q)) return 88;
  if (street.split(" ").some((word) => word.startsWith(q))) return 76;
  if (street.includes(q)) return q.includes(" ") ? 80 : 68;
  return 0;
}

function scoreText(value: string, query: string) {
  if (!value || !query) return 0;
  if (value === query) return 100;
  if (value.startsWith(query)) return 86;
  if (value.split(" ").some((word) => word.startsWith(query))) return 78;
  if (query.length >= 3 && value.includes(query)) return 64;
  return 0;
}

function ownsWholeWord(hit: RankedPlace, query: string) {
  const words = [...hit.place.names, hit.place.jobName, hit.place.street, hit.place.address]
    .join(" ")
    .split(/[^a-z0-9]+/i)
    .map((word) => norm(word))
    .filter(Boolean);
  return words.includes(query);
}

function streetsMatch(street: string, place: EventLocationPlace) {
  const placeStreet = normStreet(place.street || place.address.split(",")[0] || "");
  if (!placeStreet) return false;
  return placeStreet === street || placeStreet.startsWith(`${street} `) || street.startsWith(`${placeStreet} `);
}

function citiesAllow(city: string, placeCity: string) {
  const other = norm(placeCity);
  if (!city || !other) return true;
  return city === other;
}

function sameEventLocation(left: string, right: string) {
  const a = normStreet(left);
  const b = normStreet(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.length < 8 || !/\d/.test(shorter)) return false;
  return longer.startsWith(shorter);
}

function siteAddress(job: Pick<EventLocationJob, "street" | "city" | "state" | "postalCode" | "location">) {
  const street = job.street?.trim() ?? "";
  const city = job.city?.trim() ?? "";
  const state = job.state?.trim() ?? "";
  const postal = job.postalCode?.trim() ?? "";
  const cityState = [city, state].filter(Boolean).join(", ");
  const locality = [cityState, postal].filter(Boolean).join(" ");
  return [street, locality].filter(Boolean).join(", ") || (job.location ?? "").trim();
}

function norm(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normStreet(value: string) {
  return norm(value)
    .split(" ")
    .filter(Boolean)
    .map((word) => STREET_SUFFIX[word] ?? word)
    .join(" ");
}

function unique(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (!trimmed || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}
