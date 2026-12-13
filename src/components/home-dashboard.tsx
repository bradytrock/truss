"use client";

import { useMemo } from "react";
import { HomePulse } from "@/components/home-pulse";
import { HomeWidget, type HomeWidgetData } from "@/components/home-widgets";
import { homeWidgetSizeClass, universalHomeLayout, type HomeWidgetId } from "@/lib/home-widgets";
import type { SeatRole } from "@/lib/types";
import { cn } from "@/lib/utils";
import { canViewAccounting } from "@/lib/visibility";

/** Home: the same fixed dashboard for every seat. */
export function HomeDashboard({ data, role }: { data: HomeWidgetData; role: SeatRole | undefined }) {
  const sections = useMemo(
    () =>
      universalHomeLayout({
        role,
        canViewAccounting: Boolean(role && canViewAccounting(role)),
        flaggedRecords: data.desk.attention.length,
      }),
    [data.desk.attention.length, role],
  );
  const placed = new Set(sections.flatMap((section) => section.widgets.map((widget) => widget.id)));
  const anchor = (id: HomeWidgetId, fallback: string) => (placed.has(id) ? `#home-${id}` : fallback);
  const dateLabel = data.now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-heading text-[2.35rem] leading-none font-normal tracking-tight text-foreground sm:text-[2.7rem]">
          {data.desk.greeting}
        </h1>
        <p className="mt-1.5 text-[13px] text-muted-foreground">{dateLabel}</p>
      </header>

      <HomePulse
        desk={data.desk}
        hrefs={{
          signed: anchor("monthPacing", "/reports"),
          needs: anchor("needsYou", "/tasks"),
          today: anchor("todayAgenda", "/calendar"),
          proposals: anchor("proposalsToChase", "/estimates"),
        }}
      />

      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`home-section-${section.id}`} className="space-y-3">
          <h2
            id={`home-section-${section.id}`}
            className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
          >
            {section.title}
          </h2>
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 lg:grid-cols-12">
            {section.widgets.map((placement) => (
              <div
                key={placement.id}
                id={`home-${placement.id}`}
                className={cn("min-w-0 scroll-mt-4", homeWidgetSizeClass(placement.size))}
              >
                <HomeWidget id={placement.id} size={placement.size} data={data} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
