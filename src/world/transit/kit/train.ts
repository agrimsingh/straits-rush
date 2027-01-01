/** Procedural MRT cars: C951, C830 and the six-car types in train-types. Origin at floor centre, forward -Z. */
import { P, type MeshArrays, type Surf, type V3 } from './mesh';
import { DOORS, DOOR_H, DOOR_W, IN_W } from './stock';
import type { UV } from './atlas';
import { Geo, add, decal, lerp, norm, range, rrect, shade, smooth, type V2 } from './train-geo';
import { bezel, collar, coveFrame, digits, dome, endLabel, extinguisher, housing, hungDisplay, label, lining, luminaire, perchRow, pillar, speaker } from './train-dress';
import { bakeCabin, drift, hash, mute, type BenchSpan, type Contact } from './train-light';
import type { Stickers } from './train-stickers';
import { BAY_X, CAB_Z, CAV_IN, CAV_OUT, CEIL_Y, END_Z, GANG_H, GANG_W, PIL_X, WIN_HALF, WIN_Y0, WIN_Y1, litSurf, mat } from './train-shell';
import { GLASS_X, buildLeaf, buildShell, gangway, outerEnd } from './train-body';
import { CON_D, buildNose, cabInterior } from './train-nose';
import { SIX, SIX_STYLES, cabBulkhead, ceilingVents, innerMullion, sixPole, sixScreen } from './train-types';
import { centrePole, grabHandle, perch, screenTemplate, seatTemplate, strapTemplate } from './train-fittings';

export interface StockStyle {
  id: string; body: number; band: number; band2: number; nose: number; door: number; seats: number[]; reserved: number; straps: number[];
  pole: 'tri' | 'single'; strap: 'tri' | 'round'; floor: number; aisle: number | null; rail: number;
}
export const STYLES: Record<string, StockStyle> = {
  DTL: { id: 'c951', body: 0xd8dadb, band: 0x1f4f9e, band2: 0x121417, nose: 0xd6d8da, door: 0x16191d, seats: [0xe2a030, 0x9cba48, 0x6a94cc], reserved: 0xa3232a, straps: [0xe2a840, 0xa4c258, 0x78a0d4], pole: 'tri', strap: 'tri', floor: 0x5d6166, aisle: 0x9c9b96, rail: 0xdcdfe2 },
  CCL: { id: 'c830', body: 0xdcdbd6, band: 0xb8321c, band2: 0x111214, nose: 0xdcddd8, door: 0xd6d6d1, seats: [0x9a2a78, 0x2646c0, 0x1f968c], reserved: 0x9a2a78, straps: [0xd2cdbb, 0xd2cdbb, 0xd2cdbb], pole: 'single', strap: 'round', floor: 0x667380, aisle: null, rail: 0xd8dadc },
  ...SIX_STYLES,
};

export interface TrainSigns { map: [UV, UV]; ad: UV[]; pcp: UV; info: UV; dest: UV; seat: UV; wheel: UV; system?: UV; rules?: UV; help?: UV; stickers?: Stickers }
export interface Seat { x: number; z: number; h: number; seat: boolean }
export interface CarGeo { body: MeshArrays; glass: MeshArrays; leaf: MeshArrays; seats: Seat[] }

const face = (s: number) => (s > 0 ? -Math.PI / 2 : Math.PI / 2);
const aspect = (uv: UV) => Math.abs(uv[2] - uv[0]) / Math.max(1e-6, Math.abs(uv[3] - uv[1]));
const BAYS = [0, 1, 2].map((i) => (DOORS[i] + DOORS[i + 1]) / 2);
const POCKET = DOOR_W / 2;

