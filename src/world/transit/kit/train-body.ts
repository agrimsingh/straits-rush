/** Exterior shell, underframe, gangways and door leaves. */
import type { UV } from './atlas';
import { P, setLight, type MeshArrays, type Surf, type V3 } from './mesh';
import { Geo, lerp, range, rrect, type V2 } from './train-geo';
import { CAV_IN, CAV_OUT, EAVE, GANG_H, GANG_W, SKIRT, WIN_HALF, WIN_Y0, WIN_Y1, glazing, mat, outX, roofHalf } from './train-shell';
import { CAR, DOORS, DOOR_H, DOOR_W, HALF_W } from './stock';
import type { StockStyle } from './train';
import { SIX, bayDetail } from './train-types';

/** Horizontal livery stripes of the lower body: [top y, colour]. */
function livery(st: StockStyle): [number, Surf][] {
  if (SIX[st.id]) return SIX[st.id].livery;
  const body: Surf = { c: st.body, r: 0.3 }, band: Surf = { c: st.band, r: 0.3 }, dark: Surf = { c: st.band2, p: P.glassDark, r: 0.22 };
  return st.id === 'c951'
    ? [[-0.2, mat.under], [0.5, body], [0.53, dark], [0.64, band], [0.67, body], [0.685, dark], [WIN_Y0 - 0.08, body]]
    : [[-0.16, mat.under], [0.5, band], [WIN_Y0 - 0.08, body]];
}
const BELT0 = WIN_Y0 - 0.08, BELT1 = WIN_Y1 + 0.07;

