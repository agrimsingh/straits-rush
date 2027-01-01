// Sign legends and LTA abbreviations. Pure.

export type Arrow = 'L' | 'R' | 'U' | 'UL' | 'UR' | '';
/** One movement on a directional sign. A row written `[ECP]` or `[KPE (TPE)]` is an expressway shield. */
export interface Leg {
  arrow: Arrow; names: string[]; exit?: string; tone?: 'brown' | 'blue';
  /** overhead only: width of this section in metres and arrow positions as fractions across it */
  span?: number; marks?: number[];
}

/** Rows for a leg: names first, then the shield of the expressway they lead to. */
export function rows(names: string[], ref: string | undefined, max = 2): string[] {
  const r = names.slice(0, max);
  if (ref) r.push(`[${ref}]`);
  return r;
}
export const shieldOf = (row: string) => (row.startsWith('[') ? row.slice(1, -1) : null);
export const plain = (row: string) => shieldOf(row) ?? row;

const ABBR: [RegExp, string][] = [
  [/\bRoad\b/g, 'Rd'], [/\bAvenue\b/g, 'Ave'], [/\bDrive\b/g, 'Dr'], [/\bStreet\b/g, 'St'], [/\bBoulevard\b/g, 'Blvd'],
  [/\bCrescent\b/g, 'Cres'], [/\bClose\b/g, 'Cl'], [/\bLane\b/g, 'Ln'], [/\bPlace\b/g, 'Pl'], [/\bTerrace\b/g, 'Ter'],
 [/\bLorong\b/g, 'Lor'], [/\bJalan\b/g, 'Jln'], [/\bUpper\b/g, 'Upp'], [/\bBukit\b/g, 'Bt'],
  [/\bTanjong\b/g, 'Tg'], [/\bKampong\b/g, 'Kg'], [/\bCommonwealth\b/g, 'C\'wealth'], [/\bSaint\b/g, 'St'],
];
export const abbreviate = (s: string) => ABBR.reduce((t, [r, a]) => t.replace(r, a), s.trim());

export const EXPRESSWAYS: Record<string, string> = {
  'Ayer Rajah Expressway': 'AYE', 'Central Expressway': 'CTE', 'East Coast Parkway': 'ECP', 'Kallang-Paya Lebar Expressway': 'KPE',
  'Marina Coastal Expressway': 'MCE', 'Pan Island Expressway': 'PIE', 'Seletar Expressway': 'SLE', 'Bukit Timah Expressway': 'BKE',
  'Tampines Expressway': 'TPE', 'Kranji Expressway': 'KJE',
};
export const REFS = new Set(Object.values(EXPRESSWAYS));
export const refOf = (name: string | null | undefined) => (!name ? undefined : REFS.has(name.trim()) ? name.trim() : EXPRESSWAYS[name.trim()]);

/** Names that never appear on a directional sign. */
export const signable = (n: string | null): n is string => !!n && n.length < 34 && !/drop[ -]?off|car ?park|service road|loading|pick[ -]?up|entrance|exit|ramp|tunnel|underpass|taxi/i.test(n);

export const textWidth = (s: string, em: number) => {
  let w = 0;
  for (const ch of s) w += 'iljtI.,\' |!'.includes(ch) ? 0.3 : 'mwMW'.includes(ch) ? 0.85 : ch >= 'A' && ch <= 'Z' || /[0-9]/.test(ch) ? 0.64 : 0.52;
  return w * em;
};

/** Shape of the plate. */
export type Shape = 'rect' | 'disc' | 'tri' | 'itri' | 'oct';

/** Everything the painter needs. `key` identifies equal faces. */
export type Face =
  | { k: 'dir'; legs: Leg[]; over?: boolean; /** confirmatory sign: a chevron in place of the arrow */ chevron?: boolean; /** white title over a display section */ head?: string }
  | { k: 'name'; text: string; alt?: string }
  | { k: 'sym'; sym: string; v?: string }
  | { k: 'vms'; rows: string[] }
  | { k: 'erp' }
  | { k: 'erpLed'; top?: boolean };

