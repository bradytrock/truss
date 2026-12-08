"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CompanyContractType } from "@/lib/types";

export function ChooseContractDialog({
  open,
  onOpenChange,
  title,
  description,
  contracts,
  selectedId,
  pending,
  confirmLabel = "Send with this contract",
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  contracts: CompanyContractType[];
  selectedId: string;
  pending?: boolean;
  confirmLabel?: string;
  onConfirm: (contractTypeId: string) => void;
}) {
  const [choice, setChoice] = useState(selectedId);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setChoice(selectedId);
  }
  const selected = contracts.some((contract) => contract.id === choice) ? choice : selectedId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} unsavedGuard={false}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="sr-only">Contract</legend>
          {contracts.map((contract) => {
            const active = contract.id === selected;
            return (
              <label
                key={contract.id}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm ${
                  active ? "border-foreground" : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name="send-contract"
                  className="mt-0.5"
                  checked={active}
                  disabled={pending}
                  onChange={() => setChoice(contract.id)}
                />
                <span>
                  <span className="font-medium">{contract.name}</span>
                  {contract.isDefault ? (
                    <span className="text-muted-foreground"> · Default</span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </fieldset>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={pending || !selected} onClick={() => onConfirm(selected)}>
            {pending ? "Sending…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
