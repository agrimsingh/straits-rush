import type { BranchKind, Track, TrackIssue, TrackKind, TrackPath, TrackSample } from '../../../src/sim/track';
import { worldTransform, type View } from './city';
import type { Placed } from './model';

export const KIND_COLOR: Record<TrackKind, string> = {
  road: '#c9a36a', deck: '#b58be0', bridge: '#e0c060', water: '#3fa7e0', glide: '#7fe0c0',
  interior: '#e08a8a', gap: '#ff5a4a', rail: '#d0d8e0', scripted: '#ff8ad8',
};
export const BRANCH_COLOR: Record<BranchKind, string> = { split: '#58d68d', skill: '#f5b041', boost: '#ff6b4a', secret: '#c77dff' };
export const FEATURE_COLOR = { boostPads: '#ff9f1c', ramps: '#f4f1de', itemRows: '#4cc9f0' };
const DRIFT = ['#9aa4ae', '#4cc9f0', '#ffb703', '#e056fd'];

export const isIntrusion = (i: TrackIssue) => i.code.endsWith('-intrusion');

export interface Layers { corners: boolean; lines: boolean; labels: boolean }

export const sx = (v: View, x: number) => (x - v.x) * v.k + v.w / 2;
export const sy = (v: View, z: number) => (z - v.z) * v.k + v.h / 2;

function span(p: TrackPath, s0: number, s1: number): TrackSample[] {
  const out: TrackSample[] = [], n = p.samples.length;
  const len = s1 < s0 && p.closed ? s1 + p.length - s0 : s1 - s0;
  const i0 = Math.floor(s0 / p.spacing), cnt = Math.max(1, Math.ceil(len / p.spacing));
  for (let i = 0; i <= cnt; i++) {
    const j = p.closed ? (((i0 + i) % n) + n) % n : i0 + i;
    if (j >= 0 && j < n) out.push(p.samples[j]);
  }
  return out;
}
function line(c: CanvasRenderingContext2D, S: TrackSample[], off: (m: TrackSample) => number = () => 0) {
  c.beginPath();
  S.forEach((m, i) => { const o = off(m), x = m.pos.x + m.left.x * o, z = m.pos.z + m.left.z * o; if (i) c.lineTo(x, z); else c.moveTo(x, z); });
  c.stroke();
}
function ribbon(c: CanvasRenderingContext2D, S: TrackSample[], extra = 0) {
  c.beginPath();
  S.forEach((m, i) => { const o = m.halfWidth + extra, x = m.pos.x + m.left.x * o, z = m.pos.z + m.left.z * o; if (i) c.lineTo(x, z); else c.moveTo(x, z); });
  for (let i = S.length - 1; i >= 0; i--) { const m = S[i], o = -m.halfWidth - extra; c.lineTo(m.pos.x + m.left.x * o, m.pos.z + m.left.z * o); }
  c.closePath(); c.fill();
}

/** Corners of a feature's footprint in world space. */
export function quad(t: Track, f: Placed, minSize: number): [number, number][] {
  const m = t.sampleAt(f.path, f.s), len = Math.max(f.length, minSize), hw = Math.max(f.width, minSize) / 2;
  const mid = t.pointAt(f.path, f.kind === 'ramps' ? f.s - f.length / 2 : f.s, f.offset);
  const fx = -Math.sin(m.heading), fz = -Math.cos(m.heading);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [mid.x + (fx * a * len) / 2 + m.left.x * b * hw, mid.z + (fz * a * len) / 2 + m.left.z * b * hw]);
}

