import { photoAlt } from '@/lib/alt';
import { getLocationGroups } from '@/lib/locationGroups';
import { WRAPPED_OPENS } from '@/lib/wrappedDates';
import type { Photo } from '@/app/types';

/**
 * Wrapped: a year of photographs told as a story at /wrapped/<year>, in the first person.
 *
 * The numbers come from the photos; the narrative (which photo goes where, the milestones,
 * the words) is set by hand per year in WRAPPED below, because the data can't know that a
 * June photo marks a new camera or that July is a move. getWrapped joins the two into the
 * slides the story viewer (components/Wrapped.tsx) and the share card render.
 */

// ── What a story is made of ────────────────────────────────────────────────

export interface WrappedPhoto {
  slug: string;
  src: string;
  alt: string;
}

interface Captioned {
  photo: WrappedPhoto;
  caption: string;
  note?: string;
}

export type WrappedSlide =
  | { kind: 'cover'; key: string; label: string; tagline: string }
  | { kind: 'count'; key: string; label: string; heading: string; photos: number; locations: number }
  | { kind: 'trip'; key: string; label: string; eyebrow: string; title: string; line: string; hero: WrappedPhoto; strip: Captioned[] }
  | {
      kind: 'route';
      key: string;
      label: string;
      eyebrow: string;
      title: string;
      hero: WrappedPhoto;
      stops: { name: string; note: string }[];
      side: Captioned;
    }
  | { kind: 'milestone'; key: string; label: string; date: string; title: string; figure: Captioned; line?: string }
  | { kind: 'grid'; key: string; label: string; eyebrow: string; title: string; line: string; photos: WrappedPhoto[] }
  | { kind: 'pair'; key: string; label: string; title: string; items: (Captioned & { when: string })[] }
  | {
      kind: 'city';
      key: string;
      label: string;
      eyebrow: string;
      title: string;
      line: string;
      hero: WrappedPhoto;
      small: WrappedPhoto[];
    }
  | { kind: 'stack'; key: string; label: string; eyebrow: string; title: string; items: Captioned[] }
  | { kind: 'seasons'; key: string; label: string; title: string; items: Captioned[] }
  | {
      kind: 'range';
      key: string;
      label: string;
      /** Degrees between the two ends, in °C and °F. */
      span: { c: number; f: number };
      ends: { photo: WrappedPhoto; reading: string; place: string; date: string }[];
      source: string;
    }
  | {
      kind: 'light';
      key: string;
      label: string;
      count: number;
      total: number;
      rows: { name: string; count: number; photo: WrappedPhoto }[];
      shutter: string;
    }
  | { kind: 'day'; key: string; label: string; date: string; place: string; line: string; hero: WrappedPhoto; shots: Captioned[] }
  | { kind: 'outro'; key: string; label: string; photos: number; locations: number; card: WrappedPhoto[] };

export interface WrappedStory {
  year: number;
  slides: WrappedSlide[];
  /** The headline numbers, for the share card and link previews. */
  totals: { photos: number; locations: number; countries: number };
  card: WrappedPhoto[];
  cardLine: [string, string];
}

// ── The hand-set part, per year ────────────────────────────────────────────

type Light = 'sunset' | 'golden' | 'blue' | 'night';

interface YearConfig {
  /**
   * Photos dated outside the year that count in it anyway. 2026: the six Ice and Snow
   * World photos from New Year's Eve 2025, the night the year's first trip began. Their
   * dates on the site stay as they are; they're left out of the biggest-day count.
   */
  extraSlugs: string[];
  tagline: string;
  countries: number;
  /** A camera that first appears this year: the milestone counts the photos made with it. */
  newCamera: string;
  /** Captions that don't say when a photo was taken in the day. */
  lightOverrides: Record<string, Light>;
  /** The first trip: photos up to and including this day. */
  firstTripEnds: string;
  /** New York City, for counting the city's photos after the move (not the trips out). */
  city: { from: string; south: number; north: number; west: number; east: number };
  /** Short names for the biggest day's photos, by slug. */
  dayLabels: Record<string, string>;
  dayPlace: string;
  dayHero: string;
  /** How the biggest day ran, after its count: "7 photos, from lunchtime to moonrise." */
  dayLine: string;
  slides: (Omit<WrappedSlide, 'key'> | { kind: 'computed'; what: 'count' | 'light' | 'day' | 'outro'; label: string })[];
  card: string[];
  cardLine: [string, string];
}