export function buildShell(b: Geo, g: Geo, st: StockStyle, zA: number, zB: number, cab: number, lod: number, fade?: UV) {
  const dt = st.id === 'c951', seg = lod ? 1 : 4, six = SIX[st.id];
  const body: Surf = { c: st.body, r: 0.3 }, mask: Surf = { c: st.band2, p: P.glassDark, r: 0.16 };
  const belt = six?.belt ?? (dt ? mask : body), brow = six?.brow ?? belt;
  const glass = glazing(0x18242a, st.id === 'c751a' ? 0.5 : 0.4);
  const edges = [zA, ...DOORS.flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), zB];
  const stripes = livery(st);
  b.ext(() => {
    for (const s of [-1, 1]) {
      const at = (y: number): V2 => [s * outX(y), y];
      const strip = (f: Surf, y0: number, y1: number, a: number, c: number) => {
        const ys = y0 < 0.12 && y1 > 0.12 ? [y0, 0.12, y1] : [y0, y1];
        b.sweep(f, ys.map(at), [a, c], s);
      };
      for (let k = 0; k < 5; k++) {
        const a = edges[k * 2], c = edges[k * 2 + 1];
        let y = SKIRT;
        const nose = dt && ((k === 0 && cab < 0) || (k === 4 && cab > 0));
        for (const [top, f] of stripes) { strip(nose && top > 0 ? body : f, y, top, a, c); y = top; }
        strip(brow, BELT1, EAVE, a, c);
        if (k > 0 && k < 4) {
          const m = (a + c) / 2;
          const hole: [number, number, number, number] = [m - WIN_HALF, WIN_Y0, m + WIN_HALF, WIN_Y1];
          const rim = six?.rim ?? (dt ? 0.45 : 0.05);
          const z0 = Math.max(a, hole[0] - rim), z1 = Math.min(c, hole[2] + rim);
          strip(belt, BELT0, BELT1, a, z0); strip(belt, BELT0, BELT1, z1, c);
          if (six) bayDetail(b, six, s, m, GLASS_X, lod, fade);
          const map = (zz: number, yy: number): V3 => [s * outX(yy), yy, zz];
          const loop = b.framed(mask, [z0, BELT0, z1, BELT1], hole, 0.09, seg, (zz, yy) => map(zz, yy), [s, 0, 0]);
          b.band(mat.rubber, loop.map(([zz, yy]) => map(zz, yy)), loop.map(([zz, yy]): V3 => [s * (GLASS_X), yy, zz]), (p) => [0, 1.4 - p[1], m - p[2]]);
          g.rx(glass, s * GLASS_X, WIN_Y0, WIN_Y1, hole[0], hole[2], s);
          if (!lod) {
            // door pocket access seams
            for (const e of [a + 0.06, c - 0.06]) b.q(mat.seam, [s * (outX(0.14) + 0.003), 0.14, e], [s * (outX(0.14) + 0.003), 0.14, e + 0.008], [s * (outX(BELT0) + 0.003), BELT0, e + 0.008], [s * (outX(BELT0) + 0.003), BELT0, e], [s, 0, 0]);
          }
        } else strip(belt, BELT0, BELT1, a, c);
      }
      for (const d of DOORS) {
        const a = d - DOOR_W / 2, c = d + DOOR_W / 2;
        strip(brow, DOOR_H, EAVE, a, c);
        strip(mat.under, SKIRT, 0, a, c);
        // outer jambs and header soffit
        for (const [z, dir] of [[a, 1], [c, -1]]) {
          b.poly(mat.steel, [[s * CAV_OUT, 0], [s * outX(0), 0], [s * outX(0.12), 0.12], [s * (outX(1.2) + 0.002), 1.2], [s * outX(DOOR_H), DOOR_H], [s * CAV_OUT, DOOR_H]], (x, y) => [x, y, z], [0, 0, dir]);
        }
        // seals overlap the leaf edges so no sightline enters the pocket
        for (const [z, dir] of [[a, 1], [c, -1]]) { b.rx(mat.rubber, s * (CAV_OUT + 0.008), 0, DOOR_H, z, z + dir * 0.02, s); b.rx(mat.rubber, s * (CAV_IN - 0.01), 0, DOOR_H, z, z + dir * 0.025, s); b.rx(mat.rubber, s * (CAV_IN - 0.011), 0, DOOR_H, z, z + dir * 0.025, -s); }
        b.ry(mat.black, DOOR_H, s * CAV_IN, s * outX(DOOR_H), a, c, -1);
        b.box({ c: 0x9ea2a6, p: P.tread, r: 0.35, m: 0.8 }, s * (CAV_IN - 0.09), -0.03, a, s * (HALF_W + 0.02), 0.004, c, 'y');
        if (!lod) b.rx(mat.yellow, s * (HALF_W + 0.022), -0.03, 0.004, a, c, s);
      }
      // roof
      const roof: Surf = { c: 0x777b80, p: P.concrete, r: 0.55, m: 0.2 };
      const half = roofHalf().map(([x, y]): V2 => [s * x, y]);
      const cut = dt ? 2 : 3;
      b.sweep(six?.cant ?? mask, half.slice(0, cut + 1), [zA, zB], s, { soft: 0.3 });
      b.sweep(roof, half.slice(cut), [zA, zB], s, { soft: 0.3 });
      if (!lod) b.tube({ c: 0x8a8e92, r: 0.4, m: 0.6 }, [s * (outX(EAVE) - 0.005), EAVE + 0.01, zA], [s * (outX(EAVE) - 0.005), EAVE + 0.01, zB], 0.012, 5);
    }
    underframe(b, zA, zB, lod, !!six);
    roofKit(b, lod);
  });
}
/** Side glazing sits close to the outer skin over the clear span only. */
export const GLASS_X = HALF_W - 0.05;

function roofKit(b: Geo, lod: number) {
  const f: Surf = { c: 0x8a8e92, r: 0.5, m: 0.2 };
  for (const z of [-6, 6]) {
    b.bbox(f, -0.95, 2.5, z - 1.9, 0.95, 2.68, z + 1.9, lod ? 0 : 0.06, 'y');
    if (!lod) for (const s of [-1, 1]) {
      b.swapUv = true; b.ry({ c: 0x6a6e72, p: P.slats, r: 0.5 }, 2.683, s * 0.15, s * 0.8, z - 1.6, z + 1.6, 1); b.swapUv = false;
    }
  }
}

