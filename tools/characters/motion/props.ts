// Builds the utensil and tool props (ids 3-7) as shared prop parts in the character format.
// node tools/eval/lib/node.mjs tools/characters/motion/props.ts <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';
import { encodeMesh, FORMAT_VERSION, MAT, type CharMesh } from '../../../src/characters/shared/format';
import { bakeAnim, PROP, PROP_GRIPS, type PropGrip } from '../../../src/world/crowds/people/clips';
import { add, B, cross, dot, mul, norm, sub, type V3 } from '../../../src/world/crowds/people/rig';

/** Palette: sRGB, roughness, metalness, surface class. */
const PAL = {
  bamboo: [0xc9a36a, 0.6, 0, MAT.hard], lacquer: [0x7a2418, 0.35, 0, MAT.hard], china: [0xe9e6dc, 0.25, 0, MAT.hard], blue: [0x2f5d8a, 0.25, 0, MAT.hard],
  steel: [0xb4b8bc, 0.35, 1, MAT.metal], edge: [0xd8dadc, 0.25, 1, MAT.metal], wood: [0x5a3a24, 0.55, 0, MAT.hard], cloth: [0xc8b48a, 0.95, 0, MAT.cloth],
  stripe: [0xa8443a, 0.95, 0, MAT.cloth], dark: [0x3a3c40, 0.45, 1, MAT.metal],
} as const;
type Col = keyof typeof PAL;
const COLS = Object.keys(PAL) as Col[];
const CURL: Record<string, number> = { chopsticks: 0.7, spoon: 0.7, cleaver: 1, ladle: 1, cloth: 0.3 };

/** Mesh in a prop's own frame: a along the axis, f toward the face, s sideways. */
class Mesh {
  p: number[] = []; n: number[] = []; uv: number[] = []; info: number[] = []; idx: number[] = [];
  side: V3;
  constructor(readonly g: PropGrip, readonly seg: number) { this.side = cross(g.axis, g.face); }
  w(v: V3): V3 { return add(add(mul(this.g.axis, v[0]), mul(this.g.face, v[1])), mul(this.side, v[2])); }
  vert(v: V3, n: V3, c: Col) {
    const i = COLS.indexOf(c);
    this.p.push(...add(this.g.grip, this.w(v))); this.n.push(...norm(this.w(n)).map((x) => Math.round(x * 127)), 0);
    this.uv.push(((i % 4) + 0.5) / 4, (Math.floor(i / 4) + 0.5) / 4); this.info.push(PAL[c][3], 0, 0, 0);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    const P = (i: number) => this.p.slice(i * 3, i * 3 + 3) as V3, N = (i: number) => this.n.slice(i * 4, i * 4 + 3) as V3;
    const g = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    if (dot(g, g) < 1e-16) return;
    if (dot(g, add(add(N(a), N(b)), N(c))) >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  /** Smooth grid; normals from the surface, flipped by `flip`. */
  grid(nu: number, nv: number, at: (u: number, v: number) => V3, c: Col | ((u: number, v: number) => Col), flip = 1) {
    const o = this.p.length / 3, e = 0.01, cl = (x: number) => Math.max(0, Math.min(1, x));
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, uu = Math.max(0.02, Math.min(0.98, u));
      const n = cross(sub(at(cl(uu + e), v), at(cl(uu - e), v)), sub(at(uu, cl(v + e)), at(uu, cl(v - e))));
      this.vert(at(u, v), mul(n, flip), typeof c === 'string' ? c : c(u, v));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = o + i * (nv + 1) + j, b = a + nv + 1; this.tri(a, b, b + 1); this.tri(a, b + 1, a + 1); }
  }
  /** Tube through (a, f, s, half width in f, half width in s) stations. */
  tube(st: [number, number, number, number, number][], c: Col) {
    const at = (u: number, v: number): V3 => {
      const x = u * (st.length - 1), i = Math.min(st.length - 2, Math.floor(x)), t = x - i, A = st[i]!, Bq = st[i + 1]!;
      const m = (k: number) => A[k]! + (Bq[k]! - A[k]!) * t, th = v * Math.PI * 2;
      return [m(0), m(1) + m(3) * Math.cos(th), m(2) + m(4) * Math.sin(th)];
    };
    this.grid(st.length - 1, this.seg, at, c, -1);
  }
  /** Open bowl centred at `c`, opening toward +f. */
  bowl(c: V3, ra: number, rs: number, depth: number, col: Col, wall = 0.002) {
    const rings = Math.max(3, this.seg >> 1), seg = this.seg + 4;
    const at = (k: number) => (u: number, v: number): V3 => {
      const r = Math.max(0.02, Math.sin(u * Math.PI * 0.5)), th = v * Math.PI * 2;
      return [c[0] + (ra + k) * r * Math.cos(th), c[1] - (depth + k) * Math.cos(u * Math.PI * 0.5), c[2] + (rs + k) * r * Math.sin(th)];
    };
    this.grid(rings, seg, at(0), col, 1);
    this.grid(rings, seg, at(wall), col, -1);
  }
  done(): CharMesh {
    const count = this.p.length / 3, joints = new Uint8Array(count * 4), weights = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) { joints[i * 4] = B.handR; weights[i * 4] = 255; }
    return { count, position: new Float32Array(this.p), normal: new Int8Array(this.n), uv: new Float32Array(this.uv), joints, weights, info: new Uint8Array(this.info), index: new Uint32Array(this.idx) };
  }
}