const p = (slug: string) => ({ slug });
type Ref = { slug: string };

/**
 * One end of the temperature range: a day's low (the cold end) or high (the hot end) where
 * a photo was taken. Readings are set by hand from a weather station's daily record, since
 * the photos carry no weather; they're the day's extreme, not the moment of the shot.
 */
interface RangeEnd {
  photo: Ref;
  place: string;
  date: string;
  celsius: number;
}

/** −24.3 → "−24°C" (a real minus sign). */
const degrees = (c: number) => `${Math.round(c) < 0 ? '−' : ''}${Math.abs(Math.round(c))}°C`;

// Slides that only need photos are written with refs ({ slug }); getWrapped swaps them
// for the photos themselves. Kept loose here so the config reads like the story.
type Loose = Record<string, unknown>;

const WRAPPED: Record<number, YearConfig> = {
  2026: {
    extraSlugs: [
      'harbin-icerailway',
      'harbin-vedant01',
      'harbin-icecastle',
      'harbin-icehallway',
      'harbin-iceandsnowworld01',
      'harbin-iceandsnowworld04',
    ],
    tagline: 'From Harbin to the Hudson.',
    countries: 2,
    newCamera: 'Sony α7C II',
    lightOverrides: { 'nyc-rockefellertree': 'night' },
    firstTripEnds: '2026-01-11',
    city: {
      from: '2026-07-01',
      south: 40.49,
      north: 40.88,
      west: -74.26,
      east: -73.7,
    },
    dayLabels: {
      'yosemite-valleyview': 'Lunch in the valley',
      'yosemite-yosemitefalls': 'Yosemite Falls',
      'elcapitan-climb': 'Climbers on El Cap',
      'yosemite-treegradient': 'Firewatch trees',
      'yosemite-elcapitanzoom': 'El Cap at sunset',
      'yosemite-waningcrescent': 'Moonrise',
    },
    dayPlace: 'Yosemite',
    dayHero: 'yosemite-tunnelviewsunset-01',
    dayLine: 'from lunchtime to moonrise',
    slides: [
      { kind: 'cover', label: 'Cover' } as Loose,
      { kind: 'computed', what: 'count', label: 'The count' },
      {
        kind: 'trip',
        label: 'It started far',
        eyebrow: '1–11 January',
        title: 'New Years in Harbin.',
        hero: p('harbin-iceandsnowworld04'),
        strip: [
          { photo: p('chengdu-panda01'), caption: 'Chengdu' },
          { photo: p('hongkong-island'), caption: 'Victoria Peak' },
          { photo: p('hongkong-boatssunset'), caption: 'Cheung Chau' },
        ],
      } as Loose,
      {
        kind: 'route',
        label: 'Spring break',
        eyebrow: 'Spring break, March',
        title: 'California',
        hero: p('yosemite-valleyview'),
        stops: [
          { name: 'Big Sur', note: '15 Mar' },
          { name: 'Morro Bay', note: '16 Mar' },
          { name: 'Los Angeles', note: '17 Mar' },
          { name: 'Laguna Beach', note: '18 Mar' },
          { name: 'Joshua Tree', note: '19 Mar' },
          { name: 'Yosemite', note: '21 Mar' },
        ],
        side: { photo: p('yuccavalley-dawn'), caption: 'Joshua Tree, 19 March' },
      } as Loose,
      {
        kind: 'milestone',
        label: 'Graduated',
        date: '17 May 2026',
        title: 'Graduated from Tufts',
        figure: { photo: p('tufts-graduation'), caption: 'Commencement', note: '17 May' },
      } as Loose,
      {
        kind: 'milestone',
        label: 'New camera',
        date: '14 June 2026',
        title: 'Finally got a camera',
        figure: { photo: p('santacruz-seagullfamily'), caption: 'My first photo with the Sony α7C II', note: '28 June' },
        line: 'newCamera',
      } as Loose,
      {
        kind: 'grid',
        label: 'California summer',
        eyebrow: 'May – July',
        title: 'California summer.',
        line: 'From the lake to the coast to the stars, before the move east.',
        photos: [p('pacifica-sunset01'), p('sonomacoast-cliffs'), p('pointarena-lighthouse01'), p('laketahoe-paddleboarding')],
      } as Loose,
      {
        kind: 'pair',
        label: 'Same sky, new camera',
        title: 'Same sky, new camera.',
        items: [
          { photo: p('yuccavalley-dawn'), when: 'March', caption: 'Joshua Tree', note: 'iPhone 16 Pro' },
          { photo: p('leevining-night-01'), when: 'July', caption: 'Mono Lake', note: 'Sony α7C II · 10 s at f/1.8' },
        ],
      } as Loose,
      {
        kind: 'milestone',
        label: 'Moved to New York',
        date: 'July 2026',
        title: 'I moved to New York.',
        figure: { photo: p('nyc-gantrypark-night-01'), caption: 'Gantry Plaza at night', note: '31 July' },
      } as Loose,
      {
        kind: 'city',
        label: 'New York City',
        eyebrow: 'July – December',
        title: 'New York City.',
        hero: p('nyc-theedgebluehour'),
        small: [p('nyc-centralpark-fall'), p('nyc-flatiron'), p('nyc-rockefellertree')],
      } as Loose,
      {
        kind: 'stack',
        label: 'Road trip!!',
        eyebrow: 'October – November',
        title: 'Road trips!!',
        items: [
          { photo: p('catskills-bench-02'), caption: 'The Catskills', note: '10 October' },
          { photo: p('montauk-sunset'), caption: 'Montauk', note: '11 November' },
        ],
      } as Loose,
      {
        kind: 'seasons',
        label: 'Four seasons',
        title: 'Winter in Harbin, spring on the coast, summer under the Milky Way, fall in the Catskills.',
        items: [
          { photo: p('harbin-iceandsnowworld04'), caption: 'Winter', note: 'Harbin' },
          { photo: p('morrobay-morning'), caption: 'Spring', note: 'Morro Bay' },
          { photo: p('leevining-night-01'), caption: 'Summer', note: 'Mono Lake' },
          { photo: p('catskills-bench-01'), caption: 'Fall', note: 'The Catskills' },
        ],
      } as Loose,
      {
        kind: 'range',
        label: 'Coldest to hottest',
        // NOAA GHCN daily records: Harbin (CHM00050953) and downtown Los Angeles (USW00093134).
        cold: { photo: p('harbin-icecastle'), place: 'Harbin', date: '31 December', celsius: -24.3 },
        hot: { photo: p('losangeles-griffithobservatory'), place: 'Los Angeles', date: '17 March', celsius: 36.7 },
        source: 'Daily low and high from local weather stations.',
      } as Loose,
      { kind: 'computed', what: 'light', label: 'The light' },
      { kind: 'computed', what: 'day', label: 'Biggest day' },
      { kind: 'computed', what: 'outro', label: 'The end' },
    ] as YearConfig['slides'],
    card: ['harbin-iceandsnowworld04', 'yuccavalley-dawn', 'leevining-night-01', 'catskills-bench-02'],
    cardLine: ['Harbin to Highway 1 to', 'New York'],
  },
};

