"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, CalendarClock, FileSignature, ListChecks, Target } from "lucide-react";
import { PaceBadge } from "@/components/home-widgets";
import { Card } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format";
import type { HomeDeskModel } from "@/lib/home-desk";
import { cn } from "@/lib/utils";

/**
 * The four numbers that answer "how am I doing and what's next" before any
 * widget: signed vs goal, what needs you, today's calendar, money still out.
 */
export function HomePulse({
  desk,
  hrefs,
}: {
  desk: HomeDeskModel;
  /** Where each tile goes: an in-page widget anchor when it is on Home, else its page. */
  hrefs: { signed: string; needs: string; today: string; proposals: string };
}) {
  const { signed, counts, proposals } = desk;
  const late = desk.rows.filter((row) => row.badge === "OVERDUE" || row.badge === "CALLBACK" || row.statusTone === "late").length;
  const todayCount = desk.earlier.length + desk.upcoming.length;
  const next = desk.upcoming[0];

  return (
    <section aria-label="Today at a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <PulseTile
        href={hrefs.signed}
        icon={<Target />}
        label="Signed this month"
        value={formatCurrency(signed.amount)}
      >
        {signed.quota > 0 ? (
          <>
            <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, signed.percent)}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PaceBadge amount={signed.amount} goal={signed.quota} pacePercent={signed.pacePercent} />
              <span className="text-[12px] text-muted-foreground">{signed.percent}% of {formatCurrency(signed.quota)}</span>
            </div>
          </>
        ) : (
          <p className="mt-2 text-[12px] text-muted-foreground">
            {signed.count} contract{signed.count === 1 ? "" : "s"} · set a goal in Settings
          </p>
        )}
      </PulseTile>

      <PulseTile href={hrefs.needs} icon={<ListChecks />} label="Needs you" value={String(counts.all)} tone={late ? "alert" : "default"}>
        <p className="mt-2 text-[12px] text-muted-foreground">
          {late ? (
            <span className="font-medium text-[#b3261e]">{late} overdue</span>
          ) : counts.all ? (
            "Nothing overdue"
          ) : (
            "You're all caught up"
          )}
          {counts.calls ? ` · ${counts.calls} call${counts.calls === 1 ? "" : "s"}` : ""}
          {counts.money ? ` · ${counts.money} money` : ""}
        </p>
      </PulseTile>

      <PulseTile href={hrefs.today} icon={<CalendarClock />} label="Today" value={`${todayCount} event${todayCount === 1 ? "" : "s"}`}>
        <p className="mt-2 truncate text-[12px] text-muted-foreground">
          {next ? (
            <>
              Next <span className="font-medium text-foreground">{next.time}</span> · {next.title}
            </>
          ) : todayCount ? (
            "Nothing else today"
          ) : (
            "Open calendar"
          )}
        </p>
      </PulseTile>

      <PulseTile href={hrefs.proposals} icon={<FileSignature />} label="Proposals out" value={formatCurrency(proposals.amount)}>
        <p className="mt-2 text-[12px] text-muted-foreground">
          {proposals.count ? `${proposals.count} unsigned · chase them` : "Nothing waiting on a signature"}
        </p>
      </PulseTile>
    </section>
  );
}

function PulseTile({
  href,
  icon,
  label,
  value,
  tone = "default",
  children,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value: string;
  tone?: "default" | "alert";
  children: ReactNode;
}) {
  return (
    <Link href={href} className="group min-w-0 rounded-2xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
      <Card className="h-full gap-0 rounded-2xl px-4 py-3.5 shadow-none ring-0 transition-colors group-hover:border-foreground/25">
        <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground [&_svg]:size-3.5">
          {icon}
          <span className="truncate">{label}</span>
          <ArrowUpRight className="ml-auto opacity-0 transition-opacity group-hover:opacity-100" />
        </p>
        <p
          className={cn(
            "mt-1.5 text-[1.6rem] leading-none font-semibold tracking-tight tabular-nums",
            tone === "alert" ? "text-[#b3261e]" : "text-foreground",
          )}
        >
          {value}
        </p>
        {children}
      </Card>
    </Link>
  );
}
