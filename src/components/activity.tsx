"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MentionComposer } from "@/components/qb-review-comments";
import { Button } from "@/components/ui/button";
import { activityMentionedStaff } from "@/lib/activity-mentions";
import { useCrm } from "@/lib/crm-store";
import { emailStatusLabel, emailStatusNeedsRefresh, emailStatusTone } from "@/lib/email-status";
import { formatRelative } from "@/lib/format";
import { parseMentionedStaff } from "@/lib/mentions";
import { ACTIVITY_LABELS, type Activity, type ActivityType } from "@/lib/types";
import { cn } from "@/lib/utils";


function EmailStatusBadge({ status }: { status?: string }) {
  const label = emailStatusLabel(status);
  const tone = emailStatusTone(status);
  if (!label || !tone) return null;
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        tone === "ok" && "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
        tone === "bad" && "bg-destructive/10 text-destructive",
        tone === "wait" && "bg-amber-500/15 text-amber-900 dark:text-amber-200",
        tone === "muted" && "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

const types = ["note", "call", "email", "text", "meeting", "site_walk"] as const;

function personInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
}

export function ActivityComposer({
  entityType,
  entityId,
  focusRequest = 0,
  tone = "default",
}: {
  entityType: "opportunity" | "job" | "client";
  entityId: string;
  focusRequest?: number;
  tone?: "default" | "record";
}) {
  const { addActivity, staff } = useCrm();
  const [body, setBody] = useState("");
  const [type, setType] = useState<Exclude<ActivityType, "stage_change" | "audit">>("note");
  const [pending, setPending] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusRequest) return;
    const field = bodyRef.current?.querySelector("textarea");
    if (!field) return;
    field.focus();
    field.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusRequest]);

  async function submit() {
    if (!body.trim()) {
      toast.error("Write a note, call recap, or meeting summary first.");
      return;
    }
    const mentionedStaffIds = parseMentionedStaff(body, staff).map((member) => member.id);
    setPending(true);
    try {
      const ok = await addActivity({
        entityType,
        entityId,
        type,
        body: body.trim(),
        mentionedStaffIds,
      });
      if (!ok) return;
      setBody("");
      if (mentionedStaffIds.length === 0) toast.success("Logged to the record.");
    } finally {
      setPending(false);
    }
  }

  const typeButtons = types.map((item) => (
    <Button
      key={item}
      type="button"
      size="sm"
      variant={type === item ? "secondary" : "ghost"}
      className={cn(tone === "record" && "h-7 rounded-md px-2.5 text-xs shadow-none", type === item && tone === "record" && "bg-card")}
      onClick={() => setType(item)}
    >
      {ACTIVITY_LABELS[item]}
    </Button>
  ));

  if (tone === "record") {
    return (
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold tracking-[0.16em] uppercase">Activity</p>
          <div className="flex flex-wrap gap-0.5 rounded-lg bg-muted/70 p-0.5">{typeButtons}</div>
        </div>
        <div ref={bodyRef} className="rounded-[12px] border bg-card p-3">
          <MentionComposer
            value={body}
            onChange={setBody}
            placeholder="What happened? Bid recap, owner call, site walk notes... Type @ to tag someone."
            rows={3}
            disabled={pending}
            className="border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
          />
          <div className="mt-2 flex justify-end">
            <Button size="sm" disabled={pending} onClick={() => void submit()}>
              Log activity
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={bodyRef} className="rounded-md border bg-card p-3">
      <div className="mb-2 flex flex-wrap gap-1">{typeButtons}</div>
      <MentionComposer
        value={body}
        onChange={setBody}
        placeholder="What happened? Bid recap, owner call, site walk notes... Type @ to tag someone."
        rows={3}
        disabled={pending}
      />
      <div className="mt-2 flex justify-end">
        <Button size="sm" disabled={pending} onClick={() => void submit()}>
          Log activity
        </Button>
      </div>
    </div>
  );
}

export function ActivityList({
  items,
  empty,
  tone = "default",
}: {
  items: Activity[];
  empty: string;
  tone?: "default" | "record";
}) {
  const { staff, refreshEmailStatuses } = useCrm();
  const openKey = items
    .filter((activity) => activity.resendId && emailStatusNeedsRefresh(activity.emailStatus))
    .map((activity) => activity.id)
    .sort()
    .join(",");

  useEffect(() => {
    if (!openKey) return;
    let stopped = false;
    let timer = 0;
    const ids = openKey.split(",");
    async function pull() {
      const pending = await refreshEmailStatuses(ids);
      if (stopped || !pending) return;
      timer = window.setTimeout(() => void pull(), 20000);
    }
    void pull();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [openKey, refreshEmailStatuses]);


  if (items.length === 0) {
    if (tone === "record") return null;
    return <p className="py-8 text-sm text-muted-foreground">{empty}</p>;
  }

  if (tone === "record") {
    return (
      <ol className="mt-4 divide-y">
        {items.map((activity) => {
          const tagged = activityMentionedStaff(activity, staff);
          return (
            <li key={activity.id} className="flex gap-3 py-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground">
                {personInitials(activity.author)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-sm font-medium">{activity.author}</span>
                  <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {ACTIVITY_LABELS[activity.type]}
                  </span>
                  <EmailStatusBadge status={activity.emailStatus} />
                  <span className="text-xs text-muted-foreground">{formatRelative(activity.createdAt)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{activity.body}</p>
                {tagged.length > 0 ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Tagged {tagged.map((member) => member.name).join(", ")}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className="space-y-0">
      {items.map((activity, index) => {
        const tagged = activityMentionedStaff(activity, staff);
        return (
          <li key={activity.id} className="relative flex gap-3 pb-5 last:pb-0">
            {index !== items.length - 1 ? (
              <span className="absolute top-6 bottom-0 left-[7px] w-px bg-border" />
            ) : null}
            <span
              className={cn(
                "relative z-10 mt-1.5 size-1.5 shrink-0 rounded-full",
                activity.type === "text"
                  ? "bg-sky-600"
                  : activity.type === "audit"
                  ? "bg-destructive/70"
                  : activity.type === "stage_change"
                    ? "bg-primary"
                    : "bg-foreground/35"
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-sm font-medium">{activity.author}</span>
                <span className="text-xs text-muted-foreground">
                  {ACTIVITY_LABELS[activity.type]} · {formatRelative(activity.createdAt)}
                </span>
                <EmailStatusBadge status={activity.emailStatus} />
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                {activity.body}
              </p>
              {tagged.length > 0 ? (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Tagged {tagged.map((member) => member.name).join(", ")}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
