/**
 * Offline / pre-migration fallback for expense numbers.
 * Live inserts omit `number` — Postgres trigger `expenses_assign_number`
 * fills `EXP-{seq}` when number is null or blank.
 */
export function nextExpenseSequence(existing: string[]) {
  return (
    existing.reduce((current, value) => {
      const match = value.match(/(\d+)$/);
      return match ? Math.max(current, Number(match[1])) : current;
    }, 1000) + 1
  );
}

export function nextExpenseNumber(existing: string[]) {
  return `EXP-${nextExpenseSequence(existing)}`;
}
