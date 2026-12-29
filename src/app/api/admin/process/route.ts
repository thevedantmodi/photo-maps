import { NextRequest, NextResponse, after } from 'next/server';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { deleteObject, getPublicUrl, r2 } from '@/lib/r2';
import { db } from '@/db';
import { photos } from '@/db/schema';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import exifr from 'exifr';
import { EXIF_PARSE_OPTIONS, coercePair, extractExifDate, extractGps } from '@/lib/gps';
import { CAMERA_FIELDS, extractCamera } from '@/lib/camera';
import { getBaseUrl } from '@/lib/baseUrl';
import { generateAndStoreShareCard } from '@/lib/shareCardStore';
import { toSharpInput } from '@/lib/heic';
import { MAX_UPLOAD_BYTES, processRequest, type ProcessResponse } from '@/lib/uploadContract';
import { fileText, findConflicts, isComplete, mergeOnReplace, refusal } from '@/lib/uploadRules';
import { listForChecks, readRequest, uploadError } from '@/lib/uploadServer';
import { isUploadToken } from '@/lib/uploadToken';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const { data, response } = await readRequest(req, processRequest);
  if (!data) return response;

  const byToken = isUploadToken(req.headers.get('authorization'));
  if (data.publish && byToken) {
    return uploadError('unauthorized', 'The upload token cannot publish.', 403);
  }

  const { key, friendly_name, original_name } = data;
  const BUCKET = process.env.R2_BUCKET!;

  try {
    // Checked again here: something may have been posted since the upload URL was issued.
    const conflicts = findConflicts(await listForChecks(), data);
    const refused = refusal(conflicts, data);
    if (refused) {
      return uploadError(refused, refused === 'exists' ? `"${friendly_name}" is already used.` : 'This shot is already posted.');
    }

    const obj = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: key })).catch((e) => {
      if (e?.name === 'NoSuchKey') return null;
      throw e;
    });
    if (!obj) return uploadError('upload_missing', 'The uploaded file is not there. Upload it again.');
    if ((obj.ContentLength ?? 0) > MAX_UPLOAD_BYTES) {
      return uploadError('too_large', 'The file is over the size limit.');
    }
    const chunks: Uint8Array[] = [];
    for await (const chunk of obj.Body as AsyncIterable<Uint8Array>) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);

    // A new key per upload: re-uploading under an existing friendly_name must not reuse the
    // old public URL, or the browser/CDN keeps serving the previous bytes.
    const version = Date.now().toString(36);
    const thumbName = `${friendly_name}_${version}_thumb.jpg`;
    const largeName = `${friendly_name}_${version}_large.jpg`;

    const [previous] = await db.select().from(photos).where(eq(photos.friendly_name, friendly_name)).limit(1);

    const imageBuf = await toSharpInput(buffer);
    const [thumbBuf, largeBuf, exifData] = await Promise.all([
      sharp(imageBuf).rotate().resize(300, 300, { fit: 'inside' }).jpeg({ quality: 80 }).toBuffer(),
      sharp(imageBuf).rotate().resize(1600, 1600, { fit: 'inside' }).jpeg({ quality: 85 }).toBuffer(),
      exifr.parse(buffer, { ...EXIF_PARSE_OPTIONS, iptc: true })
        .catch((e) => { console.error('[exifr error]', e); return null; }),
    ]);

    // Replacing swaps the picture: what the photo already says stays unless a new value
    // was sent. A different shot under the same name takes the new file's date and camera.
    const sameShot = previous ? conflicts.sameShot.some((p) => p.friendly_name === friendly_name) : false;
    const text = fileText(exifData);
    const pinned = coercePair(data.lat, data.lon);
    const previousGps = coercePair(previous?.lat, previous?.lon);
    const gps = pinned ?? (data.gps_cleared ? null : (previousGps ?? extractGps(exifData)));

    const fileDate = extractExifDate(exifData)?.date ?? (data.date ? new Date(data.date) : null);
    const camera = extractCamera(exifData);
    if (previous) {
      for (const field of CAMERA_FIELDS) {
        Object.assign(camera, { [field]: mergeOnReplace<unknown>(sameShot, previous[field], camera[field]) });
      }
    }

    const values = {
      thumb_name: thumbName,
      large_name: largeName,
      original_name,
      caption: data.caption.trim() || previous?.caption || text.caption,
      alt_text: data.alt_text?.trim() || previous?.alt_text || text.alt_text,
      lat: gps?.latitude ?? null,
      lon: gps?.longitude ?? null,
      date: previous ? mergeOnReplace(sameShot, previous.date, fileDate) : fileDate,
      ...camera,
      status:
        previous?.status ??
        (data.publish || (byToken && isComplete(exifData, { location: !!gps, date: !!fileDate }))
          ? 'published'
          : 'draft'),
    };

    await Promise.all([
      r2.send(new PutObjectCommand({ Bucket: BUCKET, Key: thumbName, Body: thumbBuf, ContentType: 'image/jpeg' })),
      r2.send(new PutObjectCommand({ Bucket: BUCKET, Key: largeName, Body: largeBuf, ContentType: 'image/jpeg' })),
    ]);

    const insert = db.insert(photos).values({ friendly_name, ...values });
    const saved = await (data.if_exists === 'replace'
      ? insert.onConflictDoUpdate({ target: photos.friendly_name, set: values })
      : insert.onConflictDoNothing()
    ).returning({ id: photos.id });
    if (saved.length === 0) {
      await Promise.all([deleteObject(thumbName), deleteObject(largeName)]);
      return uploadError('exists', `"${friendly_name}" is already used.`);
    }

    // Only now is the original safe to drop: until the row exists, a retry needs it.
    // Anything left behind shows up under Stray uploads in the admin.
    await Promise.all(
      [key, previous?.thumb_name, previous?.large_name]
        .filter((name): name is string => !!name && name !== thumbName && name !== largeName)
        .map((name) => deleteObject(name).catch((e) => console.error('[process] could not delete', name, e))),
    );

    if (values.status === 'published') {
      const base = await getBaseUrl(req.headers);
      after(() =>
        generateAndStoreShareCard(
          {
            friendly_name,
            caption: values.caption,
            original_name,
            date: values.date?.toISOString() ?? null,
            lat: values.lat,
            lon: values.lon,
            large_name: largeName,
            large_url: getPublicUrl(largeName),
            ...camera,
            share_card_nonce: previous?.share_card_nonce,
          },
          base
        )
      );
    }

    return NextResponse.json({
      ok: true,
      friendly_name,
      status: values.status,
      lat: values.lat,
      lon: values.lon,
    } satisfies ProcessResponse);
  } catch (e) {
    console.error('[process error]', e);
    return uploadError('processing_failed', String(e));
  }
}
