/** Multi-panel chart sheets. */
import { Canvas, fit, textWidth, wrap } from './canvas';
import type { Chart, Results, Series } from './model';
import type { Pt } from './targets';

const PALETTE = ['#2563eb', '#dc2626', '#0d9488', '#ea580c', '#9333ea', '#b7791f', '#4d7c0f', '#64748b'];
const INK = '#0f172a', MUTED = '#5b6779', GRID = '#e6eaf0', AXIS = '#94a3b8', TARGET = '#16a34a', TARGET_INK = '#15803d';
const BG = '#f1f4f8', PAPER = '#ffffff', EDGE = '#dbe1ea';

export const unitText = (u: string) => u.replace('m/s2', 'm/s²').replace(/^deg/, '°');
const pretty = (s: string) => s.replace(/m\/s2/g, 'm/s²');
const colorOf = (s: Series, i: number) => (s.color === 'target' ? TARGET : typeof s.color === 'string' ? s.color : PALETTE[(s.color ?? i) % PALETTE.length]);
const finite = (p: Pt) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]);

function stepFor(span: number, n: number) {
  const raw = span / Math.max(1, n), mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 4 ? 2.5 : f < 7 ? 5 : 10) * mag;
}
function ticksFor(lo: number, hi: number, n: number) {
  const st = stepFor(hi - lo, n), out: number[] = [];
  for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + st * 1e-6; v += st) out.push(Math.abs(v) < st * 1e-6 ? 0 : v);
  return { ticks: out, st };
}
function tickLabel(v: number, st: number) {
  const dec = Math.max(0, -Math.floor(Math.log10(st) + 1e-9)) + (Math.abs(st / 10 ** Math.floor(Math.log10(st) + 1e-9) - 2.5) < 1e-6 ? 1 : 0);
  return v.toFixed(Math.min(6, dec)).replace('-', '−');
}

/** Axis limits covering everything drawn. */
function limits(ch: Chart, prev?: Chart): [number, number, number, number] {
  const all = (ch.series ?? []).concat(prev?.series ?? []).filter(Boolean);
  let x0 = Infinity, x1 = -Infinity;
  for (const s of all) for (const p of s.pts) if (finite(p)) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
  for (const b of ch.bars ?? []) { x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); }
  for (const z of ch.zones ?? []) if (z.axis === 'x') { if (z.x0 !== undefined) x0 = Math.min(x0, z.x0); if (z.x1 !== undefined) x1 = Math.max(x1, z.x1); }
  if (ch.xRange) [x0, x1] = ch.xRange;
  if (!(x1 >= x0)) { x0 = 0; x1 = 1; }
  if (x1 - x0 < 1e-9) { x0 -= 1; x1 += 1; }
  if (!ch.xRange && ((ch.bars?.length ?? 0) > 0 || all.some((s) => s.markers))) { const pad = (x1 - x0) * 0.06; x0 -= pad; x1 += pad; }

  let y0 = Infinity, y1 = -Infinity;
  const add = (y?: number) => { if (y !== undefined && Number.isFinite(y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); } };
  for (const s of all) for (const p of s.pts) if (finite(p) && p[0] >= x0 - 1e-6 && p[0] <= x1 + 1e-6) add(p[1]);
  for (const z of ch.zones ?? []) if (z.axis !== 'x') { add(z.y0); add(z.y1); add(z.target); }
  for (const b of ch.bars ?? []) { add(b.lo); add(b.hi); }
  for (const p of [...(ch.band?.lo ?? []), ...(ch.band?.hi ?? [])]) if (p[0] >= x0 && p[0] <= x1) add(p[1]);
  if (!(y1 >= y0)) { y0 = 0; y1 = 1; }
  if (ch.yZero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
  if (y1 - y0 < 1e-6) { const m = Math.max(Math.abs(y1) * 0.1, 0.5); y0 -= m; y1 += m; }
  const pad = (y1 - y0) * 0.07;
  if (!(ch.yZero && y0 === 0)) y0 -= pad;
  y1 += pad;
  if (ch.yRange) [y0, y1] = ch.yRange;
  return [x0, x1, y0, y1];
}

interface Key { name: string; draw: (x: number, y: number) => void }
const PW = 520, PH = 370;

