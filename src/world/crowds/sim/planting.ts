/** Ground taken by trunks, shrubs, hedges and beds, read from the vegetation service. */

export interface Plant { x: number; y: number; z: number; r: number; tall: boolean; trunk: boolean; shade: number }
type Each = (p: Plant) => void;

/** Visits every drawn plant whose centre lies in the box. */
export type PlantSource = (x0: number, z0: number, x1: number, z1: number, f: Each) => void;

export function plantSource(v: any): PlantSource | undefined {
  if (!v) return undefined;
  const out: Plant = { x: 0, y: 0, z: 0, r: 0, tall: false, trunk: false, shade: 0 };
  const emit = (info: any, x: number, y: number, z: number, c: number, s: number, scale: number, spread: number, f: Each) => {
    if (!info || info.kind === 'climber') return;
    const h = info.height * scale, crown = (info.crown / 2) * scale * spread;
    out.x = x; out.y = y; out.z = z; out.trunk = false; out.shade = 0;
    if (info.kind === 'tree' || info.kind === 'palm') {
      out.trunk = true; out.tall = true; out.shade = crown;
      // Low, bushy species fill the space around them; big trees flare at the roots.
      out.r = h < 8.5 ? Math.max(0.8, crown * 0.8) : Math.max(0.5, (info.trunk / 2) * scale * 2.2) + (crown > 8 ? 0.5 : 0.2);
      f(out); return;
    }
    out.r = Math.max(0.35, crown * 0.95); out.tall = h > 1.15 && info.kind !== 'groundcover';
    const len = (info.length || 0) * scale;
    if (len > out.r * 2) {
      const n = Math.ceil(len / out.r);
      for (let k = 0; k <= n; k++) { const u = (k / n - 0.5) * (len - out.r); out.x = x + c * u; out.z = z - s * u; f(out); }
    } else f(out);
  };
  const field = () => { const q = v.query?.current; return q?.d?.sp && typeof q.forCells === 'function' && Array.isArray(v.SPECIES_IDS) ? q : null; };
  if (typeof v.trunksNear !== 'function' && !field()) return undefined;
  return (x0, z0, x1, z1, f) => {
    try {
      const F = field();
      if (F) {
        F.sync?.();
        const d = F.d, ids = v.SPECIES_IDS, S = v.SPECIES;
        const one = (i: number) => {
          const x = d.x[i], z = d.z[i], sp = d.sp[i];
          if (x < x0 || x > x1 || z < z0 || z > z1 || d.cleared[i] || (F.drawn && !F.drawn[sp])) return;
          emit(S[ids[sp]], x, d.y[i], z, d.cos[i], d.sin[i], d.scale[i], d.spread[i], f);
        };
        F.forCells(x0, z0, x1, z1, (c: any) => { for (let i = c.start; i < c.end; i++) one(i); if (c.extra) for (const i of c.extra) one(i); });
        return;
      }
      // Without the field, fall back to trunks and hand-placed plants.
      for (const t of v.trunksNear?.((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2) ?? []) {
        out.x = t.x; out.y = t.y; out.z = t.z; out.r = (t.radius || 0.3) * 2 + 0.4; out.tall = out.trunk = true; out.shade = 5; f(out);
      }
      for (const l of v.registry?.plants ?? []) for (const p of l) {
        const info = v.SPECIES?.[p.species];
        if (info && info.kind !== 'tree' && info.kind !== 'palm' && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) emit(info, p.x, p.y, p.z, Math.cos(p.heading), Math.sin(p.heading), p.scale, p.spread, f);
      }
    } catch { /* vegetation unavailable; carry on without it */ }
  };
}

const RES = 0.5, W = 576;
/** Planting over one 256 m tile plus a 16 m margin. */
export class Planting {
  private a = new Uint8Array(W * W);
  private x0: number; private z0: number;
  constructor(src: PlantSource, tx: number, tz: number, ground: (x: number, z: number) => number) {
    this.x0 = tx * 256 - 16; this.z0 = tz * 256 - 16;
    src(this.x0 - 4, this.z0 - 4, this.x0 + 292, this.z0 + 292, (p) => {
      if (Math.abs(p.y - ground(p.x, p.z)) > 3) return;
      this.disc(p.x, p.z, p.r + 0.45, p.tall ? 3 : 1);
    });
  }
  private disc(x: number, z: number, r: number, v: number) {
    const cx = (x - this.x0) / RES, cz = (z - this.z0) / RES, R = r / RES;
    const i0 = Math.max(0, Math.floor(cx - R)), i1 = Math.min(W - 1, Math.ceil(cx + R)), j1 = Math.min(W - 1, Math.ceil(cz + R));
    for (let j = Math.max(0, Math.floor(cz - R)); j <= j1; j++) for (let i = i0; i <= i1; i++) if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 <= R * R) this.a[j * W + i] |= v;
  }
  /** 0 clear, 1 low planting, 3 planting that hides a person. */
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / RES), j = Math.floor((z - this.z0) / RES);
    return i < 0 || j < 0 || i >= W || j >= W ? 0 : this.a[j * W + i];
  }
}

/** Whether planting occupies a standing spot, over one small box. */
export function plantedIn(src: PlantSource, x0: number, z0: number, x1: number, z1: number) {
  const cells = new Map<number, number[]>();
  src(x0 - 6, z0 - 6, x1 + 6, z1 + 6, (p) => {
    const r = p.r + 0.25;
    for (let i = Math.floor((p.x - r) / 4); i <= Math.floor((p.x + r) / 4); i++) for (let j = Math.floor((p.z - r) / 4); j <= Math.floor((p.z + r) / 4); j++) {
      const k = i * 65536 + j; let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(p.x, p.y, p.z, r * r);
    }
  });
  return (x: number, y: number, z: number) => {
    const l = cells.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4));
    if (l) for (let q = 0; q < l.length; q += 4) if ((l[q] - x) ** 2 + (l[q + 2] - z) ** 2 < l[q + 3] && Math.abs(l[q + 1] - y) < 2) return true;
    return false;
  };
}
