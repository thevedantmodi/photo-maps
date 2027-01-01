---
name: fix-place-names
description: Audit and fix the place names on Photo Maps (Directory tiles, photo pages, share cards) so they all read "Place, State" in the US and "Place, Country" elsewhere. Use when the user asks to fix, clean up, standardize or check place or location names, says a name on the Directory looks wrong, messy or is in another language, or has just uploaded photos from somewhere new.
---

# Fix place names

Names come from Mapbox unless a custom place (the `places` table, `/admin` → Places) covers
the spot. This finds names that read badly and adds or edits custom places to fix them.

The script uses `.env.local`, which is the **production** database, whatever `next dev` points
at. Saved names are live at once, so nothing is written until the user has approved the list.

## 1. Audit

```bash
node --env-file=.env.local --import tsx .claude/skills/fix-place-names/scripts/places.ts audit
```

It lists every location with its name, where the name came from, its centre, how far its
photos spread, its photos' slugs, and any flags. Flags are only the mechanical problems. Read
the whole list too: the slugs usually say what the user calls a place, and Mapbox often names
the nearest small town instead (Shandaken for `catskills-bench`, Beverly Hills for
`losangeles-…`, Cambria for `bigsur-…`).

If many names are "only coordinates", Mapbox is refusing the token rather than the names being
bad: stop and tell the user.

If the user named particular places, fix those and mention any others worth fixing.

## 2. Choose names

- US: `Place, State`, in full (`Lake Tahoe, California`). Elsewhere: `Place, Country`
  (`Porto, Portugal`), not the province or region.
- City-states stand alone: `Singapore`, `Hong Kong`.
- English, and the name a visitor would use, not the administrative one.
- A location holding two distinct spots takes both: `Kyoto & Osaka, Japan`.
- Keep it under about 34 characters, so it fits one line on a Directory tile.
- If a slug and its pin disagree (`udaipur-…` pinned in Jaipur), don't rename around it. The
  pin or the slug is wrong and only the user knows which, so report it.

**Radius (km):** a custom place names a location when it covers the location's *centre*, and
also names any single photo inside it. Start with the location's spread, at least 10. The
centre moves when the Directory is filtered by year, so a "reads … under" flag usually means
the radius needs to be larger. Where circles overlap, the nearest centre wins.

## 3. Preview, then ask

Write the changes to a JSON file in the scratchpad. Entries with an `id` (shown by the audit)
edit that custom place; entries without one add a place.

```json
[
  { "name": "Porto, Portugal", "lat": 41.1425, "lon": -8.61243, "radius_km": 10 },
  { "id": "<custom place id>", "name": "Lake Tahoe, California" }
]
```

```bash
node --env-file=.env.local --import tsx .claude/skills/fix-place-names/scripts/places.ts apply <file.json>
```

Without `--write` this saves nothing and prints each name that would change, in every year
view. Check that it changes only what you meant. Show the user a table of old name → new name,
say it goes live immediately, and wait for a yes. If they already approved these exact names
in this conversation, go ahead.

## 4. Save and check

Run the same command with `--write`. It prints the path of an undo file; pass that on. Then
run the audit again and report what changed and anything left for the user to decide.

To reverse a save:

```bash
node --env-file=.env.local --import tsx .claude/skills/fix-place-names/scripts/places.ts undo <undo-file.json>
```

Share cards already made keep the old name until they are regenerated in the admin.
