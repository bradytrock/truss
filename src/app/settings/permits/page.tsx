"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SettingsPageHeader } from "@/components/settings-chrome";
import { SettingsAdminGate } from "@/components/settings-nav";
import { Button } from "@/components/ui/button";
import { useCrm } from "@/lib/crm-store";
import {
  PERMIT_NOTIFY_ROLE_LABELS,
  PERMIT_NOTIFY_ROLES,
  defaultPermitNotificationSettings,
  normalizePermitNotificationSettings,
  type PermitNotificationSettings,
  type PermitNotifyRole,
} from "@/lib/permits";
import { postPermit } from "@/lib/permits-client";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

function toggleRole(roles: PermitNotifyRole[], role: PermitNotifyRole, on: boolean) {
  if (on) return roles.includes(role) ? roles : [...roles, role];
  return roles.filter((item) => item !== role);
}

function toggleId(ids: string[], id: string, on: boolean) {
  if (on) return ids.includes(id) ? ids : [...ids, id];
  return ids.filter((item) => item !== id);
}

export default function PermitNotificationSettingsPage() {
  return (
    <SettingsAdminGate
      title="Permit notifications are restricted"
      description="Only a company admin can choose who is notified about permits."
    >
      <PermitNotificationSettings />
    </SettingsAdminGate>
  );
}

function PermitNotificationSettings() {
  const crm = useCrm();
  const [form, setForm] = useState<PermitNotificationSettings>(defaultPermitNotificationSettings);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured() || !crm.user.companyId) return;
    const supabase = createClient();
    void supabase
      .from("permit_notification_settings")
      .select("request_roles, request_staff_ids, fee_roles, fee_staff_ids")
      .eq("company_id", crm.user.companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setForm(
          normalizePermitNotificationSettings({
            requestRoles: data.request_roles,
            requestStaffIds: data.request_staff_ids,
            feeRoles: data.fee_roles,
            feeStaffIds: data.fee_staff_ids,
          }),
        );
      });
  }, [crm.user.companyId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await postPermit({ action: "settings", ...form });
      toast.success("Permit notifications saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save permit notifications.");
    } finally {
      setBusy(false);
    }
  }

  const people = crm.staff.filter((member) => !member.locked);

  return (
    <form className="space-y-6" onSubmit={(event) => void save(event)}>
      <SettingsPageHeader
        eyebrow="Company"
        title="Permit notifications"
        description="Company-wide only. These people get in-app notices and email. Permits never text anyone and never contact anyone outside the company."
      />
      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-medium">Status changes and reminders</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          A new request emails the job&apos;s assignees and the Permits notification group. This list covers later status changes. Expiration reminders at 7 and 1 days escalate to this list, and the permit assignee is included.
        </p>
        <div className="mt-3 flex flex-wrap gap-4">
          {PERMIT_NOTIFY_ROLES.map((role) => (
            <label key={role} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.requestRoles.includes(role)}
                onChange={(event) =>
                  setForm((current) => ({ ...current, requestRoles: toggleRole(current.requestRoles, role, event.target.checked) }))
                }
              />
              {PERMIT_NOTIFY_ROLE_LABELS[role]}
            </label>
          ))}
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {people.map((member) => (
            <li key={member.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.requestStaffIds.includes(member.id)}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      requestStaffIds: toggleId(current.requestStaffIds, member.id, event.target.checked),
                    }))
                  }
                />
                {member.name}
              </label>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-medium">Fee-due notices</h2>
        <p className="mt-1 text-sm text-muted-foreground">Defaults to Accounting when a permit is issued with a fee.</p>
        <div className="mt-3 flex flex-wrap gap-4">
          {PERMIT_NOTIFY_ROLES.map((role) => (
            <label key={role} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.feeRoles.includes(role)}
                onChange={(event) =>
                  setForm((current) => ({ ...current, feeRoles: toggleRole(current.feeRoles, role, event.target.checked) }))
                }
              />
              {PERMIT_NOTIFY_ROLE_LABELS[role]}
            </label>
          ))}
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {people.map((member) => (
            <li key={member.id}>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.feeStaffIds.includes(member.id)}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      feeStaffIds: toggleId(current.feeStaffIds, member.id, event.target.checked),
                    }))
                  }
                />
                {member.name}
              </label>
            </li>
          ))}
        </ul>
      </section>
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
