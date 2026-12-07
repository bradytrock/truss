"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { quickFieldClass } from "@/components/quick-action-form";
import { shouldSuggestAddress, type SuggestedAddress } from "@/lib/address-suggest";
import {
  mergeEventLocationSuggestions,
  searchEventLocations,
  suggestionFromLookup,
  type EventLocationPlace,
  type EventLocationSuggestion,
} from "@/lib/event-location";
import { cn } from "@/lib/utils";

export function EventLocationField({
  id,
  value,
  jobId,
  places,
  onValueChange,
  onJobIdChange,
}: {
  id: string;
  value: string;
  jobId: string;
  places: EventLocationPlace[];
  onValueChange: (value: string) => void;
  onJobIdChange: (jobId: string) => void;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);
  const pickedRef = useRef(false);
  const fromLocationRef = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [remote, setRemote] = useState<EventLocationSuggestion[]>([]);

  useEffect(() => {
    if (fromLocationRef.current && jobId !== fromLocationRef.current) {
      fromLocationRef.current = null;
    }
  }, [jobId]);

  const book = useMemo(
    () => (open ? searchEventLocations(value, places) : []),
    [open, value, places],
  );
  const suggestions = useMemo(
    () => mergeEventLocationSuggestions(book, remote),
    [book, remote],
  );
  const linked = places.find((place) => place.jobId === jobId);

  useEffect(() => {
    if (!dirtyRef.current) return;
    if (pickedRef.current) {
      pickedRef.current = false;
      return;
    }
    if (!shouldSuggestAddress(value)) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: value.trim() });
      void fetch(`/api/addresses/suggest?${params}`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) return { suggestions: [] as SuggestedAddress[] };
          return (await response.json()) as { suggestions?: SuggestedAddress[] };
        })
        .then((body) => {
          if (controller.signal.aborted) return;
          setRemote((body.suggestions ?? []).map((row) => suggestionFromLookup(row, places)));
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setRemote([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, places]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  function pick(row: EventLocationSuggestion) {
    pickedRef.current = true;
    dirtyRef.current = true;
    setOpen(false);
    setRemote([]);
    setLoading(false);
    onValueChange(row.location);
    if (row.jobId) {
      fromLocationRef.current = row.jobId;
      onJobIdChange(row.jobId);
      return;
    }
    if (fromLocationRef.current && fromLocationRef.current === jobId) {
      fromLocationRef.current = null;
      onJobIdChange("");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
      return;
    }
    if (!open || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter") {
      const row = suggestions[Math.min(activeIndex, suggestions.length - 1)];
      if (row) {
        event.preventDefault();
        pick(row);
      }
    }
  }

  const showList = open && value.trim().length >= 2 && (suggestions.length > 0 || loading);

  return (
    <div ref={rootRef}>
      <div className="relative">
        <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          className={`${quickFieldClass} pl-9`}
          value={value}
          placeholder="Client, address, or link"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && suggestions[activeIndex] ? `${listId}-${activeIndex}` : undefined
          }
          onChange={(event) => {
            dirtyRef.current = true;
            const next = event.target.value;
            onValueChange(next);
            setActiveIndex(0);
            setRemote([]);
            setOpen(next.trim().length >= 2);
            setLoading(shouldSuggestAddress(next));
          }}
          onFocus={() => {
            if (dirtyRef.current && value.trim().length >= 2) setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          className="mt-1 max-h-56 overflow-auto rounded-lg border bg-popover py-1 text-sm shadow-md"
        >
          {suggestions.map((row, index) => (
            <li key={row.key} role="none">
              <button
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={cn(
                  "flex w-full flex-col items-start px-2.5 py-1.5 text-left hover:bg-muted/60",
                  index === activeIndex && "bg-muted/60",
                )}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(row)}
              >
                <span className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                  {row.kind === "job" ? "Job" : "Address"}
                </span>
                <span className="font-medium">{row.title}</span>
                {row.subtitle ? <span className="text-xs text-muted-foreground">{row.subtitle}</span> : null}
              </button>
            </li>
          ))}
          {loading && suggestions.length === 0 ? (
            <li className="px-2.5 py-2 text-muted-foreground">Looking up addresses…</li>
          ) : null}
        </ul>
      ) : null}
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
        {linked
          ? `Linked to ${linked.jobName}.`
          : "A client name links their job. An address, trailer, or link is saved on the event."}
      </p>
    </div>
  );
}
