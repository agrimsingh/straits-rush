/** Artwork carried inside the cars: route displays, courtesy placards and a schematic system map. */
import { CODE_COL, NAVY, arrow, fill, pills, rrect, text, wheel, type Atlas, type G } from './atlas';
import { carStickers } from './train-stickers';
import type { RouteStop } from './signs';
import type { TrainSigns } from './train';
import type { Network } from '../network';
import { windowStart, type DisplayState } from '../runtime/ride';

type Slot = ReturnType<Atlas['slot']>;
export type CarSigns = TrainSigns & { slots: Slot[]; destSlot: Slot };

const dot = (g: G, x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const line = (g: G, c: string, w: number, ...p: number[]) => {
  g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke();
};
const col = (code: string) => CODE_COL[code.slice(0, 2)] ?? '#666';

/** Pictograms in a unit box of size s centred on (x, y). */
function figure(g: G, kind: number, x: number, y: number, s: number, c: string) {
  const X = (v: number) => x + v * s, Y = (v: number) => y + v * s, w = s * 0.11;
  const L = (...p: number[]) => line(g, c, w, ...p.map((v, i) => (i % 2 ? Y(v) : X(v))));
  if (kind === 0) { // elderly with cane
    dot(g, X(0.08), Y(-0.34), s * 0.1, c); L(0.02, -0.18, -0.1, 0.08, -0.04, 0.42); L(-0.1, 0.08, -0.2, 0.42); L(0.02, -0.16, 0.16, 0.02); line(g, c, w * 0.6, X(0.2), Y(0.02), X(0.24), Y(0.44));
  } else if (kind === 1) { // expectant mother
    dot(g, X(-0.04), Y(-0.36), s * 0.1, c); L(-0.05, -0.2, -0.05, 0.12); dot(g, X(0.06), Y(0.0), s * 0.13, c); L(-0.08, 0.12, -0.1, 0.42); L(0.02, 0.12, 0.04, 0.42);
  } else if (kind === 2) { // adult with child
    dot(g, X(-0.14), Y(-0.36), s * 0.1, c); L(-0.14, -0.2, -0.14, 0.1, -0.22, 0.42); L(-0.14, 0.1, -0.06, 0.42); L(-0.14, -0.16, 0.1, 0.08);
    dot(g, X(0.22), Y(-0.04), s * 0.075, c); L(0.22, 0.08, 0.22, 0.26, 0.16, 0.42); L(0.22, 0.26, 0.28, 0.42);
  } else { // injured on crutches
    dot(g, X(0), Y(-0.36), s * 0.1, c); L(0, -0.2, 0, 0.1, -0.06, 0.42); L(0, 0.1, 0.1, 0.28); line(g, c, w * 0.55, X(-0.2), Y(-0.16), X(-0.24), Y(0.44)); line(g, c, w * 0.55, X(0.2), Y(-0.16), X(0.24), Y(0.44)); L(-0.2, -0.12, 0, -0.2, 0.2, -0.12);
  }
}
function banned(g: G, kind: number, x: number, y: number, r: number) {
  const k = '#222';
  if (kind === 0) { fill(g, k, x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.7); line(g, k, r * 0.1, x + r * 0.05, y - r * 0.25, x + r * 0.2, y - r * 0.6); }
  else if (kind === 1) { fill(g, k, x - r * 0.55, y - r * 0.05, r * 0.9, r * 0.2); fill(g, k, x + r * 0.45, y - r * 0.05, r * 0.12, r * 0.2); line(g, k, r * 0.08, x + r * 0.4, y - r * 0.2, x + r * 0.3, y - r * 0.5); }
  else if (kind === 2) { g.fillStyle = k; g.beginPath(); g.ellipse(x, y + r * 0.05, r * 0.45, r * 0.38, 0, 0, 7); g.fill(); fill(g, k, x - r * 0.06, y - r * 0.55, r * 0.12, r * 0.3); }
  else { g.fillStyle = k; g.beginPath(); g.moveTo(x, y - r * 0.55); g.quadraticCurveTo(x + r * 0.6, y + r * 0.2, x, y + r * 0.5); g.quadraticCurveTo(x - r * 0.6, y + r * 0.2, x, y - r * 0.55); g.fill(); }
  g.strokeStyle = '#d0202a'; g.lineWidth = r * 0.16; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
  line(g, '#d0202a', r * 0.16, x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7);
}

/** Anchor positions (0..1) for a schematic of the network; other stations are spaced evenly between them. */
const ANCHOR: Record<string, [number, number]> = {
  'jurong-east': [0.24, 0.56], 'tuas-link': [0.05, 0.86], 'choa-chu-kang': [0.24, 0.3], woodlands: [0.4, 0.14], 'woodlands-north': [0.37, 0.08],
  yishun: [0.55, 0.14], bishan: [0.55, 0.36], caldecott: [0.47, 0.38], newton: [0.55, 0.56], stevens: [0.47, 0.52], 'botanic-gardens': [0.41, 0.47],
  'bukit-panjang': [0.31, 0.27], 'buona-vista': [0.38, 0.66], harbourfront: [0.5, 0.86], 'outram-park': [0.5, 0.72], chinatown: [0.55, 0.7],
  'raffles-place': [0.6, 0.74], 'city-hall': [0.64, 0.68], 'dhoby-ghaut': [0.59, 0.63], 'little-india': [0.6, 0.56], bugis: [0.66, 0.6],
  promenade: [0.71, 0.66], bayfront: [0.68, 0.76], 'marina-bay': [0.62, 0.83], 'marina-south-pier': [0.62, 0.92], downtown: [0.62, 0.78],
  'paya-lebar': [0.78, 0.6], macpherson: [0.76, 0.52], serangoon: [0.68, 0.39], 'punggol-coast': [0.76, 0.16], tampines: [0.9, 0.48],
  'pasir-ris': [0.93, 0.4], expo: [0.92, 0.62], 'changi-airport': [0.96, 0.55], 'tanah-merah': [0.86, 0.62], 'sungei-bedok': [0.9, 0.74], 'gardens-by-the-bay': [0.7, 0.83],
  orchard: [0.52, 0.6], 'one-north': [0.39, 0.74], 'fort-canning': [0.56, 0.65], bencoolen: [0.62, 0.61], 'jalan-besar': [0.65, 0.55],
};

function layout(ids: string[]): [number, number][] {
  const out: [number, number][] = [], known = ids.map((id, i) => (ANCHOR[id] ? i : -1)).filter((i) => i >= 0);
  for (let k = 0; k + 1 < known.length; k++) {
    const a = known[k], b = known[k + 1], A = ANCHOR[ids[a]], B = ANCHOR[ids[b]];
    for (let i = a; i <= b; i++) { const t = (i - a) / (b - a); out[i] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  }
  return out;
}

export function systemMap(g: G, w: number, h: number, net: Network) {
  fill(g, '#f7f7f4', 0, 0, w, h); fill(g, '#dfeaf0', 0, 30, w, h - 78); fill(g, NAVY, 0, 0, w, 30);
  text(g, 'System Map', 12, 16, 18); text(g, '地铁路线图', w - 12, 16, 14, '#c8d2e4', { a: 'right', w: 500 });
  const X = (v: number) => 6 + v * (w - 12), Y = (v: number) => 34 + v * (h - 90);
  const shore = [0.0, 0.9, 0.12, 0.6, 0.2, 0.3, 0.36, 0.03, 0.58, 0.08, 0.78, 0.1, 0.99, 0.4, 1.0, 0.62, 0.9, 0.82, 0.62, 0.98, 0.4, 0.9, 0.3, 0.76, 0.08, 0.94];
  g.fillStyle = '#fbfaf6'; g.beginPath();
  for (let i = 0; i < shore.length; i += 2) g.lineTo(X(shore[i]), Y(shore[i + 1]));
  g.closePath(); g.fill();
  const nodes = new Map<string, [number, number]>();
  for (const l of net.lines) {
    const ids = l.stations.filter(([, c]) => !c.startsWith('CG')).map(([id]) => id);
    const runs: string[][] = [l.loop ? [...ids, 'promenade'] : ids];
    const cg = l.stations.filter(([, c]) => c.startsWith('CG')).map(([id]) => id);
    if (cg.length) runs.push(['tanah-merah', ...cg]);
    for (const run of runs) {
      const P = layout(run), pts: number[] = [];
      P.forEach((p, i) => { pts.push(X(p[0]), Y(p[1])); if ((net.stations.get(run[i])?.codes.length ?? 0) > 1) nodes.set(run[i], [X(p[0]), Y(p[1])]); });
      line(g, col(l.stations[0][1]), 3.2, ...pts);
      for (let i = 0; i < pts.length; i += 2) dot(g, pts[i], pts[i + 1], 1.3, '#fff');
    }
  }
  for (const [id, [x, y]] of nodes) {
    dot(g, x, y, 3.6, '#222'); dot(g, x, y, 2.2, '#fff');
    if (['jurong-east', 'bishan', 'serangoon', 'harbourfront', 'tampines', 'buona-vista', 'woodlands'].includes(id)) { const l = id === 'tampines' || id === 'jurong-east' || id === 'buona-vista'; text(g, net.stations.get(id)!.name, x + (l ? -5 : 5), y + (id === 'harbourfront' ? 8 : -7), 8, '#333', { w: 600, a: l ? 'right' : 'left' }); }
  }
  net.lines.forEach((l, i) => { const x = 12 + (i % 2) * (w / 2), y = h - 38 + Math.floor(i / 2) * 13; fill(g, col(l.stations[0][1]), x, y - 3, 22, 6); text(g, l.name, x + 28, y, 10, '#333', { w: 500, max: w / 2 - 44 }); });
}

/** Pixel size of each route display, in the proportions of the real screens. */
const DISPLAY_SIZE: Record<string, [number, number]> = { DTL: [1000, 128], CCL: [1000, 128], NSL: [960, 160], EWL: [800, 160], NEL: [880, 160] };

export function carSigns(A: Atlas, net: Network, lineId: string): CarSigns {
  const [dw, dh] = DISPLAY_SIZE[lineId] ?? [1000, 104];
  const s0 = A.slot(dw, dh), s1 = A.slot(dw, dh), d = A.slot(256, 36);
  const accent = ({ NSL: '#9a4464', EWL: '#8e4468', NEL: '#74447c', CCL: '#84406c' } as Record<string, string>)[lineId] ?? '#a04e64';
  const stickers = carStickers(A, lineId);
  const system = A.add('sys', 320, 240, (g) => { g.scale(320 / 384, 320 / 384); systemMap(g, 384, 288, net); });
  const seat = A.add('seat', 160, 208, (g, w, h) => {
    fill(g, accent, 0, 0, w, h); fill(g, 'rgba(255,255,255,.12)', 0, 0, w, 70);
    text(g, 'Please give', 12, 24, 22); text(g, 'up this seat', 12, 50, 22);
    rrect(g, '#fff', 12, 78, w - 24, 92, 10);
    for (let i = 0; i < 4; i++) figure(g, i, 31 + i * 33, 124, 50, accent);
    text(g, 'to those who need it more', w / 2, 188, 11, '#fff', { a: 'center', w: 600, max: w - 16 });
  });
  const rules = A.add('rules', 96, 224, (g, w, h) => {
    fill(g, '#fafafa', 0, 0, w, h); fill(g, NAVY, 0, 0, w, 24); text(g, 'On this train', w / 2, 13, 11, '#fff', { a: 'center' });
    ['No food or drink', 'No smoking', 'No durians', 'No flammables'].forEach((t, i) => { banned(g, i, w / 2, 48 + i * 49, 15); text(g, t, w / 2, 72 + i * 49, 8, '#333', { a: 'center', w: 600 }); });
  });
  const help = A.add('help', 96, 160, (g, w, h) => {
    fill(g, '#1d7a45', 0, 0, w, h); text(g, 'EMERGENCY', w / 2, 16, 12, '#fff', { a: 'center' });
    for (let i = 0; i < 3; i++) { const y = 46 + i * 42; dot(g, 16, y, 9, '#fff'); text(g, String(i + 1), 16, y + 1, 12, '#1d7a45', { a: 'center' }); text(g, ['Lift cover', 'Press button', 'Speak clearly'][i], 30, y - 4, 10, '#fff', { max: 62 }); fill(g, 'rgba(255,255,255,.6)', 30, y + 6, 50, 3); }
  });
  const pcp = A.add('pcp', 96, 128, (g, w, h) => {
    fill(g, '#e9eaeb', 0, 0, w, h); fill(g, '#f2c014', 0, 0, w, 34);
    text(g, 'EMERGENCY', w / 2, 11, 12, '#111', { a: 'center' }); text(g, 'COMMUNICATION', w / 2, 25, 9, '#111', { a: 'center' });
    for (let i = 0; i < 5; i++) rrect(g, '#555', 24, 42 + i * 6, 48, 3, 1.5);
    dot(g, w / 2, 98, 20, '#333'); dot(g, w / 2, 98, 15, '#d0242a'); dot(g, w / 2 - 4, 94, 5, 'rgba(255,255,255,.25)');
  });
  const wheelS = A.add('tw', 96, 96, (g, w, h) => { fill(g, '#fff', 0, 0, w, h); rrect(g, '#1f5fb5', 4, 4, w - 8, h - 8, 8); wheel(g, 48, 48, 70); });
  const info = A.add('info', 128, 192, (g, w, h) => {
    fill(g, '#f6f6f2', 0, 0, w, h); fill(g, NAVY, 0, 0, w, 28); text(g, 'Passenger notice', 10, 15, 13);
    for (let i = 0; i < 4; i++) {
      const y = 48 + i * 38; rrect(g, ['#2a6fc0', '#1d7a45', '#d98a1c', '#c23b3b'][i], 10, y - 10, 20, 20, 4);
      text(g, ['Fares', 'Safety', 'Lost items', 'Penalties'][i], 38, y - 5, 11, '#222');
      for (let j = 0; j < 3; j++) fill(g, '#a8adb3', 38, y + 4 + j * 6, 78 - ((i + j) % 3) * 14, 3);
    }
  });
  const ad = (LINE_DISPLAYS[lineId] ? [] : [0, 1, 2]).map((i) => A.add('ad' + i, 384, 48, (g) => {
    const w = 512, h = 64; g.scale(0.75, 0.75);
    const [bg, fg, ac, t1, t2] = [['#ece8df', '#6e2a40', '#a84a62', 'Offer your seat', 'Small kindness, better journeys'], ['#26406a', '#f2f2ee', '#d9a845', 'Move in, make space', 'Stand clear of the doors'], ['#2c5a54', '#f2f2ee', '#a6c8bc', 'Keep it down', 'Use earphones for music and videos']][i];
    fill(g, bg, 0, 0, w, h); fill(g, ac, 0, 0, 10, h);
    text(g, t1, 28, 24, 24, fg); text(g, t2, 28, 48, 14, fg, { w: 500 });
    if (i === 0) for (let k = 0; k < 4; k++) figure(g, k, 340 + k * 44, 32, 48, ac);
    else if (i === 1) for (let k = 0; k < 5; k++) line(g, ac, 6, 330 + k * 34, 16, 346 + k * 34, 32, 330 + k * 34, 48);
    else for (let k = 0; k < 14; k++) { const v = 6 + 34 * Math.abs(Math.sin(k * 1.7)) * (1 - k / 16); rrect(g, ac, 330 + k * 12, 32 - v / 2, 7, v, 3); }
  }));
  return { map: [s0.uv, s1.uv], ad, pcp, info, dest: d.uv, seat, wheel: wheelS, system, rules, help, stickers, slots: [s0, s1], destSlot: d };
}

const others = (s: RouteStop) => s.codes.filter((c) => c !== s.code && CODE_COL[c.slice(0, 2)]);

interface LineDisplay {
  layout: 'r151' | 'staris' | 'drmd';
  bg: string; panel: string; ink: string; dim: string; line: string; passed: string; now: string;
  /** Stops shown at once. */
  n: number;
}
/** Route display styling of the six-car lines. */
export const LINE_DISPLAYS: Record<string, LineDisplay> = {
  NSL: { layout: 'r151', bg: '#14181e', panel: '#1f252d', ink: '#f2f4f6', dim: '#7d858f', line: '#e8382a', passed: '#4a5058', now: '#3ddc6a', n: 5 },
  EWL: { layout: 'staris', bg: '#050607', panel: '#e9eef2', ink: '#ffffff', dim: '#6c7076', line: '#18b85a', passed: '#3c4044', now: '#ffd23a', n: 10 },
  NEL: { layout: 'drmd', bg: '#0c0a14', panel: '#2a1640', ink: '#f4f0fa', dim: '#7a7290', line: '#b44ae0', passed: '#403a50', now: '#ff8a3a', n: 7 },
};

/** Media panel beside the route map: a soft abstract backdrop with a courtesy message. */
function mediaPanel(g: G, x: number, w: number, h: number, k: number) {
  const [bg, a, b, t1, t2] = [['#3d5a78', '#6f93ad', '#c9a36a', 'Move in', 'Make room for others'], ['#5a4a6e', '#8c78a0', '#d0a07a', 'Offer your seat', 'to those who need it'], ['#3f6658', '#7aa088', '#d8c890', 'Keep it down', 'Use your earphones']][k % 3];
  g.save(); g.beginPath(); g.rect(x, 0, w, h); g.clip();
  fill(g, bg, x, 0, w, h);
  dot(g, x + w * 0.85, h * 0.2, h * 0.7, a); dot(g, x + w * 0.7, h * 1.05, h * 0.5, b); dot(g, x + w * 1.0, h * 0.75, h * 0.35, bg);
  fill(g, 'rgba(10,12,18,.45)', x, 0, w * 0.68, h);
  text(g, t1, x + 12, h * 0.4, 20, '#fff', { max: w * 0.62 }); text(g, t2, x + 12, h * 0.66, 12, '#e8e8e8', { w: 500, max: w * 0.62 });
  g.restore();
}

/** STARIS: the whole line folded into two rows, with the destination in the middle. */
function drawStaris(g: G, w: number, h: number, d: DisplayState, S: LineDisplay, note: boolean, doorText: string, flip: boolean) {
  const F = d.stops[d.focus], pw = 210, N = d.stops.length;
  fill(g, S.bg, 0, 0, w, h); fill(g, S.panel, 0, 0, pw, h);
  const codes = F.codes.filter((q) => CODE_COL[q.slice(0, 2)]).slice(0, 3);
  pills(g, codes, (pw - codes.length * 22 * 1.9) / 2, 24, 22, false);
  text(g, F.name.toUpperCase(), pw / 2, 56, 24, '#333', { a: 'center', w: 600, max: pw - 24 });
  text(g, note ? `▼ ${doorText}` : d.dwelling ? 'Now at this station' : 'Next station', pw / 2, 88, 13, note ? '#0f7a40' : '#667', { a: 'center', w: 600, max: pw - 20 });
  const half = Math.ceil(N / 2), x0 = pw + 34, x1 = w - 44, span = (x1 - x0) / Math.max(1, half - 1), Y = [34, 72];
  const P2 = (i: number): [number, number] => {
    const row = i < half ? 0 : 1, j = row ? half - 1 - (i - half) : i, x = x0 + j * span;
    return [flip ? x0 + x1 - x : x, Y[row]];
  };
  const fold = flip ? x0 - 22 : x1 + 22;
  const run = (a: number, b: number, c: string) => {
    if (b <= a) return;
    const pts: number[] = [];
    for (let i = a; i <= b; i++) { if (i === half && i > a) pts.push(fold, Y[0], fold, Y[1]); pts.push(...P2(i)); }
    line(g, c, 5, ...pts);
  };
  run(0, d.focus, S.passed); run(d.focus, N - 1, S.line);
  for (let i = 0; i < N; i++) {
    const s = d.stops[i], [x, y] = P2(i), on = i === d.focus, past = i < d.focus, up = i < half;
    rrect(g, on ? S.now : past ? S.dim : '#fff', x - (on ? 5 : 3.5), y - (on ? 6 : 4.5), on ? 10 : 7, on ? 12 : 9, 2);
    const o = others(s)[0];
    if (o && !on) fill(g, col(o), x - 3.5, up ? y + 6 : y - 9, 7, 3);
    g.save(); g.translate(x + 1, up ? y - 8 : y + 9); g.rotate(up ? -0.5 : 0.5);
    text(g, s.name, 0, 0, on ? 9 : 7.5, past ? S.dim : on ? S.now : S.ink, { w: on ? 800 : 600, max: 44 });
    g.restore();
  }
  text(g, `Train ends at ${d.dest}`, (x0 + x1) / 2, 53.5, 13, S.ink, { a: 'center', w: 600, max: x1 - x0 - 80 });
}

function drawLineDisplay(g: G, w: number, h: number, d: DisplayState, S: LineDisplay, thisSide: boolean, flip: boolean) {
  const F = d.stops[d.focus], n = S.n, from = windowStart(d, n), lastI = Math.min(d.stops.length, from + n) - 1;
  const ends = d.terminus && lastI === d.stops.length - 1, note = d.doors && thisSide, dir = flip ? -1 : 1;
  const status = d.dwelling ? 'Now at' : 'Next station', doorText = d.dwelling ? 'Doors open on this side' : 'Doors will open on this side';
  const codes = F.codes.filter((q) => CODE_COL[q.slice(0, 2)]).slice(0, 3);
  if (S.layout === 'staris') return drawStaris(g, w, h, d, S, note, doorText, flip);
  fill(g, S.bg, 0, 0, w, h);
  const drmd = S.layout === 'drmd', pw = drmd ? 0 : 165, mw = drmd ? 190 : 200;
  // side panel
  if (S.layout === 'r151') {
    fill(g, S.panel, 0, 0, pw, h); fill(g, S.line, 0, 0, pw, 4);
    text(g, note ? `▼ ${doorText}` : status, 12, 20, 12, note ? S.now : '#aab2bc', { w: note ? 700 : 500, max: pw - 28 });
    text(g, F.name, 12, 46, 22, S.ink, { w: 600, max: pw - 24 });
    const tw = pills(g, codes.slice(0, 2), 12, 72, 16);
    text(g, F.zh ?? '', 20 + tw, 73, 14, '#c8ced6', { w: 500, max: pw - tw - 60 });
    text(g, `to ${d.dest}`, 12, 94, 11, '#aab2bc', { w: 500, max: pw - 24 });
    if (note) { dot(g, pw - 20, 72, 11, '#e8ecef'); arrow(g, pw - 20, 72, 14, flip ? 'l' : 'r', '#222'); }
  } else {
    // the refurbished C751A gives the whole left side to the map
    const sx = 10, sy = 11;
    text(g, `${status} ${F.name}  ·  to ${d.dest}`, sx, sy, 12, S.ink, { w: 600, max: 190 });
    if (note) text(g, `▼ ${doorText}`, w - mw - 10, sy, 12, S.now, { a: 'right', max: 170 });
  }
  mediaPanel(g, w - mw, mw, h, d.focus);
  // line map with slanted names
  const x0 = (S.layout === 'drmd' ? 0 : pw) + 36, x1 = w - mw - (S.layout === 'drmd' ? pw : 0) - 56;
  const span = (x1 - x0) / (n - 1), y = drmd ? 74 : 72;
  const X = (i: number) => { const v = x0 + (i - from) * span; return flip ? x0 + x1 - v : v; };
  const tail = X(lastI) + (ends ? 0 : dir * 36);
  line(g, S.passed, 7, X(from) - (from > 0 ? dir * 36 : 0), y, tail, y);
  const lit = d.dwelling ? d.focus : Math.max(from, d.focus - 0.5);
  if (lit < lastI || !ends) line(g, S.line, 7, X(lit), y, tail, y);
  for (let i = from; i <= lastI; i++) {
    const s = d.stops[i], x = X(i), on = i === d.focus, past = i < d.focus, end = ends && i === lastI;
    dot(g, x, y, on ? 9 : 6.5, on ? S.now : past ? S.dim : '#fff'); if (!on) dot(g, x, y, 3.5, end ? '#e33' : S.bg);
    g.save(); g.translate(x + 2, y - 12); g.rotate(drmd ? -0.5 : -0.62);
    text(g, s.name, 0, 0, 13, past ? S.dim : on ? S.now : S.ink, { w: on ? 800 : 600, max: drmd ? 76 : 84 });
    g.restore();
    const o = others(s);
    rrect(g, past ? S.passed : col(s.code), x - 15, y + 12, 30, 13, 6);
    text(g, s.code, x, y + 19, 9.5, '#fff', { a: 'center' });
    o.forEach((q, j) => fill(g, col(q), x + 17, y + 12 + j * 5, 8, 4));
  }
}

/** Route display above a door. `flip` runs the line right to left. `style` is a line id, or true for the DTL screen. */
export function drawDisplay(g: G, w: number, h: number, d: DisplayState, thisSide: boolean, style: boolean | string, flip: boolean) {
  // layouts are drawn 104 units tall
  const k = h / 104;
  g.save(); g.scale(k, k);
  if (typeof style === 'string' && LINE_DISPLAYS[style]) drawLineDisplay(g, w / k, 104, d, LINE_DISPLAYS[style], thisSide, flip);
  else drawBaseDisplay(g, w / k, 104, d, thisSide, style === true || style === 'DTL', flip);
  g.restore();
}

function drawBaseDisplay(g: G, w: number, h: number, d: DisplayState, thisSide: boolean, lcd: boolean, flip: boolean) {
  const F = d.stops[d.focus], c = col(F.code), n = 8, from = windowStart(d, n), count = Math.min(n, d.stops.length - from);
  const x0 = lcd ? 290 : 60, x1 = w - 60, span = (x1 - x0) / Math.max(1, n - 1);
  const X = (i: number) => { const v = x0 + (i - from) * span; return flip ? x0 + x1 - v : v; };
  const lastI = from + count - 1, ends = d.terminus && lastI === d.stops.length - 1;
  const note = d.doors && thisSide;
  const status = d.dwelling ? 'Now at' : 'Next station';

  if (!lcd) {
    fill(g, '#f1efe6', 0, 0, w, h); fill(g, c, 0, 0, w, 24);
    text(g, `Circle Line   ${d.terminus ? 'to ' : ''}${d.dest}`, 12, 13, 16, '#111');
    if (note) text(g, d.dwelling ? 'Doors open on this side' : 'Doors will open on this side', w - 12, 13, 14, '#063', { a: 'right' });
    else text(g, `${status}: ${F.name}`, w - 12, 13, 14, '#111', { a: 'right', w: 600 });
    const y = 50, tail = ends ? X(lastI) : X(lastI) + (flip ? -40 : 40);
    line(g, '#b9b7ae', 6, X(from), y, tail, y);
    if (d.focus < lastI || !ends) line(g, c, 6, X(Math.max(from, d.focus)), y, tail, y);
    for (let i = from; i <= lastI; i++) {
      const s = d.stops[i], x = X(i), on = i === d.focus;
      dot(g, x, y, on ? 10 : 7, '#333'); dot(g, x, y, on ? 7.5 : 5, i < d.focus ? '#8a8a8a' : on ? '#20e070' : '#f33');
      text(g, s.code, x, 34, 11, '#333', { a: 'center' });
      text(g, s.name, x, 72, 13, i < d.focus ? '#888' : '#222', { a: 'center', w: on ? 800 : 600, max: span - 8 });
      others(s).forEach((o, j, a) => rrect(g, col(o), x - a.length * 15 + j * 30 + 1, 84, 28, 12, 6));
      others(s).forEach((o, j, a) => text(g, o, x - a.length * 15 + j * 30 + 15, 90.5, 9, '#fff', { a: 'center' }));
    }
    return;
  }
  fill(g, '#0a1630', 0, 0, w, h); fill(g, '#132c5c', 0, 0, 240, h); fill(g, c, 0, 0, 6, h);
  text(g, status, 18, 16, 13, '#9fb4dc', { w: 500 });
  text(g, F.name, 18, 42, 26, '#fff', { max: 212 });
  const pw = pills(g, F.codes.filter((q) => CODE_COL[q.slice(0, 2)]).slice(0, 3), 18, 70, 17);
  text(g, `${F.zh ?? ''}`, 28 + pw, 71, 15, '#d8e2f5', { w: 500, max: 200 - pw });
  text(g, `to ${d.dest}`, 18, 93, 12, '#9fb4dc', { w: 500, max: 212 });
  if (note) { rrect(g, '#0f6b3c', w - 214, 4, 206, 20, 10); text(g, d.dwelling ? 'Doors open on this side' : 'Doors will open on this side', w - 111, 14.5, 12, '#eafff2', { a: 'center' }); }
  const y = 62, dir = flip ? -1 : 1, tail = ends ? X(lastI) : X(lastI) + dir * 44;
  line(g, '#46506a', 6, X(from) - (from > 0 ? dir * 40 : 0), y, tail, y);
  const lit = d.dwelling ? d.focus : Math.max(from, d.focus - 0.5);
  if (lit < lastI || !ends) line(g, '#3d8bff', 6, X(lit), y, tail, y);
  for (let i = from; i <= lastI; i++) {
    const s = d.stops[i], x = X(i), on = i === d.focus, up = (i - from) % 2 === 1;
    if (on) dot(g, x, y, 12, 'rgba(60,255,140,.3)');
    dot(g, x, y, on ? 8 : 6, i < d.focus ? '#6a748c' : on ? '#3f8' : '#fff');
    if (!on && i > d.focus) dot(g, x, y, 3, '#0a1630');
    const ty = up ? 40 : 84;
    text(g, s.name, x, ty, 14, i < d.focus ? '#7a849c' : '#fff', { a: 'center', w: on ? 800 : 600, max: span * 1.9 });
    const o = others(s);
    o.forEach((q, j) => { const bx = x - o.length * 8 + j * 16; fill(g, col(q), bx + 1, up ? y - 17 : y + 9, 14, 5); });
  }
  if (ends) { const x = X(lastI); dot(g, x, y, 9, '#fff'); dot(g, x, y, 5, '#e33'); }
}
