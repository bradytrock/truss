"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PERMIT_CLOSEOUT_EVENT, permitStatusLabel, type JobCloseoutBlock } from "@/lib/permits";

export function PermitCloseoutHost() {
  const [block, setBlock] = useState<JobCloseoutBlock | null>(null);

  useEffect(() => {
    const onBlock = (event: Event) => {
      const detail = (event as CustomEvent<JobCloseoutBlock>).detail;
      if (detail?.permits?.length) setBlock(detail);
    };
    window.addEventListener(PERMIT_CLOSEOUT_EVENT, onBlock);
    return () => window.removeEventListener(PERMIT_CLOSEOUT_EVENT, onBlock);
  }, []);

  return (
    <Dialog open={Boolean(block)} onOpenChange={(open) => { if (!open) setBlock(null); }} unsavedGuard={false}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Open permits</DialogTitle>
          <DialogDescription>{block?.message}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          {block?.permits.map((permit) => (
            <li key={permit.id}>
              <Link href={permit.href} className="font-medium underline" onClick={() => setBlock(null)}>
                {permit.number}
              </Link>
              <span className="text-muted-foreground"> · {permitStatusLabel(permit.status)}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