export interface Plate { face: Face; w: number; h: number; shape: Shape }

/** Horizontal squeeze that turns a plain bold sans into condensed sign lettering. */
export const CONDENSE = 0.68;
export const legendWidth = (s: string, em: number) => textWidth(s, em) * CONDENSE;
export const rowWidth = (row: string, em: number) => { const s = shieldOf(row); return s ? legendWidth(s, em) + em * 2.3 : legendWidth(row, em); };
export const legWidth = (l: Leg, em: number) => Math.max(em * 3, ...l.names.map((n) => rowWidth(n, em))) + (l.arrow ? em * 1.7 : 0) + em * 1.1;
export const legRows = (l: Leg) => Math.max(1, l.names.length);
export const ROW = 1.25;
/** Padding above and below the rows of a roadside section, in em. */
export const LEG_PAD = 0.8;

/** Overhead panels: text above a shallow band of lane arrows. Sizes in em. */
export const BAND = 1.25;
export const overWidth = (l: Leg) => Math.max(4, ...l.names.map((n) => rowWidth(n, 1)), l.exit ? legendWidth('EXIT ' + l.exit, 1) : 0) + 1.0;
export const overBody = (legs: Leg[]) => Math.max(...legs.map((l) => legRows(l) + (l.exit ? 1 : 0))) * ROW + 0.6;
export const overHeight = (legs: Leg[]) => overBody(legs) + BAND;

/** Size a directional plate. Roadside plates stack legs; overhead plates put them side by side. */
export function dirPlate(legs: Leg[], em: number, over = false, minW = 0): Plate {
  if (over) {
    const w = Math.max(minW, legs.reduce((s, l) => s + overWidth(l), 0) * em);
    return { face: { k: 'dir', legs, over }, w, h: Math.max(overHeight(legs) * em, 2.2), shape: 'rect' };
  }
  return { face: { k: 'dir', legs }, w: Math.max(...legs.map((l) => legWidth(l, em))), h: legs.reduce((s, l) => s + (legRows(l) * ROW + LEG_PAD) * em, 0), shape: 'rect' };
}

/** Roadside advance sign: turns above the way ahead, as LTA stacks them. */
export function stackLegs(legs: Leg[]): Leg[] {
  const rank = (a: Arrow) => (a.endsWith('L') ? 0 : a.endsWith('R') ? 1 : 2);
  return [...legs].sort((p, q) => rank(p.arrow) - rank(q.arrow));
}

/** Confirmatory sign at the turn itself. */
export function confirmPlate(leg: Leg, em: number): Plate {
  const p = dirPlate([leg], em);
  return { ...p, face: { k: 'dir', legs: [leg], chevron: true } };
}

/** Scale a plate, keeping its layout. */
export const scaled = (p: Plate, k: number): Plate => ({ ...p, w: p.w * k, h: p.h * k });

export interface LaneSlot { /** offset to the driver's right of the road centre */ x: number; w: number; turns: string[]; bus: boolean }

const serves = (a: Arrow, t: string) => (a === 'U' ? t === 'through' || t.startsWith('merge') : a.endsWith('L') ? /left/i.test(t) && !t.startsWith('merge') : /right|uturn/i.test(t) && !t.startsWith('merge'));