export function buildCar(st: StockStyle, idx: number, cab: number, sg: TrainSigns | null, lod = 0): CarGeo {
  const dt = st.id === 'c951', six = SIX[st.id];
  const b = new Geo(), g = new Geo(), seats: Seat[] = [];
  const nel = st.id === 'c751a', nsl = st.id === 'r151', ewl = st.id === 'c151b', ccl = st.id === 'c830';
  // six-car schemes run from the end cars inward; the runtime numbers cars modulo three
  const ci = six ? (cab ? 0 : idx === 1 ? 1 : 2) : idx % st.seats.length, keep = dt ? 0.62 : ccl ? 0.68 : ewl ? 0.75 : 1;
  const seatC = mute(st.seats[ci], keep), strapC = mute(st.straps[ci], keep - 0.05, 0.95);
  const seed = idx * 17 + cab * 5 + st.id.charCodeAt(2), K = lod ? undefined : sg?.stickers;
  const benches: BenchSpan[] = [], contacts: Contact[] = [];
  const jit = (a: number, b2 = 0) => hash(a, b2, seed) - 0.5;
  // On the C830 the priority seats share each car's own colour.
  const resC = six ? mute(six.endSeats[ci], keep) : dt ? mute(st.reserved, 0.9) : seatC;
  const wall: Surf = { c: six?.wall ?? (dt ? 0xc6c3bc : 0xc9cac8), r: 0.32 };
  const ceil: Surf = { c: six?.ceil ?? (dt ? 0xcdcbc4 : 0xc2c5c6), r: ccl ? 0.3 : 0.42 };
  const panel = (k: number): Surf => (lod ? wall : { c: drift(wall.c, seed + k, 0.015), r: 0.3 + 0.05 * hash(k, seed) });
  const rail: Surf = { c: shade(st.rail, 0.82), r: 0.27, m: 0.85 };
  const lamp: Surf = { c: six?.lamp ?? (dt ? 0xfff5e8 : 0xf4f7ff), p: P.glow, e: 2.8 };
  const zA = cab < 0 ? -CAB_Z : -END_Z, zB = cab > 0 ? CAB_Z : END_Z;
  // interior lining runs on to the console fronts in cab cars
  const iA = cab < 0 ? zA - CON_D : zA, iB = cab > 0 ? zB + CON_D : zB;
  const seg = lod ? 1 : 4, tess = lod ? 0 : 1.1;

  buildShell(b, g, st, zA, zB, cab, lod, sg?.stickers?.fade);

  // ---- floor
  const vign = (x: number, z: number) => {
    let o = 1 - 0.15 * smooth(0.8, 1.45, Math.abs(x)) - 0.2 * (1 - smooth(0, 0.5, Math.min(z - zA, zB - z)));
    for (const d of DOORS) o -= 0.2 * Math.exp(-((x * x + (z - d) ** 2) / 0.06));
    return o;
  };
  const fl: Surf = { c: mute(st.floor, 0.8), p: P.vinyl, r: dt ? 0.5 : 0.42 };
  const zs = lod ? [zA, zB] : [...new Set([zA, ...range(zA, zB, six ? 40 : 48), ...DOORS.flatMap((d) => [d - DOOR_W / 2, d - 0.15, d, d + 0.15, d + DOOR_W / 2])].map((v) => +v.toFixed(3)))].sort((p, q) => p - q);
  zs[0] = zA; zs[zs.length - 1] = zB;
  const cols = (x0: number, x1: number) => { const n = lod ? 1 : Math.max(1, Math.round((x1 - x0) / 0.25)); return range(x0, x1, n); };
  const floorPiece = (f: Surf, x0: number, x1: number, zz: number[]) => b.skin(f, cols(x0, x1), zz, 0, 1, vign);
  if (st.aisle !== null) {
    // light aisle between darker vestibule pads
    const ai: Surf = { c: st.aisle, p: P.vinyl, r: 0.48 }, W = 1.0;
    floorPiece(fl, -BAY_X, -W, zs); floorPiece(fl, W, BAY_X, zs);
    const cuts = [zA, ...DOORS.flatMap((d) => [d - 0.85, d + 0.85]), zB];
    for (let i = 0; i + 1 < cuts.length; i++) floorPiece(i % 2 ? fl : ai, -W, W, [cuts[i], ...zs.filter((z) => z > cuts[i] + 0.05 && z < cuts[i + 1] - 0.05), cuts[i + 1]]);
  } else floorPiece(fl, -BAY_X, BAY_X, zs);

  // ---- templates
  const pitch = 0.47;
  const seatT = lod ? null : seatTemplate(seatC, pitch - (dt ? 0.008 : 0.014), !dt, !!six), resT = lod ? null : seatTemplate(resC, pitch - (dt ? 0.008 : 0.014), !dt, !!six);
  const RX = 0.7, RY = 1.96, CY = 1.98;
  const scrG = new Geo(), scrT = lod ? null : six ? sixScreen(scrG, six, rail, [RX, RY]) : screenTemplate(scrG, dt, rail, [RX, RY], CEIL_Y), scrGlass = scrG.build();
  const strapT = lod ? [null, null] : [strapTemplate(strapC, st.strap === 'tri', 0.14, !!six && st.strap === 'round', nsl), strapTemplate(strapC, st.strap === 'tri', 0.24, !!six && st.strap === 'round', nsl)];
  /** Straps hang across the aisle, each turned and swung a little differently. */
  const hangStrap = (t: MeshArrays, x: number, y: number, z: number) => {
    const from = b.count, k = Math.round(z * 100) + Math.round(x * 10);
    b.hang(t, x, y, z + jit(k, 1) * 0.03, 1.15 + jit(k, 2) * 0.4, jit(k, 3) * 0.07, jit(k, 4) * 0.05);
    b.vary(from, 1 + jit(k, 5) * 0.08, jit(k, 6) * 0.1);
  };

  // ---- cove cross-section, from the wall top to the ceiling centre (x > 0)
  // The C751A has its own vault: a steeper cove, a light trough above it and a curved raised centre.
  // It stays under 2.3 m, above which the shared car shader treats surfaces as exterior.
  const cA: V2 = [1.47, DOOR_H], cB: V2 = nel ? [1.24, 2.17] : [1.14, 2.2], cTop = nel ? 2.285 : CEIL_Y;
  const LY = nel ? 2.22 : cTop, mid: V2 = [lerp(cA[0], cB[0], 0.5), lerp(cA[1], cB[1], 0.5)];
  const cove: V2[] = nel
    ? [cA, mid, cB, [1.2, 2.195], [1.15, 2.212], [1.08, LY], [0.8, LY], [0.78, 2.235], [0.7, 2.255], [0.6, 2.272], [0.45, cTop], [0.22, cTop + 0.006], [0, cTop + 0.008]]
    : [cA, ...(lod ? [] : [mid]), cB, [1.11, cB[1] + 0.03], [1.06, cTop - 0.01], [1.0, cTop], [0.6, cTop], [0.58, cTop - 0.015], [0.4, cTop - 0.015], [0.38, cTop], [0, cTop + 0.01]];
  const up = norm([cB[0] - cA[0], cB[1] - cA[1], 0]);
  /** Panel lying on the cove; `t` 0..1 up the slope. */
  const onCove = (f: Surf, s: number, z: number, t: number, w: number, h: number, lift: number, uv?: UV) => {
    const U: V3 = [s * up[0], up[1], 0], n: V3 = [-s * up[1], up[0], 0];
    decal(b, f, add([s * lerp(cA[0], cB[0], t), lerp(cA[1], cB[1], t), z], n, lift), [0, 0, s], U, w, h, n, uv);
  };
  const LX = nel ? 0.93 : 0.88, gap = six?.lampGap ?? (dt ? 1.43 : 1.6), lampL = six ? six.lampGap - (ewl ? 0.5 : 0.12) : dt ? 1.4 : 1.25, lampW = ewl ? 0.11 : nsl ? 0.1 : nel ? 0.1 : dt ? 0.09 : 0.09;
  const trim: Surf = { c: shade(ceil.c, 0.9), r: 0.45 };

  /** Wall-mounted sign, facing the aisle. */
  const sign = (s: number, x: number, y: number, z: number, h: number, uv: UV, f = mat.paper) => decal(b, f, [s * (x - 0.004), y, z], [0, 0, s], [0, 1, 0], Math.min(0.6, h * aspect(uv)), h, [-s, 0, 0], uv);

  const edges = [iA, ...DOORS.flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), iB];
  for (const s of [-1, 1]) {
    const M = (p: V2[]): V2[] => p.map(([x, y]) => [s * x, y]);
    const inward: V3 = [-s, 0, 0];
    // cove and ceiling
    if (lod) b.sweep(ceil, M(cove), [iA, iB], -s);
    else {
      // separate ceiling panels, each a shade apart
      const n = Math.round((iB - iA) / (six ? 2.2 : 1.45)), cuts = range(iA, iB, n);
      for (let i = 0; i < n; i++) {
        const f: Surf = { c: drift(ceil.c, seed + i * 3 + s, 0.015), r: ceil.r! + jit(i, s) * 0.05 };
        b.sweep(f, M(cove), [cuts[i], (cuts[i] + cuts[i + 1]) / 2, cuts[i + 1]], -s, { soft: nel ? 0.5 : 0.7 });
        if (i) b.sweep({ c: shade(ceil.c, 0.62), r: 0.6 }, M((six ? (nel ? cove.filter((_, j) => j !== 1 && j !== 11) : [cA, cB, [1.0, cTop] as V2, [0, cTop] as V2]) : cove).map(([x, y]): V2 => [x * 0.997, y - 0.003])), [cuts[i], cuts[i] + 0.007], -s);
      }
    }
    // air grille
    { const L = iB - iA - 0.2, y = nel ? cTop - 0.004 : cTop - 0.018, f: Surf = { c: six?.grille ?? (dt ? 0x6e7274 : 0xc0c3c4), p: P.slats, r: 0.5 };
      const g0 = nel ? 0.62 : 0.44, g1 = nel ? 0.78 : 0.54, gy = nel ? 2.232 : y, gy0 = nel ? 2.265 : y;
      b.q(f, [s * g0, gy0, iA + 0.1], [s * g1, gy, iA + 0.1], [s * g1, gy, iB - 0.1], [s * g0, gy0, iB - 0.1], [0, -1, 0], { uv: [0, 0, 0.15, L] }); }
    // lamps
    for (let z = iA + 0.35; z + 1.4 < iB; z += gap) {
      if (lod) { b.ry(lamp, LY - 0.006, s * (LX - lampW), s * (LX + lampW), z, z + lampL, -1); continue; }
      luminaire(b, ccl ? { ...lamp, e: 3.6 } : lamp, s * LX, LY, z, z + lampL, lampW, trim);
    }
    if (!lod) {
      for (const d of DOORS) if ((d > 0) === (s > 0)) dome(b, s * 0.2, cTop, d + 0.5); else speaker(b, [s * 0.2, cTop, d - 0.5], [0, -1, 0]);
    }

    const bench = (zc: number, n: number, res0: boolean, res1: boolean, screens: [boolean, boolean]) => {
      const L = n * pitch, z0 = zc - L / 2, z1 = zc + L / 2, h = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      const under: Surf = { c: dt ? shade(seatC, 0.7) : ccl ? shade(seatC, 0.6) : nel ? 0xc4c5c2 : 0x6f7377, r: 0.45 };
      benches.push({ s, z0, z1, closed: dt || nel });
      if (dt || nel) {
        // closed plinth
        const px = nel ? 1.12 : 1.05;
        b.bbox(nel ? { c: 0xc8c8c4, r: 0.45 } : { c: 0x707478, p: P.brushed, r: 0.45, m: 0.4 }, s * px, 0, z0, s * BAY_X, 0.4, z1, lod ? 0 : 0.015, 'y' + (s > 0 ? 'X' : 'x'));
        if (nel) b.rx(mat.steel, s * (px - 0.003), 0, 0.14, z0, z1, -s);
        if (!lod && n > 3) for (const o of [-0.7, 0.7]) b.rx(mat.seam, s * (px - 0.005), 0.03, 0.33, zc + o - 0.004, zc + o + 0.004, -s);
      } else {
        b.rx(mat.steel, s * (BAY_X - 0.003), 0, 0.14, z0 - 0.02, z1 + 0.02, -s);
        b.box({ c: 0x777b80, r: 0.45, m: 0.5 }, s * 1.1, 0.35, z0, s * BAY_X, 0.4, z1, 'Y' + (s > 0 ? 'X' : 'x'));
        // cantilever brackets
        if (!lod && !six) for (let i = 1; i < n; i += 2) b.solid({ c: 0x6a6e72, r: 0.5, m: 0.4 }, M([[BAY_X, 0.22], [BAY_X, 0.35], [1.14, 0.35]]), z0 + i * pitch - 0.015, z0 + i * pitch + 0.015);
      }
      if (lod) {
        const f: Surf = { c: seatC, r: 0.35 };
        b.sweep(f, M([[1.0, 0.36], [1.0, 0.45], [1.32, 0.44], [1.44, 0.93]]), [z0, z1], -s);
      } else {
        b.sweep(under, M(dt ? [[1.02, 0.37], [1.015, 0.41], [1.06, 0.435], [1.31, 0.43], [1.375, 0.49], [1.425, 0.84], [1.46, 0.91]] : [[1.03, 0.345], [1.02, 0.395], [1.07, 0.42], [1.3, 0.395], [1.39, 0.48], [1.445, 0.84]]), [z0, z1], -s);
      }
      for (let i = 0; i < n; i++) {
        const z = z0 + (i + 0.5) * pitch;
        if (!lod) {
          const k = Math.round(z * 50) + s;
          const w = ewl && n > 4 ? 2 : 1;
          b.place((i < w && res0) || (i >= n - w && res1) ? resT! : seatT!, s * jit(k, 1) * 0.004, jit(k, 2) * 0.004, z, s);
        }
        seats.push({ x: s * 1.2, z, h, seat: true });
      }
      screens.forEach((on, k) => {
        if (!on) return;
        const z = k ? z1 + 0.035 : z0 - 0.035;
        if (lod) { b.cyl(rail, s * 1.05, 0.45, z, 0.017, RY - 0.45, 4); b.box({ c: dt ? 0xa9adb0 : 0x9aa5a5, r: 0.4 }, s * 0.97, 0.3, z - 0.02, s * BAY_X, 0.6, z + 0.02, 'y'); return; }
        b.place(scrT!, 0, 0, z, s); g.place(scrGlass, 0, 0, z, s);
      });
    };

    for (let k = 0; k < 5; k++) {
      const a = edges[k * 2], c = edges[k * 2 + 1], m = (a + c) / 2, end = k === 0 || k === 4;
      // pillars hiding the door pockets
      const pil = (z: number, dir: number) => {
        const far = z + dir * 0.4, lo = Math.min(z, far), hi = Math.max(z, far);
        const pw = panel(Math.round(z * 10) + s * 3);
        if (lod) {
          b.rx(wall, s * PIL_X, 0, DOOR_H, lo, hi, -s, tess);
          b.rz(wall, far, s * PIL_X, s * BAY_X, 0, DOOR_H, dir);
          b.rx(mat.steel, s * (PIL_X - 0.003), 0, dt ? 0.24 : 0.14, lo, hi, -s);
          b.rz(wall, z, s * PIL_X, s * CAV_IN, 0, DOOR_H, -dir);
        } else pillar(b, pw, nel ? { c: 0x3a3d42, r: 0.5 } : pw, s, z, dir, dt ? 0.24 : 0.14, !!six);
        // pocket
        const deep = z + dir * (POCKET + 0.02);
        b.rx(mat.rubber, s * (CAV_IN - 0.012), 0, DOOR_H, z, deep, s);
        b.rx(mat.rubber, s * (CAV_OUT + 0.012), 0, DOOR_H, z, deep, -s);
        b.rz(mat.rubber, deep, s * (CAV_IN - 0.012), s * (CAV_OUT + 0.012), 0, DOOR_H, -dir);
        if (!lod) {
          b.bbox(mat.rubber, s * (CAV_IN - 0.015), 0, z, s * CAV_IN, DOOR_H, z - dir * 0.012, 0, 'yY' + (s > 0 ? 'X' : 'x'));
          const hz = z + dir * 0.09, pz = z + dir * 0.27;
          const podSide = dir === s, pod = ccl || nel;
          if (dt) grabHandle(b, s, PIL_X, hz, 0.85, 1.6, { c: 0x8f918f, r: 0.5 }, rail);
          else if (pod) grabHandle(b, s, PIL_X, hz, 0.6, 1.15, null, rail);
          else grabHandle(b, s, PIL_X, hz, 0.8, 1.5, { c: shade(pw.c, 0.86), r: 0.5 }, rail);
          const di = DOORS.findIndex((d) => Math.abs(d - z) < 1);
          if (podSide && pod) {
            // emergency intercom: a tall moulded pod on the Alstom cars
            const ph = nel ? 0.68 : 0.6, py = nel ? 1.54 : 1.56, qz = z + dir * 0.22;
            const fx = housing(b, { c: nel ? 0x6a747e : 0x8c949c, r: 0.4 }, s, PIL_X, py, qz, nel ? 0.26 : 0.22, ph, 0.06, 0.08);
            contacts.push({ x: s * PIL_X, y: py - ph / 2, z: qz, r: 0.25, k: 0.15 });
            if (sg) sign(s, fx, py - 0.1, qz, 0.17, sg.pcp);
            else b.dot(mat.red, [s * (fx - 0.004), py, qz], inward, 0.03, 8);
            b.tube(mat.red, [s * fx, py - 0.135, qz], [s * (fx - 0.012), py - 0.135, qz], 0.018, 8, true);
            if (sg?.help) sign(s, fx, py + 0.13, qz, nel ? 0.22 : 0.18, sg.help);
            if (K) label(b, s, PIL_X, 1.0, pz, 0.12, K.exitSmall);
          } else if (podSide) {
            const py = 1.5;
            const fx = housing(b, { c: shade(pw.c, 0.97), r: 0.4 }, s, PIL_X, py, pz, 0.15, 0.38, 0.02, 0.03);
            contacts.push({ x: s * PIL_X, y: py - 0.19, z: pz, r: 0.25, k: 0.15 });
            if (sg) sign(s, fx, py, pz, 0.16, sg.pcp);
            else b.dot(mat.red, [s * (fx - 0.004), py, pz], inward, 0.03, 8);
            b.tube(mat.red, [s * fx, py - 0.035, pz], [s * (fx - 0.012), py - 0.035, pz], 0.018, 8, true);
            if (sg?.help) sign(s, PIL_X, 1.16, pz, 0.2, sg.help);
          } else if (K && pod) {
            label(b, s, PIL_X, 1.5, pz, 0.2, K.qr);
          } else if (K && (dt || (di + (s > 0 ? 1 : 0)) % 2)) {
            label(b, s, PIL_X, 1.5, pz, 0.32, K.unlock);
            b.box(mat.red, s * (PIL_X - 0.004), 1.45, pz - 0.012, s * (PIL_X - 0.012), 1.51, pz + 0.012, s > 0 ? 'X' : 'x');
          } else if (sg?.rules) sign(s, PIL_X, 1.38, pz, 0.36, sg.rules);
          if (K && !ccl && dir !== s) digits(b, String(di + 1), [s * (PIL_X - 0.004), 1.8, pz], [0, 0, s], inward, 0.035);
        }
      };
      if (!end) {
        pil(a, 1); pil(c, -1);
        const hole: [number, number, number, number] = [m - WIN_HALF, WIN_Y0, m + WIN_HALF, WIN_Y1];
        const map = (z: number, y: number, x = BAY_X): V3 => [s * x, y, z];
        const bw = panel(k * 11 + s), step = six ? 0.85 : 0.6;
        let loop: V2[];
        if (lod) loop = b.framed(wall, [a + 0.4, 0, c - 0.4, DOOR_H], hole, 0.09, seg, map, inward, tess);
        else {
          loop = b.framed(bw, hole, hole, 0.09, seg, map, inward);
          lining(b, bw, s, BAY_X, a + 0.4, c - 0.4, 0, WIN_Y0, step);
          lining(b, bw, s, BAY_X, a + 0.4, c - 0.4, WIN_Y1, DOOR_H, step);
          lining(b, bw, s, BAY_X, a + 0.4, hole[0], WIN_Y0, WIN_Y1, step);
          lining(b, bw, s, BAY_X, hole[2], c - 0.4, WIN_Y0, WIN_Y1, step);
        }
        b.band(mat.rubber, loop.map(([z, y]) => map(z, y)), loop.map(([z, y]) => map(z, y, GLASS_X)), (p) => [0, 1.4 - p[1], m - p[2]], true, !!lod);
        if (six?.mullion || ccl) innerMullion(b, s, m, GLASS_X, wall);
        if (!lod) {
          const o = rrect(hole[0] - 0.035, hole[1] - 0.035, hole[2] + 0.035, hole[3] + 0.035, 0.12, seg);
          b.band(mat.rubber, o.map(([z, y]) => map(z, y, BAY_X - 0.001)), loop.map(([z, y]) => map(z, y, BAY_X - 0.008)), (p) => [-s, (p[1] - 1.4) * 0.5, (p[2] - m) * 0.3], true, false);
          const pz = [hole[0] - 0.2, hole[2] + 0.2];
          pz.forEach((z, i) => {
            b.rx(mat.seam, s * (BAY_X - 0.002), 0.14, DOOR_H, z + (i ? 0.17 : -0.17), z + (i ? 0.176 : -0.164), -s);
            if (!sg) return;
            const pick = (k + i + idx + (s > 0 ? 1 : 0)) % 3;
            if (K) {
              if (nel && k === 1 && !cab) { if (i) label(b, s, BAY_X, 1.2, z, 0.16, K.qr); return; }
              label(b, s, BAY_X, 1.22 + jit(k, i) * 0.02, z, 0.36, K.care);
              if (nsl && pick === 0 && sg.system) { sign(s, BAY_X, 1.58, z, 0.24, sg.system); label(b, s, BAY_X, 1.8, z, 0.085, K.bans); }
              else if (nsl && sg.help) sign(s, BAY_X, 1.66, z, 0.22, sg.help);
              else if (pick !== 2) label(b, s, BAY_X, 1.72, z, 0.085, K.bans);
              else label(b, s, BAY_X, 1.66, z, 0.18, K.qr);
            } else if (dt) sign(s, BAY_X, 1.27, z, 0.36, sg.seat);
            else if ((k + i) % 2 === 0) sign(s, BAY_X, 1.3, z, 0.3, sg.seat);
          });
        }
        if (nel && k === 1 && !cab) {
          // two rows of perch seats in each of the four middle cars of the refurbished C751A
          perchRow(b, s, m, 7, seatC);
          b.rx(mat.steel, s * (BAY_X - 0.003), 0, 0.14, a + 0.4, c - 0.4, -s);
          for (const o of [-1, 0, 1]) seats.push({ x: s * 1.0, z: m + o, h: s > 0 ? Math.PI / 2 : -Math.PI / 2, seat: false });
        } else if (nsl && k === 2) {
          // two benches in every R151 give three seats up to a two-place perch
          const o = s * 1.5 * pitch, pz = m - s * 2 * pitch;
          bench(m + o, 4, true, true, [true, true]);
          perchRow(b, s, pz, 2, seatC);
          b.rx(mat.steel, s * (BAY_X - 0.003), 0, 0.14, pz - 0.7, pz + 0.7, -s);
          for (const q of [-0.24, 0.24]) seats.push({ x: s * 1.0, z: pz + q, h: s > 0 ? Math.PI / 2 : -Math.PI / 2, seat: false });
        } else bench(m, 7, true, true, [true, true]);
        if (!lod && nsl) {
          // dark information screen over the benches
          onCove({ c: 0x24282e, r: 0.3 }, s, m + 1.0, 0.55, 0.85, 0.26, 0.004);
          if (sg && k === 2) onCove(litSurf(0.5), s, m + 1.0, 0.55, 0.8, 0.8 / aspect(sg.map[s > 0 ? 0 : 1]), 0.008, sg.map[s > 0 ? 0 : 1]);
        } else if (!lod && six) {
          const q = coveFrame(cA, cB, s, m, 0.5, 0.003); speaker(b, q.c, q.n, 0.07);
          if (ewl) for (const o of [-0.8, 0.8]) onCove(mat.seam, s, m + o, 0.5, 0.006, 0.36, 0.003);
        } else if (sg && !lod && dt && sg.ad.length && (k + idx + (s > 0 ? 1 : 0)) % 4 === 0) {
          const uv = sg.ad[(k + idx + (s > 0 ? 1 : 0)) % sg.ad.length], w = 0.24 * Math.min(8, aspect(uv)), z = m + jit(k, s) * 0.3;
          onCove({ c: 0x9a9c9c, r: 0.4, m: 0.4 }, s, z, 0.5, w + 0.03, 0.27, 0.003);
          onCove(mat.paper, s, z, 0.5, w, 0.24, 0.006, uv);
        }
      } else {
        const dir = k === 0 ? -1 : 1, z = k === 0 ? c : a, hasCab = cab === dir;
        pil(z, dir);
        const p0 = z + dir * 0.4, p1 = dir < 0 ? a : c;
        if (lod) b.rx(wall, s * BAY_X, 0, DOOR_H, p0, p1, -s, tess); else lining(b, panel(k * 13 + s), s, BAY_X, p0, p1);
        b.rx(mat.steel, s * (BAY_X - 0.003), 0, dt ? 0.24 : 0.14, p0, p1, -s);
        const chair = (s > 0) === (dir > 0) && !hasCab;
        if (nsl && !chair) {
          // the R151 has no seats at the car ends
          const pc = z + dir * (hasCab ? 0.75 : 1.05);
          if (!lod) {
            grabHandle(b, s, BAY_X, pc - 0.3, 0.9, 1.6, null, rail);
            if (!hasCab && sg?.system) sign(s, BAY_X, 1.5, pc + 0.15, 0.4, sg.system);
          }
          if (!hasCab) seats.push({ x: s * 1.1, z: pc, h: s > 0 ? Math.PI / 2 : -Math.PI / 2, seat: false });
        } else if (dt || chair) {
          const pc = z + dir * (hasCab ? 0.82 : 1.1);
          if (dt && !chair) {
            perch(b, s, BAY_X, pc, seatC, hasCab ? 0.7 : 1);
            if (!lod && sg) if (sg.system && !hasCab) sign(s, BAY_X, 1.6, pc, 0.45, sg.system); else sign(s, BAY_X, 1.5, pc, 0.3, sg.info);
            if (!lod && !hasCab) { grabHandle(b, s, BAY_X, pc + dir * 0.66, 0.9, 1.65, null, rail); b.rx(mat.seam, s * (BAY_X - 0.002), 0.24, DOOR_H, pc - 0.003, pc + 0.003, -s); }
            if (!hasCab) seats.push({ x: s * 1.1, z: pc, h: s > 0 ? Math.PI / 2 : -Math.PI / 2, seat: false });
          } else if (!lod) {
            grabHandle(b, s, BAY_X, pc - 0.5, 1.0, 1.6, null, rail); grabHandle(b, s, BAY_X, pc + 0.5, 1.0, 1.6, null, rail);
            b.rod(rail, [[s * BAY_X, 0.92, pc - 0.5], [s * (BAY_X - 0.05), 0.92, pc - 0.45], [s * (BAY_X - 0.05), 0.92, pc + 0.45], [s * BAY_X, 0.92, pc + 0.5]], 0.015, 0.05, 6, 2);
            if (dt) perch(b, s, BAY_X, pc, seatC, 0.75);
          }
          if (chair && sg && !lod) sign(s, BAY_X, 1.45, pc, 0.22, sg.wheel);
        } else {
          const n = hasCab ? 1 : 2;
          bench(z + dir * (0.47 + n * pitch / 2), n, true, true, [dir > 0, dir < 0]);
          if (!lod && !hasCab && sg?.system) sign(s, BAY_X, 1.45, z + dir * 0.94, 0.45, sg.system);
        }
      }
    }

    // ---- door headers
    for (const d of DOORS) {
      const z0 = d - DOOR_W / 2, z1 = d + DOOR_W / 2;
      b.ry(nel ? { c: 0x3a3d42, r: 0.5 } : wall, DOOR_H - 0.002, s * 1.4, s * CAV_IN, z0, z1, -1);
      const uv = sg?.map[s > 0 ? 0 : 1], asp = uv ? aspect(uv) : 9.6;
      const hh = Math.min(nel ? 0.24 : 0.28, (nel ? 1.25 : ewl ? 1.3 : nsl ? 1.45 : 1.62) / asp), ww = hh * asp, dd = nel ? d - s * 0.3 : ewl ? d - s * 0.1 : d;
      const t = dt || six ? 0.55 : 0.58, F = coveFrame(cA, cB, s, dd, t, 0);
      if (!lod && (dt || six)) {
        // moulded housing carrying the display
        bezel(b, { c: shade(ceil.c, 0.96), r: 0.4 }, F.c, F.R, F.U, F.n, ww + (dt ? 0.34 : 0.2), Math.min(0.38, hh + 0.1), 0.012);
      }
      const lift = lod || !(dt || six) ? 0 : 0.012;
      if (dt) {
        // trapezoid black bezel
        const U: V3 = [s * up[0], up[1], 0], n: V3 = [-s * up[1], up[0], 0], C = add([s * lerp(cA[0], cB[0], t), lerp(cA[1], cB[1], t), d], n, 0.005 + lift);
        const p = (w: number, h: number): V3 => add(add(C, U, h), [0, 0, w]);
        b.q(mat.gasket, p(-ww / 2 - 0.04, -hh / 2 - 0.035), p(ww / 2 + 0.04, -hh / 2 - 0.035), p(ww / 2 + 0.12, hh / 2 + 0.03), p(-ww / 2 - 0.12, hh / 2 + 0.03), n);
      } else if (six) {
        onCove(mat.black, s, dd, t, ww + 0.05, hh + 0.04, 0.006 + lift);
        if (six.header !== null) {
          if (K) decal(b, mat.paper, [s * 1.44, DOOR_H - 0.006, d], [0, 0, s], [-s, 0, 0], DOOR_W - 0.1, 0.06, [0, -1, 0], K.caution);
          else b.ry({ c: six.header, r: 0.4 }, DOOR_H - 0.006, s * 1.41, s * 1.47, z0 + 0.05, z1 - 0.05, -1);
        }
      } else if (K) onCove(mat.paper, s, d, 0.14, ww, 0.06, 0.005, K.caution);
      else onCove(mat.yellow, s, d, 0.14, ww, 0.06, 0.005);
      onCove(uv ? litSurf(dt || six ? 0.9 : 0.3, 0xeceae6) : dt || six ? { c: 0x16264a, p: P.glow, e: 0.6 } : wall, s, dd, t, ww, hh, 0.012 + lift, uv);
      if (!lod && nsl) {
        const q = coveFrame(cA, cB, s, d - 1.3, 0.5, 0.003); speaker(b, q.c, q.n, 0.06);
      } else if (!lod && ewl) {
        // door-opening indicator
        const iz = dd + s * (ww / 2 + 0.24);
        onCove(mat.black, s, iz, t, 0.22, 0.28, 0.004);
        for (const o of [-0.08, 0.08]) onCove({ c: 0xf0a030, p: P.glow, e: 0.9 }, s, iz, t + o * 2.8, 0.15, 0.06, 0.007);
        if (K) onCove(mat.paper, s, dd - s * (ww / 2 + 0.22), t, 0.14, 0.175, 0.004, K.cctv);
      } else if (!lod && nel && K) {
        onCove(mat.paper, s, dd + s * (ww / 2 + 0.5), t, 0.6, 0.26, 0.004, K.exit);
      } else if (!lod && dt) {
        const q = coveFrame(cA, cB, s, d + s * 1.3, 0.5, 0.003); speaker(b, q.c, q.n, 0.06);
        if (K) onCove(mat.paper, s, d - s * 1.15, 0.5, 0.12, 0.15, 0.004, K.cctv);
      }
      if (!lod) b.ry({ c: nsl ? 0xe04030 : 0xffa020, p: P.glow, e: 1.6 }, DOOR_H - 0.009, s * 1.43, s * 1.46, d - 0.06, d + 0.06, -1);
      seats.push({ x: s * 0.55, z: d + (s > 0 ? 0.5 : -0.5), h: face(s), seat: false });
    }

    // ---- overhead rails and straps
    const r0 = BAYS[0] - 2.4, r1 = BAYS[2] + 2.4;
    b.rod(rail, [[s * RX, cTop, r0 - 0.2], [s * RX, RY, r0], [s * RX, RY, r1], [s * RX, cTop, r1 + 0.2]], 0.018, 0.15, lod ? 4 : 8, lod ? 1 : 3);
    if (!lod) for (const d of DOORS.slice(1, 3)) b.cyl(rail, s * RX, RY, d + 0.75, 0.012, cTop - RY, 6);
    for (const k of BAYS) {
      if (!lod) {
        for (const o of [-0.6, 0.6]) { b.cyl(rail, s * RX, RY, k + o, 0.012, cTop - RY, 6); b.tube(rail, [s * RX, RY, k + o - 0.03], [s * RX, RY, k + o + 0.03], 0.026, 8, true); if (!six) collar(b, trim, s * RX, cTop, k + o); }
        for (let i = -5; i <= 5; i++) {
          if (i === 0 || Math.abs(Math.abs(i * 0.38) - 1.68) < 0.12 || Math.abs(Math.abs(i * 0.38) - 0.6) < 0.06) continue;
          hangStrap(strapT[Math.abs(i) === 2 && dt ? 1 : 0]!, s * RX, RY, k + i * 0.38);
        }
      }
      seats.push({ x: s * 0.45, z: k + s * 1.1, h: face(s), seat: false });
    }
  }
  // centre rail
  b.tube(rail, [0, CY, DOORS[0]], [0, CY, DOORS[3]], 0.018, lod ? 4 : 8);
  if (!lod) {
    for (const k of BAYS) {
      for (const o of [-1.4, 1.4]) { b.cyl(rail, 0, CY, k + o, 0.012, cTop - CY, 6); b.tube(rail, [0, CY, k + o - 0.03], [0, CY, k + o + 0.03], 0.026, 8, true); }
      for (let i = -3; i <= 3; i++) { const z = i * 0.55 + (dt ? 0 : 0.1); if (Math.abs(Math.abs(z) - 1.4) > 0.08) hangStrap(strapT[i === 0 && dt ? 1 : 0]!, 0, CY, k + z); }
      if (!six) for (const o of [-1.4, 1.4]) collar(b, trim, 0, cTop, k + o);
      // hanging double-sided display
      if (ccl) hungDisplay(b, k, cTop, 2.1, 0.74, 0.104, { c: 0x9a9ea2, r: 0.4 }, sg?.dest, 0xff5030, rail);
      else if (nel) hungDisplay(b, k - 0.9, cTop, 2.12, 0.8, 0.112, { c: 0xc8c8c4, r: 0.45 }, sg?.dest, 0x50ff90, rail);
      else if (dt && k === 0) hungDisplay(b, k - 1.0, cTop, 2.11, 0.8, 0.112, { c: 0xc4c5c2, r: 0.45 }, sg?.dest, 0xff6040, rail);
      else if (six && (k === 0 || (nsl && k > 0))) hungDisplay(b, k - 1.0, cTop, 2.11, 0.8, 0.112, { c: 0xc4c5c2, r: 0.45 }, sg?.dest, nsl ? 0xd8f0ff : 0x80b0ff, rail);
    }
  }
  for (const d of DOORS) if (six) sixPole(b, six, rail, d, cTop, lod); else centrePole(b, rail, d, cTop, st.pole === 'tri', lod);
  if (six && !lod) ceilingVents(b, six, zA, zB);

  // ---- ends
  for (const e of [-1, 1]) {
    const zE = e < 0 ? zA : zB, right: V3 = [-e, 0, 0], inn: V3 = [0, 0, -e];
    if (cab === e) {
      let front: (x: number, y: number) => number = () => 0;
      b.ext(() => { front = buildNose(b, g, st, e, zE, sg, lod); });
      let hz = cabInterior(b, g, st, e, zE, front, wall, cTop, six?.closedCab ? 1 : lod);
      if (six?.closedCab) { cabBulkhead(b, g, e, zE, wall, lod); hz = zE; }
      decal(b, mat.black, [0, 2.04, hz - e * 0.004], right, [0, 1, 0], 0.9, 0.15, inn);
      if (sg) decal(b, litSurf(1.1), [0, 2.04, hz - e * 0.009], right, [0, 1, 0], 0.85, 0.12, inn, sg.dest);
      continue;
    }
    // lining with rounded gangway opening; the bottom edge dips below the floor
    const map = (x: number, y: number): V3 => [x, y, zE];
    b.framed(wall, [-IN_W - 0.03, -0.3, IN_W + 0.03, DOOR_H + 0.1], [-GANG_W, -0.25, GANG_W, GANG_H], 0.18, lod ? 1 : 3, map, inn, lod ? 0 : 0.5);
    b.poly(wall, [[-1.45, DOOR_H + 0.1], [1.45, DOOR_H + 0.1], [nel ? 1.25 : 1.15, nel ? 2.298 : cTop + 0.04], [nel ? -1.25 : -1.15, nel ? 2.298 : cTop + 0.04]], map, inn);
    b.ext(() => outerEnd(b, e, zE + e * 0.02));
    gangway(b, e, zE, { c: 0x9da1a5, r: 0.4 }, lod);
    // destination display over the gangway
    b.bbox(mat.black, -0.48, GANG_H + 0.03, zE, 0.48, GANG_H + 0.17, zE - e * 0.03, lod ? 0 : 0.008, e > 0 ? 'Z' : 'z');
    if (sg) decal(b, litSurf(1.1, six?.destTint ?? (dt ? 0xffffff : 0xff6040)), [0, GANG_H + 0.1, zE - e * 0.034], right, [0, 1, 0], 0.88, 0.124, inn, sg.dest);
    if (lod) continue;
    for (const s of [-1, 1]) {
      const x = s * 1.17, z = zE - e * 0.004, fire = dt ? s !== e : s === e;
      b.rz(mat.steel, z, s * (GANG_W + 0.02), s * BAY_X, 0, 0.2, -e);
      b.rz(mat.seam, z, x - 0.22, x + 0.22, 0.3, 1.85, -e);
      const zf = z - e * 0.003;
      b.lattice(panel(e * 31 + s), [x - 0.212, x, x + 0.212], [0.308, 0.6, 1.0, 1.4, 1.842], (u, v) => [u, v, zf], inn);
      b.dot(mat.steel, [x - s * 0.17, 1.1, zf - e * 0.003], inn, 0.014, 6);
      if (K) {
        if (fire) digits(b, K.num[ci], [x, 1.93, z], right, inn, ccl ? 0.08 : 0.06); else endLabel(b, e, x, 1.93, zE, 0.1, K.exit, litSurf(0.5));
        if (!fire) endLabel(b, e, x, 0.95, zf, 0.14, ewl ? K.fault : K.plate);
      }
      if (fire) {
        if (K) endLabel(b, e, x, ccl || nel ? 1.6 : 1.2, zf, ccl ? 0.3 : nel ? 0.24 : 0.2, K.fire); else b.rz(mat.red, z - e * 0.006, x - 0.08, x + 0.08, 1.1, 1.24, -e);
        if (!ccl && !nel) { extinguisher(b, g, e, x, zf); contacts.push({ x, y: 0.3, z: zf, r: 0.3, k: 0.25 }); }
      } else if (sg) {
        const uv = sg.system ?? sg.info, w = sg.system ? 0.42 : 0.3, h = Math.min(0.5, w / Math.max(0.5, aspect(uv)));
        const mx = s * 1.19;
        b.rz(mat.steel, z - e * 0.006, mx - w / 2 - 0.012, mx + w / 2 + 0.012, 1.45 - h / 2 - 0.012, 1.45 + h / 2 + 0.012, -e);
        decal(b, mat.paper, [mx, 1.45, z - e * 0.01], right, [0, 1, 0], w, h, inn, uv);
      }
      // gangway grab rail
      const gx = s * (GANG_W + 0.06);
      b.rod(rail, [[gx, 0.95, zE], [gx, 0.95, zE - e * 0.06], [gx, 1.6, zE - e * 0.06], [gx, 1.6, zE]], 0.014, 0.04, 6, 2);
    }
  }

  const bodyA = b.build(), glassA = g.build();
  // offsets from the warm cast the shared shader already applies
  const tint: V3 = dt ? [1, 0.995, 1.01] : nel ? [1, 0.955, 0.91] : ccl ? [0.98, 1, 1.05] : nsl ? [0.99, 0.99, 0.96] : [0.99, 1, 1.03];
  const gain = dt ? 0.9 : nsl ? 1.45 : ewl ? 1.3 : nel ? 1.05 : 1.1;
  const L = { zA, zB, lx: LX, ly: LY, lamp0: iA + 0.35, pitch: gap, lit: lampL, tint, seat: seatC, seed, benches, contacts, gain };
  bakeCabin(bodyA, L, false);
  bakeCabin(glassA, L, true);
  return { body: bodyA, glass: glassA, leaf: buildLeaf(st, lod), seats };
}
