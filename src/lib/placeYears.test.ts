import assert from "node:assert/strict";
import { test } from "node:test";

import { getPlaceYears, placeDates } from "./placeYears";
import { UNDATED, yearOf } from "./yearParam";
import type { Photo } from "../app/types";

const photo = (id: string, date: string | null, lat = 40.7, lon = -74) =>
  ({ id, date, lat, lon }) as unknown as Photo;

test("a place appears once per year, however far apart its photos are", () => {
  const years = getPlaceYears([
    photo("a", "2026-07-29"),
    photo("b", "2026-12-16"),
    photo("c", "2025-03-01"),
    photo("d", "2026-12-29", 37, -122),
    photo("e", null),
  ]);
  assert.deepEqual(years.map((y) => y.year), [2026, 2025, UNDATED]);
  assert.deepEqual(years[0].places.map((p) => [p.cover.id, p.count]), [["d", 1], ["b", 2]]);
});

test("dates read as a day, days in a month, or months", () => {
  assert.equal(placeDates({ from: "2026-03-12", to: "2026-03-12" }), "12 March");
  assert.equal(placeDates({ from: "2026-03-10", to: "2026-03-19" }), "10–19 March");
  assert.equal(placeDates({ from: "2026-07-29", to: "2026-12-16" }), "July – December");
  assert.equal(placeDates({ from: null, to: null }), "No date");
});

test("the year filter and the directory agree on a photo from 1 January", () => {
  const p = photo("a", "2026-01-01T00:00:00.000Z");
  assert.equal(yearOf(p), 2026);
  assert.equal(getPlaceYears([p])[0].year, 2026);
});
