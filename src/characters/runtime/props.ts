/** Plain stand-in props for sets that ship none. Node-safe. */
import { PROP } from '../../world/crowds/people/motion/body';
import { LAP_BAG, PROP_GRIPS } from '../../world/crowds/people/motion/props';
import { add, BIND, B_BAG, B_PHONE, B_UMBRELLA, B, cross, mul, type V3 } from '../../world/crowds/people/rig';
import { MAT, TINT, type CharacterPart, type CharMesh } from '../shared/format';

export type PropKind = NonNullable<CharacterPart['prop']>;
export const PROP_KINDS: PropKind[] = ['phone', 'cup', 'umbrella', 'bag', 'chopsticks', 'spoon', 'cleaver', 'ladle', 'cloth', 'lapBag'];
/** Prop for a clip's PROP id. */
export const propOf = (id: number): PropKind | null => (id === PROP.phone ? 'phone' : id === PROP.cup ? 'cup' : id === PROP.lapBag ? 'lapBag' : ((PROP_GRIPS[id]?.name as PropKind | undefined) ?? null));
/** How far the right fingers close around each prop. */
export const GRIP: Record<PropKind, number> = { phone: 0.55, cup: 0.8, umbrella: 1, bag: 0, chopsticks: 0.7, spoon: 0.7, cleaver: 1, ladle: 1, cloth: 0.3, lapBag: 0 };
/** Palette cells of the prop texture. */
export const PROP_COLORS = ['#1b1c1e', '#8d97a6', '#cfc8bb', '#7a5a40', '#8a8a8a', '#55585c', '#a8452f', '#b9bcc0', '#6f8fa8'];

class Soup {
  p: number[] = []; n: number[] = []; uv: number[] = []; j: number[] = []; inf: number[] = []; idx: number[] = [];
  v(p: number[], n: number[], cell: number, bone: number, mat: number, tint = 0) {
    this.p.push(...p); this.n.push(...n.map((c) => Math.round(c * 127)), 0);
    this.uv.push(((cell % 4) + 0.5) / 4, (Math.floor(cell / 4) + 0.5) / 4);
    this.j.push(bone, 0, 0, 0); this.inf.push(mat, tint, 0, 0);
    return this.p.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) {
    // Orient to agree with the stored normal.
    const P = (i: number) => this.p.slice(i * 3, i * 3 + 3), A = P(a), Bq = P(b), C = P(c);
    const e = Bq.map((x, k) => x - A[k]!), f = C.map((x, k) => x - A[k]!);
    const g = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
    const s = g[0]! * this.n[a * 4]! + g[1]! * this.n[a * 4 + 1]! + g[2]! * this.n[a * 4 + 2]!;
    if (s >= 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }
  box(c: number[], h: number[], cell: number, bone: number, mat: number, tint = 0, front = cell) {
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => { const p = [...c]; p[ax] += s * h[ax]!; p[u] += i! * h[u]!; p[w] += k! * h[w]!; return this.v(p, n, ax === 2 && s > 0 ? front : cell, bone, mat, tint); });
      this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
    }
  }
  /** Box along frame (u = axis, v = face), half sizes along axis, face and side. */
  bar(c: V3, u: V3, v: V3, h: V3, cell: number, bone: number, mat: number) {
    const F = [u, v, cross(u, v)];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const i = (ax + 1) % 3, k = (ax + 2) % 3, n = mul(F[ax]!, s), o = add(c, mul(F[ax]!, s * h[ax]!));
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => this.v(add(add(o, mul(F[i]!, x! * h[i]!)), mul(F[k]!, y! * h[k]!)), n, cell, bone, mat));
      this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
    }
  }
  /** Lathe of (radius, along) rows about axis `ax`. */
  lathe(c: number[], ax: number, rows: [number, number][], seg: number, cell: number, bone: number, mat: number, tint = 0, inward = false) {
    const u = (ax + 1) % 3, w = (ax + 2) % 3, start = this.p.length / 3;
    rows.forEach(([r, t], i) => {
      const a = rows[Math.max(0, i - 1)]!, b = rows[Math.min(rows.length - 1, i + 1)]!;
      let nr = b[1] - a[1], nt = a[0] - b[0]; const l = (Math.hypot(nr, nt) || 1) * (inward ? -1 : 1); nr /= l; nt /= l;
      for (let k = 0; k <= seg; k++) {
        const th = (k / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), p = [...c], n = [0, 0, 0];
        p[ax] += t; p[u] += r * cs; p[w] += r * sn; n[ax] = nt; n[u] = nr * cs; n[w] = nr * sn;
        this.v(p, n, cell, bone, mat, tint);
      }
    });
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < seg; k++) { const a = start + i * (seg + 1) + k; this.quad(a, a + 1, a + seg + 2, a + seg + 1); }
  }
  done(): CharMesh {
    const count = this.p.length / 3, weights = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) weights[i * 4] = 255;
    return { count, position: new Float32Array(this.p), normal: new Int8Array(this.n), uv: new Float32Array(this.uv), joints: new Uint8Array(this.j), weights, info: new Uint8Array(this.inf), index: new Uint32Array(this.idx) };
  }
}

