"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CallsDesk } from "@/components/calls-desk";
import { CALLING_UI_ENABLED } from "@/lib/calls/feature";
import { PRODUCT_NAME } from "@/lib/product";

export default function CallsPopupPage() {
  const router = useRouter();

  useEffect(() => {
    if (!CALLING_UI_ENABLED) {
      router.replace("/");
      return;
    }
    document.title = `Dialer · ${PRODUCT_NAME}`;
  }, [router]);

  if (!CALLING_UI_ENABLED) return null;
  return <CallsDesk variant="popup" />;
}