const BUILD: Record<number, (m: Mesh, hi: boolean) => void> = {
  [PROP.chopsticks]: (m, hi) => {
    const k = hi ? 1 : 1.5; // slightly thicker far away so they stay visible
    for (const [t0, t1] of [[0.004, 0.016], [-0.004, -0.012]] as const) {
      const st = (a: number, r: number): [number, number, number, number, number] => [a, t0 + ((t1 - t0) * (0.08 - a)) / 0.22, 0, r * k, r * k];
      m.tube([st(-0.14, 0.0005), st(-0.139, 0.004), st(-0.09, 0.0038)], 'lacquer');
      m.tube([st(-0.09, 0.0038), st(0.079, 0.0018), st(0.08, 0.0004)], 'bamboo');
    }
  },
  [PROP.spoon]: (m) => {
    m.tube([[-0.06, 0.012, 0, 0.001, 0.002], [-0.058, 0.012, 0, 0.004, 0.008], [0.0, 0.004, 0, 0.0035, 0.007], [0.04, 0.0, 0, 0.004, 0.01]], 'china');
    m.bowl([0.062, 0.008, 0], 0.03, 0.02, 0.016, 'china', 0.003);
    m.tube([[-0.05, 0.011, 0, 0.0045, 0.0084], [-0.04, 0.01, 0, 0.0044, 0.0083]], 'blue');
  },
  [PROP.cleaver]: (m) => {
    m.tube([[-0.06, 0, 0, 0.002, 0.002], [-0.058, 0, 0, 0.015, 0.012], [0.04, 0, 0, 0.013, 0.011]], 'wood');
    m.tube([[0.04, 0, 0, 0.014, 0.012], [0.058, 0, 0, 0.014, 0.012]], 'dark');
    // Blade: thick spine, thin edge.
    const a0 = 0.056, a1 = 0.24, top = -0.014, bot = 0.076;
    for (const s of [-1, 1]) {
      m.grid(1, 1, (u, v) => [a0 + (a1 - a0) * u, top + (bot - 0.012 - top) * v, s * (0.0018 - 0.001 * v)], 'steel', s);
      m.grid(1, 1, (u, v) => [a0 + (a1 - a0) * u, bot - 0.012 + 0.012 * v, s * 0.0008 * (1 - v)], 'edge', s);
    }
    m.grid(1, 1, (u, v) => [a0 + (a1 - a0) * u, top, 0.0018 * (2 * v - 1)], 'dark', 1);
    for (const [a, d] of [[a0, -1], [a1, 1]] as const) m.grid(1, 1, (u, v) => [a, top + (bot - top) * u, 0.0018 * (1 - u) * (2 * v - 1)], 'steel', d);
  },
  [PROP.ladle]: (m) => {
    m.tube([[-0.06, 0, 0, 0.002, 0.002], [-0.058, 0, 0, 0.013, 0.013], [0.07, 0, 0, 0.012, 0.012], [0.072, 0, 0, 0.006, 0.006]], 'wood');
    m.tube([[0.07, 0, 0, 0.005, 0.005], [0.25, 0.005, 0, 0.005, 0.005]], 'steel');
    m.bowl([0.29, 0.012, 0], 0.045, 0.045, 0.04, 'steel', 0.002);
  },
  [PROP.cloth]: (m, hi) => {
    const n = hi ? 10 : 4;
    const at = (off: number) => (u: number, v: number): V3 => {
      const a = (u - 0.5) * 0.18, s = (v - 0.5) * 0.15, r = Math.hypot(u - 0.5, v - 0.5);
      return [a, 0.012 + off - 0.012 * Math.max(0, 1 - r * 2.5) - 0.003 * Math.sin(u * 14 + v * 9), s];
    };
    const col = (u: number): Col => ((u > 0.08 && u < 0.22) || (u > 0.78 && u < 0.92) ? 'stripe' : 'cloth');
    m.grid(n, n, at(0), col, -1); m.grid(n, n, at(0.006), col, 1);
  },
};

