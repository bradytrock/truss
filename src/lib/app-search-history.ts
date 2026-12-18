const SEARCHES = "searches";
const RECORDS = "records";
const SEARCH_LIMIT = 6;
const RECORD_LIMIT = 8;

export function readRecentSearches(companyId: string) {
  return readList(storageKey(companyId, SEARCHES)).filter((item) => item.trim()).slice(0, SEARCH_LIMIT);
}

export function rememberRecentSearch(companyId: string, query: string) {
  const next = query.trim().replace(/\s+/g, " ");
  if (next.length < 2) return readRecentSearches(companyId);
  const searches = [next, ...readRecentSearches(companyId).filter((item) => item.toLowerCase() !== next.toLowerCase())].slice(
    0,
    SEARCH_LIMIT,
  );
  writeList(storageKey(companyId, SEARCHES), searches);
  return searches;
}

export function clearRecentSearches(companyId: string) {
  removeKey(storageKey(companyId, SEARCHES));
}

export function readRecentRecords(companyId: string) {
  return readList(storageKey(companyId, RECORDS)).slice(0, RECORD_LIMIT);
}

export function rememberRecentRecord(companyId: string, id: string) {
  const recordId = id.trim();
  if (!recordId) return readRecentRecords(companyId);
  const records = [recordId, ...readRecentRecords(companyId).filter((item) => item !== recordId)].slice(0, RECORD_LIMIT);
  writeList(storageKey(companyId, RECORDS), records);
  return records;
}

function storageKey(companyId: string, name: string) {
  const id = companyId.trim() || "local";
  return `truss.search.${name}.${id}`;
}

function browserStorage() {
  if (typeof globalThis.localStorage === "undefined") return null;
  return globalThis.localStorage;
}

function readList(key: string) {
  try {
    const raw = browserStorage()?.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function writeList(key: string, values: string[]) {
  try {
    browserStorage()?.setItem(key, JSON.stringify(values));
  } catch {
    // Private mode and full storage can reject the write. Search still works.
  }
}

function removeKey(key: string) {
  try {
    browserStorage()?.removeItem(key);
  } catch {
    // Ignore private mode.
  }
}
