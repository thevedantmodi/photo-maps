import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from 'react-email';

import { EMAIL, s } from './theme';

export interface WrappedEmailPhoto {
  /** The chapter it stands for, e.g. "New Year's in Harbin". */
  title: string;
  /** When, e.g. "January". */
  when: string;
  imageUrl: string;
}

interface WrappedEmailProps {
  baseUrl: string;
  year: number;
  photos: number;
  locations: number;
  /** Lead photo, full width. */
  hero: WrappedEmailPhoto;
  /** The year's chapters, two to a row. */
  chapters: WrappedEmailPhoto[];
  /** Resend fills this per recipient when the broadcast sends. */
  unsubscribeUrl: string;
}

const caption = { color: EMAIL.text, fontSize: '15px', fontWeight: 700, lineHeight: '20px', margin: '8px 0 0' };
const date = { color: EMAIL.muted, fontSize: '12px', lineHeight: '18px', margin: '2px 0 0' };
const photo = { display: 'block', width: '100%', height: 'auto' };
const stat = { color: EMAIL.text, fontSize: '30px', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: '32px', margin: 0 };
const statLabel = { color: EMAIL.muted, fontSize: '12px', lineHeight: '18px', margin: '2px 0 0' };

function pairs<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
  return out;
}

/**
 * The year's Wrapped, as a one-off broadcast to subscribers: in the digest's design (same
 * theme, brand rule, photo pairs, button and footer), every photo opening the story.
 */
export default function WrappedEmail({ baseUrl, year, photos, locations, hero, chapters, unsubscribeUrl }: WrappedEmailProps) {
  const story = `${baseUrl}/wrapped/${year}`;
  return (
    <Html lang="en">
      <Head />
      <Body style={s.body}>
        <Preview>{`${photos} photographs from ${locations} locations, and a wallpaper collection coming soon`}</Preview>
        <Container style={s.container}>
          <Text style={s.brand}>Photos by Vedant Modi</Text>
          <Heading as="h1" style={s.h1}>
            {year} in photographs
          </Heading>
          <Text style={s.text}>
            New Year&apos;s in Harbin, spring break down the California coast, graduating from Tufts, a new
            camera, a summer in California and the move to New York, told as a story you can tap through.
          </Text>

          <Row style={{ margin: '4px 0 0', borderTop: `1px solid ${EMAIL.rule}` }}>
            <Column style={{ width: '50%', verticalAlign: 'top', padding: '10px 8px 0 0' }}>
              <Text style={stat}>{photos}</Text>
              <Text style={statLabel}>photographs</Text>
            </Column>
            <Column style={{ width: '50%', verticalAlign: 'top', padding: '10px 0 0 8px' }}>
              <Text style={stat}>{locations}</Text>
              <Text style={statLabel}>locations</Text>
            </Column>
          </Row>

          <Section style={{ margin: '24px 0 8px' }}>
            <Link href={story}>
              <Img src={hero.imageUrl} alt={`${hero.title}, open the story`} style={photo} />
            </Link>
            <Text style={caption}>
              <Link href={story} style={{ color: EMAIL.text, textDecoration: 'none' }}>
                {hero.title}
              </Link>
            </Text>
            <Text style={date}>{hero.when}</Text>
          </Section>

          {pairs(chapters).map((row, i) => (
            <Row key={i} style={{ marginTop: '20px' }}>
              {row.map((p, j) => (
                <Column
                  key={p.imageUrl}
                  style={{ width: '50%', verticalAlign: 'top', padding: j === 0 ? '0 8px 0 0' : '0 0 0 8px' }}
                >
                  <Link href={story}>
                    <Img src={p.imageUrl} alt={`${p.title}, open the story`} style={photo} />
                  </Link>
                  <Text style={caption}>
                    <Link href={story} style={{ color: EMAIL.text, textDecoration: 'none' }}>
                      {p.title}
                    </Link>
                  </Text>
                  <Text style={date}>{p.when}</Text>
                </Column>
              ))}
              {row.length === 1 && <Column style={{ width: '50%' }} />}
            </Row>
          ))}

          <Section style={{ margin: '28px 0 0' }}>
            <Button href={story} style={s.button}>
              See the year
            </Button>
          </Section>

          <Hr style={s.hr} />
          <Text style={{ ...caption, margin: '0 0 4px' }}>Coming soon: wallpapers</Text>
          <Text style={{ ...s.text, margin: 0 }}>
            A collection of this year&apos;s photos, sized for your phone and desktop. You&apos;re subscribed, so
            you&apos;ll get it first.
          </Text>

          <Hr style={s.hr} />
          <Text style={s.footer}>
            You&apos;re getting this because you subscribed on the map. The weekly digest only comes in weeks
            with new photos.
          </Text>
          <Text style={s.footer}>
            <Link href={unsubscribeUrl} style={s.link}>
              Unsubscribe
            </Link>
            {' · '}
            <Link href={`${baseUrl}/feed.xml`} style={s.link}>
              RSS feed
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const R2 = 'https://us-east-1.vedantmodi.com';

WrappedEmail.PreviewProps = {
  baseUrl: 'https://vedant.photos',
  year: 2026,
  photos: 63,
  locations: 17,
  hero: { title: 'Spring break in California', when: 'March', imageUrl: `${R2}/yosemite-tunnelviewsunset-01_mxcad5jk_large.jpg` },
  chapters: [
    { title: "New Year's in Harbin", when: 'January', imageUrl: `${R2}/harbin-vedant01_large.jpg` },
    { title: 'Graduated from Tufts', when: 'May', imageUrl: `${R2}/tufts-graduation_mxcavg4y_large.jpg` },
    { title: 'A California summer', when: 'July', imageUrl: `${R2}/leevining-night-01_large.jpg` },
    { title: 'Moved to New York', when: 'July', imageUrl: `${R2}/nyc-gantrypark-night-01_large.jpg` },
  ],
  unsubscribeUrl: '{{{RESEND_UNSUBSCRIBE_URL}}}',
} satisfies WrappedEmailProps;
