/** Builds the three LODs and the shared texture atlas of a suited human. */
import * as THREE from 'three';
import { BONE_POS } from '../../../core/fit';
import type { ExtraBone } from '../../../core/rig';
import type { BoneOpts } from '../pack';
import type { HumanSpec } from '../spec';
import { WRISTS } from '../hands';
import { makeBody, type Occluder } from './body';
import { handBones, makeBoots, makeHands } from './extremities';
import { makeHelmet } from './helmet';
import { MeshBuilder, V, sm, type MeshData, type Patch, type Rect, type Texel } from './mesh';
import { setAA, type RGB } from './paint';
import { resolve } from './resolve';

export const TRI_BUDGET = [23500, 4900, 1180], LITE_BUDGET = [12000, 4000, 1100];
const RES = 1024, PAD = 4;

export interface Atlas { size: number; albedo: Uint8Array; normal: Uint8Array; orm: Uint8Array }
export interface Generated { lods: MeshData[]; bones: ExtraBone[]; boneOpts: BoneOpts; atlas: () => Atlas }

/** Bottom-left rectangle packing, scaled to fill the atlas. */
function pack(items: { w: number; h: number; set: (r: Rect) => void }[]) {
  const attempt = (list: typeof items, k: number) => {
    const placed: Rect[] = [], out = new Map<(typeof items)[0], Rect>();
    const pts: [number, number][] = [[0, 0]];
    for (const it of list) {
      const w = Math.max(0.02, it.w * k), h = Math.max(0.02, it.h * k);
      let best: Rect | null = null, bs = 1e9;
      for (const [x, y] of pts) {
        if (x + w > 1 || y + h > 1) continue;
        const sc = y + h + x * 0.5;
        if (sc >= bs || placed.some((p) => x < p[0] + p[2] - 1e-6 && x + w > p[0] + 1e-6 && y < p[1] + p[3] - 1e-6 && y + h > p[1] + 1e-6)) continue;
        best = [x, y, w, h]; bs = sc;
      }
      if (!best) return null;
      placed.push(best); out.set(it, best);
      const [x, y] = best;
      pts.push([x + w, y], [x, y + h]);
      pts.push([0, y + h], [x + w, 0]);
      for (const p of placed) pts.push([x + w, p[1] + p[3]], [p[0] + p[2], y + h]);
    }
    return out;
  };
  let bestK = 0, best: Map<(typeof items)[0], Rect> | null = null;
  for (const key of [(i: typeof items[0]) => i.w * i.h, (i: typeof items[0]) => Math.max(i.w, i.h), (i: typeof items[0]) => i.h]) {
    const list = [...items].sort((a, b) => key(b) - key(a));
    let lo = bestK || 0.2, hi = 1.4;
    if (bestK && !attempt(list, lo)) continue;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, r = attempt(list, m); if (r) { lo = m; bestK = m; best = r; } else hi = m; }
  }
  for (const [it, r] of best!) it.set(r);
}

