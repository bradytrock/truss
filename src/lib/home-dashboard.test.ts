import assert from "node:assert/strict";
import { signedByDayThisMonth, type HomeWonDeal } from "./home-dashboard.ts";

const now = new Date(2026, 11, 5, 15, 0);
const deal = (wonAt: string, amount: number): HomeWonDeal => ({ amount, wonAt, source: "", sourceLabel: "" });

// Running total per day, 1st through today.
assert.deepEqual(
  signedByDayThisMonth(
    [deal("2026-12-02T10:00:00", 1000), deal("2026-12-02T16:00:00", 500), deal("2026-12-04T09:00:00", 2000)],
    now,
  ),
  [0, 1500, 1500, 3500, 3500],
);

// Other months, future days and bad dates are ignored.
assert.deepEqual(
  signedByDayThisMonth(
    [deal("2026-11-30T10:00:00", 900), deal("2025-12-03T10:00:00", 900), deal("2026-12-20T10:00:00", 900), deal("nope", 900)],
    now,
  ),
  [0, 0, 0, 0, 0],
);
