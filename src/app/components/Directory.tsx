"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import Reveal from "./Reveal";
import SiteHeader from "./SiteHeader";
import YearFilter from "./YearFilter";
import { Bone } from "./skeletons/Skeleton";
import { reverseGeocode } from "@/lib/mapboxGeocode";
import { getPlaceYears, placeDates } from "@/lib/placeYears";
import { UNDATED, yearOf, yearQuery, yearValue } from "@/lib/yearParam";
import type { CustomPlace } from "@/lib/customPlaces";
import type { Photo } from "../types";

interface DirectoryProps {
  photos: Photo[];
  places: CustomPlace[];
  /** From ?year= in the address, already checked against the photos. */
  initialYear: number | null;
}

/** Five decimals is about a metre. Unrounded, the server and browser can differ in the last digit. */
const coord = (n: number) => n.toFixed(5);

/**
 * A wall of places: under each year, one tile for every location photographed in it (the
 * same groups the map uses), showing its most recent photograph. Places are named by custom
 * places or Mapbox (cached in this browser). A tile opens the map there.
 */
export default function Directory({ photos, places, initialYear }: DirectoryProps) {
  const [year, setYear] = useState<number | null>(initialYear);

  // Same as the map: the year sits in the address so a filtered directory can be shared.
  const changeYear = (next: number | null) => {
    setYear(next);
    const url = new URL(window.location.href);
    if (next === null) url.searchParams.delete("year");
    else url.searchParams.set("year", yearValue(next));
    window.history.replaceState(window.history.state, "", url);
  };

  const shown = useMemo(
    () => (year === null ? photos : photos.filter((p) => yearOf(p) === year)),
    [photos, year],
  );

  const years = useMemo(() => getPlaceYears(shown), [shown]);
  // One name per place, however many years it appears in.
  const placeList = useMemo(() => {
    const seen = new Map<string, { id: string; longitude: number; latitude: number }>();
    for (const { placeId: id, longitude, latitude } of years.flatMap((y) => y.places)) {
      if (!seen.has(id)) seen.set(id, { id, longitude, latitude });
    }
    return Array.from(seen.values());
  }, [years]);

  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
    if (!token || placeList.length === 0) return;
    let cancelled = false;
    // Three lookups in flight at a time. One at a time let a single slow lookup (open
    // ocean, which searches outward in rings) hold up every row below it, even rows a
    // custom place or the cache could name at once.
    let next = 0;
    const worker = async () => {
      while (!cancelled && next < placeList.length) {
        const place = placeList[next++];
        const name = await reverseGeocode(place.longitude, place.latitude, token, places);
        if (cancelled) return;
        setNames((prev) => ({ ...prev, [place.id]: name }));
      }
    };
    for (let i = 0; i < Math.min(3, placeList.length); i++) void worker();
    return () => {
      cancelled = true;
    };
  }, [placeList, places]);

  return (
    <main className="dir">
      <SiteHeader current="directory" />

      <div className="dir-head">
        <h1>Directory</h1>
        {placeList.length > 0 && (
          <p className="dir-sum">
            {placeList.length}{" "}
            {placeList.length === 1 ? "place" : "places"}
          </p>
        )}
      </div>

      <YearFilter photos={photos} selectedYear={year} onYearChange={changeYear} />

      {placeList.length === 0 ? (
        <p className="dir-empty">
          {year === null
            ? "No located photos yet."
            : year === UNDATED
              ? "No located photos without a date."
              : `No located photos from ${year}.`}
        </p>
      ) : (
        years.map((y) => (
          <section
            key={y.year}
            className="dir-year"
            aria-label={y.year === UNDATED ? "Undated" : `Places in ${y.year}`}
          >
            <h2 className="dir-year-name">
              {/* The heading is the year filter too: it narrows to its year, or back to all. */}
              <button
                type="button"
                aria-pressed={year === y.year}
                aria-label={
                  year === y.year
                    ? "Show every year"
                    : `Show only ${y.year === UNDATED ? "undated photos" : y.year}`
                }
                onClick={() => changeYear(year === y.year ? null : y.year)}
              >
                {y.year === UNDATED ? "Undated" : y.year}
              </button>
            </h2>
            <ol className="dir-wall">
              {y.places.map((place, i) => {
                const name = names[place.placeId];
                const when = placeDates(place);
                const count = `${place.count} ${place.count === 1 ? "photo" : "photos"}`;
                const zoom = place.count > 1 ? 9 : 12;
                return (
                  <li key={place.id}>
                    <Reveal variant="develop" delay={(i % 3) * 90}>
                      <Link
                        className="dir-tile"
                        href={`/map?lon=${coord(place.longitude)}&lat=${coord(place.latitude)}&z=${zoom}${yearQuery(year)}`}
                        aria-label={`${name ?? "Loading place name"}, ${when}, ${count}. Open on the map`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- served from R2, already sized */}
                        <img src={place.cover.large_url} alt="" loading="lazy" />
                        <span className="dir-place">
                          {name ?? <Bone className="sk-text" style={{ width: "70%" }} />}
                        </span>
                        <span className="dir-when">
                          <span>{when}</span>
                          <span>{count}</span>
                        </span>
                      </Link>
                    </Reveal>
                  </li>
                );
              })}
            </ol>
          </section>
        ))
      )}
    </main>
  );
}
