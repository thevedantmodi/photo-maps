/**
 * Audits and edits the custom place names. See ../SKILL.md. Run from the repo root:
 *   node --env-file=.env.local --import tsx <this file> audit | apply <file> [--write] | undo <file>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";

import { parsePlaceBody, type PlaceInput } from "../../../../src/app/api/admin/places/validate";
import type { Photo } from "../../../../src/app/types";
import { db } from "../../../../src/db";
import { places, type PlaceRow } from "../../../../src/db/schema";
import { findCustomPlace, type CustomPlace } from "../../../../src/lib/customPlaces";
import { distanceKm } from "../../../../src/lib/gps";
import { getLocationGroups } from "../../../../src/lib/locationGroups";
import { reverseGeocode } from "../../../../src/lib/mapboxGeocode";
import { getPublishedPhotos } from "../../../../src/lib/photos";
import { toCustomPlace } from "../../../../src/lib/places";
import { UNDATED, yearOf } from "../../../../src/lib/yearParam";

const ONE_LINE = 34;
const CITY_STATES = ["Singapore", "Hong Kong", "Macau", "Monaco"];

interface Location {
  view: string;
  name: string;
  custom: CustomPlace | null;
  lat: number;
  lon: number;
  spreadKm: number;
  photos: Photo[];
}

// The Mapbox token only answers requests that come from the site, localhost included. A
// browser says where it is by itself; here it has to be said.
const plainFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  if (!String(input).startsWith("https://api.mapbox.com/")) return plainFetch(input, init);
  return plainFetch(input, { ...init, headers: { ...init?.headers, referer: "http://localhost:3000/" } });
};

const mapboxNames = new Map<string, Promise<string>>();

/** Every location in every Directory view: all years, then each year on its own. */
async function locations(photos: Photo[], custom: CustomPlace[]): Promise<Location[]> {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const years = [...new Set(photos.map(yearOf))].sort((a, b) => b - a);
  const out: Location[] = [];
  for (const year of [null, ...years]) {
    const shown = year === null ? photos : photos.filter((p) => yearOf(p) === year);
    for (const g of getLocationGroups(shown)) {
      const hit = findCustomPlace(custom, g.longitude, g.latitude);
      const key = `${g.longitude.toFixed(2)},${g.latitude.toFixed(2)}`;
      if (!hit && !mapboxNames.has(key)) {
        const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
        mapboxNames.set(key, reverseGeocode(g.longitude, g.latitude, token, []));
      }
      const members = g.photoIds.map((id) => byId.get(id)!);
      const centre = { latitude: g.latitude, longitude: g.longitude };
      out.push({
        view: year === null ? "All" : year === UNDATED ? "Undated" : String(year),
        name: hit?.name ?? (await mapboxNames.get(key)!),
        custom: hit,
        lat: g.latitude,
        lon: g.longitude,
        spreadKm: Math.max(...members.map((p) => distanceKm(centre, { latitude: p.lat!, longitude: p.lon! }))),
        photos: members,
      });
    }
  }
  return out;
}

function flags(name: string): string[] {
  const found: string[] = [];
  const parts = name.split(",").map((s) => s.trim());
  if (/^-?\d/.test(name)) found.push("no name, only coordinates");
  else if (parts.length === 1 && !CITY_STATES.includes(name)) found.push("no state or country");
  if (parts.length === 2 && parts[0] === parts[1]) found.push("same word twice");
  if (parts.length > 2) found.push("too many parts");
  if (/[^\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{M}\p{S}]/u.test(name)) found.push("not in English");
  if (name.startsWith("Near ")) found.push("nearest town, not the place");
  if (name.length > ONE_LINE) found.push("too long for one line");
  return found;
}

