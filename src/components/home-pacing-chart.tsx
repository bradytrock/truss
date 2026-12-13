"use client";

import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { formatCompactCurrency } from "@/lib/home-dashboard";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

const config = {
  signed: { label: "Signed", color: "var(--foreground)" },
  pace: { label: "Goal pace", color: "#c4a15a" },
} satisfies ChartConfig;

/**
 * Running signed total for the month against a straight-line path to the goal.
 * The signed area stops at today; the pace line runs to month end.
 */
export function PacingChart({
  byDay,
  daysInMonth,
  goal,
  monthIndex,
  className,
}: {
  byDay: number[];
  daysInMonth: number;
  goal: number;
  /** 0-based month, for tooltip dates. */
  monthIndex: number;
  className?: string;
}) {
  const monthShort = new Date(2000, monthIndex, 1).toLocaleDateString("en-US", { month: "short" });
  const rows = Array.from({ length: daysInMonth }, (_, index) => ({
    day: index + 1,
    signed: index < byDay.length ? byDay[index] : null,
    pace: goal > 0 ? Math.round((goal * (index + 1)) / daysInMonth) : null,
  }));
  const ticks = [1, 8, 15, 22, daysInMonth].filter((day, index, all) => day <= daysInMonth && all.indexOf(day) === index);
  return (
    <ChartContainer config={config} className={cn("aspect-auto h-36 w-full", className)}>
      <ComposedChart data={rows} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id="pacingSignedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-signed)" stopOpacity={0.18} />
            <stop offset="100%" stopColor="var(--color-signed)" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis
          dataKey="day"
          type="number"
          domain={[1, daysInMonth]}
          ticks={ticks}
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          tickFormatter={(day) => `${monthShort} ${day}`}
          tick={{ fontSize: 11 }}
        />
        <YAxis
          width={40}
          tickLine={false}
          axisLine={false}
          tickCount={3}
          tickFormatter={(value) => `$${formatCompactCurrency(Number(value))}`}
          tick={{ fontSize: 11 }}
        />
        <ChartTooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={
            <ChartTooltipContent
              indicator="line"
              labelFormatter={(_, payload) => `${monthShort} ${payload[0]?.payload?.day ?? ""}`}
              formatter={(value, name, item) => (
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="h-2.5 w-1 rounded-[2px]" style={{ backgroundColor: item.color }} />
                    {config[name as keyof typeof config]?.label ?? name}
                  </span>
                  <span className="font-mono font-medium text-foreground tabular-nums">{formatCurrency(Number(value))}</span>
                </div>
              )}
            />
          }
        />
        {goal > 0 ? (
          <Line
            dataKey="pace"
            type="linear"
            stroke="var(--color-pace)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
        ) : null}
        <Area
          dataKey="signed"
          type="stepAfter"
          stroke="var(--color-signed)"
          strokeWidth={2}
          fill="url(#pacingSignedFill)"
          connectNulls={false}
          dot={false}
          activeDot={{ r: 3.5 }}
        />
      </ComposedChart>
    </ChartContainer>
  );
}
