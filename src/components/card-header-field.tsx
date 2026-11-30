"use client";

import { useRef, useState } from "react";
import { ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LOGO_ACCEPT, validateLogoFile } from "@/lib/company-logo";
import { useCrm } from "@/lib/crm-store";
import type { StaffMember } from "@/lib/types";

/**
 * A person's header art. Saves on its own. Blank keeps the company image,
 * or the solid red band when the company has not set one.
 */
export function CardHeaderImageField({ member }: { member: StaffMember }) {
  const crm = useCrm();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const own = member.cardHeaderUrl?.trim() ?? "";
  const company = crm.company.cardHeaderUrl?.trim() ?? "";
  const preview = own || company;

  async function pick(file: File) {
    const invalid = validateLogoFile(file, "image");
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const ok = await crm.uploadStaffCardHeader(member.id, file);
      if (!ok) setError("Could not upload that image. Try a smaller JPG or PNG.");
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setError(null);
    setBusy(true);
    try {
      await crm.removeStaffCardHeader(member.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative aspect-[2.4/1] w-full max-w-xs shrink-0 overflow-hidden rounded-xl border bg-[#d71c27] sm:w-64">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-1 text-white/80">
              <ImageIcon className="size-5" />
              <span className="text-xs">Solid red</span>
            </div>
          )}
          {own ? (
            <span className="absolute top-2 left-2 rounded-full bg-neutral-950/80 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">
              This card
            </span>
          ) : company ? (
            <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-neutral-700 uppercase">
              Company
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void pick(file);
            }}
          />
          <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? "Uploading…" : own ? "Replace image" : "Upload image"}
          </Button>
          {own ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void clear()}>
              Use company header
            </Button>
          ) : null}
          <p className="basis-full text-xs text-muted-foreground">
            {own
              ? "Only this card uses this image. Saves as soon as you pick it."
              : company
                ? "Using the company header. An image here replaces it on this card only."
                : "No company header yet, so the card is solid red. An image here is just for this card."}{" "}
            Wide photo under 2 MB.
          </p>
        </div>
      </div>
      {error ? <p className="text-sm font-medium text-primary">{error}</p> : null}
    </div>
  );
}
