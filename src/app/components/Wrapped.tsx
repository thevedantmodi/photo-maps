'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { animate, motion, useMotionValue, type PanInfo } from 'framer-motion';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import Mark from './Mark';
import { rememberOpen } from '@/lib/photoTransition';
import { usePendingOpen } from '../hooks/usePendingOpen';
import { yearQuery } from '@/lib/yearParam';
import type { WrappedPhoto, WrappedSlide, WrappedStory } from '@/lib/wrapped';

/** How long a slide stays before the story moves on by itself. */
const HOLD_MS = 6000;
/** The landing page's exit: rows slide off, photos un-develop (globals.css, "Wrapped"). */
const LEAVE_MS = 420;
/** Long enough for a slide's rows and photos to finish coming in before its timer starts. */
const ENTER_MS = 750;
/** A press held this long pauses instead of moving on. */
const HOLD_TO_PAUSE_MS = 220;
/** How far, or how fast, a drag must go to change slides. */
const SWIPE_PX = 70;
const SWIPE_VELOCITY = 450;

/** The story's year, for the photo links (stepping through the photo page stays in it). */
const YearContext = createContext<number | null>(null);

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rows come in one after another, like the landing title: each gets its place in line. */
function row(i: number): React.CSSProperties {
  return { '--i': i } as React.CSSProperties;
}

function cropStyle({ crop }: WrappedPhoto): React.CSSProperties | undefined {
  if (!crop) return undefined;
  const at = `${crop.x}% ${crop.y}%`;
  return { objectPosition: at, transformOrigin: at, transform: crop.zoom ? `scale(${crop.zoom})` : undefined };
}

/**
 * A photo on a slide. Clicking it opens its page, drawn over the story
 * (wrapped/[year]/@modal) and grown out of this thumbnail, as from the map.
 */
function Photo({ photo, className, i = 0 }: { photo: WrappedPhoto; className?: string; i?: number }) {
  const year = useContext(YearContext);
  const open = usePendingOpen();
  const href = `/p/${photo.slug}${yearQuery(year, true)}`;
  return (
    <Link
      href={href}
      scroll={false}
      className={`wr-dev wr-photo ${className ?? ''}`}
      style={row(i)}
      draggable={false}
      onClick={(e) => {
        rememberOpen(photo.slug, e.currentTarget);
        // Modified clicks open a new tab as usual.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(href, e.currentTarget);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- served from R2, already sized */}
      <img src={photo.src} alt={photo.alt} draggable={false} style={cropStyle(photo)} />
    </Link>
  );
}

function CropMarks() {
  return (
    <div className="crop-marks" aria-hidden="true">
      {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
        <svg key={corner} className={`crop crop-${corner}`} width="28" height="28" viewBox="0 0 28 28">
          <line x1="0" y1="10" x2="18" y2="10" pathLength={1} />
          <line x1="10" y1="0" x2="10" y2="18" pathLength={1} />
        </svg>
      ))}
    </div>
  );
}

