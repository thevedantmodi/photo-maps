import { getLocationGroups } from "@/lib/locationGroups";
import { UNDATED } from "@/lib/yearParam";
import type { Photo } from "@/app/types";

/** One location's photos from one year: a tile in the directory. */
export interface PlaceYear {
  id: string;
  /** The location's group, as the map draws it; place names are looked up by this. */
  placeId: string;
  longitude: number;
  latitude: number;
  /** UNDATED for photos with no date taken. */
  year: number;
  /** First and last day photographed that year, as YYYY-MM-DD; null when undated. */
  from: string | null;
  to: string | null;
  /** The most recent photo, which stands for the place. */
  cover: Photo;
  count: number;
}

export interface YearOfPlaces {
  year: number;
  places: PlaceYear[];
}

const day = (p: Photo) => (p.date ?? "").slice(0, 10);

/**
 * The located photos by year, then by location (the same groups the map uses), so a place
 * appears once in each year it was photographed however often that was. Most recent first;
 * undated photos close the list.
 */
export function getPlaceYears(photos: Photo[]): YearOfPlaces[] {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const byYear = new Map<number, PlaceYear[]>();

  for (const g of getLocationGroups(photos)) {
    const members = new Map<number, Photo[]>();
    for (const id of g.photoIds) {
      const photo = byId.get(id);
      if (!photo) continue;
      const year = photo.date ? Number(day(photo).slice(0, 4)) : UNDATED;
      members.set(year, [...(members.get(year) ?? []), photo]);
    }
    for (const [year, list] of members) {
      const sorted = list.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      const cover = sorted[sorted.length - 1];
      const entry: PlaceYear = {
        id: `${g.id}-${year}`,
        placeId: g.id,
        longitude: g.longitude,
        latitude: g.latitude,
        year,
        from: year === UNDATED ? null : day(sorted[0]),
        to: year === UNDATED ? null : day(cover),
        cover,
        count: sorted.length,
      };
      byYear.set(year, [...(byYear.get(year) ?? []), entry]);
    }
  }

  return Array.from(byYear, ([year, places]) => ({
    year,
    // Undated places have no order of their own: most photographs first.
    places: places.sort((a, b) =>
      year === UNDATED ? b.count - a.count : (b.to ?? "").localeCompare(a.to ?? ""),
    ),
  })).sort((a, b) => (a.year === UNDATED ? 1 : b.year === UNDATED ? -1 : b.year - a.year));
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * The months it was photographed in: "June", or "July – December". The year is the heading
 * above, and a range of days would read as one long stay when it's usually several visits.
 */
export function placeDates({ from, to }: Pick<PlaceYear, "from" | "to">): string {
  if (!from || !to) return "No date";
  const [first, last] = [from, to].map((d) => MONTHS[Number(d.slice(5, 7)) - 1]);
  return first === last ? first : `${first} – ${last}`;
}