export function builtinProp(kind: PropKind): { mesh: CharMesh; part: CharacterPart } {
  const s = new Soup(), part: CharacterPart = { id: `builtin-${kind}`, slot: 'prop', prop: kind, lods: {} };
  if (kind === 'phone') s.box([0, 0.04, 0], [0.036, 0.075, 0.0045], 0, B_PHONE, MAT.hard, 0, 1);
  else if (kind === 'cup') {
    const w = BIND[B.handR]!, c = [w[0] - 0.045, w[1] - 0.08, w[2]];
    // Rows run along +Z; the rim is at -Z.
    s.lathe(c, 2, [[0.001, -0.055], [0.04, -0.06], [0.038, -0.03]], 12, 2, B.handR, MAT.hard);
    s.lathe(c, 2, [[0.038, -0.03], [0.034, 0.015]], 12, 3, B.handR, MAT.cloth);
    s.lathe(c, 2, [[0.034, 0.015], [0.03, 0.06], [0.001, 0.06]], 12, 2, B.handR, MAT.hard);
  } else if (kind === 'umbrella') {
    const rows: [number, number][] = [[0.5, 0.72], [0.42, 0.8], [0.3, 0.87], [0.15, 0.92], [0.001, 0.95]];
    s.lathe([0, 0, 0], 1, rows, 16, 4, B_UMBRELLA, MAT.cloth, TINT.bag);
    s.lathe([0, 0, 0], 1, rows.map(([r, t]) => [r, t - 0.005]), 16, 4, B_UMBRELLA, MAT.cloth, TINT.bag, true);
    s.lathe([0, 0, 0], 1, [[0.006, -0.1], [0.006, 1.0]], 6, 5, B_UMBRELLA, MAT.metal);
    s.lathe([0, 0, 0], 1, [[0.001, -0.1], [0.013, -0.1], [0.013, 0.05], [0.001, 0.05]], 8, 0, B_UMBRELLA, MAT.hard);
    part.tintBase = { bag: PROP_COLORS[4] };
  } else if (kind === 'lapBag') {
    const [x, y, z] = LAP_BAG.at, [hx, hy, hz] = LAP_BAG.half;
    // A soft body with rounded corners: a lathe squared off and stretched.
    const soft = (c: number[], h: number[], cell: number, tint: number) => {
      const from = s.p.length, sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6;
      s.lathe(c, 1, [[0.001, -1], [0.85, -1], [0.98, -0.9], [1, -0.6], [1, 0.3], [0.94, 0.7], [0.78, 0.92], [0.5, 1], [0.001, 1]], 20, cell, B.pelvis, MAT.cloth, tint);
      for (let i = from; i < s.p.length; i += 3) {
        const dx = s.p[i]! - c[0]!, dz = s.p[i + 2]! - c[2]!, r = Math.hypot(dx, dz) || 1;
        s.p[i] = c[0]! + sq(dx / r) * r * h[0]!; s.p[i + 1] = c[1]! + (s.p[i + 1]! - c[1]!) * h[1]!; s.p[i + 2] = c[2]! + sq(dz / r) * r * h[2]!;
      }
    };
    soft([x, y, z], [hx, hy, hz], 4, TINT.bag);
    soft([x, y - hy * 0.45, z - hz * 0.9], [hx * 0.72, hy * 0.4, 0.025], 5, 0);
    s.box([x, y + hy, z], [0.04, 0.012, 0.012], 0, B.pelvis, MAT.cloth);
    part.tintBase = { bag: PROP_COLORS[4] };
  } else if (kind !== 'bag') {
    const g = PROP_GRIPS[PROP[kind]]!, side = cross(g.axis, g.face), back = g.reach - g.length;
    const bar = (t0: number, t1: number, hv: number, hw: number, cell: number, mat: number = MAT.hard, dv = 0, dw = 0) =>
      s.bar(add(add(add(g.grip, mul(g.axis, (t0 + t1) / 2)), mul(g.face, dv)), mul(side, dw)), g.axis, g.face, [(t1 - t0) / 2, hv, hw], cell, B.handR, mat);
    if (kind === 'chopsticks') { bar(back, g.reach, 0.0035, 0.0035, 6); bar(back, g.reach, 0.0035, 0.0035, 6, MAT.hard, -0.012); }
    else if (kind === 'spoon') { bar(back, g.reach - 0.04, 0.003, 0.006, 7, MAT.metal); bar(g.reach - 0.045, g.reach + 0.01, 0.005, 0.017, 7, MAT.metal); }
    else if (kind === 'cleaver') { bar(back, 0.05, 0.013, 0.011, 3); bar(0.05, back + g.length, 0.045, 0.002, 7, MAT.metal, 0.03); }
    else if (kind === 'ladle') { bar(back, 0.08, 0.012, 0.012, 3); bar(0.08, g.reach - 0.04, 0.005, 0.006, 7, MAT.metal); bar(g.reach - 0.05, g.reach + 0.04, 0.02, 0.045, 7, MAT.metal, -0.015); }
    else bar(-0.07, 0.09, 0.008, 0.07, 8, MAT.cloth, 0.02);
  } else {
    s.box([0, -0.28, 0], [0.05, 0.14, 0.15], 4, B_BAG, MAT.leather, TINT.bag);
    for (const z of [-0.05, 0.05]) s.box([0, -0.07, z], [0.006, 0.075, 0.008], 4, B_BAG, MAT.leather, TINT.bag);
    s.box([0, 0, 0], [0.008, 0.008, 0.058], 4, B_BAG, MAT.leather, TINT.bag);
    part.tintBase = { bag: PROP_COLORS[4] };
  }
  return { mesh: s.done(), part };
}