function underframe(b: Geo, zA: number, zB: number, lod: number, lean: boolean) {
  const bed = -1.09;
  b.ry(mat.under, SKIRT, -outX(SKIRT), outX(SKIRT), zA, zB, -1);
  if (lod) {
    b.box(mat.under, -1.3, -0.85, -5.6, 1.3, SKIRT, 5.6, 'Y');
    for (const z of [-7.8, 7.8]) b.box(mat.under, -1.1, -0.95, z - 1.6, 1.1, SKIRT, z + 1.6, 'Y');
    return;
  }
  const cases: Surf[] = [{ c: 0x3a3b3c, p: P.concrete, r: 0.7, m: 0.3 }, { c: 0x45474a, r: 0.6, m: 0.4 }, { c: 0x2c2d2e, p: P.concrete, r: 0.8 }];
  let z = -5.8, i = 0;
  const lens = [2.2, 1.4, 2.8, 1.1, 2.0, 1.5];
  for (const L of lens) {
    const bot = -0.72 - (i % 3) * 0.07;
    b.bbox(cases[i % 3], -1.32 + (i % 2) * 0.1, bot, z, 1.32 - ((i + 1) % 2) * 0.1, SKIRT, z + L, 0.03, 'Y');
    if (i % 2 === 0) for (const s of [-1, 1]) b.rx({ c: 0x505255, p: P.louvre, r: 0.6 }, s > 0 ? 1.223 : -1.323, bot + 0.08, SKIRT - 0.08, z + 0.15, z + L * 0.6, s);
    z += L + 0.12; i++;
  }
  for (const s of [-1, 1]) b.tube(mat.under, [s * 1.4, -0.42, -5.8], [s * 1.4, -0.42, 5.8], 0.03, 5);
  const R = 0.42, wy = bed + R, steelW: Surf = { c: 0x6e6a66, r: 0.4, m: 0.8 }, frame: Surf = { c: 0x2e2f30, r: 0.65, m: 0.3 };
  for (const zc of [-7.8, 7.8]) {
    b.box(frame, -1.0, -0.6, zc - 0.35, 1.0, SKIRT, zc + 0.35, 'Y');
    for (const o of [-1.25, 1.25]) {
      b.tube(frame, [-1.0, wy, zc + o], [1.0, wy, zc + o], 0.08, 6);
      for (const s of [-1, 1]) {
        b.tube(steelW, [s * 0.66, wy, zc + o], [s * 0.8, wy, zc + o], R, lean ? 12 : 16, true);
        b.tube(frame, [s * 0.8, wy, zc + o], [s * 0.82, wy, zc + o], 0.2, 10, true);
        b.bbox(frame, s * 0.95, wy - 0.12, zc + o - 0.16, s * 1.15, wy + 0.12, zc + o + 0.16, lean ? 0 : 0.03);
        for (const q of [-0.22, 0.22]) b.cyl({ c: 0x553a2a, r: 0.7 }, s * 1.05, wy + 0.05, zc + o + q, 0.06, 0.16, 6);
      }
    }
    for (const s of [-1, 1]) {
      // side frame dipping between the axles
      const prof: V2[] = [[zc - 1.6, wy + 0.1], [zc - 0.8, wy + 0.05], [zc - 0.6, wy - 0.15], [zc + 0.6, wy - 0.15], [zc + 0.8, wy + 0.05], [zc + 1.6, wy + 0.1], [zc + 1.6, wy + 0.25], [zc - 1.6, wy + 0.25]];
      slabX(b, frame, prof, s * 0.98, s * 1.12);
      b.cyl(mat.rubber, s * 0.95, wy + 0.25, zc, 0.25, 0.12, 10);
    }
  }
  for (const z of [-10.0, 9.6]) if (z > zA && z + 0.4 < zB) b.box(frame, -0.9, -0.6, z - 0.1, 0.9, SKIRT, z + 0.4, 'Y');
}

/** Prism of a (z, y) polygon between two x planes. */
function slabX(b: Geo, f: Surf, prof: V2[], x0: number, x1: number) {
  const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
  b.poly(f, prof, (z, y) => [lo, y, z], [-1, 0, 0]); b.poly(f, prof, (z, y) => [hi, y, z], [1, 0, 0]);
  let cz = 0, cy = 0; for (const [z, y] of prof) { cz += z / prof.length; cy += y / prof.length; }
  b.band(f, prof.map(([z, y]): V3 => [lo, y, z]), prof.map(([z, y]): V3 => [hi, y, z]), (p) => [0, p[1] - cy, p[2] - cz], true, true);
}

/** Outline of the body end around the gangway opening. */
export function outerEnd(b: Geo, e: number, z: number) {
  const f: Surf = { c: 0x8e9296, r: 0.5 };
  const right: V2[] = [[GANG_W, SKIRT], [outX(SKIRT), SKIRT], [outX(0.12), 0.12], ...roofHalf()];
  const full: V2[] = [...right, ...right.slice(0, -1).reverse().map(([x, y]): V2 => [-x, y]), [-GANG_W, GANG_H], [GANG_W, GANG_H]];
  b.poly(f, full, (x, y) => [x, y, z], [0, 0, e]);
  b.band(f, full.slice(1, -2).map(([x, y]): V3 => [x, y, z]), full.slice(1, -2).map(([x, y]): V3 => [x, y, z - e * 0.02]), (p) => [p[0], p[1] - 1, 0], false, true);
}