/** The photo used for each kind of light on the light slide. */
const LIGHT_THUMBS: Record<number, Record<Light, string>> = {
  2026: {
    sunset: 'hongkong-boatssunset',
    golden: 'catskills-bench-02',
    blue: 'nyc-thespiral-02',
    night: 'nyc-gantrypark-night-01',
  },
};

// ── The computed part ──────────────────────────────────────────────────────

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** The day a photo was taken, as YYYY-MM-DD. EXIF times are stored as written, so no time zone maths. */
const dayOf = (photo: Photo) => (photo.date ?? '').slice(0, 10);

/** "2026-03-21" → "21 March". */
function dayName(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/**
 * When in the day a photo was taken, read from its words (caption, alt text, slug), since
 * EXIF times on the site mix time zones. Blue hour and golden hour are checked first, as a
 * slug can say "sunset" for a photo the caption calls golden hour.
 */
export function lightOf(photo: Photo, overrides: Record<string, Light> = {}): Light | null {
  const set = overrides[photo.friendly_name];
  if (set) return set;
  const words = `${photo.caption ?? ''} ${photo.alt_text ?? ''} ${photo.friendly_name}`.toLowerCase();
  if (/blue ?hour|bluehour/.test(words)) return 'blue';
  if (/golden ?hour|goldenhour/.test(words)) return 'golden';
  if (/\bnight\b|milky way|starry|\bstars\b/.test(words)) return 'night';
  if (/sunset|sunrise/.test(words)) return 'sunset';
  return null;
}

/** 1/7463 s → "1/7,500 s"; 10 → "10 s". Two significant figures read better in a sentence. */
export function roundShutter(s: number): string {
  if (s >= 0.3) return `${Math.round(s * 10) / 10} s`;
  const d = 1 / s;
  const mag = 10 ** Math.max(0, Math.floor(Math.log10(d)) - 1);
  return `1/${(Math.round(d / mag) * mag).toLocaleString('en-US')} s`;
}

/**
 * The year's story, or null when it has none or isn't open yet. `photos` is every
 * published photo (any year), so the hand-set extras from the year before can be found.
 */
export function getWrapped(photos: Photo[], year: number, now = new Date()): WrappedStory | null {
  const config = WRAPPED[year];
  const opens = WRAPPED_OPENS[year];
  if (!config || !opens || opens > now.toISOString().slice(0, 10)) return null;

  const bySlug = new Map(photos.map((ph) => [ph.friendly_name, ph]));
  const extras = new Set(config.extraSlugs);
  const inYear = photos
    .filter((ph) => ph.date?.startsWith(String(year)) || extras.has(ph.friendly_name))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  if (inYear.length < 10) return null;

  const ref = (r: Ref): WrappedPhoto | null => {
    const ph = bySlug.get(r.slug);
    return ph ? { slug: ph.friendly_name, src: ph.large_url, alt: photoAlt(ph) } : null;
  };
  // A photo taken down or renamed drops out of its slide rather than breaking the story.
  const refs = (list: Ref[]) => list.map(ref).filter((x): x is WrappedPhoto => x !== null);
  const captioned = <T extends { photo: Ref }>(list: T[]) =>
    list.flatMap((c) => {
      const photo = ref(c.photo);
      return photo ? [{ ...c, photo }] : [];
    });

  const total = inYear.length;
  const locations = getLocationGroups(inYear).length;

  // The new camera: every photo it made this year.
  const withNewCamera = inYear.filter((ph) => ph.camera === config.newCamera).length;

  // The light.
  const lights: Record<Light, number> = { sunset: 0, golden: 0, blue: 0, night: 0 };
  for (const ph of inYear) {
    const l = lightOf(ph, config.lightOverrides);
    if (l) lights[l]++;
  }
  const thumbs = LIGHT_THUMBS[year] ?? {};
  const lightRows = (
    [
      ['Sunset', 'sunset'],
      ['Golden hour', 'golden'],
      ['Blue hour', 'blue'],
      ['Night', 'night'],
    ] as const
  ).flatMap(([name, key]) => {
    const photo = thumbs[key] ? ref({ slug: thumbs[key] }) : null;
    return photo && lights[key] > 0 ? [{ name, count: lights[key], photo }] : [];
  });
  const exposures = inYear.map((ph) => ph.exposure_s).filter((s): s is number => !!s);
  const shutter =
    exposures.length > 1
      ? `From ${roundShutter(Math.min(...exposures))} in Yosemite to ${roundShutter(Math.max(...exposures))} under the Milky Way.`
      : '';

  // The biggest day, not counting the hand-set extras (they'd tie New Year's Day with it).
  const perDay = new Map<string, Photo[]>();
  for (const ph of inYear) {
    if (extras.has(ph.friendly_name)) continue;
    const d = dayOf(ph);
    perDay.set(d, [...(perDay.get(d) ?? []), ph]);
  }
  const [bigDay, bigPhotos] = [...perDay.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0];

  // The city after the move: photos inside New York City, not the trips out of it.
  const { city } = config;
  const cityPhotos = inYear.filter(
    (ph) =>
      dayOf(ph) >= city.from &&
      ph.lat != null &&
      ph.lon != null &&
      ph.lat >= city.south &&
      ph.lat <= city.north &&
      ph.lon >= city.west &&
      ph.lon <= city.east,
  );

  const firstTrip = inYear.filter((ph) => extras.has(ph.friendly_name) || dayOf(ph) <= config.firstTripEnds).length;
  const card = refs(config.card.map((slug) => ({ slug })));

  const slides: WrappedSlide[] = [];
  config.slides.forEach((raw, i) => {
    const key = `s${i}`;
    const s = raw as Loose & { kind: string; label: string };
    switch (s.kind) {
      case 'cover':
        slides.push({ kind: 'cover', key, label: s.label, tagline: config.tagline });
        break;
      case 'computed': {
        const what = (s as unknown as { what: string }).what;
        if (what === 'count') {
          slides.push({ kind: 'count', key, label: s.label, heading: 'This year I took', photos: total, locations });
        } else if (what === 'light') {
          slides.push({
            kind: 'light',
            key,
            label: s.label,
            count: Object.values(lights).reduce((a, b) => a + b, 0),
            total,
            rows: lightRows,
            shutter,
          });
        } else if (what === 'day') {
          const hero = ref({ slug: config.dayHero });
          const shots = bigPhotos
            .filter((ph) => ph.friendly_name !== config.dayHero)
            .map((ph) => ({
              photo: { slug: ph.friendly_name, src: ph.large_url, alt: photoAlt(ph) },
              caption: config.dayLabels[ph.friendly_name] ?? ph.caption ?? '',
            }));
          if (hero) {
            slides.push({
              kind: 'day',
              key,
              label: s.label,
              date: dayName(bigDay),
              place: config.dayPlace,
              line: `${bigPhotos.length} photos, ${config.dayLine}.`,
              hero,
              shots,
            });
          }
        } else if (what === 'outro') {
          slides.push({ kind: 'outro', key, label: s.label, photos: total, locations, card });
        }
        break;
      }
      case 'trip': {
        const hero = ref(s.hero as Ref);
        if (!hero) break;
        slides.push({
          kind: 'trip',
          key,
          label: s.label,
          eyebrow: s.eyebrow as string,
          title: s.title as string,
          line: `Then Chengdu and Hong Kong. ${firstTrip} photographs in 11 days.`,
          hero,
          strip: captioned(s.strip as Captioned[]),
        });
        break;
      }
      case 'route': {
        const hero = ref(s.hero as Ref);
        const side = captioned([s.side as Captioned])[0];
        if (!hero || !side) break;
        slides.push({
          kind: 'route',
          key,
          label: s.label,
          eyebrow: s.eyebrow as string,
          title: s.title as string,
          hero,
          stops: s.stops as { name: string; note: string }[],
          side,
        });
        break;
      }
      case 'milestone': {
        const figure = captioned([s.figure as Captioned])[0];
        if (!figure) break;
        const line = s.line === 'newCamera' ? `${withNewCamera} of my ${total} photos this year came after it.` : undefined;
        slides.push({ kind: 'milestone', key, label: s.label, date: s.date as string, title: s.title as string, figure, line });
        break;
      }
      case 'grid':
        slides.push({
          kind: 'grid',
          key,
          label: s.label,
          eyebrow: s.eyebrow as string,
          title: s.title as string,
          line: s.line as string,
          photos: refs(s.photos as Ref[]),
        });
        break;
      case 'pair':
        slides.push({ kind: 'pair', key, label: s.label, title: s.title as string, items: captioned(s.items as (Captioned & { when: string })[]) });
        break;
      case 'city': {
        const hero = ref(s.hero as Ref);
        if (!hero) break;
        slides.push({
          kind: 'city',
          key,
          label: s.label,
          eyebrow: s.eyebrow as string,
          title: s.title as string,
          line: `${cityPhotos.length} photos since I moved.`,
          hero,
          small: refs(s.small as Ref[]),
        });
        break;
      }
      case 'stack':
        slides.push({ kind: 'stack', key, label: s.label, eyebrow: s.eyebrow as string, title: s.title as string, items: captioned(s.items as Captioned[]) });
        break;
      case 'seasons':
        slides.push({ kind: 'seasons', key, label: s.label, title: s.title as string, items: captioned(s.items as Captioned[]) });
        break;
      case 'range': {
        const cold = s.cold as RangeEnd;
        const hot = s.hot as RangeEnd;
        const coldPhoto = ref(cold.photo);
        const hotPhoto = ref(hot.photo);
        if (!coldPhoto || !hotPhoto) break;
        // From the rounded ends, so the slide's numbers add up: −24 and 37 make 61.
        const c = Math.round(hot.celsius) - Math.round(cold.celsius);
        slides.push({
          kind: 'range',
          key,
          label: s.label,
          span: { c, f: Math.round(c * 1.8) },
          ends: [
            { photo: coldPhoto, reading: `Low of ${degrees(cold.celsius)}`, place: cold.place, date: cold.date },
            { photo: hotPhoto, reading: `High of ${degrees(hot.celsius)}`, place: hot.place, date: hot.date },
          ],
          source: s.source as string,
        });
        break;
      }
    }
  });

  return {
    year,
    slides,
    totals: { photos: total, locations, countries: config.countries },
    card,
    cardLine: config.cardLine,
  };
}
