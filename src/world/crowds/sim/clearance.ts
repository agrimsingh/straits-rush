/** Volumes kept free of pedestrians. */
import { inMask, makeMask, maskApplies, type Exclusion, type MaskDef } from '../../../core/masks';
import { trackOutline, type TrackDef, type TrackRuntime } from '../../../sim/trackTypes';
import { trackOf } from '../../../sim/track/adapter';
import { ALL_ZONES, clearanceMask, type ClearanceMask, type MaskQuery } from '../../../sim/track/clearance';
import { bounds, inRing, type Box, type R2 } from './geom';

export const MARGIN = 8, BELOW = 4, ABOVE = 12;

export function clearsFor(mode: string | undefined, def: Pick<TrackDef, 'layout' | 'inCity'> | undefined) {
  return !!def && mode !== 'freeroam' && mode !== 'lepak_cruise' && def.layout !== 'open' && def.inCity !== false;
}

/** Corridor around every route of the active track. Segments are bucketed on a 32 m grid. */
export class Corridor {
  private seg: number[] = []; // ax ay az bx by bz half
  private grid = new Map<number, number[]>();
  readonly masks: Exclusion[] = [];

  addLine(pts: { x: number; y: number; z: number; half: number }[]) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], h = Math.max(a.half, b.half), id = this.seg.length;
      this.seg.push(a.x, a.y, a.z, b.x, b.y, b.z, h);
      for (let gx = Math.floor((Math.min(a.x, b.x) - h) / 32); gx <= Math.floor((Math.max(a.x, b.x) + h) / 32); gx++)
        for (let gz = Math.floor((Math.min(a.z, b.z) - h) / 32); gz <= Math.floor((Math.max(a.z, b.z) + h) / 32); gz++) {
          const k = (gx + 4096) * 8192 + gz + 4096; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(id);
        }
    }
  }
  /** Whether any route passes within about `r` metres, at any height. */
  within(x: number, z: number, r: number) {
    const s = this.seg;
    for (let gx = Math.floor((x - r) / 32); gx <= Math.floor((x + r) / 32); gx++) for (let gz = Math.floor((z - r) / 32); gz <= Math.floor((z + r) / 32); gz++) {
      const l = this.grid.get((gx + 4096) * 8192 + gz + 4096);
      if (l) for (let i = 0; i < l.length; i += 3) { const o = l[i]; if ((s[o] - x) ** 2 + (s[o + 2] - z) ** 2 < (r + s[o + 6]) ** 2) return true; }
    }
    return false;
  }
  /** Points every `step` metres along all routes. */
  along(step: number) {
    const s = this.seg, out: { x: number; y: number; z: number }[] = [];
    let lx = 1e9, lz = 1e9;
    for (let o = 0; o < s.length; o += 7) {
      const n = Math.max(1, Math.ceil(Math.hypot(s[o + 3] - s[o], s[o + 5] - s[o + 2]) / step));
      for (let k = 0; k <= n; k++) {
        const x = s[o] + ((s[o + 3] - s[o]) * k) / n, z = s[o + 2] + ((s[o + 5] - s[o + 2]) * k) / n;
        if ((x - lx) ** 2 + (z - lz) ** 2 < step * step) continue;
        lx = x; lz = z; out.push({ x, y: s[o + 1], z });
      }
    }
    return out;
  }
  addMasks(ms: readonly MaskDef[] | undefined) {
    for (const m of ms ?? []) { const e = makeMask('race', m, ['props']); if (maskApplies(e, 'crowds')) this.masks.push(e); }
  }
  /** The track runtime's own clearance, when available. */
  track: ClearanceMask | null = null;
  private shape = { x: 0, z: 0, r: 0 };
  private q: MaskQuery = { layer: 'crowds', zones: ALL_ZONES, yMin: 0, yMax: 0 };
  private dq: MaskQuery = { zones: ['drive', 'interior'], yMin: 0, yMax: 0 };

  /** A negative `pad` of MARGIN tests only the driving surface. */
  has(x: number, y: number, z: number, pad = 0, masks = true): boolean {
    const T = this.track;
    if (T && masks) {
      const q = this.q; q.yMin = y - 1; q.yMax = y + 1.8;
      const ov = T.overrides.length ? T.override(x, z, q) : null;
      if (ov) return ov === 'suppress';
      this.shape.x = x; this.shape.z = z; this.shape.r = Math.max(0, pad);
      // The derived corridor below still covers the dressing margin, which carries no crowd intent.
      if (T.shouldSuppress(this.shape, q)) return true;
    }
    const l = this.grid.get((Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096), s = this.seg;
    if (l) for (let i = 0; i < l.length; i++) {
      const o = l[i], ax = s[o], az = s[o + 2], dx = s[o + 3] - ax, dz = s[o + 5] - az, L = dx * dx + dz * dz;
      let t = L > 0 ? ((x - ax) * dx + (z - az) * dz) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - ax - dx * t, ez = z - az - dz * t, h = s[o + 6] + pad;
      if (h <= 0 || ex * ex + ez * ez > h * h) continue;
      const ry = s[o + 1] + (s[o + 4] - s[o + 1]) * t;
      if (y >= ry - BELOW && y <= ry + ABOVE) return true;
    }
    if (masks) for (let i = 0; i < this.masks.length; i++) if (inMask(this.masks[i], x, z, y)) return true;
    return false;
  }
  /** Within `pad` of the barrier zone, or suppressed by the track. */
  nearBarrier(x: number, y: number, z: number, pad: number) {
    const T = this.track;
    if (!T) return this.has(x, y, z, pad + 2 - MARGIN);
    this.bq.yMin = y - 1; this.bq.yMax = y + 1.8;
    if (T.overrides.length && T.override(x, z, this.bq) === 'suppress') return true;
    return T.intersectsCircle(x, z, pad, this.bq);
  }
  /** Within `pad` of the driving surface, or suppressed by the track. Ignores the margin kept around barriers. */
  nearDrive(x: number, y: number, z: number, pad: number) {
    const T = this.track;
    if (!T) return this.nearBarrier(x, y, z, 0.3);
    this.bq.yMin = y - 1; this.bq.yMax = y + 1.8;
    if (T.overrides.length && T.override(x, z, this.bq) === 'suppress') return true;
    this.dq.yMin = y - 1; this.dq.yMax = y + 1.8;
    return T.intersectsCircle(x, z, pad, this.dq);
  }
  private bq: MaskQuery = { layer: 'crowds', yMin: 0, yMax: 0 };
  /** On the driving surface only, ignoring masks. */
  onSurface(x: number, y: number, z: number) {
    if (this.track) { this.dq.yMin = y - 1; this.dq.yMax = y + 1.8; return this.track.intersectsCircle(x, z, 0, this.dq); }
    return this.has(x, y, z, -MARGIN, false);
  }
}

