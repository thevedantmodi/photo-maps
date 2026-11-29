import type { Metadata } from 'next';
import { Inter, Source_Serif_4 } from 'next/font/google';

import SecretSanta from './SecretSanta';

// The Wikirace faces: a serif for names and headings, Inter for everything else.
const inter = Inter({ subsets: ['latin'], variable: '--ss-sans', display: 'swap' });
const serif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--ss-serif',
  display: 'swap',
});

const DESCRIPTION =
  'Draw Secret Santa names, keep couples apart, then pass one phone around so each person sees only their own match.';

// A tool for friends, not part of the photo archive: reachable by link, kept out of search.
export const metadata: Metadata = {
  title: { absolute: 'Secret Santa' },
  description: DESCRIPTION,
  robots: { index: false, follow: false },
  openGraph: { title: 'Secret Santa', description: DESCRIPTION, url: '/secret-santa', type: 'website' },
  twitter: { card: 'summary', title: 'Secret Santa', description: DESCRIPTION },
};

export default function SecretSantaPage() {
  return <SecretSanta fontClass={`${inter.variable} ${serif.variable}`} />;
}
