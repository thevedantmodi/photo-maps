import { NextRequest, NextResponse } from 'next/server';
import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';

import { deleteObject, r2 } from '@/lib/r2';
import { STRAY_MIN_AGE_MS, STRAY_PREFIX, type Stray } from '@/lib/strays';

export async function GET() {
  const strays: Stray[] = [];
  let token: string | undefined;
  do {
    const page: ListObjectsV2CommandOutput = await r2.send(
      new ListObjectsV2Command({ Bucket: process.env.R2_BUCKET!, Prefix: STRAY_PREFIX, ContinuationToken: token }),
    );
    for (const o of page.Contents ?? []) {
      if (!o.Key || !o.LastModified || Date.now() - o.LastModified.getTime() < STRAY_MIN_AGE_MS) continue;
      strays.push({ key: o.Key, size: o.Size ?? 0, last_modified: o.LastModified.toISOString() });
    }
    token = page.NextContinuationToken;
  } while (token);
  return NextResponse.json(strays);
}

export async function DELETE(req: NextRequest) {
  const { key } = await req.json().catch(() => ({}));
  // Only ever an original: this must not be a way to delete a photo the site is showing.
  if (typeof key !== 'string' || !key.startsWith(STRAY_PREFIX)) {
    return NextResponse.json({ error: 'key must be under originals/' }, { status: 400 });
  }
  await deleteObject(key);
  return NextResponse.json({ ok: true });
}