export function generate(spec: HumanSpec): Generated {
  const R = resolve(spec);
  const body = makeBody(R), helm = makeHelmet(R);
  const patches: Patch[] = [...body.patches, ...makeHands(R), ...makeBoots(R), ...helm.patches];

  const sw: Record<string, [RGB, number, number]> = {
    rubber: [[0.07, 0.07, 0.075], 0.6, 0], liner: [[0.12, 0.12, 0.13], 0.95, 0], plastic: [[0.11, 0.115, 0.12], 0.4, 0.1], metal: [[0.62, 0.63, 0.65], 0.3, 1],
    accent: [R.helmet.panel, 0.35, 0.1], trim: [R.helmet.trim, 0.3, 0.8], jedge: [R.suit.jacket ?? R.suit.base, 0.5, 0], glove: [R.gloves.base, 0.6, 0], spoiler: [R.helmet.spoilerColor, 0.4, 0.1],
  };
  const swKeys = Object.keys(sw), swRect = {} as Record<string, Rect>;
  const items = patches.filter((p) => !p.swatch && !p.shareWith).map((p) => ({ w: p.size![0] * (p.density ?? 1), h: p.size![1] * (p.density ?? 1), set: (r: Rect) => { p.rect = r; } }));
  items.push({ w: 0.03 * swKeys.length, h: 0.03, set: (r) => swKeys.forEach((k, i) => { swRect[k] = [r[0] + (r[2] * i) / swKeys.length, r[1], r[2] / swKeys.length, r[3]]; }) });
  pack(items);
  const inset = (r: Rect): Rect => [r[0] + r[2] * 0.25 - PAD / RES, r[1] + r[3] * 0.25 - PAD / RES, r[2] * 0.5 + (2 * PAD) / RES, r[3] * 0.5 + (2 * PAD) / RES];
  for (const p of patches) { if (p.swatch) p.rect = inset(swRect[p.swatch]); else if (p.shareWith) p.rect = p.shareWith.rect; }

  // ---- occluders (mirrored for both sides) ----
  const occ: Occluder[] = [];
  const O = (x: number, y: number, z: number, r: number, k = 1) => occ.push({ c: V(x, y, z), r: V(r, r, r), k });
  for (const o of body.occ) occ.push(o, { ...o, c: V(-o.c.x, o.c.y, o.c.z) });
  const g = R.build.girth;
  for (const y of [0.4, 0.48, 0.56, 0.64, 0.72]) for (const x of [-0.05, 0.05]) O(x, y, 0.19, 0.095 * g, 0.8);
  O(0, helm.C.y + 0.02, helm.C.z, 0.135, 1.1); O(0, helm.C.y - 0.08, helm.C.z - 0.06, 0.08, 0.8);
  O(0.19, 0.6, -0.22, 0.035); O(-0.19, 0.6, -0.22, 0.035);
  const d = V(0, 0, 0);
  const ao = (p: THREE.Vector3, n: THREE.Vector3) => {
    let o = 0;
    for (const s of occ) {
      d.subVectors(s.c, p);
      const dist = d.length(), r = s.r.x;
      if (dist < r * 0.9 || dist > r * 5) continue;
      const cs = d.dot(n) / dist;
      if (cs <= 0) continue;
      o += cs * (r / dist) ** 2 * s.k * 0.55;
    }
    // Seat and backrest.
    o += 0.35 * sm(0.4, 0.3, p.y) * (p.z > -0.05 ? 1 : 0.3);
    const backZ = 0.33 + (p.y - 0.34) * 0.2;
    o += 0.15 * sm(0.12, 0.0, backZ - p.z) * sm(0.85, 0.7, p.y);
    o += 0.12 * Math.max(0, -n.y);
    return Math.max(0.25, 1 - o);
  };

  const lods: MeshData[] = [];
  const budget = R.lite ? LITE_BUDGET : TRI_BUDGET;
  [R.lite ? 0.75 : 1, 0.47, 0.27].forEach((q, l) => {
    let m: MeshData;
    for (;;) {
      const mb = new MeshBuilder();
      for (const p of patches) mb.add(p, q, l, ao, PAD / RES);
      m = mb.done();
      if (m.idx.length / 3 <= budget[l] || q < 0.1) break;
      q *= Math.sqrt(budget[l] / (m.idx.length / 3)) * 0.98;
    }
    lods.push(m);
  });

  const hb = handBones();
  const bones: ExtraBone[] = [];
  for (const s of ['L', 'R'] as const) {
    const el = V(...WRISTS[`foreArm${s}`]!).lerp(V(...WRISTS[`hand${s}`]!), 0.5);
    bones.push({ name: `twist${s}`, parent: `foreArm${s}`, pos: [el.x, el.y, el.z] }, { name: `shoulderHelper${s}`, parent: `clavicle${s}`, pos: BONE_POS[`upperArm${s}`] }, { name: `elbowHelper${s}`, parent: `upperArm${s}`, pos: WRISTS[`foreArm${s}`]! });
  }
  bones.push(...hb.bones, ...body.bones);
  const opts: Record<string, BoneOpts[string]> = { ...hb.opts };
  for (const b of body.bones) opts[b.name] = { dir: [0, -1, 0.1], stiffness: 1.2, damping: 1.3, wind: 0.5, maxAngle: 0.14 };
  return { lods, bones, boneOpts: opts, atlas: () => bake(patches, sw, swRect, R.lite ? 512 : RES) };
}

