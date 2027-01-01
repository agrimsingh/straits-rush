/** Controls reference built from the input layer's live bindings. */
import type { SettingControl } from '../api';
import type { PadStyle } from '../core/nav';

export interface RawBinding { action: string; keys: readonly string[]; pad: readonly number[]; when?: string }
export interface RawBindings { actions: readonly RawBinding[]; stickX?: number; stickY?: number }
/** One cap. `pad` is a standard button index, or 'ls' | 'rs' | 'dpad' for analogue clusters. */
export interface Cap { label: string; pad?: number | 'ls' | 'rs' | 'dpad'; code?: string }
/** Alternatives; the caps inside one alternative belong together. */
export type Alts = Cap[][];
export interface ControlRow { id: string; label: string; keys: Alts; pad: Alts; hold?: string; padHold?: string; note?: string }
export interface ControlGroup { name: string; rows: ControlRow[] }

const KEYS: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'Shift', NumpadEnter: 'Enter', Enter: 'Enter',
  Escape: 'Esc', Backquote: '`', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', Minus: '−', Equal: '=', Comma: ',', Period: '.', Slash: '/',
  Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', PageUp: 'PgUp', PageDown: 'PgDn', NumpadAdd: 'Num +', NumpadSubtract: 'Num −',
};
export function keyLabel(code: string): string {
  const c = String(code ?? '');
  if (Object.hasOwn(KEYS, c)) return KEYS[c];
  return c.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, '').replace(/^Numpad(?=\d$)/, 'Num ');
}

const PADS: Record<PadStyle, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'],
  swapped: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'],
};
export const padCap = (b: number, st: PadStyle = 'xbox'): Cap => ({ label: (PADS[st] ?? PADS.xbox)[b] ?? `Button ${b}`, pad: b });
const keyCap = (code: string): Cap => ({ label: keyLabel(code), code });
const lit = (label: string): Cap => ({ label });
const stick = (s: 'ls' | 'rs', extra = ''): Cap => ({ label: (s === 'ls' ? 'Left stick' : 'Right stick') + (extra ? ' ' + extra : ''), pad: s });

const uniqAlts = (a: Alts): Alts => { const seen = new Set<string>(); return a.filter((x) => { const k = x.map((c) => c.label).join('+'); if (!x.length || seen.has(k)) return false; seen.add(k); return true; }); };
const keys = (...k: string[]): Alts => uniqAlts(k.map((c) => [keyCap(c)]));
const combo = (...k: string[]): Cap[] => k.map(keyCap);

const B = (action: string, k: string[], pad: number[]): RawBinding => ({ action, keys: k, pad });
/** The engine's built-in controls, used when no input module is installed. */
export const FALLBACK_BINDINGS: RawBindings = {
  stickX: 0, stickY: 1,
  actions: [
    B('accelerate', ['ArrowUp', 'KeyW'], [0]), B('brake', ['ArrowDown', 'KeyS'], [1, 3]),
    B('steerLeft', ['ArrowLeft', 'KeyA'], [14]), B('steerRight', ['ArrowRight', 'KeyD'], [15]),
    B('pitchForward', ['KeyI'], []), B('pitchBack', ['KeyK'], []),
    B('drift', ['Space', 'ShiftLeft', 'ShiftRight'], [5, 7]), B('useItem', ['KeyE', 'KeyF'], [4, 6, 2]),
    B('lookBack', ['KeyC', 'KeyQ'], [11]), B('recover', ['KeyR'], [8]), B('pause', ['Escape', 'KeyP'], [9]),
  ],
};

