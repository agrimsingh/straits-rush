import { Canvas, PALETTE, hex, type RGB } from './canvas';
import type { Metrics } from './metrics';
import type { Incident, Outline, RaceRecord } from './runner';

const BG = hex('#14171c'), PANEL = hex('#2c323b'), GRID = hex('#262b33'), FG = hex('#e8eaed'), DIM = hex('#8b939e');
const INK: Record<Incident['type'], RGB> = { respawn: hex('#ff3b5c'), wall: hex('#ffae1a'), hit: hex('#d36bff') };
type Pt = [number, number];

function nice(range: number, n = 8) {
  const raw = range / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
const head = (cv: Canvas, title: string, sub: string) => { cv.text(title, 50, 36, 26, FG); cv.text(sub, 50, 80, 15, DIM); };
const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '-' : v.toFixed(d));
const label = (m: Metrics) => `${m.course} / ${m.classId} / items ${m.items ? 'on' : 'off'} / ${m.races} races`;

export function traceMap(outline: Outline[], incidents: Incident[], traces: RaceRecord[], m: Metrics): Uint8Array {
  const W = 1600, H = 1200, cv = new Canvas(W, H, BG), side = 420;
  head(cv, 'Traces and incidents', `${label(m)}`);
  const pts = outline.flatMap((o) => [...o.left, ...o.right]);
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))], [z0, z1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  const aw = W - side - 100, ah = H - 190, k = Math.min(aw / (x1 - x0 || 1), ah / (z1 - z0 || 1));
  const ox = 50 + (aw - (x1 - x0) * k) / 2, oy = 130 + (ah - (z1 - z0) * k) / 2;
  const T = (x: number, z: number): Pt => [ox + (x - x0) * k, oy + (z - z0) * k];
  for (const o of outline) {
    for (let i = 1; i < o.center.length; i++) {
      const a = T(...o.center[i - 1]), b = T(...o.center[i]);
      cv.line(a[0], a[1], b[0], b[1], PANEL, Math.hypot(o.left[i][0] - o.right[i][0], o.left[i][1] - o.right[i][1]) * k);
    }
  }
  const shown = traces.filter((t) => t.trace).slice(0, 3);
  for (const t of shown)
    t.racers.forEach((_, i) => {
      let seg: Pt[] = [];
      const flush = () => { if (seg.length > 1) cv.path(seg, PALETTE[i % 12], 1.4, 0.45); seg = []; };
      for (const f of t.trace!.frames) {
        const p = T(f[i * 4], f[i * 4 + 1]), l = seg[seg.length - 1];
        if (l && Math.hypot(p[0] - l[0], p[1] - l[1]) > 30 * k) flush();
        seg.push(p);
      }
      flush();
    });
  for (const type of ['wall', 'hit', 'respawn'] as const) {
    const list = incidents.filter((i) => i.type === type), a = Math.max(0.06, Math.min(0.5, 12 / Math.sqrt(list.length + 400)));
    const thin = Math.max(1, Math.ceil(list.length / 4000));
    for (let i = 0; i < list.length; i += thin) { const [x, y] = T(list[i].x, list[i].z); cv.glow(x, y, 28, INK[type], type === 'respawn' ? Math.max(a, 0.35) : a); }
  }
  for (const i of incidents.filter((q) => q.type === 'respawn')) { const [x, y] = T(i.x, i.z); cv.dot(x, y, 4, INK.respawn); }
  const c0 = T(...outline[0].center[0]), c1 = T(...outline[0].center[Math.min(4, outline[0].center.length - 1)]);
  const ang = Math.atan2(c1[1] - c0[1], c1[0] - c0[0]);
  cv.line(c0[0], c0[1], c0[0] + Math.cos(ang) * 45, c0[1] + Math.sin(ang) * 45, FG, 4);
  for (const s of [-0.5, 0.5]) cv.line(c0[0] + Math.cos(ang) * 45, c0[1] + Math.sin(ang) * 45, c0[0] + Math.cos(ang) * 45 - Math.cos(ang + s) * 14, c0[1] + Math.sin(ang) * 45 - Math.sin(ang + s) * 14, FG, 4);
  cv.text('start', c0[0] + 18, c0[1] + 10, 14, FG);

  const X = W - side + 10;
  let y = 140;
  const row = (a: string, b: string) => { cv.text(a, X, y, 15, DIM); cv.text(b, W - 50, y, 15, FG, 'r'); y += 34; };
  row('finish rate', `${fmt((m.completion.finishRate ?? 0) * 100)}%`);
  row('win time s', fmt(m.completion.winnerTime.median));
  row('1-2 gap s', fmt(m.spread.firstToSecond.median));
  row('spread %', fmt(m.spread.firstToLastPct.median));
  row('overtakes', fmt(m.action.overtakes.mean));
  row('lead changes', fmt(m.action.leadChanges.mean));
  row('drift/racer', fmt(m.driving.driftBoostsPerRacer));
  row('items/racer', fmt(m.hits.grantsPerRacer));
  row('skill rho', fmt(m.correlation.skill, 2));
  for (const [id, r] of Object.entries(m.routes).slice(0, 4)) row(id.slice(0, 12), `${fmt((r.share ?? 0) * 100, 0)}%`);
  y += 30;
  for (const [t, name] of [['respawn', 'respawns'], ['wall', 'wall hits'], ['hit', 'hits']] as const) {
    cv.dot(X + 10, y + 8, 9, INK[t]); cv.text(name, X + 36, y, 15, FG); cv.text(String(incidents.filter((i) => i.type === t).length), W - 50, y, 15, FG, 'r'); y += 36;
  }
  const bar = nice(200 / k, 1);
  cv.line(50, H - 40, 50 + bar * k, H - 40, DIM, 3); cv.text(`${bar} m  north up`, 64 + bar * k, H - 47, 14, DIM);
  return cv.jpeg();
}

