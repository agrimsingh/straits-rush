/**
 * Shared switch for the race-feel presentation parts.
 * Precedence: `?feel=` in the URL, then a per-part preference, then the player's master setting, then FEEL_DEFAULTS.
 *   ?feel=1        every part on
 *   ?feel=0        every part off
 *   ?feel=cam,hud  only the listed parts on
 *
 * The settings menu owns the master choice (`streetFeel` in the saved settings) and reports it with
 * `setFeelMaster`. Turning it off brings back the earlier camera, effects and HUD. Parts read the
 * switch when a race starts, so a change applies from the next race. `feelForced()` tells the
 * toggle that the URL overrides it.
 */
export const FEEL_PARTS = ['cam', 'fx', 'hud', 'shots'] as const;
export type FeelPart = (typeof FEEL_PARTS)[number];

/** What players get before they choose. */
export const FEEL_DEFAULTS: Readonly<Record<FeelPart, boolean>> = { cam: true, fx: true, hud: true, shots: true };

export const FEEL_KEY = 'straits-rush.feel';
/** Where the UI saves its settings, read here so the choice holds before the UI starts. */
const SETTINGS_KEY = 'straits-rush.settings';
type Prefs = Partial<Record<FeelPart, boolean>>;
type Query = URLSearchParams | string | null | undefined;
interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const isPart = (p: string): p is FeelPart => (FEEL_PARTS as readonly string[]).includes(p);
let memory: Prefs = {};
let master: boolean | null = null;
let custom: Store | null = null, failed = false;
const subs = new Set<() => void>();

function store(): Store | null {
  if (custom) return custom;
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
/** Swap the backing store (tests). */
export function useFeelStore(s: Store | null) { custom = s; memory = {}; master = null; failed = false; }

function readPrefs(): Prefs {
  const s = store();
  if (!s || failed) return { ...memory };
  try {
    const raw = JSON.parse(s.getItem(FEEL_KEY) ?? '{}'), out: Prefs = {};
    for (const p of FEEL_PARTS) if (typeof raw?.[p] === 'boolean') out[p] = raw[p];
    return out;
  } catch { return { ...memory }; }
}

function param(q: Query): string {
  const src = q === undefined ? (typeof location !== 'undefined' ? location.search : '') : q;
  if (src === null) return '';
  return ((typeof src === 'string' ? new URLSearchParams(src) : src).get('feel') ?? '').trim();
}

/** The parts a `feel` value turns on, or null when it says nothing. */
export function parseFeel(v: string): ReadonlySet<FeelPart> | null {
  if (v === '1') return new Set(FEEL_PARTS);
  if (v === '0') return new Set();
  const list = v.split(',').map((s) => s.trim()).filter(isPart);
  return list.length ? new Set(list) : null;
}

/** True when the URL decides, whatever the preference. */
export const feelForced = (q?: Query) => parseFeel(param(q)) !== null;

/** Whether a part is on. Omit `q` to read the page URL. */
export function feelEnabled(part: FeelPart, q?: Query): boolean {
  const url = parseFeel(param(q));
  if (url) return url.has(part);
  return readPrefs()[part] ?? ((master ?? savedMaster()) ? FEEL_DEFAULTS[part] : false);
}

function savedMaster(): boolean {
  try { return JSON.parse(store()?.getItem(SETTINGS_KEY) ?? '{}')?.streetFeel !== false; } catch { return true; }
}

/** Apply the player's master setting for this session. The settings store persists it. */
export function setFeelMaster(on: boolean) {
  if (master === on) return;
  master = on;
  for (const f of [...subs]) f();
}
export const feelAny = (q?: Query) => FEEL_PARTS.some((p) => feelEnabled(p, q));

/** The saved choice for a part, or null when the player hasn't chosen. */
export const feelPreference = (part: FeelPart): boolean | null => readPrefs()[part] ?? null;

/** Save a choice for one part, or for all when `part` is omitted. `null` clears it. */
export function setFeelPreference(on: boolean | null, part?: FeelPart) {
  const next = readPrefs();
  for (const p of part ? [part] : FEEL_PARTS) { if (on === null) delete next[p]; else next[p] = on; }
  memory = next;
  try {
    const s = store();
    if (Object.keys(next).length) s?.setItem(FEEL_KEY, JSON.stringify(next)); else s?.removeItem(FEEL_KEY);
  } catch { failed = true; /* storage unavailable: keep it for this session */ }
  for (const f of [...subs]) f();
}

export function onFeelChange(fn: () => void): () => void { subs.add(fn); return () => void subs.delete(fn); }