/** Gangway from the end wall to the car joint. The two halves differ slightly so they nest without z-fighting. */
export function gangway(b: Geo, e: number, z: number, wall: Surf, lod: number) {
  const zJ = e * (CAR / 2), inset = e > 0 ? 0.012 : 0, zO = zJ + e * 0.1;
  const w = GANG_W + 0.03 - inset, h = GANG_H + 0.03 - inset;
  const arch = (hw: number, top: number, zz: number): V3[] => {
    const r = rrect(-hw, -1, hw, top, 0.18, lod ? 1 : 3);
    const n = lod ? 2 : 4;
    return [[hw, 0, zz], ...r.slice(n, n * 3).map(([x, y]): V3 => [x, y, zz]), [-hw, 0, zz]];
  };
  const inward = (p: V3): V3 => [-p[0], Math.min(0, 1.2 - p[1]), 0];
  const outward = (p: V3): V3 => [p[0], Math.max(0, p[1] - 1.2), 0];
  const rub: Surf = { c: 0x4a4d50, r: 0.7 };
  // frame
  const fr = arch(GANG_W, GANG_H, z), fr2 = arch(GANG_W, GANG_H, z + e * 0.08);
  b.band(wall, fr, fr2, inward, false);
  const folds = lod ? 1 : 6, zs = range(z + e * 0.08, zO, folds);
  const rings = zs.map((zz, i) => arch(w + (i % 2 ? 0.025 : 0), h + (i % 2 ? 0.02 : 0), zz));
  b.band(rub, fr2, rings[0], () => [0, 0, e], false, true);
  for (let i = 0; i < folds; i++) b.band({ ...rub, ao: i % 2 ? 0.75 : 1 }, rings[i], rings[i + 1], inward, false, true);
  b.ry({ c: 0x8d9094, p: P.tread, r: 0.4, m: 0.7 }, e > 0 ? -0.004 : -0.002, -w - 0.03, w + 0.03, z, zO, 1);
  b.ext(() => {
    const o = zs.map((zz, i) => arch(w + 0.14 + (i % 2 ? 0.03 : 0), h + 0.14 + (i % 2 ? 0.03 : 0), i ? zz : z));
    for (let i = 0; i < folds; i++) b.band(mat.rubber, o[i], o[i + 1], outward, false, true);
    b.box(mat.under, -0.15, -0.6, z - e * 0.3, 0.15, -0.4, zJ);
  });
}

