/** Fallback when a session has no explicit ringUntil (older rows). */
export const RING_FALLBACK_SECONDS = 120;

export function ringTimeoutMs(targets: Array<{ ringTimeoutSeconds?: number }>) {
  const seconds = Math.max(5, ...targets.map((target) => target.ringTimeoutSeconds || 25), 25);
  return seconds * 1000;
}

export function ringUntilIso(targets: Array<{ ringTimeoutSeconds?: number }>, now = Date.now()) {
  return new Date(now + ringTimeoutMs(targets)).toISOString();
}

export function ringDeadlineMs(input: {
  startedAt?: string | null;
  ringUntil?: string | null;
  fallbackSeconds?: number;
}) {
  const explicit = input.ringUntil ? Date.parse(input.ringUntil) : NaN;
  if (Number.isFinite(explicit)) return explicit;
  const started = input.startedAt ? Date.parse(input.startedAt) : NaN;
  if (!Number.isFinite(started)) return null;
  return started + (input.fallbackSeconds ?? RING_FALLBACK_SECONDS) * 1000;
}

export function isRingExpired(
  input: { startedAt?: string | null; ringUntil?: string | null },
  now = Date.now(),
) {
  const deadline = ringDeadlineMs(input);
  return deadline != null && now >= deadline;
}
