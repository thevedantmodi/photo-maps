'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';

import s from './secret-santa.module.css';

type Person = { id: number; name: string };
type View = 'setup' | 'reveal' | 'all';
type Confirm = 'clear' | 'redraw' | 'edit' | 'all' | null;
type State = {
  people: Person[];
  nextId: number;
  excl: [number, number][];
  budget: string;
  date: string;
  noSwaps: boolean;
  isExample: boolean;
  /** giver id → receiver id; null until names are drawn */
  draw: Record<number, number> | null;
  /** giver ids who have looked at their match */
  seen: Record<number, true>;
  view: View;
};

const STORE_KEY = 'secret-santa-draw-v1';
const COLORS = ['#3366CC', '#C2410C', '#0F766E', '#6D28D9', '#9F1239', '#4D7C0F', '#B45309', '#1F4FA8'];
const MAX_NAME = 40;

function exampleState(): State {
  const names = ['vedant', 'maya', 'jonah', 'priya', 'sam'];
  return {
    people: names.map((name, i) => ({ id: i + 1, name })),
    nextId: names.length + 1,
    excl: [],
    budget: '$30',
    date: '',
    noSwaps: false,
    isExample: true,
    draw: null,
    seen: {},
    view: 'setup',
  };
}

// ── helpers ─────────────────────────────────────────────────────────────

const colorOf = (id: number) => COLORS[(id - 1) % COLORS.length];
const initial = (name: string) => (Array.from(name.trim())[0] || '?').toUpperCase();
const norm = (v: string) => v.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const pairKey = (a: number, b: number) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Unbiased random integer in [0, n). */
function randInt(n: number) {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;
    let x: number;
    do {
      crypto.getRandomValues(buf);
      x = buf[0];
    } while (x >= limit);
    return x % n;
  }
  return Math.floor(Math.random() * n);
}

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function formatDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m) return '';
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Pick a draw that follows every rule, or explain plainly why none exists. */
export function computeDraw(st: State): { map: Record<number, number> } | { error: string } {
  const ids = st.people.map((p) => p.id);
  const n = ids.length;
  const name = (id: number) => st.people.find((p) => p.id === id)?.name ?? '';
  if (n < 3) return { error: 'Add at least 3 people. With 2, each person would know who has them.' };

  const blocked = new Set(st.excl.map(([a, b]) => pairKey(a, b)));
  const ok = (g: number, r: number) => g !== r && !blocked.has(pairKey(g, r));
  const options = (g: number) => ids.filter((r) => ok(g, r));

  for (const g of ids) {
    if (options(g).length === 0) {
      return { error: `${name(g)} is paired with everyone else, so they can't draw anyone. Remove one of their pairs.` };
    }
  }
  const isValid = (m: Record<number, number>) =>
    ids.every((g) => ok(g, m[g])) && (!st.noSwaps || ids.every((g) => m[m[g]] !== g));

  // 1) Rejection sampling: every valid draw is equally likely.
  for (let t = 0; t < 20000; t++) {
    const perm = shuffle(ids.slice());
    const m: Record<number, number> = {};
    ids.forEach((g, i) => (m[g] = perm[i]));
    if (isValid(m)) return { map: m };
  }

  // 2) Tight rules: randomized backtracking, which also proves when no draw exists.
  const order = shuffle(ids.slice()).sort((a, b) => options(a).length - options(b).length);
  const m: Record<number, number> = {};
  const used = new Set<number>();
  let steps = 0;
  const bt = (k: number): boolean => {
    if (k === n) return true;
    if (++steps > 2_000_000) throw new Error('limit');
    const g = order[k];
    for (const r of shuffle(options(g).filter((r) => !used.has(r)))) {
      if (st.noSwaps && m[r] === g) continue;
      m[g] = r;
      used.add(r);
      if (bt(k + 1)) return true;
      used.delete(r);
      delete m[g];
    }
    return false;
  };
  try {
    if (bt(0) && isValid(m)) return { map: m };
  } catch {
    return { error: 'These rules are too tight to find a draw. Remove a pair and try again.' };
  }
  return {
    error: st.noSwaps
      ? 'No draw fits these rules. Remove a pair, or turn off “No gift swaps”.'
      : 'No draw fits these rules. Remove a pair and try again.',
  };
}