const ROWS: { id: string; label: string; pair?: [string, string]; stick?: string; hold?: boolean; note?: string }[] = [
  { id: 'accelerate', label: 'Accelerate', note: 'Time it during the countdown for a Jump Start.' },
  { id: 'brake', label: 'Brake and reverse' },
  { id: 'steer', label: 'Steer', pair: ['steerLeft', 'steerRight'], stick: '←→' },
  { id: 'drift', label: 'Hop, drift and trick', note: 'Hold through a corner to charge a Drift Boost.' },
  { id: 'useItem', label: 'Use item', note: 'Aim backward to send it behind you.' },
  { id: 'pitch', label: 'Glide pitch and item aim', pair: ['pitchForward', 'pitchBack'], stick: '↑↓' },
  { id: 'lookBack', label: 'Look back' },
  { id: 'softSteer', label: 'Gentle steering', hold: true, note: 'Makes small corrections on long straights.' },
  { id: 'recover', label: 'Recover', hold: true, note: 'Skip lifts you back onto the road.' },
  { id: 'toggleAssist', label: 'Toggle steering assist', note: 'Switch assist while your wheels are on the ground.' },
  { id: 'toggleAutoAccel', label: 'Toggle cruise throttle', note: 'Holds the accelerator for you.' },
  { id: 'pause', label: 'Pause' },
  { id: 'restart', label: 'Restart' },
];
const HIDDEN = new Set(['confirm', 'back', 'toggleDebug', 'toggleTuner']);
const words = (id: string) => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.:]+/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export function driveRows(b: RawBindings = FALLBACK_BINDINGS, st: PadStyle = 'xbox', live = true): ControlRow[] {
  const map = new Map<string, { keys: string[]; pad: number[] }>();
  for (const x of b.actions ?? []) {
    if (!x || x.when === 'menu') continue;
    const m = map.get(x.action) ?? { keys: [], pad: [] };
    m.keys.push(...(x.keys ?? [])); m.pad.push(...(x.pad ?? []).filter((n) => Number.isFinite(n)));
    map.set(x.action, m);
  }
  const none = { keys: [] as string[], pad: [] as number[] };
  const used = new Set<string>(HIDDEN);
  const out: ControlRow[] = [];
  for (const r of ROWS) {
    if (r.pair) {
      r.pair.forEach((p) => used.add(p));
      if (!map.has(r.pair[0]) && !map.has(r.pair[1])) continue;
      const [a, c] = r.pair.map((p) => map.get(p) ?? none);
      const ks: Alts = [];
      for (let i = 0; i < Math.max(a.keys.length, c.keys.length); i++) ks.push(combo(...[a.keys[i], c.keys[i]].filter(Boolean)));
      const ps = [...a.pad, ...c.pad];
      const pads: Alts = [[stick((b.stickX ?? 0) >= 2 ? 'rs' : 'ls', r.stick)]];
      if (ps.length && ps.every((p) => p >= 12 && p <= 15)) pads.push([{ label: 'D-pad', pad: 'dpad' }]);
      else if (ps.length) pads.push(ps.map((p) => padCap(p, st)));
      out.push({ id: r.id, label: r.label, keys: uniqAlts(ks), pad: pads });
      continue;
    }
    used.add(r.id);
    const m = map.get(r.id);
    if (!m || (!m.keys.length && !m.pad.length)) continue;
    const hold = r.hold && live ? 'Hold' : undefined;
    out.push({ id: r.id, label: r.label, note: r.note, hold, keys: keys(...m.keys), pad: uniqAlts(m.pad.map((p) => [padCap(p, st)])) });
  }
  for (const [id, m] of map) if (!used.has(id) && (m.keys.length || m.pad.length) && !/debug|tuner/i.test(id)) out.push({ id, label: words(id), keys: keys(...m.keys), pad: uniqAlts(m.pad.map((p) => [padCap(p, st)])) });
  // The UI always listens for these.
  let pause = out.find((r) => r.id === 'pause');
  if (!pause) out.push((pause = { id: 'pause', label: 'Pause', keys: [], pad: [] }));
  pause.keys = uniqAlts([...pause.keys, ...keys('Escape')]);
  pause.pad = uniqAlts([...pause.pad, [padCap(9, st)]]);
  return out;
}