function Body({ slide, year, onReplay, onShare }: { slide: WrappedSlide; year: number; onReplay: () => void; onShare: () => void }) {
  switch (slide.kind) {
    case 'cover':
      return (
        <div className="wr-body wr-cover">
          <CropMarks />
          <div className="wr-stack">
            <span className="wr-label wr-in" style={row(0)}>
              Vedant&apos;s year in photographs
            </span>
            <h1 className="wr-echo" aria-label={String(year)}>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="wr-echo-row" style={row(i + 1)} aria-hidden="true">
                  {year}
                </span>
              ))}
            </h1>
          </div>
          <div className="wr-byline wr-rule wr-in" style={row(6)}>
            <span>Vedant Modi</span>
            <span className="wr-muted">
              Tap to begin <span className="wr-ink">→</span>
            </span>
          </div>
        </div>
      );

    case 'count':
      return (
        <div className="wr-body wr-spread">
          <p className="wr-heading wr-in" style={row(0)}>
            {slide.heading}
          </p>
          <div className="wr-stack">
            {[
              [slide.photos, 'Photographs'],
              [slide.locations, 'Locations'],
            ].map(([n, label], i) => (
              <div key={label} className="wr-figure-row wr-rule wr-in" style={row(i + 1)}>
                <span className="wr-big">{n}</span>
                <span className="wr-label">{label}</span>
              </div>
            ))}
          </div>
        </div>
      );

    case 'trip':
      return (
        <div className="wr-body wr-bleed">
          <Photo photo={slide.hero} className="wr-hero" />
          <div className="wr-pad wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              {slide.eyebrow}
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.title}
            </h1>
            <p className="wr-sub wr-in" style={row(2)}>
              {slide.line}
            </p>
          </div>
          <div className="wr-pad wr-cols-3 wr-push">
            {slide.strip.map((s, i) => (
              <figure key={s.photo.slug} className="wr-fig">
                <Photo photo={s.photo} className="wr-r45" i={i + 1} />
                <figcaption className="wr-cap wr-rule wr-in" style={row(i + 3)}>
                  {s.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      );

    case 'route':
      return (
        <div className="wr-body wr-bleed">
          <Photo photo={slide.hero} className="wr-hero wr-hero-short" />
          <div className="wr-pad wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              {slide.eyebrow}
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.title}
            </h1>
          </div>
          <div className="wr-pad wr-route wr-push">
            <ol className="wr-stops">
              {slide.stops.map((s, i) => (
                <li key={s.name} className="wr-in" style={row(i + 2)}>
                  <span className="wr-stop-name">{s.name}</span>
                  <span className="wr-muted">{s.note}</span>
                </li>
              ))}
            </ol>
            <figure className="wr-fig">
              <Photo photo={slide.side.photo} className="wr-r45" i={2} />
              <figcaption className="wr-cap wr-rule wr-in" style={row(8)}>
                {slide.side.caption}
              </figcaption>
            </figure>
          </div>
        </div>
      );

    case 'milestone':
      return (
        <div className="wr-body wr-spread">
          <div className="wr-milestone-head wr-rule wr-in" style={row(0)}>
            <span>{slide.date}</span>
          </div>
          <h1 className="wr-title wr-xl wr-in" style={row(1)}>
            {slide.title}
          </h1>
          <figure className={`wr-fig${slide.tall ? ' wr-fig-tall' : ''}`}>
            <Photo photo={slide.figure.photo} className={slide.tall ? 'wr-fill' : 'wr-r32'} i={1} />
            <figcaption className="wr-cap-row wr-rule wr-in" style={row(3)}>
              <strong>{slide.figure.caption}</strong>
              {slide.figure.note && <span className="wr-muted">{slide.figure.note}</span>}
            </figcaption>
            {slide.line && (
              <span className="wr-muted wr-in" style={row(4)}>
                {slide.line}
              </span>
            )}
          </figure>
        </div>
      );

    case 'grid':
      return (
        <div className="wr-body wr-stack">
          <div className="wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              {slide.eyebrow}
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.title}
            </h1>
            <p className="wr-sub wr-in" style={row(2)}>
              {slide.line}
            </p>
          </div>
          <div className="wr-cols-2">
            {slide.photos.map((ph, i) => (
              <Photo key={ph.slug} photo={ph} className="wr-r11" i={i + 1} />
            ))}
          </div>
        </div>
      );

    case 'pair':
      return (
        <div className="wr-body wr-stack">
          <h1 className="wr-title wr-in" style={row(0)}>
            {slide.title}
          </h1>
          {slide.items.map((it, i) => (
            <figure key={it.photo.slug} className="wr-fig">
              <Photo photo={it.photo} className="wr-r53" i={i + 1} />
              <figcaption className="wr-cap-row wr-small wr-rule wr-in" style={row(i + 2)}>
                <span>
                  <span className="wr-label">{it.when}</span> <strong>{it.caption}</strong>
                </span>
                {it.note && <span className="wr-muted">{it.note}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      );

    case 'city':
      return (
        <div className="wr-body wr-stack">
          <div className="wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              {slide.eyebrow}
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.title}
            </h1>
          </div>
          <Photo photo={slide.hero} className="wr-r169" i={1} />
          <div className="wr-cols-3">
            {slide.small.map((ph, i) => (
              <Photo key={ph.slug} photo={ph} className="wr-r11" i={i + 2} />
            ))}
          </div>
        </div>
      );

    case 'stack':
      return (
        <div className="wr-body wr-stack">
          <div className="wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              {slide.eyebrow}
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.title}
            </h1>
          </div>
          {slide.items.map((it, i) => (
            <figure key={it.photo.slug} className="wr-fig">
              <Photo photo={it.photo} className="wr-r53" i={i + 1} />
              <figcaption className="wr-cap-row wr-small wr-rule wr-in" style={row(i + 2)}>
                <span>{it.caption}</span>
                {it.note && <span className="wr-muted">{it.note}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      );

    case 'seasons':
      return (
        <div className="wr-body wr-stack">
          <h1 className="wr-sub wr-seasons-title wr-in" style={row(0)}>
            {slide.title}
          </h1>
          <div className="wr-cols-2 wr-season-grid">
            {slide.items.map((it, i) => (
              <figure key={it.caption} className="wr-fig">
                <Photo photo={it.photo} className="wr-r45" i={i + 1} />
                <figcaption className="wr-cap-row wr-rule wr-in" style={row(i + 2)}>
                  <strong>{it.caption}</strong>
                  {it.note && <span className="wr-muted">{it.note}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      );

    case 'light':
      return (
        <div className="wr-body wr-spread">
          <div className="wr-stack wr-tight">
            <div className="wr-figure-row wr-start wr-in" style={row(0)}>
              <span className="wr-big wr-big-s">{slide.count}</span>
              <span className="wr-label">of {slide.total} photos</span>
            </div>
            <h1 className="wr-heading wr-in" style={row(1)}>
              were taken at dusk.
            </h1>
          </div>
          <ul className="wr-light">
            {slide.rows.map((r, i) => (
              <li key={r.name} className="wr-rule wr-in" style={row(i + 2)}>
                <Photo photo={r.photo} className="wr-thumb" i={i + 2} />
                <strong>{r.name}</strong>
                <span className="wr-count">{r.count}</span>
              </li>
            ))}
          </ul>
          {slide.shutter && (
            <div className="wr-shutter wr-rule wr-in" style={row(6)}>
              <span className="wr-label">Shutter range</span>
              <span className="wr-sub">{slide.shutter}</span>
            </div>
          )}
        </div>
      );

    case 'day':
      return (
        <div className="wr-body wr-stack">
          <div className="wr-stack wr-tight">
            <span className="wr-label wr-in" style={row(0)}>
              Vedant&apos;s biggest day
            </span>
            <h1 className="wr-title wr-in" style={row(1)}>
              {slide.date}, {slide.place}.
            </h1>
            <p className="wr-sub wr-in" style={row(2)}>
              {slide.line}
            </p>
          </div>
          <Photo photo={slide.hero} className="wr-r169" i={1} />
          <ol className="wr-cols-3 wr-shots">
            {slide.shots.map((s, i) => (
              <li key={s.photo.slug} className="wr-fig">
                <Photo photo={s.photo} className="wr-r11" i={i + 2} />
                <span className="wr-cap wr-rule wr-in" style={row(i + 3)}>
                  {s.caption}
                </span>
              </li>
            ))}
          </ol>
        </div>
      );

    case 'outro':
      return (
        <div className="wr-body wr-spread">
          <div className="wr-outro-top">
            <h1 className="wr-title wr-outro-title wr-in" style={row(0)}>
              That was Vedant&apos;s {year}.
            </h1>
            <div className="wr-mini wr-in" style={row(1)} role="img" aria-label={`Preview of the ${year} share card`}>
              <div>
                <span className="wr-mini-year">{year}</span>
                <span className="wr-mini-label">Vedant&apos;s year in photographs</span>
              </div>
              <div className="wr-mini-grid">
                {slide.card.map((ph) => (
                  // eslint-disable-next-line @next/next/no-img-element -- served from R2, already sized
                  <img key={ph.slug} src={ph.src} alt="" />
                ))}
              </div>
              <div className="wr-mini-foot">
                <span>{slide.photos} photographs</span>
                <span>{slide.locations} locations</span>
              </div>
            </div>
          </div>
          <div className="wr-stack wr-tight wr-in" style={row(2)}>
            <button type="button" className="wr-share" onClick={onShare}>
              <span>Share Vedant&apos;s {year}</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                <path d="M16 6l-4-4-4 4" />
                <path d="M12 2v13" />
              </svg>
            </button>
          </div>
          <nav className="wr-nav" aria-label="Keep looking">
            <Link href={`/map${yearQuery(year, true)}`} className="wr-in" style={row(3)}>
              <span>{year} on the map</span>
              <span className="arrow">→</span>
            </Link>
            <Link href={`/directory${yearQuery(year, true)}`} className="wr-in" style={row(4)}>
              <span>{year} in the directory</span>
              <span className="arrow">→</span>
            </Link>
            <button type="button" className="wr-in wr-muted" style={row(5)} onClick={onReplay}>
              <span>Replay</span>
              <span>↺</span>
            </button>
          </nav>
        </div>
      );
  }
}

/**
 * The story: one slide at a time, full screen on a phone and letterboxed 9:16 on a wide
 * screen. Slides move on by themselves; tap the right of the screen (or →) for the next,
 * the left (or ←) for the last, hold to pause, swipe either way. Motion is the landing
 * page's: rows slide in and off, photos develop and un-develop, rules draw.
 */
export default function Wrapped({ story }: { story: WrappedStory }) {
  const router = useRouter();
  const { slides, year } = story;
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [leaving, setLeaving] = useState(false);
  const [enteredIndex, setEnteredIndex] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const x = useMotionValue(0);
  const holdTimer = useRef<number | null>(null);
  const dragged = useRef(false);

  const slide = slides[index];
  // A photo page is open over the story (wrapped/[year]/@modal): hold the slide.
  const pathname = usePathname();
  const photoOpen = pathname.startsWith('/p/');

  const go = useCallback(
    (to: number) => {
      if (leaving || to < 0 || to >= count || to === index) return;
      setDir(to > index ? 1 : -1);
      if (reducedMotion()) {
        setIndex(to);
        return;
      }
      setLeaving(true);
      window.setTimeout(() => {
        setIndex(to);
        setLeaving(false);
      }, LEAVE_MS);
    },
    [count, index, leaving],
  );

  // A slide's timer starts once its rows and photos have come in.
  useEffect(() => {
    const t = window.setTimeout(() => setEnteredIndex(index), reducedMotion() ? 0 : ENTER_MS);
    return () => window.clearTimeout(t);
  }, [index]);
  const entered = enteredIndex === index;

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const close = useCallback(() => {
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) router.back();
    else router.push('/');
  }, [router]);

  useEffect(() => {
    if (photoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('a, button, input, textarea')) {
        if (e.key === ' ' || e.key === 'Enter') return;
      }
      if (e.key === 'ArrowRight') go(index + 1);
      else if (e.key === 'ArrowLeft') go(index - 1);
      else if (e.key === 'Escape') close();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, go, index, photoOpen]);

  const running = entered && !leaving && !paused && !held && !hidden && !photoOpen && index < count - 1;

  const onPointerDown = () => {
    holdTimer.current = window.setTimeout(() => setHeld(true), HOLD_TO_PAUSE_MS);
  };
  const onPointerUp = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const onTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (held) {
      setHeld(false);
      return;
    }
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest('a, button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    go(e.clientX - rect.left < rect.width / 3 ? index - 1 : index + 1);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 6) dragged.current = true;
    setHeld(false);
    const forward = info.offset.x < -SWIPE_PX || info.velocity.x < -SWIPE_VELOCITY;
    const back = info.offset.x > SWIPE_PX || info.velocity.x > SWIPE_VELOCITY;
    // Hand off to a spring that keeps the finger's speed (AGENTS.md, "Flicks and drags").
    animate(x, 0, { type: 'spring', duration: 0.5, bounce: 0, velocity: info.velocity.x });
    if (forward) go(index + 1);
    else if (back) go(index - 1);
  };

  const replay = () => {
    setDir(-1);
    setIndex(0);
    setPaused(false);
  };

  // The share card is fetched as the last slide comes in, so Share can open the share sheet
  // straight from the tap: Safari refuses one opened after waiting on a download.
  const card = useRef<File | null>(null);
  const onOutro = slide.kind === 'outro';
  useEffect(() => {
    if (!onOutro || card.current) return;
    const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    let cancelled = false;
    fetch(`/api/wrapped/${year}/card?theme=${theme}`)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob && !cancelled) card.current = new File([blob], `vedant-${year}.png`, { type: 'image/png' });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [onOutro, year]);

  const share = () => {
    const url = `${window.location.origin}/wrapped/${year}`;
    const title = `Vedant's ${year} in photographs`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(url);
        setNote('Link copied');
      } catch {
        setNote(url);
      }
    };
    const failed = (e: unknown) => {
      if ((e as Error)?.name !== 'AbortError') void copy();
    };
    const file = card.current;
    if (file && navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title, url }).catch(failed);
    } else if (navigator.share) {
      navigator.share({ title, url }).catch(failed);
    } else {
      void copy();
    }
  };

  return (
    <YearContext.Provider value={year}>
    <main className="wr">
      <div className="wr-frame">
        <div className="wr-top">
          <div
            className="wr-progress"
            role="progressbar"
            aria-label={`Slide ${index + 1} of ${count}`}
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={index + 1}
          >
            {slides.map((s, i) => (
              <span key={s.key} className="wr-seg">
                <span
                  className="wr-seg-fill"
                  data-state={i < index ? 'done' : i === index ? 'now' : 'todo'}
                  data-running={i === index && running}
                  style={{ animationDuration: `${HOLD_MS}ms` }}
                  key={i === index ? `now-${index}` : i}
                  onAnimationEnd={i === index ? () => go(index + 1) : undefined}
                />
              </span>
            ))}
          </div>
          <div className="wr-bar">
            <span className="wr-brand">
              <Mark />
              <span className="wr-label">Vedant&apos;s {year}</span>
            </span>
            <span className="wr-controls">
              <button type="button" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
                {paused ? 'Play' : 'Pause'}
              </button>
              <button type="button" onClick={close}>
                Close
              </button>
            </span>
          </div>
        </div>

        <motion.div
          className="wr-stage"
          style={{ x }}
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={index === 0 || index === count - 1 ? 0.12 : 0.35}
          dragMomentum={false}
          onDragStart={() => setHeld(true)}
          onDragEnd={onDragEnd}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClickCapture={(e) => {
            if (held || dragged.current) {
              e.preventDefault();
              e.stopPropagation();
              setHeld(false);
              dragged.current = false;
            }
          }}
          onClick={onTap}
        >
          <section
            key={slide.key}
            className="wr-slide"
            data-kind={slide.kind}
            data-leaving={leaving}
            data-dir={dir}
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${count}: ${slide.label}`}
            aria-live="polite"
          >
            <Body slide={slide} year={year} onReplay={replay} onShare={share} />
          </section>
        </motion.div>

        <div className="wr-foot">
          <div>{note ?? slide.label}</div>
        </div>
      </div>
    </main>
    </YearContext.Provider>
  );
}
