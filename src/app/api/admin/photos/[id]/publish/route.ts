import { NextRequest, NextResponse, after } from 'next/server';
import { and, eq, ne } from 'drizzle-orm';

import { db } from '@/db';
import { photos } from '@/db/schema';
import { getBaseUrl } from '@/lib/baseUrl';
import { getPublicUrl } from '@/lib/r2';
import { generateAndStoreShareCard } from '@/lib/shareCardStore';

export const maxDuration = 30;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // created_at moves to now: the feed and weekly digest read it as when the photo appeared.
  // Only a draft is touched, so publishing twice can't send a photo out as new again.
  const [row] = await db
    .update(photos)
    .set({ status: 'published', created_at: new Date() })
    .where(and(eq(photos.id, id), ne(photos.status, 'published')))
    .returning();
  if (!row) return NextResponse.json({ error: 'No draft with that id' }, { status: 404 });

  const base = await getBaseUrl(req.headers);
  after(() =>
    generateAndStoreShareCard(
      { ...row, date: row.date?.toISOString() ?? null, large_url: getPublicUrl(row.large_name) },
      base,
    ),
  );

  return NextResponse.json({ ok: true, created_at: row.created_at?.toISOString() ?? null });
}