const LEAF_T = 0.018;
/** One door leaf centred at the origin, outer face +X, meeting edge at -Z. */
export function buildLeaf(st: StockStyle, lod: number): MeshArrays {
  const b = new Geo(), w = DOOR_W / 2, a = -w / 2, c = w / 2, t = LEAF_T, y0 = 0.005, y1 = DOOR_H;
  const dt = st.id === 'c951', six = SIX[st.id], seg = lod ? 1 : six ? 3 : 4;
  const inner: Surf = { c: dt ? 0xd0cec8 : 0xcccdca, r: 0.32 };
  const stripes = livery(st).slice(1);
  const hole: [number, number, number, number] = dt ? [a + 0.1, 0.78, c - 0.05, 1.9] : [a + 0.1, 0.8, c - 0.07, 1.9];
  const r = six?.leafRound ?? (dt ? 0.03 : 0.02), top = st.id === 'r151' ? 0.26 : r;
  const mapO = (z: number, y: number): V3 => [t, y, z], mapI = (z: number, y: number): V3 => [-t, y, z];
  // outside
  let y = y0;
  for (const [top, f] of stripes) { const t1 = Math.min(top, hole[1]); if (t1 > y) b.rx(f, t, y, t1, a + 0.015, c, 1); y = Math.max(y, t1); }
  const upp: Surf = six?.belt.p === P.glassDark ? { c: st.door, p: P.glassDark, r: 0.18 } : { c: st.door, r: dt ? 0.22 : 0.3 };
  b.framed(upp, [a + 0.015, hole[1], c, y1], hole, r, seg, mapO, [1, 0, 0], 0, top);
  if (!dt) { const o = rrect(hole[0] - 0.025, hole[1] - 0.025, hole[2] + 0.025, hole[3] + 0.025, r + 0.02, seg, top + 0.02), i = rrect(...hole, r, seg, top); b.band(mat.rubber, o.map(([z, yy]): V3 => [t + 0.002, yy, z]), i.map(([z, yy]): V3 => [t + 0.002, yy, z]), () => [1, 0, 0], true, true); }
  // inside
  const ka = a + 0.015;
  b.rx(mat.steel, -t, y0, 0.22, ka, c, -1);
  const loop = b.framed(inner, [ka, 0.22, c, y1], hole, r, seg, mapI, [-1, 0, 0], 0, top);
  const gw = st.id === 'c751a' ? 0.04 : 0.025, o = rrect(hole[0] - gw, hole[1] - gw, hole[2] + gw, hole[3] + gw, r + gw - 0.005, seg, top + gw - 0.005);
  b.band(mat.rubber, o.map(([z, yy]): V3 => [-t - 0.002, yy, z]), loop.map(([z, yy]): V3 => [-t - 0.002, yy, z]), () => [-1, 0, 0], true, true);
  const mid = (hole[0] + hole[2]) / 2;
  b.band(mat.rubber, loop.map(([z, yy]) => mapO(z, yy)), loop.map(([z, yy]) => mapI(z, yy)), (p) => [0, 1.35 - p[1], mid - p[2]], true, !!lod);
  // edges and rubber meeting seal
  b.rz(mat.rubber, c, -t, t, y0, y1, 1); b.ry(mat.rubber, y1, -t, t, a, c, 1); b.ry(mat.rubber, y0, -t, t, a, c, -1);
  b.box(mat.rubber, -t + 0.003, y0, a + 0.002, t - 0.003, y1, ka, 'yY');
  const bh = st.id === 'r151' ? 0.17 : 0.12;
  if (six?.banner) for (const s of [-1, 1]) {
    b.rx({ c: 0xa8302e, r: 0.45 }, s * 0.002, hole[3] - bh, hole[3], hole[0], hole[2], s);
    if (!lod && s < 0) for (const [y, w] of [[hole[3] - bh * 0.45, 0.3], [hole[3] - bh * 0.72, 0.22]]) b.rx({ c: 0xe6e2dc, r: 0.5 }, -0.004, y, y + 0.012, mid - w / 2 - 0.03, mid + w / 2 - 0.03, -1);
  }
  if (!lod && !dt && st.id !== 'c751a') {
    // small caution sticker drawn without text, since the runtime mirrors leaves
    const zz = c - 0.17, card: Surf = { c: 0xe4e4de, r: 0.5 };
    b.rx(mat.yellow, -0.002, 1.5, 1.53, zz - 0.045, zz + 0.045, -1);
    for (const s of [-1, 1]) {
      b.rx(card, s * 0.002, 1.4, 1.5, zz - 0.045, zz + 0.045, s);
      b.dot(mat.red, [s * 0.004, 1.45, zz], [s, 0, 0], 0.026, 10);
      b.dot({ c: 0xe6e6e0, r: 0.5 }, [s * 0.006, 1.45, zz], [s, 0, 0], 0.018, 10);
    }
    // second prohibition roundel below the first
    b.rx(card, -0.002, 1.31, 1.4, zz - 0.045, zz + 0.045, -1);
    b.dot(mat.red, [-0.004, 1.36, zz], [-1, 0, 0], 0.026, 8);
    b.dot({ c: 0xe6e6e0, r: 0.5 }, [-0.006, 1.36, zz], [-1, 0, 0], 0.018, 8);
  }
  const m = b.build();
  for (let i = 0; i < m.pos.length / 3; i++) {
    const yy = m.pos[i * 3 + 1], nx = m.nrm[i * 3], outer = m.pos[i * 3] > 0.008 && nx > -0.5;
    const edge = Math.min(1, Math.max(0, (c - m.pos[i * 3 + 2]) / 0.25)), top = Math.min(1, Math.max(0, (y1 - yy) / 0.12));
    const v = outer ? lerp(0.8, 1.0, yy / 2) : lerp(1.15, 1.5, yy / 2) * lerp(0.85, 1, edge) * lerp(0.8, 1, top);
    if (outer) setLight(m, i, v * 0.98, v, v * 1.03, 1); else setLight(m, i, v, v * 0.98, v * (dt ? 0.94 : 0.98), 1);
  }
  return m;
}
