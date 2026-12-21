"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  FileText,
  Home,
  Image as ImageIcon,
  Map as MapIcon,
  Phone,
  Search,
  Sparkles,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { askCassio, openCassio } from "@/lib/assistant/ask";
import {
  buildSearchIndex,
  hitsForIds,
  recentJobIds,
  requestAppCreate,
  runSearch,
  searchHomeStats,
  type SearchAction,
  type SearchBadge,
  type SearchBadgeTone,
  type SearchFilter,
  type SearchHit,
  type SearchPipelineStep,
} from "@/lib/app-search";
import {
  clearRecentSearches,
  readRecentRecords,
  readRecentSearches,
  rememberRecentRecord,
  rememberRecentSearch,
} from "@/lib/app-search-history";
import { useCrm } from "@/lib/crm-store";
import { usePermits } from "@/lib/permits-client";
import { ASSISTANT_NAME } from "@/lib/product";
import { canCreateEstimates, canViewInsurance, canViewProjectFinancials } from "@/lib/visibility";
import { cn } from "@/lib/utils";

type QuickId = "job" | "contact" | "estimate" | "call" | "photos";

type Row =
  | { id: string; kind: "ask" }
  | { id: string; kind: "recent-search"; query: string }
  | { id: string; kind: "hit"; hit: SearchHit }
  | { id: string; kind: "action"; action: QuickId }
  | { id: string; kind: "jump"; href: string };

const FILTERS: Array<{ id: SearchFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "jobs", label: "Jobs" },
  { id: "contacts", label: "Contacts" },
  { id: "money", label: "Money" },
  { id: "permits", label: "Permits" },
  { id: "photos", label: "Photos" },
];

const CHORDS: Record<string, QuickId> = {
  nj: "job",
  nc: "contact",
  ne: "estimate",
  lc: "call",
  up: "photos",
};

const BADGE_CLASS: Record<SearchBadgeTone, string> = {
  green: "bg-[#e7f6ee] text-[#157a45]",
  blue: "bg-[#e7f0fb] text-[#1d4f91]",
  amber: "bg-[#fbf3e0] text-[#8a5a00]",
  red: "bg-[#fdecec] text-[#b42318]",
  gray: "bg-[#f1f1ef] text-[#5c5c58]",
};

