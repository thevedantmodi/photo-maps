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

export const maxDuration = 30;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [row] = await db.select().from(photos).where(eq(photos.id, id));
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const body = await req.json();
  const update: Record<string, unknown> = {};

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

  await db.update(photos).set(update).where(eq(photos.id, id));

  // Caption, date, location (as its place name), camera and exposure all show on the card,
  // so any of them changing means new cards. The lens does not.
  const CARD_FIELDS = ['caption', 'date', 'lat', 'lon', 'camera', 'focal_length_mm', 'f_number', 'exposure_s', 'iso'];
  // A draft gets its card when it is published.
  if (row.status === 'published' && CARD_FIELDS.some((k) => k in update)) {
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
    after(() =>
      generateAndStoreShareCard(
        {
          friendly_name: row.friendly_name,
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
      )
    );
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
    ...CARD_THEMES.map((theme) => deleteObject(shareCardKey(row.friendly_name, theme))),
    deleteObject(legacyShareCardKey(row.friendly_name)),
  ]);

  await db.delete(photos).where(eq(photos.id, id));

  return NextResponse.json({ ok: true });
}
