"use client";

import { ChevronDown, Columns3, ListFilter, Search } from "lucide-react";
import { JobsOwnerFilter } from "@/components/jobs-owner-filter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { JOBS_LIST_COLUMNS, type JobsListColumnId } from "@/lib/jobs-desk";
import { JOB_MARKET_LABELS, TRADE_LABELS, TRADE_MENU_ORDER, type JobMarket, type StaffMember, type Trade } from "@/lib/types";
import { cn } from "@/lib/utils";

const controlClass = "h-8 rounded-lg border-black/10 bg-white px-2.5 text-sm font-normal shadow-none";

export function JobsDeskToolbar({
  mode,
  query,
  onQuery,
  canFilterOwners,
  people,
  ownerIds,
  onOwners,
  source,
  sourceOptions,
  onSource,
  market,
  trade,
  onMarket,
  onTrade,
  showClosed,
  closedCount,
  onShowClosed,
  hiddenColumns,
  onToggleColumn,
}: {
  mode: "board" | "list";
  query: string;
  onQuery: (value: string) => void;
  canFilterOwners: boolean;
  people: StaffMember[];
  ownerIds: Set<string> | null;
  onOwners: (next: Set<string> | null) => void;
  source: string;
  sourceOptions: { value: string; label: string }[];
  onSource: (value: string) => void;
  market: "" | JobMarket;
  trade: Trade | "";
  onMarket: (value: "" | JobMarket) => void;
  onTrade: (value: Trade | "") => void;
  showClosed: boolean;
  closedCount: number;
  onShowClosed: (value: boolean) => void;
  hiddenColumns?: Set<JobsListColumnId>;
  onToggleColumn?: (id: JobsListColumnId) => void;
}) {
  const sourceLabel = sourceOptions.find((option) => option.value === source)?.label ?? "All";
  const extraFilters = (market ? 1 : 0) + (trade ? 1 : 0);

  return (
    <div className="flex shrink-0 flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:w-[23rem]">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search code, homeowner, phone, address"
            className={cn(controlClass, "w-full pl-8")}
            aria-label="Search jobs"
          />
        </div>
        {canFilterOwners ? (
          <JobsOwnerFilter people={people} selectedIds={ownerIds} onChange={onOwners} />
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button type="button" variant="outline" className={cn(controlClass, "justify-between sm:w-auto sm:max-w-48")} />
            }
          >
            <span className="min-w-0 truncate">Source {sourceLabel}</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 min-w-52 overflow-y-auto">
            <DropdownMenuGroup>
              <DropdownMenuRadioGroup value={source || "all"} onValueChange={(value) => onSource(value === "all" ? "" : value)}>
                <DropdownMenuRadioItem value="all">All sources</DropdownMenuRadioItem>
                {sourceOptions.map((option) => (
                  <DropdownMenuRadioItem key={option.value} value={option.value}>
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="outline"
                className={cn(controlClass, extraFilters > 0 && "border-neutral-900")}
              />
            }
          >
            <ListFilter className="size-3.5" />
            More filters
            {extraFilters > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-neutral-900 px-1 text-[10px] text-white">
                {extraFilters}
              </span>
            ) : null}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 gap-3 p-3">
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Market</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <FilterChip active={market === ""} onClick={() => onMarket("")}>
                  Any
                </FilterChip>
                {(Object.keys(JOB_MARKET_LABELS) as JobMarket[]).map((value) => (
                  <FilterChip key={value} active={market === value} onClick={() => onMarket(value)}>
                    {JOB_MARKET_LABELS[value]}
                  </FilterChip>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Trade</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <FilterChip active={trade === ""} onClick={() => onTrade("")}>
                  Any
                </FilterChip>
                {TRADE_MENU_ORDER.map((value) => (
                  <FilterChip key={value} active={trade === value} onClick={() => onTrade(value)}>
                    {TRADE_LABELS[value]}
                  </FilterChip>
                ))}
              </div>
            </div>
            {extraFilters > 0 ? (
              <button
                type="button"
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
                onClick={() => {
                  onMarket("");
                  onTrade("");
                }}
              >
                Clear filters
              </button>
            ) : null}
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {mode === "board" ? (
          <p className="text-xs text-muted-foreground">
            Sorted by <span className="font-semibold text-neutral-800">Last activity</span>
          </p>
        ) : hiddenColumns && onToggleColumn ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button type="button" variant="outline" className={controlClass} />}
            >
              <Columns3 className="size-3.5" />
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                <DropdownMenuItem disabled>Job</DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {JOBS_LIST_COLUMNS.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={!hiddenColumns.has(column.id)}
                    closeOnClick={false}
                    onCheckedChange={() => onToggleColumn(column.id)}
                  >
                    {column.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <label className="inline-flex items-center gap-2 text-sm text-neutral-700">
          <Checkbox
            checked={showClosed}
            onCheckedChange={(checked) => onShowClosed(checked === true)}
            aria-label={`Show closed, ${closedCount}`}
            className="data-checked:border-neutral-900 data-checked:bg-neutral-900"
          />
          Show closed ({closedCount})
        </label>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2 py-0.5 text-xs font-medium",
        active ? "border-neutral-900 bg-neutral-900 text-white" : "border-black/10 bg-white text-neutral-700 hover:bg-neutral-50",
      )}
    >
      {children}
    </button>
  );
}
