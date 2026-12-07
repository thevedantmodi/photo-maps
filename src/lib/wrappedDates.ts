/**
 * When each year's Wrapped opens, kept apart from lib/wrapped.ts so the site header can
 * ask without pulling in the story's code. A year's story is public from its date on; the
 * header links to it from then until the end of the following January.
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

/** The year the header should link to right now, if any: from its opening to 31 January. */
export function wrappedInSeason(now = new Date()): number | null {
  const d = today(now);
  for (const year of wrappedYears(now)) {
    if (d >= WRAPPED_OPENS[year] && d <= `${year + 1}-01-31`) return year;
  }
  return null;
}