export function AppSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const crm = useCrm();
  const { permits } = usePermits();
  const inputRef = useRef<HTMLInputElement>(null);
  const chord = useRef<{ key: string; at: number } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [openedAt] = useState(() => new Date());
  const companyId = crm.user.companyId || crm.company.slug || "local";
  const companyName = crm.company.name.trim() || crm.user.company.trim() || "your company";
  const role = crm.effectiveStaff?.role ?? crm.viewer?.role;
  const showEstimates = canCreateEstimates(role);
  const showInvoices = canViewProjectFinancials(role);
  const showInsurance = canViewInsurance(role);
  const showMoney = showEstimates || showInvoices;
  const [recentSearches, setRecentSearches] = useState(() => readRecentSearches(companyId));
  const [recentIds, setRecentIds] = useState(() => readRecentRecords(companyId));

  const filters = useMemo(
    () => FILTERS.filter((item) => item.id !== "money" || showMoney),
    [showMoney],
  );

  const index = useMemo(
    () =>
      buildSearchIndex({
        jobs: crm.jobs,
        opportunities: crm.opportunities,
        contacts: crm.contacts,
        clients: crm.clients,
        estimates: crm.estimates,
        estimateLines: crm.estimateLines,
        invoices: crm.invoices,
        invoiceLines: crm.invoiceLines,
        payments: crm.payments,
        activities: crm.activities,
        events: crm.events,
        photos: crm.photos,
        permits,
        insurance: crm.jobInsurance ?? [],
        includeEstimates: showEstimates,
        includeInvoices: showInvoices,
        includeInsurance: showInsurance,
        now: openedAt,
      }),
    [
      crm.activities,
      crm.clients,
      crm.contacts,
      crm.estimateLines,
      crm.estimates,
      crm.events,
      crm.invoices,
      crm.invoiceLines,
      crm.jobs,
      crm.jobInsurance,
      crm.opportunities,
      crm.payments,
      crm.photos,
      openedAt,
      permits,
      showEstimates,
      showInsurance,
      showInvoices,
    ],
  );

  const result = useMemo(() => runSearch(index, query, filter), [filter, index, query]);
  const searching = query.trim().length > 0;
  const stats = useMemo(
    () => searchHomeStats({ events: crm.events, permits, now: openedAt }),
    [crm.events, openedAt, permits],
  );

  const storedHits = hitsForIds(index, recentIds);
  const recentHits = (storedHits.length ? storedHits : hitsForIds(index, recentJobIds(crm))).slice(0, 4);
  const recentLabel = storedHits.length ? "Recently viewed" : "Recent jobs";

  const quick = useMemo(() => {
    const items: Array<{ id: QuickId; label: string; icon: LucideIcon; keys: [string, string] }> = [
      { id: "job", label: "New job", icon: Home, keys: ["N", "J"] },
      { id: "contact", label: "New contact", icon: UserRound, keys: ["N", "C"] },
    ];
    if (showEstimates) items.push({ id: "estimate", label: "Create estimate", icon: FileText, keys: ["N", "E"] });
    items.push(
      { id: "call", label: "Log a call", icon: Phone, keys: ["L", "C"] },
      { id: "photos", label: "Upload photos", icon: Upload, keys: ["U", "P"] },
    );
    return items;
  }, [showEstimates]);

  const jumps = useMemo(
    () => [
      { href: "/calendar", label: "Calendar", detail: stats.calendar, icon: Calendar },
      { href: "/map", label: "Map", detail: stats.map, icon: MapIcon },
      { href: "/permits", label: "Permits", detail: stats.permits, icon: FileText },
    ],
    [stats.calendar, stats.map, stats.permits],
  );

  const rows: Row[] = searching
    ? [
        { id: "ask", kind: "ask" },
        ...result.groups.flatMap((group) => group.hits.map((hit) => ({ id: hit.id, kind: "hit" as const, hit }))),
      ]
    : [
        ...recentSearches.map((item) => ({ id: `recent:${item}`, kind: "recent-search" as const, query: item })),
        ...recentHits.map((hit) => ({ id: hit.id, kind: "hit" as const, hit })),
        ...quick.map((item) => ({ id: `action:${item.id}`, kind: "action" as const, action: item.id })),
        ...jumps.map((item) => ({ id: `jump:${item.href}`, kind: "jump" as const, href: item.href })),
      ];

  const signature = `${filter}\n${query}\n${rows.map((row) => row.id).join("\n")}`;
  const preferred = searching && rows.length > 1 ? 1 : 0;
  const [nav, setNav] = useState({ signature: "", cursor: 0 });
  const cursor = nav.signature === signature ? Math.min(nav.cursor, Math.max(rows.length - 1, 0)) : preferred;
  const selected = rows[cursor];
  const selectedHit = selected?.kind === "hit" ? selected.hit : searching ? result.groups[0]?.hits[0] : undefined;
  const selectedId = selected?.id;
  const scrollTarget = useRef<string | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const id = scrollTarget.current;
    if (!id || id !== selectedId) return;
    scrollTarget.current = null;
    document.getElementById(`search-row-${id}`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function close() {
    onOpenChange(false);
  }

  function go(href: string, newTab = false) {
    if (newTab) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }
    close();
    router.push(href);
  }

  function runQuick(action: QuickId) {
    if (action === "estimate" && !showEstimates) return;
    if (action === "job" || action === "contact") {
      requestAppCreate(action === "job" ? "opportunity" : "client");
      close();
      if (pathname.startsWith("/marketing")) router.push("/");
      return;
    }
    if (action === "estimate") go("/estimates?new=1");
    else if (action === "call") go("/messages");
    else go("/photos");
  }

  function rememberQuery() {
    const text = query.trim();
    if (text.length < 2) return;
    setRecentSearches(rememberRecentSearch(companyId, text));
  }

  function openHit(hit: SearchHit, newTab = false) {
    rememberQuery();
    setRecentIds(rememberRecentRecord(companyId, hit.id));
    go(hit.href, newTab);
  }

  function runHitAction(hit: SearchHit, action: SearchAction, newTab = false) {
    rememberQuery();
    setRecentIds(rememberRecentRecord(companyId, hit.id));
    if (action.external) {
      if (action.href.startsWith("http")) window.open(action.href, "_blank", "noopener,noreferrer");
      else window.location.href = action.href;
      return;
    }
    go(action.href, newTab);
  }

  function ask() {
    const text = query.trim();
    close();
    if (text) askCassio(`What should I know about "${text}"?`);
    else openCassio();
  }

  function activate(row: Row | undefined, newTab = false) {
    if (!row) return;
    if (row.kind === "ask") ask();
    else if (row.kind === "recent-search") setQuery(row.query);
    else if (row.kind === "hit") openHit(row.hit, newTab);
    else if (row.kind === "action") runQuick(row.action);
    else go(row.href, newTab);
  }

  function move(delta: number) {
    const base = nav.signature === signature ? nav.cursor : preferred;
    const next = Math.max(0, Math.min(rows.length - 1, base + delta));
    scrollTarget.current = rows[next]?.id ?? null;
    setNav({ signature, cursor: next });
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === "Tab") {
      event.preventDefault();
      const index = Math.max(0, filters.findIndex((item) => item.id === filter));
      const step = event.shiftKey ? -1 : 1;
      const next = filters[(index + step + filters.length) % filters.length];
      if (next) setFilter(next.id);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      activate(rows[cursor], event.metaKey || event.ctrlKey);
      return;
    }
    if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      ask();
      return;
    }
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const key = event.key.toLowerCase();
      const pending = chord.current;
      const value = inputRef.current?.value ?? "";
      if (pending && Date.now() - pending.at < 450 && value.toLowerCase() === pending.key) {
        const action = CHORDS[`${pending.key}${key}`];
        chord.current = null;
        if (action && (action !== "estimate" || showEstimates)) {
          event.preventDefault();
          setQuery("");
          runQuick(action);
          return;
        }
      }
      chord.current = value ? null : { key, at: Date.now() };
    }
  }

  const activeId = selected ? `search-row-${selected.id}` : undefined;

  return (
    <Dialog
      open={open}
      unsavedGuard={false}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/45"
        data-testid="app-search"
        initialFocus={inputRef}
        onKeyDown={onKeyDown}
        style={{
          top: "8vh",
          left: "50%",
          translate: "none",
          transform: "translateX(-50%)",
          width: "min(58rem, calc(100vw - 1.5rem))",
          maxWidth: "min(58rem, calc(100vw - 1.5rem))",
          height: "min(40rem, calc(100dvh - 5rem))",
          maxHeight: "min(40rem, calc(100dvh - 5rem))",
          display: "flex",
          flexDirection: "column",
          gap: 0,
          padding: 0,
          overflow: "hidden",
          borderRadius: "1rem",
          animation: "none",
        }}
        className="translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.45)] ring-black/10 sm:max-w-none"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search</DialogTitle>
          <DialogDescription>Search jobs, addresses, homeowners, claim numbers, and invoices.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search jobs, addresses, homeowners, claim #, invoices..."
            role="combobox"
            aria-expanded="true"
            aria-controls="app-search-results"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            aria-label="Search jobs, addresses, homeowners, claim numbers, and invoices"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            data-testid="app-search-input"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={close}
            className="rounded-md border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
          >
            esc
          </button>
        </div>
        <div className="flex gap-1 overflow-x-auto px-3 pb-3" role="tablist" aria-label="Search filters">
          {filters.map((item) => {
            const active = filter === item.id;
            const count = item.id === "all" || !searching ? null : result.counts[item.id];
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`app-search-filter-${item.id}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setFilter(item.id)}
                className={cn(
                  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium",
                  active ? "bg-foreground text-background" : "text-foreground/80 hover:bg-muted",
                )}
              >
                {item.label}
                {count != null ? (
                  <span className={cn("text-[12px] tabular-nums", active ? "text-background/70" : "text-muted-foreground")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="flex min-h-0 flex-1 flex-col border-t md:flex-row">
          <div id="app-search-results" role="listbox" aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {searching ? (
              <Results
                query={query}
                groups={result.groups}
                total={result.total}
                selectedId={selected?.id}
                askSelected={selected?.kind === "ask"}
                onAsk={ask}
                onOpen={openHit}
                onHover={(id) => {
                  const index = rows.findIndex((row) => row.id === id);
                  if (index >= 0) setNav({ signature, cursor: index });
                }}
              />
            ) : (
              <HomeColumn
                searches={recentSearches}
                hits={recentHits}
                label={recentLabel}
                selectedId={selected?.id}
                onClear={() => {
                  clearRecentSearches(companyId);
                  setRecentSearches([]);
                }}
                onSearch={(value) => setQuery(value)}
                onOpen={openHit}
                onHover={(id) => {
                  const index = rows.findIndex((row) => row.id === id);
                  if (index >= 0) setNav({ signature, cursor: index });
                }}
              />
            )}
          </div>
          <div
            className={cn(
              "min-h-0 overflow-y-auto border-t md:w-[min(22rem,42%)] md:shrink-0 md:border-t-0 md:border-l",
              searching ? "hidden md:block" : "max-h-[46%] md:max-h-none",
            )}
          >
            {searching ? (
              <DetailPane
                query={query}
                hit={selected?.kind === "ask" ? undefined : selectedHit}
                onAsk={ask}
                onAction={runHitAction}
              />
            ) : (
              <ActionColumn
                quick={quick}
                jumps={jumps}
                selectedId={selected?.id}
                onQuick={runQuick}
                onJump={(href) => go(href)}
                onHover={(id) => {
                  const index = rows.findIndex((row) => row.id === id);
                  if (index >= 0) setNav({ signature, cursor: index });
                }}
              />
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-3 py-2">
          <div className="hidden min-w-0 items-center gap-3 text-[11px] text-muted-foreground sm:flex">
            <Hint keys={["↑", "↓"]}>Navigate</Hint>
            <Hint keys={["↵"]}>Open</Hint>
            <Hint keys={["⌘", "↵"]}>New tab</Hint>
            <Hint keys={["Tab"]}>Next filter</Hint>
            <Hint keys={["/"]}>Ask {ASSISTANT_NAME}</Hint>
          </div>
          <p className="ml-auto truncate text-[11px] text-muted-foreground" aria-live="polite">
            {searching
              ? `${result.total} result${result.total === 1 ? "" : "s"} in ${companyName}`
              : `Searching all of ${companyName}`}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Results({
  query,
  groups,
  total,
  selectedId,
  askSelected,
  onAsk,
  onOpen,
  onHover,
}: {
  query: string;
  groups: ReturnType<typeof runSearch>["groups"];
  total: number;
  selectedId: string | undefined;
  askSelected: boolean;
  onAsk: () => void;
  onOpen: (hit: SearchHit) => void;
  onHover: (id: string) => void;
}) {
  const label = query.trim();
  return (
    <div className="space-y-1">
      <AskRow query={label} selected={askSelected} onAsk={onAsk} onHover={() => onHover("ask")} />
      {total === 0 ? (
        <p className="px-3 py-8 text-center text-sm text-muted-foreground" data-testid="app-search-empty">
          No matches for “{label}”.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.id} aria-label={group.label}>
            <div className="flex items-center justify-between px-2 pt-3 pb-1">
              <h2 className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{group.label}</h2>
              <p className="text-[11px] text-muted-foreground">
                {group.total} result{group.total === 1 ? "" : "s"}
              </p>
            </div>
            {group.hits.map((hit) => (
              <HitRow
                key={hit.id}
                hit={hit}
                selected={selectedId === hit.id}
                onOpen={() => onOpen(hit)}
                onHover={() => onHover(hit.id)}
              />
            ))}
          </section>
        ))
      )}
    </div>
  );
}

function HomeColumn({
  searches,
  hits,
  label,
  selectedId,
  onClear,
  onSearch,
  onOpen,
  onHover,
}: {
  searches: string[];
  hits: SearchHit[];
  label: string;
  selectedId: string | undefined;
  onClear: () => void;
  onSearch: (query: string) => void;
  onOpen: (hit: SearchHit) => void;
  onHover: (id: string) => void;
}) {
  return (
    <div>
      {searches.length ? (
        <section className="pb-2">
          <div className="flex items-center justify-between px-2 pt-1 pb-1">
            <h2 className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Recent searches</h2>
            <button type="button" className="text-[11px] font-medium text-muted-foreground hover:text-foreground" onClick={onClear}>
              Clear
            </button>
          </div>
          {searches.map((item) => {
            const id = `recent:${item}`;
            const selected = selectedId === id;
            return (
              <button
                key={item}
                id={`search-row-${id}`}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => onHover(id)}
                onClick={() => onSearch(item)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm",
                  selected ? "bg-[#f4f3f1]" : "hover:bg-[#f7f6f4]",
                )}
              >
                <Clock className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{item}</span>
              </button>
            );
          })}
        </section>
      ) : null}
      {hits.length ? (
        <section>
          <h2 className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{label}</h2>
          {hits.map((hit) => (
            <HitRow
              key={hit.id}
              hit={hit}
              selected={selectedId === hit.id}
              onOpen={() => onOpen(hit)}
              onHover={() => onHover(hit.id)}
            />
          ))}
        </section>
      ) : (
        <p className="px-3 py-6 text-sm text-muted-foreground">Search the company, or start something new.</p>
      )}
    </div>
  );
}

function ActionColumn({
  quick,
  jumps,
  selectedId,
  onQuick,
  onJump,
  onHover,
}: {
  quick: Array<{ id: QuickId; label: string; icon: LucideIcon; keys: [string, string] }>;
  jumps: Array<{ href: string; label: string; detail: string; icon: LucideIcon }>;
  selectedId: string | undefined;
  onQuick: (action: QuickId) => void;
  onJump: (href: string) => void;
  onHover: (id: string) => void;
}) {
  return (
    <div className="px-2 py-2">
      <h2 className="px-2 pt-1 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Quick actions</h2>
      {quick.map((item) => {
        const id = `action:${item.id}`;
        const selected = selectedId === id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            id={`search-row-${id}`}
            type="button"
            role="option"
            aria-selected={selected}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHover(id)}
            onClick={() => onQuick(item.id)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left",
              selected ? "bg-[#f4f3f1]" : "hover:bg-[#f7f6f4]",
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#f1f1ef] text-[#3f3f3c]">
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
            <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
              <Kbd>{item.keys[0]}</Kbd>
              <span>then</span>
              <Kbd>{item.keys[1]}</Kbd>
            </span>
          </button>
        );
      })}
      <h2 className="px-2 pt-4 pb-1 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Jump to</h2>
      {jumps.map((item) => {
        const id = `jump:${item.href}`;
        const selected = selectedId === id;
        const Icon = item.icon;
        return (
          <button
            key={item.href}
            id={`search-row-${id}`}
            type="button"
            role="option"
            aria-selected={selected}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHover(id)}
            onClick={() => onJump(item.href)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left",
              selected ? "bg-[#f4f3f1]" : "hover:bg-[#f7f6f4]",
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#f1f1ef] text-[#3f3f3c]">
              <Icon className="size-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{item.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DetailPane({
  query,
  hit,
  onAsk,
  onAction,
}: {
  query: string;
  hit: SearchHit | undefined;
  onAsk: () => void;
  onAction: (hit: SearchHit, action: SearchAction) => void;
}) {
  if (!hit) {
    return (
      <div className="flex h-full flex-col justify-between p-5" data-testid="app-search-detail">
        <div>
          <p className="text-sm font-medium">Ask {ASSISTANT_NAME}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {query.trim()
              ? `${ASSISTANT_NAME} can look across jobs, contacts, and money for “${query.trim()}”.`
              : `${ASSISTANT_NAME} can find a record or start one from a sentence.`}
          </p>
        </div>
        <button
          type="button"
          onClick={onAsk}
          className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-foreground px-3 text-sm font-medium text-background"
        >
          Ask {ASSISTANT_NAME}
        </button>
      </div>
    );
  }
  const [primary, ...rest] = hit.detail.actions;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="app-search-detail">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {hit.imageUrl ? (
          // Search thumbnails are already-hosted job photos. next/image would need each storage host configured.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={hit.imageUrl} alt="" className="h-36 w-full rounded-xl object-cover" />
        ) : null}
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg leading-6 font-semibold tracking-tight">{hit.detail.title}</h2>
            {hit.detail.badge ? <Badge badge={hit.detail.badge} /> : null}
          </div>
          {hit.detail.subtitle ? <p className="mt-1 text-sm text-muted-foreground">{hit.detail.subtitle}</p> : null}
        </div>
        {hit.detail.pipeline ? <Pipeline steps={hit.detail.pipeline} /> : null}
        <dl className="space-y-2 text-sm">
          {hit.detail.rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 text-right font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
        {hit.detail.note ? <p className="text-xs text-muted-foreground">{hit.detail.note}</p> : null}
      </div>
      {primary ? (
        <div className="flex flex-wrap gap-2 border-t p-4">
          <button
            type="button"
            onClick={() => onAction(hit, primary)}
            className="inline-flex h-9 items-center rounded-lg bg-foreground px-3 text-sm font-medium text-background"
          >
            {primary.label}
          </button>
          {rest.map((action) => (
            <button
              key={action.id}
              type="button"
              onClick={() => onAction(hit, action)}
              className="inline-flex h-9 items-center rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted"
            >
              {action.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function HitRow({
  hit,
  selected,
  onOpen,
  onHover,
}: {
  hit: SearchHit;
  selected: boolean;
  onOpen: () => void;
  onHover: () => void;
}) {
  return (
    <button
      id={`search-row-${hit.id}`}
      type="button"
      role="option"
      aria-selected={selected}
      data-testid={`app-search-hit-${hit.kind}`}
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={onHover}
      onClick={onOpen}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left",
        selected ? "bg-[#f4f3f1]" : "hover:bg-[#f7f6f4]",
      )}
    >
      <HitIcon hit={hit} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{hit.title}</span>
        {hit.subtitle ? <span className="mt-0.5 block truncate text-xs text-muted-foreground">{hit.subtitle}</span> : null}
      </span>
      {hit.amount ? <span className="shrink-0 text-sm tabular-nums">{hit.amount}</span> : null}
      {hit.badge ? <Badge badge={hit.badge} /> : null}
    </button>
  );
}

function AskRow({
  query,
  selected,
  onAsk,
  onHover,
}: {
  query: string;
  selected: boolean;
  onAsk: () => void;
  onHover: () => void;
}) {
  const short = query.length > 42 ? `${query.slice(0, 42)}…` : query;
  return (
    <button
      id="search-row-ask"
      type="button"
      role="option"
      aria-selected={selected}
      data-testid="app-search-ask"
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={onHover}
      onClick={onAsk}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left",
        selected ? "border-transparent bg-[#f4f3f1]" : "hover:bg-[#fafafa]",
      )}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">
        Ask {ASSISTANT_NAME} about ‘{short}’
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">AI answer</span>
    </button>
  );
}

function Pipeline({ steps }: { steps: SearchPipelineStep[] }) {
  const done = steps.filter((step) => step.state === "done").length;
  const current = steps.some((step) => step.state === "current") ? 0.45 : 0;
  const width = Math.min(100, Math.round(((done + current) / steps.length) * 100));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-medium">
        {steps.map((step, index) => (
          <span key={step.label} className="inline-flex items-center gap-2">
            {index > 0 ? <span className="text-muted-foreground/40">—</span> : null}
            <span className={step.state === "upcoming" ? "text-muted-foreground" : "text-foreground"}>{step.label}</span>
          </span>
        ))}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function Badge({ badge }: { badge: SearchBadge }) {
  return (
    <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide", BADGE_CLASS[badge.tone])}>
      {badge.label}
    </span>
  );
}

function HitIcon({ hit }: { hit: SearchHit }) {
  if (hit.kind === "photo" && hit.imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={hit.imageUrl} alt="" className="size-8 shrink-0 rounded-lg object-cover" />;
  }
  const Icon = hit.kind === "contact" ? UserRound : hit.kind === "photo" ? ImageIcon : hit.kind === "job" ? Home : FileText;
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", BADGE_CLASS[hit.badge?.tone ?? "gray"])}>
      <Icon className="size-4" />
    </span>
  );
}

function Hint({ keys, children }: { keys: string[]; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
      <span>{children}</span>
    </span>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[10px] font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}