function bake(patches: Patch[], sw: Record<string, [RGB, number, number]>, swRect: Record<string, Rect>, N = RES): Atlas {
  const albedo = new Uint8Array(N * N * 3).fill(90), normal = new Uint8Array(N * N * 3), orm = new Uint8Array(N * N * 3);
  for (let i = 0; i < N * N; i++) { normal[i * 3] = 128; normal[i * 3 + 1] = 128; normal[i * 3 + 2] = 255; orm[i * 3] = 255; orm[i * 3 + 1] = 160; }
  const put = (a: Uint8Array, i: number, r: number, g: number, b: number) => {
    a[i * 3] = r < 0 ? 0 : r > 1 ? 255 : r * 255 + 0.5; a[i * 3 + 1] = g < 0 ? 0 : g > 1 ? 255 : g * 255 + 0.5; a[i * 3 + 2] = b < 0 ? 0 : b > 1 ? 255 : b * 255 + 0.5;
  };
  for (const k in sw) {
    const [x, y, w, h] = swRect[k].map((v) => Math.round(v * N)), [c, r, m] = sw[k];
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { put(albedo, j * N + i, ...c); put(orm, j * N + i, 1, r, m); }
  }
  const t = { p: V(0, 0, 0), n: V(0, 1, 0) } as Texel;
  for (const P of patches) {
    if (P.swatch || P.shareWith || !P.paint) continue;
    const [x0, y0, w, h] = P.rect!, W0 = Math.ceil(w * N), H0 = Math.ceil(h * N), X0 = Math.floor(x0 * N), Y0 = Math.floor(y0 * N);
    const pd = (PAD * N) / RES, iw = w * N - 2 * pd, ih = h * N - 2 * pd, ox = x0 * N + pd, oy = y0 * N + pd;
    const [W, H] = P.size!;
    setAA(Math.max(W / iw, H / ih));
    t.W = W; t.H = H;
    // Coarse position cache.
    const G = 32, grid: THREE.Vector3[] = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) grid.push(P.surf(i / G, j / G, V(0, 0, 0)));
    const hgt = new Float32Array(W0 * H0);
    for (let j = 0; j < H0; j++) for (let i = 0; i < W0; i++) {
      const px = X0 + i, py = Y0 + j;
      if (px >= N || py >= N) continue;
      let u = (px + 0.5 - ox) / iw, v = (py + 0.5 - oy) / ih;
      u = P.wrap ? ((u % 1) + 1) % 1 : Math.min(1, Math.max(0, u)); v = Math.min(1, Math.max(0, v));
      t.u = u; t.v = v; t.x = u * W; t.y = v * H;
      const fu = u * G, fv = v * G, iu = Math.min(G - 1, fu | 0), iv = Math.min(G - 1, fv | 0), a = fu - iu, b = fv - iv, q = iv * (G + 1) + iu;
      const A = grid[q], B = grid[q + 1], C = grid[q + G + 1], D = grid[q + G + 2];
      t.p.set((A.x * (1 - a) + B.x * a) * (1 - b) + (C.x * (1 - a) + D.x * a) * b, (A.y * (1 - a) + B.y * a) * (1 - b) + (C.y * (1 - a) + D.y * a) * b, (A.z * (1 - a) + B.z * a) * (1 - b) + (C.z * (1 - a) + D.z * a) * b);
      t.r = t.g = t.b = 0.5; t.rough = 0.7; t.metal = 0; t.ao = 1; t.h = 0;
      P.paint(t);
      hgt[j * W0 + i] = t.h;
      put(albedo, py * N + px, t.r, t.g, t.b); put(orm, py * N + px, t.ao, Math.max(0.05, t.rough), t.metal);
    }
    const sx = 1 / (2 * (W / iw)), sy = 1 / (2 * (H / ih));
    const at = (i: number, j: number) => hgt[Math.min(H0 - 1, Math.max(0, j)) * W0 + Math.min(W0 - 1, Math.max(0, i))];
    for (let j = 0; j < H0; j++) for (let i = 0; i < W0; i++) {
      const px = X0 + i, py = Y0 + j;
      if (px >= N || py >= N) continue;
      const nx = Math.max(-1.5, Math.min(1.5, -(at(i + 1, j) - at(i - 1, j)) * sx)), ny = Math.max(-1.5, Math.min(1.5, -(at(i, j + 1) - at(i, j - 1)) * sy));
      const l = 1 / Math.hypot(nx, ny, 1);
      put(normal, py * N + px, nx * l * 0.5 + 0.5, ny * l * 0.5 + 0.5, l * 0.5 + 0.5);
    }
  }
  return { size: N, albedo, normal, orm };
}
