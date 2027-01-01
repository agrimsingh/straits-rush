import { world } from '../../../world';
import { Canvas, hex } from '../../batch/canvas';
import type { ErrandKind, RoamContent, Spot } from '../roam/types';

export function plotModes(outline: [number, number][], trace: number[][], delta: number[][], c: RoamContent) {
  const fg = hex('#e6e9ee'), mu = hex('#8b95a3'), cv = new Canvas(1600, 900, hex('#12161c'));
  const col: Record<ErrandKind, ReturnType<typeof hex>> = { reach: hex('#59c36a'), gates: hex('#4c9be8'), collect: hex('#edc948'), chase: hex('#e15759'), stunts: hex('#b07aa1'), shadow: hex('#f28e2b'), claim: hex('#76c7c0') };
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = Math.min(680 / (x1 - x0), 720 / (z1 - z0));
  const P = (x: number, z: number): [number, number] => [70 + (x - x0) * k, 130 + (z - z0) * k];
  const S = (s: Spot) => P(s.x, s.z);
  cv.text('ECHO TRACE AND ERRANDS ON TEST LOOP', 60, 50, 24, fg);
  cv.path([...outline, outline[0]].map(([x, z]) => P(x, z)), hex('#2a313b'), 26);
  for (let i = 1; i < trace.length; i++) {
    const [a, b] = [trace[i - 1], trace[i]];
    cv.line(...P(a[0], a[1]), ...P(b[0], b[1]), b[2] === 1 ? hex('#ff9f40') : hex('#cfd6df'), 2.5);
  }
  for (const e of c.errands ?? []) {
    const o = e.objective, cc = col[o.type];
    const pts = o.type === 'reach' ? [o.goal] : o.type === 'gates' ? o.gates : o.type === 'collect' ? o.points : [];
    for (const p of pts) cv.dot(...S(p), 7, cc);
    if (o.type === 'chase') cv.path(o.path.map((p) => { const [x, y] = S(p); return [x + 9, y + 9] as [number, number]; }), cc, 3);
    const [x, y] = S(e.start);
    cv.dot(x, y, 14, fg); cv.dot(x, y, 10, cc);
  }
  (Object.keys(col) as ErrandKind[]).forEach((n, i) => { cv.dot(860 + (i % 3) * 230, 130 + Math.floor(i / 3) * 40, 10, col[n]); cv.text(n, 880 + (i % 3) * 230, 120 + Math.floor(i / 3) * 40, 18, fg); });
  cv.text('RINGED DOT: START   ORANGE: BOOST', 850, 215, 15, mu);
  cv.text('LIVE DELTA TO PACER (S)', 850, 300, 22, fg);
  cv.text('RESPAWN FORCED AT 20 S', 850, 340, 15, mu);
  const top = Math.max(1, Math.ceil(Math.max(...delta.map((d) => Math.abs(d[1])))));
  const T = delta[delta.length - 1][0];
  const X = (t: number) => 920 + (t / T) * 600, Y = (v: number) => 590 - (v / top) * 200;
  for (const v of [-top, 0, top]) { cv.line(920, Y(v), 1520, Y(v), hex('#39404b'), v ? 1 : 2); cv.text(`${v > 0 ? '+' : ''}${v}`, 905, Y(v) - 8, 16, mu, 'r'); }
  cv.path(delta.map(([t, v]) => [X(t), Y(v)]), hex('#6ec3f0'), 4);
  for (let t = 0; t <= T; t += 10) cv.text(`${t}`, X(t), 815, 16, mu, 'c');
  cv.text('ABOVE ZERO: BEHIND', 850, 850, 15, mu);
  return cv.jpeg();
}

const KIND_COL: Record<ErrandKind, ReturnType<typeof hex>> = { reach: hex('#59c36a'), gates: hex('#4c9be8'), collect: hex('#edc948'), chase: hex('#e15759'), stunts: hex('#b07aa1'), shadow: hex('#f28e2b'), claim: hex('#76c7c0') };
export interface CityRow { id: string; kind: ErrandKind; theme?: string; driven: number | null; grip?: number | null; at25?: number | null; gold: number | null; limit: number; target?: number }

function bars<T extends CityRow>(cv: Canvas, rows: T[], label: (r: T, i: number) => string, x0: number, x1: number, x2: number, y0: number, gap: number) {
  const fg = hex('#e6e9ee'), mu = hex('#8b95a3');
  const top = Math.ceil(Math.max(...rows.filter((r) => r.kind !== 'stunts').map((r) => r.limit)) / 10) * 10, X = (t: number) => x1 + (Math.min(t, top) / top) * (x2 - x1);
  rows.forEach((r, i) => {
    const y = y0 + i * gap;
    const fs = Math.min(14, gap * 0.7), bh = Math.min(16, gap * 0.7);
    cv.text(label(r, i), x0, y - fs / 2, fs, KIND_COL[r.kind]);
    if (r.kind === 'stunts') { cv.text(`${r.target} PTS  GOLD ${r.gold}`, x1, y - 7, 14, mu); return; }
    cv.rect(X(0), y - bh / 2, X(r.limit) - X(0), bh, hex('#2a313b'));
    if (r.grip != null) cv.rect(X(0), y - bh / 2, X(r.grip) - X(0), bh, hex('#6b7585'));
    if (r.driven !== null) cv.rect(X(0), y - bh / 2, X(r.driven) - X(0), bh, KIND_COL[r.kind]);
    if (r.gold !== null) cv.line(X(r.gold), y - bh * 0.7, X(r.gold), y + bh * 0.7, hex('#ffd86b'), 4);
    if (r.at25) { cv.dot(X(r.at25), y, 6, fg); cv.dot(X(r.at25), y, 3, hex('#2a313b')); }
  });
  const base = y0 + rows.length * gap;
  for (let t = 0; t <= top; t += 10) cv.text(`${t}`, X(t), base - 8, 14, mu, 'c');
  cv.rect(x0, base + 32, 18, 12, hex('#6b7585')); cv.text(x2 - x0 < 700 ? 'GRIP' : 'NO DRIFTS', x0 + 28, base + 31, 14, mu);
  cv.line(x0 + 180, base + 28, x0 + 180, base + 48, hex('#ffd86b'), 4); cv.text('GOLD', x0 + 192, base + 31, 14, mu);
  cv.dot(x0 + 290, base + 38, 6, fg); cv.dot(x0 + 290, base + 38, 3, hex('#2a313b')); cv.text(x2 - x0 < 700 ? '25 M/S' : 'CAPPED AT 25 M/S', x0 + 306, base + 31, 14, mu);
}