export function corridorFor(t: TrackRuntime): Corridor {
  const c = new Corridor(), def = t.def;
  const fromDef = (r: { points: { x: number; y: number; z: number; width: number; shoulder?: number }[] }, loop: boolean) => {
    const p = r.points.map((q) => ({ x: q.x, y: q.y, z: q.z, half: (q.width || 0) / 2 + MARGIN }));
    if (loop && p.length > 2) p.push(p[0]);
    c.addLine(p);
  };
  let ok = false;
  try {
    for (const o of trackOutline(t, 5)) {
      const p = o.center.map((q, i) => ({ x: q.x, y: q.y, z: q.z, half: Math.hypot(o.left[i].x - q.x, o.left[i].z - q.z) + MARGIN }));
      if (p.every((q) => Number.isFinite(q.x + q.y + q.z + q.half))) { c.addLine(p); ok = ok || p.length > 1; }
    }
  } catch { ok = false; }
  if (!ok) fromDef(def.main, def.layout === 'circuit');
  // Authored lines too, so custom runtimes with odd mappings stay covered.
  for (const s of def.shortcuts ?? []) fromDef(s, false);
  for (const r of def.rails ?? []) c.addLine(r.points.map((q) => ({ x: q.x, y: q.y, z: q.z, half: (r.radius ?? 1) + MARGIN })));
  try { const tr = trackOf(t); if (tr) c.track = clearanceMask(tr); } catch { c.track = null; }
  // With the live mask, the simplified copies are redundant and would ignore keep overrides.
  if (!c.track) c.addMasks(def.masks);
  return c;
}

export interface ZoneVol { id: string; ring: R2; box: Box; minY: number; maxY: number }
export const zoneVol = (id: string, ring: R2, minY = -Infinity, maxY = Infinity): ZoneVol => ({ id, ring, box: bounds(ring), minY, maxY });
export function inZone(v: ZoneVol, x: number, y: number, z: number) {
  const b = v.box;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && y >= v.minY && y <= v.maxY && inRing(x, z, v.ring);
}
