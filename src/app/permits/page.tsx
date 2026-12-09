"use client";

import { Suspense } from "react";
import { PermitsBoard } from "@/components/permits-board";

export default function PermitsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading permits…</p>}>
      <PermitsBoard />
    </Suspense>
  );
}