function panel(c: Canvas, ch: Chart, prev: Chart | undefined, X: number, Y: number, labels: { now: string; prev: string } | null) {
  c.rect(X, Y, PW, PH, PAPER, { r: 10, stroke: EDGE });
  c.text(X + 18, Y + 30, fit(pretty(ch.title), 16, PW - 36, true), { size: 16, color: INK, bold: true });

  const series = ch.series ?? [];
  if (ch.empty || !series.some((s) => s.pts.length)) {
    const lines = wrap(ch.empty ?? 'No data', 14, PW - 100).slice(0, 5);
    const y = Y + PH / 2 - (lines.length * 20) / 2 + (prev ? -14 : 0);
    lines.forEach((l, i) => c.text(X + PW / 2, y + i * 20, l, { size: 14, color: MUTED, anchor: 'middle' }));
    if (prev && labels && !prev.empty) c.text(X + PW / 2, y + lines.length * 20 + 10, `(measured in ${fit(labels.prev, 13, 260)})`, { size: 13, color: '#a15c07', anchor: 'middle' });
    return;
  }

  // Legend
  const keys: Key[] = series.map((s, i) => {
    const col = colorOf(s, i);
    return { name: s.name, draw: (x, y) => {
      c.line([x, y, x + 22, y], { color: col, width: 2.5, dash: s.dashed ? [5, 4] : undefined });
      if (s.markers) c.dot(x + 11, y, 3.8, col, PAPER);
    } };
  });
  if (ch.zones?.length || ch.band || ch.bars?.length) keys.push({ name: 'Target range', draw: (x, y) => {
    c.rect(x, y - 6, 22, 12, TARGET, { alpha: 0.16 });
    c.line([x, y, x + 22, y], { color: TARGET, width: 1.4, dash: [4, 3] });
  } });

  // Plot frame
  const left = X + 70, right = X + PW - 24, top = Y + 78 + (legendRows(keys) - 1) * 18, bottom = Y + PH - 56;
  let kx = X + 18, ky = Y + 54;
  for (const k of keys) {
    const w = 28 + textWidth(k.name, 12.5) + 16;
    if (kx + w - 16 > X + PW - 16 && kx > X + 18) { kx = X + 18; ky += 18; }
    k.draw(kx, ky - 4);
    c.text(kx + 28, ky, k.name, { size: 12.5, color: '#334155' });
    kx += w;
  }
  let [x0, x1, y0, y1] = limits(ch, prev);
  const w = right - left, h = bottom - top;
  if (ch.equal) {
    if (!ch.xRange) { const p = (x1 - x0) * 0.06; x0 -= p; x1 += p; }
    const u = Math.max((x1 - x0) / w, (y1 - y0) / h), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    x0 = mx - (u * w) / 2; x1 = mx + (u * w) / 2; y0 = my - (u * h) / 2; y1 = my + (u * h) / 2;
  }
  const sx = (v: number) => left + ((v - x0) / (x1 - x0)) * w, sy = (v: number) => bottom - ((v - y0) / (y1 - y0)) * h;

  const tx = ticksFor(x0, x1, 6), ty = ticksFor(y0, y1, 5);
  if (ch.yStep) { ty.st = ch.yStep; ty.ticks = []; for (let v = Math.ceil(y0 / ty.st) * ty.st; v <= y1 + 1e-9; v += ty.st) ty.ticks.push(v); }
  if (ch.xTicks) { tx.ticks = ch.xTicks; tx.st = 1; }
  const xs = tx.ticks, ys = ty.ticks;
  for (const v of xs) c.line([sx(v), top, sx(v), bottom], { color: GRID, width: 1 });
  for (const v of ys) c.line([left, sy(v), right, sy(v)], { color: GRID, width: 1 });

  c.clip([left - 5, top - 5, w + 10, h + 10]);
  const cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  for (const z of ch.zones ?? []) {
    const a = cl(sx(z.x0 ?? x0), left, right), b = cl(sx(z.x1 ?? x1), left, right), t = cl(sy(z.y1 ?? y1), top, bottom), u = cl(sy(z.y0 ?? y0), top, bottom);
    c.rect(a, t, b - a, u - t, TARGET, { alpha: 0.14 });
    if (z.target !== undefined) {
      const o = { color: TARGET, width: 1.4, dash: [5, 4] as [number, number], alpha: 0.9 };
      if (z.axis === 'x') c.line([sx(z.target), t, sx(z.target), u], o); else c.line([a, sy(z.target), b, sy(z.target)], o);
    }
  }
  const flat = (p: Pt[]) => p.filter(finite).flatMap(([a, b]) => [sx(a), sy(b)]);
  if (ch.band) {
    c.poly([...flat(ch.band.hi), ...flat([...ch.band.lo].reverse())], TARGET, 0.16);
    if (ch.band.mid) c.line(flat(ch.band.mid), { color: TARGET, width: 1.4, dash: [5, 4], alpha: 0.9 });
  }
  for (const b of ch.bars ?? []) {
    const bx = sx(b.x), lo = sy(b.lo), hi = sy(b.hi);
    c.rect(bx - 9, hi, 18, Math.max(2, lo - hi), TARGET, { alpha: 0.2, r: 3 });
    c.line([bx - 9, sy(b.target), bx + 9, sy(b.target)], { color: TARGET_INK, width: 1.8 });
  }
  if (y0 < 0 && y1 > 0) c.line([left, sy(0), right, sy(0)], { color: AXIS, width: 1 });
  for (const [i, s] of (prev?.series ?? []).entries()) {
    if (s.color === 'target' || s.pts.filter(finite).length < 1) continue;
    const match = series.findIndex((q) => q.name === s.name || q.name.split(' (')[0] === s.name.split(' (')[0]);
    const col = match >= 0 ? colorOf(series[match], match) : colorOf(s, i);
    c.line(flat(s.pts), { color: col, width: 2, alpha: 0.6, dash: [7, 5] });
  }
  series.forEach((s, i) => {
    const col = colorOf(s, i), p = s.pts.filter(finite);
    if (p.length > 1) c.line(flat(p), { color: col, width: s.color === 'target' ? 1.8 : 2.6, dash: s.dashed ? [6, 4] : undefined });
    if (s.markers || p.length === 1) for (const [a, b] of p) c.dot(sx(a), sy(b), p.length > 20 ? 2.8 : 4, col, p.length > 20 ? undefined : PAPER);
  });
  c.clip(null);

  c.line([left, top, left, bottom, right, bottom], { color: AXIS, width: 1.2 });
  for (const v of xs) { c.line([sx(v), bottom, sx(v), bottom + 5], { color: AXIS, width: 1 }); c.text(sx(v), bottom + 20, tickLabel(v, tx.st), { size: 12, color: MUTED, anchor: 'middle' }); }
  for (const v of ys) { c.line([left - 5, sy(v), left, sy(v)], { color: AXIS, width: 1 }); c.text(left - 9, sy(v) + 4, tickLabel(v, ty.st), { size: 12, color: MUTED, anchor: 'end' }); }
  c.text((left + right) / 2, bottom + 41, pretty(ch.x), { size: 13, color: '#334155', anchor: 'middle' });
  c.text(X + 24, (top + bottom) / 2, fit(pretty(ch.y), 13, h + 20), { size: 13, color: '#334155', anchor: 'middle', rotate: true });
}

