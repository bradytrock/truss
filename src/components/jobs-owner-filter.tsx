"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SEAT_ROLE_LABELS, type StaffMember } from "@/lib/types";
import {
  JOBS_UNASSIGNED_OWNER,
  jobsOwnerFilterIds,
  jobsOwnerFilterLabel,
  toggleJobsOwnerFilter,
} from "@/lib/visibility";

export function JobsOwnerFilter({
  people,
  selectedIds,
  onChange,
}: {
  people: StaffMember[];
  selectedIds: Set<string> | null;
  onChange: (next: Set<string> | null) => void;
}) {
  const allowedIds = jobsOwnerFilterIds(people);
  const checked = selectedIds ?? new Set(allowedIds);
  const label = jobsOwnerFilterLabel(selectedIds, people);
  const allSelected = selectedIds === null;
  const noneSelected = selectedIds !== null && selectedIds.size === 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="h-8 w-full justify-between rounded-lg border-black/10 bg-white px-2.5 font-normal shadow-none sm:w-auto sm:max-w-52"
            aria-label={`Show jobs for ${label}`}
          />
        }
      >
        <span className="min-w-0 truncate">Rep {label}</span>
        <ChevronDown className="size-3.5 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Whose jobs</DropdownMenuLabel>
          <DropdownMenuItem disabled={allSelected} onClick={() => onChange(null)}>
            Select all
          </DropdownMenuItem>
          <DropdownMenuItem disabled={noneSelected} onClick={() => onChange(new Set())}>
            Clear
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem
            checked={checked.has(JOBS_UNASSIGNED_OWNER)}
            closeOnClick={false}
            onCheckedChange={() =>
              onChange(toggleJobsOwnerFilter(JOBS_UNASSIGNED_OWNER, selectedIds, allowedIds))
            }
          >
            Unassigned
          </DropdownMenuCheckboxItem>
          {people.map((member) => (
            <DropdownMenuCheckboxItem
              key={member.id}
              checked={checked.has(member.id)}
              closeOnClick={false}
              onCheckedChange={() =>
                onChange(toggleJobsOwnerFilter(member.id, selectedIds, allowedIds))
              }
            >
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{member.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {SEAT_ROLE_LABELS[member.role] ?? member.role}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
