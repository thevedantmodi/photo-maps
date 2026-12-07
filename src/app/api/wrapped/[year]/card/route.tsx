/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text --
   This JSX is rendered by satori into a PNG, not into the DOM. */
import { ImageResponse } from 'next/og';

import { getBaseUrl } from '@/lib/baseUrl';
import { getPublishedPhotos } from '@/lib/photos';
import { CameraMark, fonts } from '@/lib/shareCard';
import { CARD, FONT, PALETTE } from '@/lib/shareTokens';
import { getWrapped } from '@/lib/wrapped';

// Font reads need Node.
export const runtime = 'nodejs';
export const maxDuration = 30;

const CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=86400';

/** Space round the window, as on the photo cards. */
const EDGE = 64;

/**
 * The year's share card: a 1080×1920 story image of "My <year> in photographs", its two
 * numbers, four photos and the link, in the theme on screen. Nothing that matters sits in
 * the top and bottom 300px that Instagram covers. Rendered live and cached at the edge for
 * an hour, since the numbers change as photos are added.
 */
export async function GET(req: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year: raw } = await params;
  const year = /^\d{4}$/.test(raw) ? Number(raw) : null;
  if (year === null) return new Response('Not found', { status: 404 });

  const theme = new URL(req.url).searchParams.get('theme') === 'light' ? 'light' : 'dark';
  const colors = PALETTE[theme];
  const story = getWrapped(await getPublishedPhotos(), year);
  if (!story) return new Response('Not found', { status: 404 });

  const base = (await getBaseUrl(req.headers)).replace(/^https?:\/\//, '');
  const stats: [number, string][] = [
    [story.totals.photos, 'photographs'],
    [story.totals.locations, 'locations'],
  ];
  const photoWidth = (CARD.width - 2 * EDGE - 96 - 16) / 2;

  const element = (
    <div
      style={{
        width: CARD.width,
        height: CARD.height,
        display: 'flex',
        flexDirection: 'column',
        background: colors.bg,
        color: colors.ink,
        fontFamily: FONT.sans,
        fontSize: 26,
      }}
    >
      <div style={{ height: EDGE, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `0 ${EDGE}px` }}>
        <div style={{ display: 'flex' }}>Vedant Modi</div>
        <div style={{ display: 'flex', fontWeight: 600, letterSpacing: 0.5 }}>Vedant&apos;s {year}</div>
      </div>

      <div
        style={{
          flex: 1,
          margin: `0 ${EDGE}px`,
          padding: '236px 48px 0',
          borderRadius: 10,
          background: colors.bar,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ display: 'flex', fontSize: 300, lineHeight: 0.82, fontWeight: 600, letterSpacing: -18 }}>{year}</div>
        <div style={{ display: 'flex', marginTop: 20, fontSize: 76, lineHeight: 0.95, fontWeight: 600, letterSpacing: -2.6 }}>
          IN PHOTOGRAPHS
        </div>

        <div style={{ display: 'flex', marginTop: 44 }}>
          {stats.map(([n, label], i) => (
            <div
              key={label}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                marginLeft: i === 0 ? 0 : 28,
                paddingTop: 16,
                borderTop: `2px solid ${colors.ink}`,
              }}
            >
              <div style={{ display: 'flex', fontSize: 80, lineHeight: 0.9, fontWeight: 600, letterSpacing: -4 }}>{n}</div>
              <div style={{ display: 'flex', marginTop: 8, color: colors.muted }}>{label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 44, gap: 16 }}>
          {story.card.map((ph) => (
            <img
              key={ph.slug}
              src={ph.src}
              width={photoWidth}
              height={280}
              style={{ objectFit: 'cover', borderRadius: 4 }}
            />
          ))}
        </div>

        {/* The ad: the newsletter, and what it'll bring first. Kept above the bottom 300px
            that Instagram covers. */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: 40,
            paddingTop: 16,
            borderTop: `2px solid ${colors.ink}`,
          }}
        >
          <div style={{ display: 'flex', fontSize: 36, lineHeight: 1.15, fontWeight: 600, letterSpacing: -0.5 }}>
            A wallpaper collection is coming soon.
          </div>
          <div style={{ display: 'flex', marginTop: 8, fontSize: 28, color: colors.muted }}>
            {'Subscribe to get it first at\u00a0'}
            <span style={{ color: colors.ink, fontFamily: FONT.mono, fontSize: 26 }}>{`${base}/subscribe`}</span>
          </div>
        </div>
      </div>

      <div style={{ height: EDGE, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `0 ${EDGE}px` }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <CameraMark color={colors.ink} />
          <div style={{ display: 'flex' }}>Photos by Vedant Modi</div>
        </div>
        <div style={{ display: 'flex', fontFamily: FONT.mono, fontSize: 22 }}>{`${base}/wrapped/${year}`}</div>
      </div>
    </div>
  );

  try {
    const image = new ImageResponse(element, { width: CARD.width, height: CARD.height, fonts: await fonts() });
    return new Response(await image.arrayBuffer(), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': CACHE_CONTROL },
    });
  } catch (e) {
    console.error('[wrapped] card render failed', year, e);
    return new Response('Card unavailable', { status: 502 });
  }
}
