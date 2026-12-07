import assert from "node:assert/strict";
import { isRingExpired, ringDeadlineMs, ringTimeoutMs, ringUntilIso } from "./no-answer.ts";

assert.equal(ringTimeoutMs([{ ringTimeoutSeconds: 20 }, { ringTimeoutSeconds: 40 }]), 40_000);
assert.equal(ringTimeoutMs([]), 25_000);

const now = Date.parse("2026-12-07T00:00:00.000Z");
assert.equal(ringUntilIso([{ ringTimeoutSeconds: 30 }], now), "2026-12-07T00:00:30.000Z");

assert.equal(
  ringDeadlineMs({ ringUntil: "2026-12-07T00:00:30.000Z", startedAt: "2026-12-07T00:00:00.000Z" }),
  Date.parse("2026-12-07T00:00:30.000Z"),
);
assert.equal(
  isRingExpired({ ringUntil: "2026-12-07T00:00:30.000Z" }, Date.parse("2026-12-07T00:00:31.000Z")),
  true,
);
assert.equal(
  isRingExpired({ ringUntil: "2026-12-07T00:00:30.000Z" }, Date.parse("2026-12-07T00:00:10.000Z")),
  false,
);
assert.equal(
  isRingExpired({ startedAt: "2026-12-07T00:00:00.000Z" }, Date.parse("2026-12-07T00:02:01.000Z")),
  true,
);
