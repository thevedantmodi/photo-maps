import { NextRequest, NextResponse, after } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { photos } from '@/db/schema';
import { deleteObject, getPublicUrl } from '@/lib/r2';
import { isValidLat, isValidLon } from '@/lib/gps';
import { parseCameraUpdate } from '@/lib/camera';
import { getBaseUrl } from '@/lib/baseUrl';
import {
  CARD_THEMES,
  generateAndStoreShareCard,
  legacyShareCardKey,
  shareCardKey,
} from '@/lib/shareCardStore';
import { MAX_SLUG, SLUG_RE } from '@/lib/uploadContract';
import { namesAfterRename, takenNames } from '@/lib/uploadRules';
import { listForChecks } from '@/lib/uploadServer';

export const maxDuration = 30;

function deleteShareCards(friendly_name: string) {
  return Promise.all([
    ...CARD_THEMES.map((theme) => deleteObject(shareCardKey(friendly_name, theme))),
    deleteObject(legacyShareCardKey(friendly_name)),
  ]);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [row] = await db.select().from(photos).where(eq(photos.id, id));
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const body = await req.json();
  const update: Record<string, unknown> = {};

  // Unchanged is skipped, so a photo with a name from before the slug rule still saves.
  let name = row.friendly_name;
  if ('friendly_name' in body && body.friendly_name !== row.friendly_name) {
    name = String(body.friendly_name);
    if (name.length > MAX_SLUG || !SLUG_RE.test(name)) {
      return NextResponse.json(
        { error: `Name must be lowercase letters, numbers and single hyphens, up to ${MAX_SLUG} characters.` },
        { status: 400 },
      );
    }
    const others = (await listForChecks()).filter((p) => p.friendly_name !== row.friendly_name);
    if (takenNames(others).has(name)) {
      return NextResponse.json({ error: `"${name}" is already used.` }, { status: 409 });
    }
    update.friendly_name = name;
    update.previous_names = namesAfterRename(row, name);
  }
  const renamed = name !== row.friendly_name;

  if ('caption' in body) update.caption = body.caption ?? null;
  if ('alt_text' in body) update.alt_text = body.alt_text?.trim() || null;

  if ('lat' in body) {
    if (body.lat == null || body.lat === '') {
      update.lat = null;
    } else if (isValidLat(Number(body.lat))) {
      update.lat = Number(body.lat);
    } else {
      return NextResponse.json({ error: 'lat must be between -90 and 90' }, { status: 400 });
    }
  }

  if ('lon' in body) {
    if (body.lon == null || body.lon === '') {
      update.lon = null;
    } else if (isValidLon(Number(body.lon))) {
      update.lon = Number(body.lon);
    } else {
      return NextResponse.json({ error: 'lon must be between -180 and 180' }, { status: 400 });
    }
  }

  if ('date' in body) update.date = body.date ? new Date(body.date) : null;

  const camera = parseCameraUpdate(body);
  if (typeof camera === 'string') return NextResponse.json({ error: camera }, { status: 400 });
  Object.assign(update, camera);

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  try {
    await db.update(photos).set(update).where(eq(photos.id, id));
  } catch (e) {
    // Another photo took the name between the check and the write.
    if (renamed && (await db.select({ id: photos.id }).from(photos).where(eq(photos.friendly_name, name))).length) {
      return NextResponse.json({ error: `"${name}" is already used.` }, { status: 409 });
    }
    throw e;
  }

  // Caption, date, location (as its place name), camera and exposure all show on the card,
  // so any of them changing means new cards. The lens does not. The card also prints the
  // photo's link and is stored under its name, so a rename does too.
  const CARD_FIELDS = ['caption', 'date', 'lat', 'lon', 'camera', 'focal_length_mm', 'f_number', 'exposure_s', 'iso'];
  // A draft gets its card when it is published.
  if (row.status === 'published' && (renamed || CARD_FIELDS.some((k) => k in update))) {
    const base = await getBaseUrl(req.headers);
    const caption = 'caption' in update ? (update.caption as string | null) : row.caption;
    const date = 'date' in update ? (update.date as Date | null) : row.date;
    const lat = 'lat' in update ? (update.lat as number | null) : row.lat;
    const lon = 'lon' in update ? (update.lon as number | null) : row.lon;
    const shot = {
      camera: camera.camera !== undefined ? camera.camera : row.camera,
      focal_length_mm: camera.focal_length_mm !== undefined ? camera.focal_length_mm : row.focal_length_mm,
      f_number: camera.f_number !== undefined ? camera.f_number : row.f_number,
      exposure_s: camera.exposure_s !== undefined ? camera.exposure_s : row.exposure_s,
      iso: camera.iso !== undefined ? camera.iso : row.iso,
    };
    after(async () => {
      await generateAndStoreShareCard(
        {
          friendly_name: name,
          caption,
          original_name: row.original_name,
          date: date?.toISOString() ?? null,
          lat,
          lon,
          large_name: row.large_name,
          large_url: getPublicUrl(row.large_name),
          ...shot,
          share_card_nonce: row.share_card_nonce,
        },
        base
      );
      if (renamed) await deleteShareCards(row.friendly_name);
    });
  } else if (renamed) {
    after(() => deleteShareCards(row.friendly_name));
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [row] = await db.select().from(photos).where(eq(photos.id, id));
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  await Promise.all([
    deleteObject(row.thumb_name),
    deleteObject(row.large_name),
    deleteShareCards(row.friendly_name),
  ]);

  await db.delete(photos).where(eq(photos.id, id));

  return NextResponse.json({ ok: true });
}
