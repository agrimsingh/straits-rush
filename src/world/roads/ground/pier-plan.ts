import type { Clearance } from '../kit/clearance';
import { clamp, inRect, inRing, lerp, ringDist, signedArea } from '../kit/geom';
import type { Flat2 } from '../kit/types';
import type { Layout, Pier, St } from './layout';

const blocked = (clear: Clearance, kind: 'cut' | 'props', x: number, y: number, z: number, r = 0) => !clear.empty && clear.blocked(kind, x, z, r, y - 1, y + 1.2);

/** Whether the ground layer draws this pier. */
export function pierShown(p: Pier, clear: Clearance) {
  return !clear.isReplaced(p.f.geo) && !blocked(clear, 'cut', (p.bb.minX + p.bb.maxX) / 2, p.deck, (p.bb.minZ + p.bb.maxZ) / 2);
}
export const longPier = (p: Pier) => Math.hypot(p.bb.maxX - p.bb.minX, p.bb.maxZ - p.bb.minZ) > 300;

export function longAxis(r: Flat2) {
  let best = 0, dx = 1, dz = 0;
  for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], l = Math.hypot(ex, ez); if (l > best) { best = l; dx = ex / l; dz = ez / l; } }
  return [dx, dz];
}

/** One piece of a pier's edge. (ox, oz) points outward. */
export interface EdgePiece { x0: number; z0: number; x1: number; z1: number; xm: number; zm: number; len: number; railed: boolean }

/** Split one edge of a pier and decide which pieces carry a railing. The landward end stays open. */
export function edgePieces(L: Layout, clear: Clearance, p: Pier, i: number, ox: number, oz: number, coarse: boolean): EdgePiece[] {
  const r = p.ring, j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], len = Math.hypot(bx - ax, bz - az);
  const pieces = Math.max(1, Math.ceil(len / (coarse ? 12 : 4))), out: EdgePiece[] = [];
  for (let k = 0; k < pieces; k++) {
    const t0 = k / pieces, t1 = (k + 1) / pieces, tm = (t0 + t1) / 2;
    const xm = lerp(ax, bx, tm), zm = lerp(az, bz, tm);
    let railed = p.kind !== 'wharf';
    if (railed) {
      let shore = L.land(xm + ox * 1.2, zm + oz * 1.2) || L.land(xm, zm) || L.land(xm + ox * 3, zm + oz * 3);
      if (!shore) { const o = L.pierAt(xm + ox, zm + oz); if (o && o !== p) shore = true; }
      // short edges at the head of narrow jetties stay open for mooring
      if (shore || (len < 4.5 && len > 2 && !p.floating)) railed = false;
      else if (p.floating && (k + (i >> 1)) % 3 === 1) railed = false;
      else if (blocked(clear, 'props', xm, p.deck, zm, 0.5)) railed = false;
    }
    out.push({ x0: lerp(ax, bx, t0), z0: lerp(az, bz, t0), x1: lerp(ax, bx, t1), z1: lerp(az, bz, t1), xm, zm, len: len / pieces, railed });
  }
  return out;
}

/** Outward sign for the edges of a ring. */
export const outward = (r: Flat2) => (signedArea(r) < 0 ? 1 : -1);

/** Gangway from a floating pier up to the shore: foot (bx, bz), head (tx, tz) and half-width offset (hx, hz). */
export interface Gangway { bx: number; bz: number; tx: number; tz: number; hx: number; hz: number; y0: number; y1: number }

export function gangwayOf(L: Layout, p: Pier): Gangway | null {
  if (!p.floating) return null;
  const r = p.ring, n = r.length, [dx0, dz0] = longAxis(r);
  // head on the nearest stretch of quay; the ramp runs from there onto the deck, along the pier where it can
  let best: Gangway | null = null, score = Infinity;
  const heads: { x: number; z: number; top: number }[] = [];
  for (const { r: run, i } of L.segsIn(p.bb, 10)) {
    const o = run.st[i], q = run.st[(i + 1) % run.st.length];
    if (!q || Math.hypot(q.x - o.x, q.z - o.z) > 40) continue;
    const k = Math.max(1, Math.ceil(Math.hypot(q.x - o.x, q.z - o.z) / 3));
    for (let t = 0; t < k; t++) {
      const x = lerp(o.x + o.nx * 0.3, q.x + q.nx * 0.3, t / k), z = lerp(o.z + o.nz * 0.3, q.z + q.nz * 0.3, t / k);
      if (inRect(p.bb, x, z, 12)) heads.push({ x, z, top: lerp(o.top, q.top, t / k) });
    }
  }
  for (const slack of [1, 0.6]) { if (best) break; for (const h of heads) {
    const len = clamp((h.top - p.deck) * 3.5, 5, 10) * (slack < 1 ? 0.75 : 1);
    for (let a = 0; a < 24; a++) {
      const ang = Math.atan2(dz0, dx0) + (a / 24) * Math.PI * 2, ex = Math.cos(ang), ez = Math.sin(ang), hx = -ez * 0.8, hz = ex * 0.8;
      const bx = h.x + ex * len, bz = h.z + ez * len;
      const on = (t: number, s: number) => inRing(r, h.x + ex * t + hx * s * 1.6 * slack, h.z + ez * t + hz * s * 1.6 * slack);
      if (!on(len + 1.2, 0) || !on(len, 1) || !on(len, -1) || !on(len - 0.4 * len * slack, 1) || !on(len - 0.4 * len * slack, -1)) continue;
      // prefer ramps lying along the pier and close to one edge
      const skew = Math.abs(ex * dz0 - ez * dx0), c = skew * 6 + ringDist(r, bx, bz) + (inRing(r, h.x + ex * 2, h.z + ez * 2) ? 0 : 4);
      if (c < score) { score = c; best = { bx, bz, tx: h.x, tz: h.z, hx, hz, y0: p.deck, y1: h.top }; }
    }
  } }
  return best;
}