async function audit(photos: Photo[], custom: CustomPlace[]) {
  const all = await locations(photos, custom);
  const main = all.filter((l) => l.view === "All");
  const nameOf = new Map(main.flatMap((l) => l.photos.map((p) => [p.id, l.name] as const)));
  for (const l of main) {
    const ids = new Set(l.photos.map((p) => p.id));
    const found = flags(l.name);
    for (const other of all) {
      if (other.view !== "All" && other.name !== l.name && other.photos.some((p) => ids.has(p.id))) {
        found.push(`reads "${other.name}" under ${other.view} (${other.lat.toFixed(3)}, ${other.lon.toFixed(3)})`);
      }
    }
    const slugs = l.photos.map((p) => p.friendly_name);
    console.log(`\n${l.name}`);
    console.log(
      `  ${l.custom ? `custom ${l.custom.id}, radius ${l.custom.radiusKm} km` : "mapbox"} | centre ${l.lat.toFixed(5)}, ${l.lon.toFixed(5)} | spread ${Math.ceil(l.spreadKm)} km`,
    );
    console.log(`  ${slugs.slice(0, 12).join(" ")}${slugs.length > 12 ? ` +${slugs.length - 12}` : ""}`);
    for (const f of found) console.log(`  ! ${f}`);
  }
  const used = new Set(all.map((l) => l.custom?.id));
  const unused = custom.filter((c) => !used.has(c.id));
  if (unused.length) console.log(`\nCustom places naming no location: ${unused.map((c) => c.name).join("; ")}`);
  console.log(`\n${main.length} locations, ${nameOf.size} photos`);
}

interface Undo {
  added: string[];
  before: PlaceRow[];
}

/** Each write on its own, as the admin does it; the undo file is saved before the first. */
async function apply(file: string, write: boolean, photos: Photo[], rows: PlaceRow[]) {
  const input = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>[];
  const names = new Set<string>();
  const changes = input.map((entry) => {
    const current = entry.id ? rows.find((r) => r.id === entry.id) : undefined;
    if (entry.id && !current) throw new Error(`No custom place has the id ${entry.id}`);
    const value = parsePlaceBody({ ...current, ...entry });
    if ("error" in value) throw new Error(`${entry.name ?? entry.id}: ${value.error}`);
    if (names.has(value.name) || rows.some((r) => r.name === value.name && r.id !== current?.id)) {
      throw new Error(`There is already a place called ${value.name}`);
    }
    names.add(value.name);
    return { current, value };
  });

  const planned = [
    ...rows.filter((r) => !changes.some((c) => c.current?.id === r.id)).map(toCustomPlace),
    ...changes.map(({ current, value }, i) => ({
      id: current?.id ?? `new-${i}`,
      name: value.name,
      latitude: value.lat,
      longitude: value.lon,
      radiusKm: value.radius_km,
    })),
  ];
  const before = await locations(photos, rows.map(toCustomPlace));
  const after = await locations(photos, planned);
  before.forEach((b, i) => {
    if (b.name !== after[i].name) console.log(`${b.view}: ${b.name} -> ${after[i].name}`);
  });
  const hits = new Set(after.map((l) => l.custom?.name));
  for (const { value } of changes) {
    if (!hits.has(value.name)) console.log(`! ${value.name} covers no location's centre`);
    for (const f of flags(value.name)) console.log(`! ${value.name}: ${f}`);
  }
  if (!write) return console.log("\nPreview only, nothing saved. Add --write to save.");

  const undo: Undo = { added: [], before: changes.flatMap((c) => c.current ?? []) };
  const undoFile = join(tmpdir(), `place-names-undo-${Date.now()}.json`);
  const save = () => writeFileSync(undoFile, JSON.stringify(undo, null, 2));
  save();
  console.log(`\nUndo file: ${undoFile}`);
  for (const { current, value } of changes) {
    if (current) await db.update(places).set(value).where(eq(places.id, current.id));
    else {
      const [row] = await db.insert(places).values(value).returning();
      undo.added.push(row.id);
      save();
    }
  }
  console.log(`Saved: ${undo.added.length} added, ${undo.before.length} edited.`);
}

async function undoSave(file: string) {
  const undo = JSON.parse(readFileSync(file, "utf8")) as Undo;
  for (const { id, name, lat, lon, radius_km } of undo.before) {
    const value: PlaceInput = { name, lat, lon, radius_km };
    await db.update(places).set(value).where(eq(places.id, id));
  }
  for (const id of undo.added) await db.delete(places).where(eq(places.id, id));
  console.log(`Undone: ${undo.added.length} removed, ${undo.before.length} restored.`);
}

async function main() {
  const [command, file] = process.argv.slice(2);
  // Not getPlaces(): that hides a failed query behind an empty list.
  const rows = await db.select().from(places);
  if (command === "undo" && file) return undoSave(file);
  const photos = await getPublishedPhotos();
  if (command === "audit") return audit(photos, rows.map(toCustomPlace));
  if (command === "apply" && file) return apply(file, process.argv.includes("--write"), photos, rows);
  throw new Error("Use: audit | apply <file> [--write] | undo <file>");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