export function positionChart(r: RaceRecord): Uint8Array {
  const W = 1600, H = 900, cv = new Canvas(W, H, BG), tr = r.trace!, n = r.racers.length;
  head(cv, 'Position over time', `${r.course} / ${r.classId} / seed ${r.seed}`);
  const L = 230, R = W - 260, top = 150, bot = H - 100, dur = Math.max(1, (tr.frames.length - 1) / tr.hz);
  const X = (t: number) => L + ((R - L) * t) / dur, Y = (p: number) => top + ((bot - top) * (p - 1)) / Math.max(1, n - 1);
  const st = nice(dur);
  for (let t = 0; t <= dur; t += st) { cv.line(X(t), top - 15, X(t), bot + 15, GRID, 1.5); cv.text(`${t}s`, X(t), bot + 40, 15, DIM, 'c'); }
  for (let p = 1; p <= n; p++) cv.line(L, Y(p), R, Y(p), GRID, 1);
  r.racers.forEach((q, i) => {
    const c = PALETTE[i % 12], end = q.finished ? q.time : dur;
    // Light smoothing hides one-sample flicker.
    const raw = tr.frames.map((f) => f[i * 4 + 2]);
    const pts: Pt[] = raw.map((_, j) => { let s = 0; for (let d = -3; d <= 3; d++) s += raw[Math.max(0, Math.min(raw.length - 1, j + d))]; return [X((j / tr.hz)), Y(s / 7)]; });
    const cut = pts.filter((_, j) => j / tr.hz <= end);
    cv.path(cut, c, 3.5);
    if (cut.length) cv.path([cut[cut.length - 1], [X(end), Y(q.place)], [R, Y(q.place)]], c, 2, 0.4);
    for (const e of r.incidents) if (e.racer === i && e.type !== 'wall') cv.dot(X(e.t), Y(raw[Math.min(raw.length - 1, Math.round(e.t * tr.hz))]), 6, INK[e.type]);
    cv.text(`${q.grid} ${q.name.slice(0, 9)}`, L - 18, Y(i + 1) - 8, 15, c, 'r');
    cv.text(`${q.place} ${fmt(q.time)}s${q.finished ? '' : '?'}`, R + 18, Y(q.place) - 8, 15, c);
  });
  cv.dot(R - 40, 88, 7, INK.respawn); cv.text('respawn', R - 62, 80, 15, DIM, 'r');
  cv.dot(R - 230, 88, 7, INK.hit); cv.text('hit', R - 252, 80, 15, DIM, 'r');
  return cv.jpeg();
}

export function gapChart(r: RaceRecord): Uint8Array {
  const W = 1600, H = 800, cv = new Canvas(W, H, BG), tr = r.trace!, n = r.racers.length;
  head(cv, 'Gap to leader', `${r.course} / seed ${r.seed} / metres`);
  const L = 130, R = W - 60, top = 140, bot = H - 90;
  const gaps = tr.frames.map((f) => { let lead = -Infinity; for (let i = 0; i < n; i++) lead = Math.max(lead, Math.min(r.total, f[i * 4 + 3])); return Array.from({ length: n }, (_, i) => lead - Math.min(r.total, f[i * 4 + 3])); });
  const mx = Math.max(10, ...gaps.flat()), st = nice(mx, 6), dur = Math.max(1, (tr.frames.length - 1) / tr.hz);
  const X = (j: number) => L + ((R - L) * j) / Math.max(1, gaps.length - 1), Y = (g: number) => top + ((bot - top) * g) / mx;
  for (let g = 0; g <= mx; g += st) { cv.line(L, Y(g), R, Y(g), GRID, 1.5); cv.text(String(g), L - 16, Y(g) - 7, 14, DIM, 'r'); }
  for (let t = 0, s = nice(dur); t <= dur; t += s) cv.text(`${t}s`, X(t * tr.hz), bot + 30, 14, DIM, 'c');
  for (let i = 0; i < n; i++) cv.path(gaps.map((g, j) => [X(j), Y(g[i])] as Pt), PALETTE[i % 12], 2.5);
  return cv.jpeg();
}