/** Repair whatever comes back from storage; a draw must still cover exactly these people. */
function sanitize(raw: unknown): State {
  const st = raw as State;
  if (!st || !Array.isArray(st.people) || !Array.isArray(st.excl) || typeof st.nextId !== 'number') {
    return exampleState();
  }
  const ids = new Set(st.people.map((p) => p.id));
  st.excl = st.excl.filter(([a, b]) => ids.has(a) && ids.has(b) && a !== b);
  if (st.draw) {
    const keys = Object.keys(st.draw).map(Number);
    const vals = new Set(Object.values(st.draw));
    const okDraw =
      keys.length === st.people.length &&
      vals.size === keys.length &&
      keys.every((k) => ids.has(k) && ids.has(st.draw![k]) && st.draw![k] !== k);
    if (!okDraw) {
      st.draw = null;
      st.seen = {};
    }
  }
  st.seen = st.seen || {};
  st.budget = typeof st.budget === 'string' ? st.budget : '';
  st.date = typeof st.date === 'string' ? st.date : '';
  st.noSwaps = !!st.noSwaps;
  st.isExample = !!st.isExample;
  // Never reopen on the spoiler table.
  st.view = st.draw ? 'reveal' : 'setup';
  return st;
}

function shake(el: Element | null) {
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-10px)' },
      { transform: 'translateX(10px)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 360, easing: 'ease-out' },
  );
}

// ── icons ───────────────────────────────────────────────────────────────

function Icon({ d, size = 18 }: { d: React.ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {d}
    </svg>
  );
}
const X = <path d="M6 6l12 12M18 6L6 18" />;
const ARROW = <path d="M3 12h16M14 6l6 6-6 6" />;
const EYE = (
  <>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>
);
const CHECK = <path d="M5 12l5 5L20 7" />;

function Avatar({ p, big }: { p: Person; big?: boolean }) {
  return (
    <span className={`${s.avatar} ${big ? s.bigAvatar : ''}`} style={{ background: colorOf(p.id) }} aria-hidden="true">
      {initial(p.name)}
    </span>
  );
}

// ── component ───────────────────────────────────────────────────────────

const STEP: Record<string, number> = { setup: 0, reveal: 1, all: 2, private: 2 };