export function drawTrack(c: CanvasRenderingContext2D, t: Track, v: View, dpr: number, L: Layers, feats: Placed[], active: string, isSel: (f: Placed) => boolean) {
  const d = t.data, px = 1 / v.k;
  worldTransform(c, v, dpr);
  c.lineJoin = 'round'; c.lineCap = 'butt';
  const order = [...d.paths.slice(1), d.paths[0]];
  const ring = (p: TrackPath) => (p.closed ? [...p.samples, p.samples[0]] : p.samples);

  for (const p of order) {
    const S = ring(p);
    c.fillStyle = 'rgba(10,12,15,.55)'; ribbon(c, S, 2 * px);
  }
  for (const p of order) {
    const S = ring(p);
    for (let i = 0; i < S.length - 1;) {
      let j = i + 1;
      while (j < S.length - 1 && S[j].kind === S[i].kind) j++;
      c.globalAlpha = S[i].solid ? 0.42 : 0.25;
      c.fillStyle = KIND_COLOR[S[i].kind] ?? '#aaa';
      ribbon(c, S.slice(i, j + 1), Math.max(0, 1.5 * px - S[i].halfWidth));
      i = j;
    }
    c.globalAlpha = 1;
    const col = p.branch ? BRANCH_COLOR[p.branch.kind] : '#f0d9b0';
    c.strokeStyle = col; c.lineWidth = (p.id === active ? 1.6 : 1) * px; c.globalAlpha = 0.8;
    line(c, S, (m) => m.halfWidth); line(c, S, (m) => -m.halfWidth);
    c.globalAlpha = 1;
    c.setLineDash(p.branch ? [8 * px, 6 * px] : []);
    c.strokeStyle = p.branch ? col : '#ffffff'; c.lineWidth = 1.5 * px;
    line(c, S);
    c.setLineDash([]);
  }
  c.strokeStyle = 'rgba(255,90,90,.75)'; c.lineWidth = 1.5 * px;
  for (const w of d.walls) { if (w.invisible) continue; c.beginPath(); w.points.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke(); }
  c.strokeStyle = 'rgba(255,160,30,.6)';
  for (const b of d.boostStrips) { c.lineWidth = b.width; line(c, span(d.paths[b.path], b.s0, b.s1), () => b.offset); }
  c.strokeStyle = '#e8eef5'; c.lineWidth = 2.5 * px;
  for (const r of d.rails) { c.beginPath(); r.points.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke(); }
  if (L.lines) for (const l of d.lines) if (l.style === 'fast' || l.path) { c.strokeStyle = 'rgba(120,255,160,.6)'; c.lineWidth = px; c.beginPath(); l.points.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke(); }
  if (L.corners) for (const k of d.corners) { c.strokeStyle = DRIFT[k.driftLevel]; c.lineWidth = 4 * px; line(c, span(d.paths[k.path], k.s0, k.s1)); }
  for (const g of d.glides) g.fork?.routes.forEach((r, i) => {
    c.strokeStyle = r.color || ['#19e3c1', '#ff7a45', '#c77dff', '#ffd60a'][i % 4]; c.lineWidth = 3 * px;
    c.beginPath(); r.points.forEach((q, j) => (j ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.stroke();
  });
  c.fillStyle = '#ff4d6d';
  for (const h of d.hazards) { c.beginPath(); c.arc(h.pos.x, h.pos.z, Math.max(h.radius, 3 * px), 0, 7); c.fill(); }

  for (const f of feats) {
    const q = quad(t, f, 9 * px), sel = isSel(f);
    if (v.k < 0.8) {
      const x = (q[0][0] + q[2][0]) / 2, z = (q[0][1] + q[2][1]) / 2, r = (sel ? 7 : 5) * px;
      c.beginPath();
      if (f.kind === 'itemRows') { c.moveTo(x, z - r * 1.2); c.lineTo(x + r * 1.2, z); c.lineTo(x, z + r * 1.2); c.lineTo(x - r * 1.2, z); }
      else if (f.kind === 'ramps') { c.moveTo(x, z - r * 1.2); c.lineTo(x + r * 1.1, z + r * 0.8); c.lineTo(x - r * 1.1, z + r * 0.8); }
      else c.rect(x - r * 0.85, z - r * 0.85, r * 1.7, r * 1.7);
      c.closePath(); c.fillStyle = FEATURE_COLOR[f.kind]; c.globalAlpha = f.sel ? 1 : 0.55; c.fill(); c.globalAlpha = 1;
      c.strokeStyle = sel ? '#fff' : '#111'; c.lineWidth = (sel ? 3 : 1.5) * px; c.stroke();
      continue;
    }
    c.beginPath(); q.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath();
    c.fillStyle = FEATURE_COLOR[f.kind]; c.globalAlpha = f.sel ? 1 : 0.5; c.fill(); c.globalAlpha = 1;
    c.strokeStyle = sel ? '#fff' : '#111'; c.lineWidth = (sel ? 3 : 1) * px; c.stroke();
    if (f.kind === 'ramps') { c.strokeStyle = '#ff3b30'; c.lineWidth = 2.5 * px; c.beginPath(); c.moveTo(...q[0]); c.lineTo(...q[1]); c.stroke(); }
  }

  // start line and direction arrows
  const gate = (s: number, col: string) => {
    const hw = t.sampleAt(0, s).halfWidth + 3 * px, a = t.pointAt(0, s, hw), b = t.pointAt(0, s, -hw);
    c.strokeStyle = col; c.lineWidth = 5 * px; c.beginPath(); c.moveTo(a.x, a.z); c.lineTo(b.x, b.z); c.stroke();
  };
  gate(d.startS, '#ffffff');
  if (!d.closed) gate(d.finishS, '#ff3b30');
  c.fillStyle = '#fff';
  const step = Math.max(150, 160 * px);
  for (const p of d.paths) for (let s = 30; s < p.length; s += step) {
    const m = t.sampleAt(p.index, s), fx = -Math.sin(m.heading), fz = -Math.cos(m.heading), a = 7 * px;
    c.beginPath(); c.moveTo(m.pos.x + fx * a, m.pos.z + fz * a);
    c.lineTo(m.pos.x - fx * a * 0.6 + m.left.x * a * 0.7, m.pos.z - fz * a * 0.6 + m.left.z * a * 0.7);
    c.lineTo(m.pos.x - fx * a * 0.6 - m.left.x * a * 0.7, m.pos.z - fz * a * 0.6 - m.left.z * a * 0.7); c.fill();
  }

  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = '600 11px system-ui, sans-serif'; c.textAlign = 'left'; c.lineJoin = 'round';
  const text = (s: string, x: number, y: number, col: string) => { c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 3; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); };
  if (L.corners && L.labels) for (const k of d.corners) {
    const m = t.sampleAt(k.path, k.apex), q = t.pointAt(k.path, k.apex, -k.dir * (m.halfWidth + 14 * px));
    c.textAlign = 'center';
    text(`${Math.round(k.radius)}m`, sx(v, q.x), sy(v, q.z) + 4, DRIFT[k.driftLevel]);
  }
  c.textAlign = 'center';
  if (L.labels) for (const p of d.paths) if (p.branch) {
    const q = t.pointAt(p.index, p.length / 2, p.branch.side * (t.sampleAt(p.index, p.length / 2).halfWidth + 16 * px));
    text(`${p.id} (${p.branch.kind}${p.branch.timeGain ? `, ${p.branch.timeGain.toFixed(1)}s` : ''})`, sx(v, q.x), sy(v, q.z), BRANCH_COLOR[p.branch.kind]);
  }
  for (const g of d.glides) for (const r of g.rings) {
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(sx(v, r.pos.x), sy(v, r.pos.z), Math.max(3, r.radius * v.k * 0.6), 0, 7); c.stroke();
  }
  const tags: [number, number][] = [];
  for (const i of d.issues) {
    if (i.s === undefined || !d.paths[i.path ?? 0]) continue;
    const q = t.pointAt(i.path ?? 0, i.s), x = sx(v, q.x), y = sy(v, q.z);
    if (isIntrusion(i)) {
      c.strokeStyle = '#ff453a'; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, 14, 0, 7); c.stroke();
      let ty = y - 19;
      while (tags.some(([a, b]) => Math.abs(a - x) < 120 && Math.abs(b - ty) < 13)) ty -= 14;
      tags.push([x, ty]);
      text(i.message.replace(/^building /, '').split(/ collider| stands/)[0], x, ty, '#ff8a80');
    }
    c.fillStyle = i.level === 'error' || isIntrusion(i) ? '#ff453a' : '#ffd60a'; c.strokeStyle = '#000'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x, y - 9); c.lineTo(x + 8, y + 6); c.lineTo(x - 8, y + 6); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#000'; c.fillText('!', x, y + 5);
  }
}
