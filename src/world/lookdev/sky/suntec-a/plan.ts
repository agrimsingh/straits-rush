// Massing of the Suntec City towers, squared up from the mapped footprints.
import type { BuildingInfo } from '../../../buildings/api';

export type P2 = [number, number];
export const TOWERS = ['w46595146', 'w46595147', 'w46595148', 'w102938119', 'w46595145'];
/** The Fountain of Wealth, which every tower faces. */
export const FOUNTAIN: P2 = [659, -1301];

/** A corner cut away along a diagonal: `sx`, `sz` pick the corner, `cx`, `cz` are the lengths removed. */
export interface Cut { sx: number; sz: number; cx: number; cz: number }
export interface Plan {
  id: string; n: number; x: number; y: number; z: number;
  /** Rotation about +Y of the local frame. */
  rot: number;
  hw: number; hd: number; h: number;
  /** Corner cut from the middle tier up, and the opposite one cut only in the top tier. */
  low?: Cut; high?: Cut;
  /** Direction of the fountain in the local frame. */
  face: P2;
}

export function planOf(b: BuildingInfo): Plan {
  const f = b.footprint as P2[];
  let cx = 0, cz = 0;
  for (const p of f) { cx += p[0] / f.length; cz += p[1] / f.length; }
  let ax = f[1][0] - f[0][0], az = f[1][1] - f[0][1];
  const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
  const loc = (p: readonly number[]): P2 => [(p[0] - cx) * ax + (p[1] - cz) * az, -(p[0] - cx) * az + (p[1] - cz) * ax];
  const L = f.map(loc);
  const hw = L.reduce((s, p) => s + Math.abs(p[0]), 0) / L.length, hd = L.reduce((s, p) => s + Math.abs(p[1]), 0) / L.length;
  const cuts = (ring: readonly (readonly number[])[]): Cut[] => {
    const q = ring.map(loc), out: Cut[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (q.some((p) => Math.hypot(p[0] - sx * hw, p[1] - sz * hd) < 3)) continue;
      const near = (a: number, s: number) => q.filter((p) => Math.abs(p[1 - a] - s) < 3).map((p) => p[a] * (a ? sz : sx));
      out.push({ sx, sz, cx: hw - Math.max(...near(0, sz * hd)), cz: hd - Math.max(...near(1, sx * hw)) });
    }
    return out;
  };
  const parts = [...b.parts].sort((a, c) => a.maxY - c.maxY);
  const fd = loc(FOUNTAIN), fl = Math.hypot(fd[0], fd[1]) || 1;
  const plan: Plan = { id: b.id, n: Number(b.name?.match(/(\d)\s*$/)?.[1] ?? 0), x: cx, y: b.groundY, z: cz, rot: Math.atan2(-az, ax), hw, hd, h: b.height, face: [fd[0] / fl, fd[1] / fl] };
  if (parts.length >= 3) {
    const mid = cuts(parts[1].footprint), top = cuts(parts[parts.length - 1].footprint);
    plan.low = mid[0];
    plan.high = top.find((c) => !plan.low || c.sx !== plan.low.sx || c.sz !== plan.low.sz);
  }
  return plan;
}

/** Outline of the plan with the given corners removed. */
export function outline(p: Plan, cuts: Cut[]): P2[] {
  const out: P2[] = [];
  const C: P2[] = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  C.forEach(([sx, sz], i) => {
    const c = cuts.find((k) => k.sx === sx && k.sz === sz), X = sx * p.hw, Z = sz * p.hd;
    if (!c) { out.push([X, Z]); return; }
    const onX: P2 = [X - sx * c.cx, Z], onZ: P2 = [X, Z - sz * c.cz];
    if (i % 2 === 0) out.push(onZ, onX); else out.push(onX, onZ);
  });
  return out;
}