export default function SecretSanta({ fontClass }: { fontClass: string }) {
  const [st, setSt] = useState<State>(exampleState);
  const [loaded, setLoaded] = useState(false);
  // Never saved: who is holding the phone, and whether their match is showing.
  const [current, setCurrent] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [error, setError] = useState('');
  const [addError, setAddError] = useState('');
  const [pairError, setPairError] = useState('');
  const [newName, setNewName] = useState('');
  const [pairA, setPairA] = useState('');
  const [pairB, setPairB] = useState('');

  const nameRef = useRef<HTMLInputElement>(null);
  const pairRowRef = useRef<HTMLDivElement>(null);
  const drawErrRef = useRef<HTMLDivElement>(null);
  const h1Ref = useRef<HTMLHeadingElement>(null);

  // Load after mount so the server render and the first client render match.
  useEffect(() => {
    let saved: unknown = null;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading browser storage once on mount
    if (saved) setSt(sanitize(saved));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(st));
    } catch {}
  }, [st, loaded]);

  const viewName = current != null && st.draw ? 'private' : st.view;

  // Stepper: slide in from the side you're heading toward. Worked out during render (the
  // "previous value in state" pattern) so the new view's first frame already has it.
  const [track, setTrack] = useState({ view: 'setup', enter: '', armed: false });
  if (loaded && !track.armed) {
    setTrack({ view: viewName, enter: '', armed: true });
  } else if (track.armed && track.view !== viewName) {
    setTrack({ view: viewName, enter: STEP[viewName] >= STEP[track.view] ? s.enterFwd : s.enterBack, armed: true });
  }
  const enter = track.view === viewName ? track.enter : '';

  // Each step change moves focus to the new heading; the first view after loading doesn't.
  const prevView = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const prev = prevView.current;
    prevView.current = viewName;
    if (prev === null || prev === viewName) return;
    window.scrollTo({ top: 0 });
    h1Ref.current?.focus({ preventScroll: true });
  }, [viewName, loaded]);

  const update = (fn: (draft: State) => void) =>
    setSt((prev) => {
      const next: State = structuredClone(prev);
      fn(next);
      return next;
    });
  const touch = (d: State) => {
    d.isExample = false;
  };
  const byId = (id: number) => st.people.find((p) => p.id === id);
  const n = st.people.length;
  const seenCount = st.people.filter((p) => st.seen[p.id]).length;

  const facts: [string, string][] = [];
  if (st.budget.trim()) facts.push(['Limit', st.budget.trim()]);
  if (formatDate(st.date)) facts.push(['Exchange', formatDate(st.date)]);

  // ── actions ──

  function addNames(e: FormEvent) {
    e.preventDefault();
    setPairError('');
    const parts = newName
      .split(/[\n,;]+/)
      .map((v) => v.trim().replace(/\s+/g, ' '))
      .filter(Boolean);
    if (!parts.length) {
      setAddError('Type a name first.');
      shake(nameRef.current);
      return;
    }
    const taken = new Set(st.people.map((p) => norm(p.name)));
    const skipped: string[] = [];
    const add: string[] = [];
    for (const name of parts) {
      if (name.length > MAX_NAME) skipped.push(`${name.slice(0, 20)}… is too long`);
      else if (taken.has(norm(name))) skipped.push(`${name} is already in`);
      else {
        add.push(name);
        taken.add(norm(name));
      }
    }
    if (add.length) {
      update((d) => {
        for (const name of add) d.people.push({ id: d.nextId++, name });
        touch(d);
      });
      setNewName('');
      setError('');
    }
    setAddError(skipped.length ? `${skipped.join(', ')}.` : '');
    if (skipped.length) shake(nameRef.current);
  }

  // A one-line input turns pasted line breaks into spaces, which would glue names together.
  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData('text');
    if (!text || !/[\r\n]/.test(text)) return;
    e.preventDefault();
    const input = e.currentTarget;
    const clean = text
      .split(/\r?\n|\r/)
      .map((v) => v.trim())
      .filter(Boolean)
      .join(', ');
    const a = input.selectionStart ?? newName.length;
    const b = input.selectionEnd ?? a;
    const before = newName.slice(0, a);
    const after = newName.slice(b);
    const joinL = before && !/[,;]\s*$/.test(before) ? ', ' : '';
    const joinR = after && !/^\s*[,;]/.test(after) ? ', ' : '';
    const pos = (before + joinL + clean).length;
    setNewName(before + joinL + clean + joinR + after);
    requestAnimationFrame(() => input.setSelectionRange(pos, pos));
  }

  function removePerson(id: number) {
    setAddError('');
    setError('');
    update((d) => {
      d.people = d.people.filter((p) => p.id !== id);
      d.excl = d.excl.filter(([a, b]) => a !== id && b !== id);
      touch(d);
    });
    if (String(id) === pairA) setPairA('');
    if (String(id) === pairB) setPairB('');
  }

  function clearPeople() {
    setAddError('');
    setError('');
    setConfirm(null);
    setPairA('');
    setPairB('');
    update((d) => {
      d.people = [];
      d.excl = [];
      touch(d);
    });
  }

  function addPair() {
    setAddError('');
    const a = Number(pairA);
    const b = Number(pairB);
    let msg = '';
    if (!a || !b) msg = 'Choose two people.';
    else if (a === b) msg = 'Choose two different people.';
    else if (st.excl.some(([x, y]) => pairKey(x, y) === pairKey(a, b)))
      msg = `${byId(a)?.name} and ${byId(b)?.name} are already a pair.`;
    setPairError(msg);
    if (msg) {
      shake(pairRowRef.current);
      return;
    }
    update((d) => {
      d.excl.push([a, b]);
      touch(d);
    });
    setPairA('');
    setPairB('');
    setError('');
  }

  function drawNames() {
    setConfirm(null);
    const res = computeDraw(st);
    if ('error' in res) {
      setError(res.error);
      requestAnimationFrame(() => shake(drawErrRef.current));
      return;
    }
    setError('');
    update((d) => {
      d.draw = res.map;
      d.seen = {};
      d.view = 'reveal';
      d.isExample = false;
    });
  }

  function redraw() {
    const res = computeDraw(st);
    setConfirm(null);
    if ('error' in res) {
      setError(res.error);
      update((d) => {
        d.draw = null;
        d.seen = {};
        d.view = 'setup';
      });
      return;
    }
    update((d) => {
      d.draw = res.map;
      d.seen = {};
    });
  }

  function throwAway() {
    setConfirm(null);
    setCurrent(null);
    setShown(false);
    update((d) => {
      d.draw = null;
      d.seen = {};
      d.view = 'setup';
    });
  }

  const toggleConfirm = (kind: Confirm) => setConfirm((c) => (c === kind ? null : kind));

  function confirmBox(kind: Confirm, text: string, label: string, onYes: () => void, danger = false) {
    if (confirm !== kind) return null;
    return (
      <div className={s.confirm} role="group" aria-label="Confirm">
        <p>{text}</p>
        <div className={s.actions}>
          <button type="button" className={`${s.btn} ${danger ? s.btnDanger : s.btnOutline}`} onClick={onYes}>
            {label}
          </button>
          <button type="button" className={s.btn} onClick={() => setConfirm(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  // ── views ──

  function Setup() {
    return (
      <>
        <section className={s.hero}>
          <p className={s.eyebrow}>Draw names for a gift exchange</p>
          <h1 ref={h1Ref} tabIndex={-1}>
            Everyone gives one gift. Nobody draws their own name.
          </h1>
          <div className={s.route}>
            <span className={s.tag}>You</span>
            <span className={s.arrow}>
              <Icon d={ARROW} size={28} />
            </span>
            <span className={`${s.tag} ${s.tagTarget}`}>?</span>
            <span className={s.routeAside}>only you see who you got</span>
          </div>
        </section>

        <div className={s.cols}>
          <div className={s.colMain}>
            <section className={s.card} aria-labelledby="who-h">
              <div className={s.cardHead}>
                <h2 id="who-h">Who&apos;s in</h2>
                <span className={s.count}>{n === 1 ? '1 person' : `${n} people`}</span>
              </div>
              {st.isExample && (
                <div className={s.note}>
                  These are example names.{' '}
                  <button
                    type="button"
                    className={`${s.linkBtn} ${s.inlineLink}`}
                    onClick={() => {
                      clearPeople();
                      nameRef.current?.focus();
                    }}
                  >
                    Clear them
                  </button>{' '}
                  and add your group.
                </div>
              )}
              <form className={s.row} onSubmit={addNames}>
                <label htmlFor="new-name" className={s.sr}>
                  Name
                </label>
                <input
                  ref={nameRef}
                  id="new-name"
                  className={`${s.input} ${s.serifInput} ${s.grow}`}
                  placeholder="Add a name"
                  autoComplete="off"
                  maxLength={2000}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onPaste={onPaste}
                  aria-describedby={addError ? 'add-hint add-error' : 'add-hint'}
                  aria-invalid={addError ? true : undefined}
                />
                <button type="submit" className={`${s.btn} ${s.btnDark}`}>
                  Add
                </button>
              </form>
              <p className={s.hint} id="add-hint">
                Paste a list to add several at once. Separate names with commas or new lines.
              </p>
              {addError && (
                <p className={s.msgBad} id="add-error" role="alert">
                  {addError}
                </p>
              )}
              {n ? (
                <ul className={s.people} aria-label="People in the draw">
                  {st.people.map((p) => (
                    <li key={p.id} className={s.person}>
                      <Avatar p={p} />
                      <span className={s.personName}>{p.name}</span>
                      <button
                        type="button"
                        className={s.iconBtn}
                        aria-label={`Remove ${p.name}`}
                        onClick={() => removePerson(p.id)}
                      >
                        <Icon d={X} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={s.empty}>Nobody yet. Add everyone who&apos;s swapping gifts, yourself included.</div>
              )}
              {n > 0 && !st.isExample && (
                <div className={s.actions}>
                  <button type="button" className={s.linkBtn} onClick={() => toggleConfirm('clear')}>
                    Remove everyone
                  </button>
                </div>
              )}
              {confirmBox('clear', `Remove all ${n} people and their pairs?`, 'Remove everyone', clearPeople, true)}
            </section>
          </div>

          <div className={s.colSide}>
            <section className={s.card} aria-labelledby="details-h">
              <h2 id="details-h" className={s.small}>
                Exchange details
              </h2>
              <div className={s.grid2}>
                <div className={s.field}>
                  <label htmlFor="budget" className={s.label}>
                    Spending limit
                  </label>
                  <input
                    id="budget"
                    className={s.input}
                    placeholder="e.g. $30"
                    maxLength={20}
                    autoComplete="off"
                    value={st.budget}
                    onChange={(e) => {
                      const v = e.target.value;
                      update((d) => {
                        d.budget = v;
                      });
                    }}
                  />
                </div>
                <div className={s.field}>
                  <label htmlFor="date" className={s.label}>
                    Exchange day
                  </label>
                  <input
                    id="date"
                    type="date"
                    className={s.input}
                    value={st.date}
                    onChange={(e) => {
                      const v = e.target.value;
                      update((d) => {
                        d.date = v;
                      });
                    }}
                  />
                </div>
              </div>
              <p className={s.hint}>Optional. Everyone sees these next to their match.</p>
            </section>

            <section className={s.card} aria-labelledby="pairs-h">
              <h2 id="pairs-h" className={s.small}>
                Keep apart
              </h2>
              <p className={s.hint}>
                Couples, roommates, anyone who&apos;d rather not draw each other. Neither person in a pair will get
                the other.
              </p>
              <div className={s.grid2} ref={pairRowRef}>
                <div className={s.field}>
                  <label htmlFor="pair-a" className={s.label}>
                    Person
                  </label>
                  <select id="pair-a" className={s.input} value={pairA} onChange={(e) => setPairA(e.target.value)}>
                    <option value="">Choose…</option>
                    {st.people.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={s.field}>
                  <label htmlFor="pair-b" className={s.label}>
                    and
                  </label>
                  <select id="pair-b" className={s.input} value={pairB} onChange={(e) => setPairB(e.target.value)}>
                    <option value="">Choose…</option>
                    {st.people.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="button" className={s.btn} disabled={n < 2} onClick={addPair}>
                Add pair
              </button>
              {pairError && (
                <p className={s.msgBad} role="alert">
                  {pairError}
                </p>
              )}
              {st.excl.length > 0 && (
                <div className={s.chips} aria-label="Pairs kept apart">
                  {st.excl.map(([a, b], i) => (
                    <span key={pairKey(a, b)} className={s.chip}>
                      <span className={s.chipText}>
                        {byId(a)?.name} ↔ {byId(b)?.name}
                      </span>
                      <button
                        type="button"
                        className={s.iconBtn}
                        aria-label={`Stop keeping ${byId(a)?.name} and ${byId(b)?.name} apart`}
                        onClick={() => {
                          setError('');
                          update((d) => {
                            d.excl.splice(i, 1);
                          });
                        }}
                      >
                        <Icon d={X} size={16} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <label className={s.toggle} htmlFor="noswaps">
                <span>
                  No gift swaps <span className={s.sub}>(if A gets B, B can&apos;t get A)</span>
                </span>
                <input
                  type="checkbox"
                  id="noswaps"
                  checked={st.noSwaps}
                  onChange={(e) => {
                    const v = e.target.checked;
                    setError('');
                    update((d) => {
                      d.noSwaps = v;
                    });
                  }}
                />
              </label>
            </section>

            <div className={s.stack}>
              {error && (
                <div className={s.alert} id="draw-error" role="alert" ref={drawErrRef}>
                  {error}
                </div>
              )}
              <button type="button" id="draw-btn" className={`${s.btn} ${s.btnPrimary} ${s.block}`} onClick={drawNames}>
                Draw names
              </button>
              <p className={`${s.hint} ${s.center}`}>
                Next, pass one phone around. Each person taps their name to see their match.
              </p>
            </div>
          </div>
        </div>
      </>
    );
  }

  function Reveal() {
    const done = seenCount === n;
    return (
      <>
        <section className={s.hero}>
          <p className={s.eyebrow}>{['Names drawn', `${n} people`, ...facts.map((f) => f[1])].join(' · ')}</p>
          <h1 ref={h1Ref} tabIndex={-1}>
            {done ? 'Everyone has their person.' : 'Pass the phone around.'}
          </h1>
          <p className={s.lede}>
            {done
              ? `All ${n} people have looked. Keep this page as it is if anyone needs to check again.`
              : "Tap your own name, check nobody's looking, then see who you're buying for. Hide it before you hand the phone on."}
          </p>
        </section>

        <section className={s.card} aria-labelledby="pick-h">
          <div className={s.cardHead}>
            <h2 id="pick-h">Who&apos;s holding the phone?</h2>
            <span className={s.count}>
              {seenCount} of {n} looked
            </span>
          </div>
          <div
            className={s.progress}
            role="progressbar"
            aria-label="People who have looked"
            aria-valuemin={0}
            aria-valuemax={n}
            aria-valuenow={seenCount}
          >
            <span className={s.progressFill} style={{ transform: `scaleX(${n ? seenCount / n : 0})` }} />
          </div>
          <div className={s.pickGrid}>
            {st.people.map((p) => (
              <button
                key={p.id}
                type="button"
                className={s.pick}
                onClick={() => {
                  setCurrent(p.id);
                  setShown(false);
                  setConfirm(null);
                }}
              >
                <Avatar p={p} />
                <span className={s.pickName}>{p.name}</span>
                {st.seen[p.id] ? (
                  <span className={`${s.pickState} ${s.pickSeen}`}>
                    <span className={s.sr}>has </span>Looked
                  </span>
                ) : (
                  <span className={s.pickState}>Not yet</span>
                )}
              </button>
            ))}
          </div>
        </section>

        <section className={s.card} aria-labelledby="org-h">
          <h2 id="org-h" className={s.small}>
            For the organizer
          </h2>
          <div className={s.actions}>
            <button type="button" className={s.btn} onClick={() => toggleConfirm('redraw')}>
              Draw again
            </button>
            <button type="button" className={s.btn} onClick={() => toggleConfirm('edit')}>
              Change the group
            </button>
            <button type="button" className={s.btn} onClick={() => toggleConfirm('all')}>
              <Icon d={EYE} />
              Show every match
            </button>
          </div>
          {confirmBox(
            'redraw',
            'Draw new names for everyone? Anyone who already looked will need to look again.',
            'Draw new names',
            redraw,
            true,
          )}
          {confirmBox(
            'edit',
            "Changing the group throws away this draw. You'll draw again afterward.",
            'Throw away draw',
            throwAway,
            true,
          )}
          {confirmBox(
            'all',
            "This shows who has who. Only open it if you're not taking part, or you'll spoil your own surprise.",
            'Show every match',
            () => {
              setConfirm(null);
              update((d) => {
                d.view = 'all';
              });
            },
          )}
        </section>
      </>
    );
  }

  function Private() {
    const p = current != null ? byId(current) : undefined;
    const r = p && st.draw ? byId(st.draw[p.id]) : undefined;
    if (!p || !r) return null;
    const back = () => {
      setCurrent(null);
      setShown(false);
    };

    if (!shown) {
      return (
        <section className={`${s.card} ${s.secret}`}>
          <Avatar p={p} big />
          <p className={s.eyebrow}>For {p.name} only</p>
          <h1 ref={h1Ref} tabIndex={-1}>
            Is everyone else looking away?
          </h1>
          <p>
            {st.seen[p.id]
              ? "You've looked once already. You can check again."
              : 'Your match shows on the next screen. Keep the phone to yourself.'}
          </p>
          <button
            type="button"
            className={`${s.btn} ${s.btnPrimary} ${s.block}`}
            onClick={() => {
              setShown(true);
              update((d) => {
                d.seen[p.id] = true;
              });
            }}
          >
            Show who I&apos;m buying for
          </button>
          <button type="button" className={s.linkBtn} onClick={back}>
            I&apos;m not {p.name}. Go back
          </button>
        </section>
      );
    }

    return (
      <section className={`${s.card} ${s.secret}`} aria-live="polite">
        <p className={s.eyebrow}>{p.name}, you&apos;re buying a gift for</p>
        <h1 className={s.sr}>Your match</h1>
        <div className={s.revealName}>{r.name}</div>
        {facts.length > 0 && (
          <div className={s.facts}>
            {facts.map(([k, v]) => (
              <div key={k} className={s.fact}>
                <span className={s.factKey}>{k}</span>
                <span className={s.factValue}>{v}</span>
              </div>
            ))}
          </div>
        )}
        <p>Remember the name, then hide it before you pass the phone.</p>
        <button type="button" className={`${s.btn} ${s.btnDark} ${s.block}`} onClick={back}>
          <Icon d={CHECK} />
          Hide and pass the phone
        </button>
      </section>
    );
  }

  function All() {
    if (!st.draw) return null;
    return (
      <>
        <section className={s.hero}>
          <p className={s.eyebrow}>Organizer view · spoilers</p>
          <h1 ref={h1Ref} tabIndex={-1}>
            Every match
          </h1>
        </section>
        <div className={s.tableBox}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Giver</th>
                <th>Buys for</th>
              </tr>
            </thead>
            <tbody>
              {st.people.map((p) => (
                <tr key={p.id}>
                  <td>
                    <span className={s.giver}>
                      <Avatar p={p} />
                      <b>{p.name}</b>
                    </span>
                  </td>
                  <td className={s.receiver}>{byId(st.draw![p.id])?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={s.actions}>
          <button
            type="button"
            className={`${s.btn} ${s.btnPrimary}`}
            onClick={() =>
              update((d) => {
                d.view = 'reveal';
              })
            }
          >
            Hide matches
          </button>
        </div>
      </>
    );
  }

  const status = st.draw ? `Names drawn · ${seenCount} of ${n} looked` : n === 1 ? '1 person' : `${n} people`;

  // Views are called as functions, not mounted as <Setup />, so inputs keep focus while typing.
  return (
    <div className={`${s.page} ${fontClass}`}>
      <header className={s.topbar}>
        <div className={s.topbarInner}>
          <div className={s.brand}>
            <svg
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="11" width="20" height="13" rx="1.5" />
              <path d="M3 11h22v-4H3zM14 7v17" />
              <path d="M14 7c-2-4-7-4-7-1s5 1 7 1c2 0 7 2 7-1s-5-3-7 1" />
            </svg>
            <span className={s.brandName}>Secret Santa</span>
          </div>
          {loaded && (
            <span className={s.status} aria-live="polite">
              {status}
            </span>
          )}
        </div>
      </header>
      <main className={s.wrap}>
        {loaded && (
          <div key={viewName} className={`${s.view} ${enter}`}>
            {viewName === 'setup' && Setup()}
            {viewName === 'reveal' && Reveal()}
            {viewName === 'private' && Private()}
            {viewName === 'all' && All()}
          </div>
        )}
      </main>
    </div>
  );
}
