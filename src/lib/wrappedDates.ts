/**
 * When each year's Wrapped opens, kept apart from lib/wrapped.ts so a caller can ask
 * without pulling in the story's code. A year's story is public from its date on.
 */
export const WRAPPED_OPENS: Record<number, string> = {
  2026: '2026-12-04',
};

const today = (now: Date) => now.toISOString().slice(0, 10);

/** Years whose story is open, newest first. */
export function wrappedYears(now = new Date()): number[] {
  return Object.entries(WRAPPED_OPENS)
    .filter(([, opens]) => opens <= today(now))
    .map(([year]) => Number(year))
    .sort((a, b) => b - a);
}