/** Break a long name over two rows at the space nearest its middle. */
function wrap(name: string): string[] {
  if (shieldOf(name) !== null) return [name];
  let at = -1;
  for (let i = name.indexOf(' '); i > 0; i = name.indexOf(' ', i + 1)) if (at < 0 || Math.abs(i - name.length / 2) < Math.abs(at - name.length / 2)) at = i;
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/**
 * Fit an overhead panel to the lanes below it: bus lanes are left out and each section spans the
 * lanes serving its movement. Returns the plate and the offset of its centre to the driver's right.
 */
export function lanePlate(legs: Leg[], all: LaneSlot[], em: number, maxW: number, maxH = 3.6, fixed?: number[]): { plate: Plate; off: number } {
  if (fixed) {
    // A surveyed split: the panel covers the lanes and each section takes its share.
    const n = fixed.reduce((s, c) => s + c, 0), lw = all[0].w, x0 = all[0].x - lw / 2;
    all = Array.from({ length: n }, (_, i) => ({ x: x0 + (i + 0.5) * lw, w: lw, turns: [], bus: false }));
  }
  let lanes = all.filter((l) => !l.bus);
  if (lanes.length < legs.length) lanes = all;
  const n = lanes.length, k = legs.length;
  const count = fixed ? [...fixed] : legs.map((l) => lanes.filter((q) => q.turns.length && q.turns.every((t) => serves(l.arrow, t))).length);
  const thru = legs.findIndex((l) => l.arrow === 'U');
  if (!fixed) for (let i = 0; i < k; i++) if (i !== thru) count[i] = Math.max(1, Math.min(count[i] || (n - k >= 3 ? 2 : 1), Math.max(1, n - k)));
  if (!fixed && thru >= 0) count[thru] = Math.max(1, n - count.reduce((s, c, i) => s + (i === thru ? 0 : c), 0));
  else if (!fixed) { let extra = n - count.reduce((s, c) => s + c, 0); for (let i = 0; extra > 0; i = (i + 1) % k, extra--) count[i]++; }
  while (count.reduce((s, c) => s + c, 0) > n) { const i = count.indexOf(Math.max(...count)); if (count[i] <= 1) break; count[i]--; }

  const x0 = lanes[0].x - lanes[0].w / 2, x1 = lanes[n - 1].x + lanes[n - 1].w / 2;
  const total = Math.min(maxW, x1 - x0), mid = (x0 + x1) / 2, left = mid - total / 2;
  const lw = lanes[0].w;
  const w = count.map((c) => (c * lw * total) / (x1 - x0));
  // Each section stays over its own lanes. A cramped single name wraps onto two rows.
  legs = legs.map((l, i) => (l.names.length === 1 && !l.exit && (w[i] * 1.2) / overWidth(l) < 0.9 ? { ...l, names: wrap(l.names[0]) } : l));
  let e = Math.min(em, maxH / overHeight(legs));
  const tight = Math.min(...legs.map((l, i) => (w[i] * 1.2) / overWidth(l)));
  e = Math.min(e, Math.max(tight, 0.72), total / legs.reduce((s, l) => s + overWidth(l), 0));
  const r2 = (v: number) => Math.round(v * 100) / 100;
  let o = left, lane = 0;
  const out = legs.map((l, i) => {
    const a = o, mine = lanes.slice(lane, lane + count[i]); o += w[i]; lane += count[i];
    const edge = Math.min(0.5, 0.8 / w[i]);
    const marks = l.arrow === 'U' && mine.length ? mine.map((q) => r2(Math.min(1 - edge, Math.max(edge, (q.x - a) / w[i])))) : [0.5];
    return { ...l, span: r2(w[i]), marks };
  });
  return { plate: { face: { k: 'dir', legs: out, over: true }, w: total, h: Math.max(2.2, overHeight(legs) * e), shape: 'rect' }, off: mid };
}

export function namePlate(text: string, alt?: string): Plate {
  const h = alt ? 0.5 : 0.32;
  return { face: alt ? { k: 'name', text, alt } : { k: 'name', text }, w: Math.max(0.9, textWidth(text, 0.2) + 0.3), h, shape: 'rect' };
}

/** Rows of extra height taken by a titled display header, in em. */
export const HEAD = 4.2;
export function headedPlate(legs: Leg[], em: number, head: string): Plate {
  const p = dirPlate(legs, em);
  return { ...p, face: { k: 'dir', legs, head }, w: Math.max(p.w, legendWidth(head, em) + em), h: p.h + HEAD * em };
}
