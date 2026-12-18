"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type MeasurementTargetOption = {
  id: string;
  label: string;
  detail: string;
};

export function EstimateMeasurementPrompt({
  jobTitle,
  summary,
  answer,
  onAnswer,
  targets,
  selectedId,
  onSelect,
  disabled,
}: {
  jobTitle: string;
  summary: string;
  answer: "yes" | "no" | null;
  onAnswer: (answer: "yes" | "no") => void;
  targets: MeasurementTargetOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
          EagleView report
        </p>
        <p className="mt-1 font-medium">{jobTitle}</p>
        {summary ? <p className="mt-0.5 text-sm text-muted-foreground">{summary}</p> : null}
      </div>

      <div>
        <p className="text-sm font-medium">Populate these measurements into an estimate?</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Squares, ridge, hip, valley, eave, and rake lines fill from the report.
        </p>
        <div
          role="radiogroup"
          aria-label="Populate EagleView measurements into an estimate"
          className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
        >
          {(
            [
              { value: "yes", label: "Yes" },
              { value: "no", label: "No" },
            ] as const
          ).map((option) => {
            const selected = answer === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => onAnswer(option.value)}
                className={cn(
                  "h-9 rounded-md text-sm font-medium transition-colors",
                  selected ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {answer === "yes" ? (
        <div>
          <p className="text-sm font-medium">Which estimate should they flow into?</p>
          <ul
            role="radiogroup"
            aria-label="Estimate to receive EagleView measurements"
            className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-md border p-1"
          >
            {targets.map((target) => {
              const selected = selectedId === target.id;
              return (
                <li key={target.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => onSelect(target.id)}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-md border px-3 py-2 text-left",
                      selected ? "border-primary/30 bg-primary/5" : "border-transparent hover:bg-muted/40",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{target.label}</span>
                      <span className="block text-xs text-muted-foreground">{target.detail}</span>
                    </span>
                    {selected ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
