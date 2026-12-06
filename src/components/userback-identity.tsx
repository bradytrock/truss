"use client";

import { useEffect, useMemo } from "react";
import { useCrm } from "@/lib/crm-store";
import { applyUserbackIdentity, userbackIdentityFromAccount } from "@/lib/userback";

const IDENTIFY_WAIT_MS = 20_000;

/** Attaches the signed-in account to Userback after the widget script loads. */
export function UserbackIdentity() {
  const crm = useCrm();
  const profileId = crm.user.id;
  const companyId = crm.user.companyId;
  const company = crm.user.company;
  const name = crm.viewer?.name || crm.user.name;
  const email = crm.viewer?.email ?? "";
  const role = crm.viewer?.role || crm.user.role;
  const title = crm.viewer?.title || crm.user.title;
  const hydrated = crm.hydrated;

  const identity = useMemo(() => {
    if (!hydrated) return null;
    return userbackIdentityFromAccount({
      id: profileId,
      companyId,
      name,
      email,
      company,
      role,
      title,
    });
  }, [company, companyId, email, hydrated, name, profileId, role, title]);

  useEffect(() => {
    if (!identity) return;
    let cancelled = false;
    let timer = 0;
    const started = Date.now();
    const tick = () => {
      if (cancelled) return;
      const identified = applyUserbackIdentity(window, identity);
      if (identified || Date.now() - started >= IDENTIFY_WAIT_MS) return;
      timer = window.setTimeout(tick, 300);
    };
    tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [identity]);

  return null;
}
