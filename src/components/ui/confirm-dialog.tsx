"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

/**
 * App-styled replacement for window.confirm().
 *
 *   if (!(await confirmDialog("Remove roof.pdf from this job?"))) return;
 *
 * A plain string is split into a title (first sentence) and a description (the rest), and the
 * confirm button takes the leading verb ("Remove", "Archive", "Disconnect"…). Pass options to
 * override any of that. Falls back to window.confirm when no <ConfirmHost /> is mounted.
 */
export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "destructive" | "default";
};

type Pending = { options: ConfirmOptions; resolve: (ok: boolean) => void; container: HTMLElement | null };

let pending: Pending | null = null;
let hostCount = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const DESTRUCTIVE_VERBS = new Set([
  "remove",
  "delete",
  "void",
  "revoke",
  "unlink",
  "disconnect",
  "discard",
  "unsend",
  "clear",
  "trash",
  "outdate",
]);
const ACTION_VERBS = new Set([...DESTRUCTIVE_VERBS, "archive", "replace", "rename", "revert", "move"]);

export function confirmOptionsFromMessage(message: string): ConfirmOptions {
  const text = message.trim();
  // First sentence (ending in ? or . before a space) is the title; the rest explains the consequence.
  // The lookahead keeps file names like "roof.pdf" in one piece.
  const match = text.match(/^([\s\S]*?[?.])(?=\s|$)\s*([\s\S]*)$/);
  const title = (match ? match[1] : text).trim();
  const description = (match ? match[2] : "").replace(/\n{2,}/g, "\n").trim() || undefined;
  const verb = title.split(/\s+/)[0]?.replace(/[^a-z]/gi, "") ?? "";
  const lower = verb.toLowerCase();
  return {
    title,
    description,
    confirmLabel: ACTION_VERBS.has(lower) ? verb.charAt(0).toUpperCase() + verb.slice(1).toLowerCase() : "Continue",
    tone: DESTRUCTIVE_VERBS.has(lower) ? "destructive" : "default",
  };
}

/** The open dialog or sheet popup on top, so the confirm stays inside its focus trap. */
function topmostPopup(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const popups = Array.from(
    document.querySelectorAll<HTMLElement>(
      "[data-slot='dialog-content'][data-open], [data-slot='sheet-content'][data-open]",
    ),
  );
  return popups.at(-1) ?? null;
}

export function confirmDialog(input: string | ConfirmOptions): Promise<boolean> {
  const options = typeof input === "string" ? confirmOptionsFromMessage(input) : input;
  if (typeof window === "undefined") return Promise.resolve(false);
  if (hostCount === 0) {
    return Promise.resolve(
      window.confirm(options.description ? `${options.title}\n\n${options.description}` : options.title),
    );
  }
  // A second request while one is open cancels the first rather than stacking.
  pending?.resolve(false);
  return new Promise<boolean>((resolve) => {
    pending = { options, resolve, container: topmostPopup() };
    emit();
  });
}

function settle(ok: boolean) {
  if (!pending) return;
  const { resolve } = pending;
  pending = null;
  emit();
  resolve(ok);
}

export function ConfirmHost() {
  const current = useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    hostCount += 1;
    return () => {
      hostCount -= 1;
      if (hostCount === 0) settle(false);
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    const destructive = current.options.tone === "destructive";
    // Destructive asks land on Cancel so a stray Enter never deletes anything.
    panelRef.current
      ?.querySelector<HTMLButtonElement>(destructive ? "[data-confirm-cancel]" : "[data-confirm-ok]")
      ?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      settle(false);
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [current]);

  if (!current || typeof document === "undefined") return null;
  const { options } = current;
  const mount = current.container?.isConnected ? current.container : document.body;
  const destructive = options.tone === "destructive";

  return createPortal(
    <div
      // Outer dialogs ignore presses on this marker, so answering never closes the window underneath.
      data-unsaved-confirm=""
      className={
        mount === document.body
          ? "fixed inset-0 z-[80] flex items-center justify-center p-4"
          : "fixed inset-0 z-20 flex items-center justify-center p-4"
      }
    >
      <button
        type="button"
        tabIndex={-1}
        className="absolute inset-0 bg-black/40"
        aria-label={options.cancelLabel ?? "Cancel"}
        onClick={() => settle(false)}
      />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={options.description ? descriptionId : undefined}
        className="relative z-10 w-full max-w-md rounded-2xl bg-popover p-6 text-popover-foreground shadow-lg ring-1 ring-border"
      >
        <h2 id={titleId} className="font-heading text-lg leading-snug font-medium tracking-tight">
          {options.title}
        </h2>
        {options.description ? (
          <p id={descriptionId} className="mt-2 text-sm whitespace-pre-line text-muted-foreground">
            {options.description}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-lg px-4"
            data-confirm-cancel=""
            onClick={() => settle(false)}
          >
            {options.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive-solid" : "default"}
            className="h-10 rounded-lg px-4"
            data-confirm-ok=""
            onClick={() => settle(true)}
          >
            {options.confirmLabel ?? "Continue"}
          </Button>
        </div>
      </div>
    </div>,
    mount,
  );
}