export function footRows(st: PadStyle = 'xbox'): { foot: ControlRow[]; air: ControlRow[] } {
  const P = (...b: number[]): Alts => b.map((n) => [padCap(n, st)]);
  const move = [combo('KeyW', 'KeyA', 'KeyS', 'KeyD'), [lit('↑←↓→')]];
  const look = [[lit('Mouse')], combo('KeyI', 'KeyJ', 'KeyK', 'KeyL')];
  return {
    foot: [
      { id: 'foot.exit', label: 'Get out of the kart', keys: keys('KeyV'), pad: P(10), padHold: 'Hold' },
      { id: 'foot.kartUse', label: 'Interact from the kart', keys: keys('KeyE', 'KeyN'), pad: P(10), padHold: 'Tap' },
      { id: 'foot.move', label: 'Walk', keys: move, pad: [[stick('ls')]] },
      { id: 'foot.look', label: 'Look around', keys: look, pad: [[stick('rs')]], note: 'Click to capture the mouse, or drag.' },
      { id: 'foot.run', label: 'Run', keys: keys('ShiftLeft'), pad: P(7, 5), hold: 'Hold', note: 'Keep running outdoors to pick up speed. On a gamepad, the right face button toggles running.' },
      { id: 'foot.jump', label: 'Jump', keys: keys('Space'), pad: P(2) },
      { id: 'foot.use', label: 'Interact', keys: keys('KeyE', 'Enter'), pad: P(0) },
      { id: 'foot.back', label: 'Return to the kart or leave a ride', keys: keys('KeyV'), pad: P(10) },
      { id: 'foot.center', label: 'Recentre view', keys: keys('KeyC'), pad: P(11) },
      { id: 'foot.recover', label: 'Get unstuck', keys: keys('KeyR'), pad: P(3), hold: 'Hold' },
      { id: 'foot.zoom', label: 'Zoom', keys: [[lit('Wheel')]], pad: P(12), padHold: 'Hold' },
    ],
    air: [
      { id: 'air.on', label: 'Switch aerial camera', keys: keys('KeyO'), pad: P(13) },
      { id: 'air.move', label: 'Fly', keys: move, pad: [[stick('ls')]] },
      { id: 'air.up', label: 'Rise', keys: keys('Space', 'KeyE'), pad: P(7) },
      { id: 'air.down', label: 'Descend', keys: keys('KeyQ', 'KeyC'), pad: P(6) },
      { id: 'air.fast', label: 'Fly faster', keys: keys('ShiftLeft'), pad: P(5), hold: 'Hold' },
      { id: 'air.land', label: 'Land on foot', keys: keys('Enter'), pad: P(0) },
    ],
  };
}

const named = (s: string, st: PadStyle): Cap => {
  const t = s.trim(), i = PADS.xbox.findIndex((x) => x.toLowerCase() === t.toLowerCase());
  if (i >= 0) return padCap(i, st);
  if (/^(start|options)$/i.test(t)) return padCap(9, st);
  if (/^(select|back|share)$/i.test(t)) return padCap(8, st);
  if (/^left stick|^ls$/i.test(t)) return { label: t, pad: 'ls' };
  if (/^right stick|^rs$/i.test(t)) return { label: t, pad: 'rs' };
  return lit(t);
};
export function extraRow(c: SettingControl, st: PadStyle = 'xbox'): ControlRow {
  let pad = String(c.pad ?? '').trim(), hold: string | undefined;
  const m = /^(hold|tap)\s+/i.exec(pad);
  if (m) { hold = words(m[1]); pad = pad.slice(m[0].length); }
  const alts = pad && pad !== '—' && pad !== '-' ? pad.split(/\s+\/\s+|\s+or\s+/).map((a) => a.split(/\s*\+\s*(?=.)/).filter(Boolean).map((x) => named(x, st))) : [];
  return { id: String(c.action ?? c.label), label: String(c.label || words(String(c.action ?? ''))), keys: keys(...(Array.isArray(c.keys) ? c.keys.map(String) : [])), pad: alts, padHold: hold };
}

export interface ControlSources { bindings?: RawBindings | null; style?: PadStyle; explore?: boolean; map?: boolean; mapPad?: number; extra?: readonly SettingControl[] }

export function controlGroups(o: ControlSources): ControlGroup[] {
  const st = o.style ?? 'xbox', has = Array.isArray(o.bindings?.actions);
  const groups: ControlGroup[] = [{ name: 'Driving', rows: driveRows(has ? o.bindings! : FALLBACK_BINDINGS, st, has) }];
  const roam: ControlRow[] = o.map ? [{ id: 'map', label: 'City map', keys: keys('KeyM'), pad: [[padCap(o.mapPad ?? 8, st)]] }] : [];
  const g = footRows(st);
  if (o.explore) groups.push({ name: 'Free roam', rows: [...roam, ...g.foot.slice(0, 2)] }, { name: 'On foot', rows: g.foot.slice(2) }, { name: 'Aerial camera', rows: g.air });
  else if (roam.length) groups.push({ name: 'Free roam', rows: roam });
  const find = (n: string) => groups.find((x) => x.name.toLowerCase() === n.toLowerCase());
  for (const c of o.extra ?? []) {
    if (!c || (!c.action && !c.label)) continue;
    const row = extraRow(c, st);
    if (!row.keys.length && !row.pad.length) continue;
    const home = c.group ? find(c.group) : groups.find((x) => x.rows.some((r) => r.id === row.id));
    const at = home?.rows.findIndex((r) => r.id === row.id) ?? -1;
    if (home && at >= 0) { home.rows[at] = row; continue; }
    let target = home;
    if (!target) groups.push((target = { name: c.group || 'More', rows: [] }));
    target.rows.push(row);
  }
  return groups;
}
