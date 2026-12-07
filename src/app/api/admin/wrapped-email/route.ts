import { NextRequest, NextResponse } from 'next/server';

import { renderWrappedEmail } from '@/emails/render';
import { getBaseUrl } from '@/lib/baseUrl';
import { getPublishedPhotos } from '@/lib/photos';
import { FROM, normalizeEmail, resend, segmentId } from '@/lib/subscribe';
import { getWrappedEmail } from '@/lib/wrapped';
import { wrappedYears } from '@/lib/wrappedDates';

export const maxDuration = 30;

/** The newest open year's email, rendered with the live counts. */
async function build(req: NextRequest, unsubscribeUrl?: string) {
  const [year] = wrappedYears();
  if (year === undefined) return null;
  const plan = getWrappedEmail(await getPublishedPhotos(), year);
  if (!plan) return null;
  const baseUrl = await getBaseUrl(req.headers);
  const { html, text } = await renderWrappedEmail({
    baseUrl,
    year: plan.year,
    photos: plan.photos,
    locations: plan.locations,
    hero: plan.hero,
    chapters: plan.chapters,
    // A broadcast gets each recipient's own link from Resend; a test has none, so it
    // points at the subscribe page instead.
    unsubscribeUrl: unsubscribeUrl ?? '{{{RESEND_UNSUBSCRIBE_URL}}}',
  });
  return { plan, baseUrl, html, text };
}

/** A preview for the admin: subject, counts and the email as it will look. */
export async function GET(req: NextRequest) {
  const email = await build(req);
  if (!email) return NextResponse.json({ error: 'No Wrapped story is open' }, { status: 404 });
  const { plan, html } = email;
  return NextResponse.json({ year: plan.year, subject: plan.subject, photos: plan.photos, locations: plan.locations, html, live: process.env.VERCEL_ENV === 'production' });
}

/**
 * Sends the year's email.
 *
 *   { to: 'test', email }            one copy to that address, subject marked [Test]
 *   { to: 'everyone', confirm: year } a broadcast to every confirmed subscriber; the year
 *                                    has to be typed back, so it can't go out by a misclick
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { to?: unknown; email?: unknown; confirm?: unknown };

  if (body.to === 'test') {
    const to = normalizeEmail(body.email);
    if (!to) return NextResponse.json({ error: 'Enter an email address to send the test to' }, { status: 400 });
    const base = await getBaseUrl(req.headers);
    const email = await build(req, `${base}/subscribe`);
    if (!email) return NextResponse.json({ error: 'No Wrapped story is open' }, { status: 404 });
    const { error } = await resend.emails.send({
      from: FROM,
      to,
      subject: `[Test] ${email.plan.subject}`,
      html: email.html,
      text: email.text,
    });
    if (error) {
      console.error('[wrapped-email] test send failed', error);
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    return NextResponse.json({ sent: 'test', to });
  }

  if (body.to === 'everyone') {
    // Only from the live site: anywhere else the links would point at that deployment.
    if (process.env.VERCEL_ENV !== 'production') {
      return NextResponse.json({ error: 'Send to everyone from vedant.photos/admin, not a preview' }, { status: 403 });
    }
    const email = await build(req);
    if (!email) return NextResponse.json({ error: 'No Wrapped story is open' }, { status: 404 });
    if (String(body.confirm ?? '').trim() !== String(email.plan.year)) {
      return NextResponse.json({ error: `Type ${email.plan.year} to confirm` }, { status: 400 });
    }
    // Create and send separately, as the digest does, dropping the draft if the send fails.
    const { data: draft, error: createError } = await resend.broadcasts.create({
      name: `Wrapped ${email.plan.year}`,
      from: FROM,
      subject: email.plan.subject,
      html: email.html,
      text: email.text,
      segmentId: segmentId(),
    });
    if (createError || !draft) {
      console.error('[wrapped-email] broadcast create failed', createError);
      return NextResponse.json({ error: createError?.message ?? 'create failed' }, { status: 502 });
    }
    const { error: sendError } = await resend.broadcasts.send(draft.id);
    if (sendError) {
      await resend.broadcasts.remove(draft.id);
      console.error('[wrapped-email] broadcast send failed', sendError);
      return NextResponse.json({ error: sendError.message }, { status: 502 });
    }
    return NextResponse.json({ sent: 'everyone', broadcast: draft.id });
  }

  return NextResponse.json({ error: "to must be 'test' or 'everyone'" }, { status: 400 });
}