function png(px: (x: number, y: number) => number[], N = 32) {
  const raw = Buffer.alloc((N * 4 + 1) * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) raw.set(px(x, y), y * (N * 4 + 1) + 1 + x * 4);
  const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const h = Buffer.alloc(13); h.writeUInt32BE(N, 0); h.writeUInt32BE(N, 4); h[8] = 8; h[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export default function main(args: string[]) {
  const out = args[0] ?? 'out/motion-props';
  mkdirSync(out, { recursive: true });
  const cell = (x: number, y: number) => PAL[COLS[(x >> 3) + (y >> 3) * 4] ?? 'dark'];
  writeFileSync(join(out, 'props_a.png'), png((x, y) => { const c = cell(x, y)[0]; return [c >> 16, (c >> 8) & 255, c & 255, 255]; }));
  writeFileSync(join(out, 'props_o.png'), png((x, y) => { const c = cell(x, y); return [255, Math.round(c[1] * 255), c[2] * 255, 255]; }));
  const bank = bakeAnim(), r3 = (v: V3) => v.map((x) => +x.toFixed(4));
  const parts = [], ids: Record<number, unknown> = {};
  for (const g of Object.values(PROP_GRIPS)) {
    const lods: Record<string, unknown> = {};
    for (const [lod, seg] of [['near', 10], ['mid', 5]] as const) {
      const m = new Mesh(g, seg); BUILD[g.id]!(m, lod === 'near');
      const mesh = m.done(), file = `${g.name}.${lod}.bin`;
      writeFileSync(join(out, file), new Uint8Array(encodeMesh(mesh)));
      lods[lod] = { mesh: file, tex: 'motion-props', tris: mesh.index.length / 3 };
    }
    parts.push({ id: `motion-${g.name}`, slot: 'prop', prop: g.name, lods });
    ids[g.id] = { prop: g.name, part: `motion-${g.name}`, bone: g.bone, boneIndex: B.handR, curlR: CURL[g.name], grip: r3(g.grip), axis: r3(g.axis), face: r3(g.face), reach: g.reach,
      clips: Object.values(bank.clips).filter((c) => c.prop === g.id).map((c) => c.name) };
    console.log(g.name, JSON.stringify(lods));
  }
  writeFileSync(join(out, 'set.json'), JSON.stringify({ format: 'characters', version: FORMAT_VERSION, id: 'motion-props', textures: { 'motion-props': { albedo: 'props_a.png', orm: 'props_o.png' } }, parts, characters: [] }, null, 1));
  writeFileSync(join(out, 'prop-ids.json'), JSON.stringify(ids, null, 1));
}
