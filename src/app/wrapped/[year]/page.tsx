import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import Wrapped from '@/app/components/Wrapped';
import { getPublishedPhotos } from '@/lib/photos';
import { AUTHOR, RSS_ALTERNATE, SITE_NAME } from '@/lib/site';
import { getWrapped } from '@/lib/wrapped';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ year: string }> };

function parse(year: string): number | null {
  return /^\d{4}$/.test(year) ? Number(year) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = parse((await params).year);
  if (year === null) return { title: 'Not found', robots: { index: false } };
  const title = `Vedant's ${year} in photographs`;
  const description = `A year of photographs by ${AUTHOR}, as a story.`;
  const path = `/wrapped/${year}`;
  // Link previews can't know the viewer's theme; the dark card reads best in most apps.
  const card = `/api/wrapped/${year}/card?theme=dark`;
  return {
    title,
    description,
    alternates: { canonical: path, types: RSS_ALTERNATE },
    openGraph: {
      siteName: SITE_NAME,
      title: `${title} — ${AUTHOR}`,
      description,
      url: path,
      type: 'article',
      images: [{ url: card, width: 1080, height: 1920 }],
    },
    twitter: { card: 'summary_large_image', title: `${title} — ${AUTHOR}`, description, images: [card] },
  };
}

export default async function WrappedPage({ params }: Props) {
  const year = parse((await params).year);
  if (year === null) notFound();
  const story = getWrapped(await getPublishedPhotos(), year);
  if (!story) notFound();
  return <Wrapped story={story} />;
}
