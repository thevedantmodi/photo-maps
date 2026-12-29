import { NextRequest, NextResponse } from 'next/server';

import { db } from '@/db';
import { photos } from '@/db/schema';
import { ERROR_STATUS, parseRequest, type ErrorCode } from './uploadContract';
import type { z } from 'zod';

export function uploadError(error: ErrorCode, message: string, status: number = ERROR_STATUS[error]) {
  return NextResponse.json({ ok: false, error, message }, { status });
}

/** The request body checked against its schema, or the protocol error to send back. */
export async function readRequest<T>(req: NextRequest, schema: z.ZodType<T>) {
  const body = await req.json().catch(() => null);
  const parsed = parseRequest(schema, body);
  return parsed.ok ? { data: parsed.data } : { response: uploadError(parsed.error, parsed.message) };
}

/** What the duplicate checks need of every photo, drafts included. */
export function listForChecks() {
  return db
    .select({
      friendly_name: photos.friendly_name,
      previous_names: photos.previous_names,
      original_name: photos.original_name,
      status: photos.status,
      caption: photos.caption,
      thumb_name: photos.thumb_name,
    })
    .from(photos);
}