export function plotCity(net: [number, number][][], paths: { kind: ErrandKind; pts: { x: number; z: number }[] }[], c: RoamContent, rows: CityRow[]) {
  const fg = hex('#e6e9ee'), mu = hex('#8b95a3'), cv = new Canvas(1600, 1100, hex('#12161c')), B = world.bounds;
  const all = [...paths.flatMap((p) => p.pts), ...(c.collectibles ?? []), ...(c.entries ?? [])];
  const x0 = Math.min(...all.map((p) => p.x)) - 100, x1 = Math.max(...all.map((p) => p.x)) + 100, z0 = Math.min(...all.map((p) => p.z)) - 100, z1 = Math.max(...all.map((p) => p.z)) + 100;
  const k = Math.min(960 / (x1 - x0), 900 / (z1 - z0));
  const P = (x: number, z: number): [number, number] => [30 + (x - x0) * k, 120 + (z - z0) * k];
  for (const l of net) if (l.every(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)) cv.path(l.map(([x, z]) => P(x, z)), hex('#3a4250'), 1.5);
  if (B.minZ > z0) for (let x = x0; x < x1 - 60; x += 120) cv.line(...P(x, B.minZ), ...P(x + 60, B.minZ), mu, 2);
  paths.forEach((p) => {
    if (p.kind === 'claim') for (const q of p.pts.slice(1)) cv.dot(...P(q.x, q.z), 5, KIND_COL.claim);
    else if (p.pts.length > 1) cv.path(p.pts.map((q) => P(q.x, q.z)), KIND_COL[p.kind], 4, 0.85);
  });
  for (const q of c.collectibles ?? []) cv.rect(P(q.x, q.z)[0] - 5, P(q.x, q.z)[1] - 4, 10, 8, fg);
  for (const q of c.entries ?? []) { const [x, y] = P(q.x, q.z); cv.dot(x, y, 15, fg); cv.dot(x, y, 11, hex('#12161c')); cv.dot(x, y, 6, fg); }
  paths.forEach((p, i) => { const [x, y] = P(p.pts[0].x, p.pts[0].z); cv.dot(x, y, 11, KIND_COL[p.kind]); cv.text(`${i + 1}`, x, y - 5, 11, hex('#12161c'), 'c'); });
  for (const [id, name] of Object.entries(c.districts ?? {})) {
    const m = (c.errands ?? []).filter((e) => e.district === id);
    if (!m.length) continue;
    const [x, y] = P(m.reduce((a, e) => a + e.start.x, 0) / m.length, m.reduce((a, e) => a + e.start.z, 0) / m.length);
    const cx = Math.min(x, 1000 - name.length * 8);
    cv.text(name.toUpperCase(), cx + 1, y + 17, 15, hex('#000000'), 'c'); cv.text(name.toUpperCase(), cx, y + 16, 15, fg, 'c');
  }
  cv.text('CITY ERRANDS ON THE ROAD NETWORK', 30, 36, 24, fg);
  cv.text('NUMBER: START   SQUARE: POSTCARD   RING: TRACK ENTRY', 30, 80, 14, mu);
  cv.text('SECONDS PER ERRAND', 1030, 80, 18, fg);
  bars(cv, rows, (r, i) => `${i + 1} ${r.theme === 'duel' ? 'duel' : r.kind}`, 1030, 1160, 1560, 130, Math.min(48, 880 / rows.length));
  return cv.jpeg();
}

export interface CourseRow extends CityRow { track: string; estimate: number | null }

export function plotCourses(rows: CourseRow[]) {
  const H = Math.max(960, 260 + rows.length * 20), cv = new Canvas(1600, H, hex('#12161c'));
  cv.text('GENERATED COURSE ERRANDS: SECONDS', 40, 36, 24, hex('#e6e9ee'));
  cv.text('COLOURED BAR: FASTEST REFERENCE RUN   DARK BAR: PASS LIMIT', 40, 80, 15, hex('#8b95a3'));
  bars(cv, rows, (r) => `${r.track.replace(/[_-]/g, ' ')} ${r.theme ?? r.kind}`, 40, 380, 1540, 135, Math.min(42, (H - 230) / rows.length));
  return cv.jpeg();
}