function legendRows(keys: Key[]) {
  let rows = 1, x = 18;
  for (const k of keys) { const w = 28 + textWidth(k.name, 12.5) + 16; if (x + w - 16 > PW - 16 && x > 18) { rows++; x = 18; } x += w; }
  return rows;
}

export function sheet(title: string, subtitle: string, charts: { ch: Chart; prev?: Chart }[], o: { cols?: number; pills?: [string, string, string][]; compare?: { now: string; prev: string } } = {}) {
  const cols = Math.max(1, Math.min(o.cols ?? 3, charts.length)), rows = Math.ceil(charts.length / cols), G = 20, M = 28, head = o.compare ? 128 : 96;
  const W = Math.max(576, M * 2 + cols * PW + (cols - 1) * G), c = new Canvas(W, head + rows * (PH + G) + M - G);
  c.rect(0, 0, W, c.height, BG);
  c.text(M, 46, title, { size: 26, color: INK, bold: true });
  c.text(M, 74, fit(subtitle, 14, W - 2 * M), { size: 14, color: MUTED });
  if (cols > 1) {
    let px = W - M;
    for (const [t, fg, bg] of [...(o.pills ?? [])].reverse()) {
      const w = textWidth(t, 13, true) + 24; px -= w;
      c.rect(px, 26, w, 26, bg, { r: 13 }); c.text(px + w / 2, 43.5, t, { size: 13, color: fg, bold: true, anchor: 'middle' });
      px -= 8;
    }
  }
  if (o.compare) {
    const a = fit(o.compare.now, 14, 500, true);
    c.line([M + 2, 101, M + 34, 101], { color: INK, width: 3 });
    c.text(M + 42, 106, a, { size: 14, color: INK, bold: true });
    const bx = M + 42 + textWidth(a, 14, true) + 24;
    c.line([bx, 101, bx + 34, 101], { color: INK, width: 2, alpha: 0.6, dash: [7, 5] });
    c.text(bx + 42, 106, fit(o.compare.prev, 14, Math.max(80, W - bx - 80)), { size: 14, color: MUTED });
  }
  charts.forEach(({ ch, prev }, i) => panel(c, ch, prev, M + (i % cols) * (PW + G), head + Math.floor(i / cols) * (PH + G), o.compare ?? null));
  return c;
}

/** The nine panels that summarise a controller best. */
export const OVERVIEW = ['accel.speed', 'brake.stop', 'turn.speed', 'drift.radius', 'charge.tiers', 'charge.boost', 'boost.curves', 'jump.arc', 'launch.window', 'hit.recover', 'offroad.slowdown', 'turn.stick'];

export function summaryPills(r: Results): [string, string, string][] {
  const s = r.summary, out: [string, string, string][] = [[`${s.pass} pass`, '#166534', '#dcfce7'], [`${s.miss} miss`, s.miss ? '#991b1b' : '#475569', s.miss ? '#fee2e2' : '#e2e8f0']];
  if (s.unsupported) out.push([`${s.unsupported} unsupported`, '#475569', '#e2e8f0']);
  if (s.error) out.push([`${s.error} error`, '#ffffff', '#b91c1c']);
  return out;
}
