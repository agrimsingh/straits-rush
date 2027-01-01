/** Goods van and high-roof ambulance on one-piece bodies. */
import { chaikin, type View } from './atlas';
import { lamp } from './cars';
import { Hull } from './hull';
import { M, smooth, type Mesh, type V2 } from './kit';
import { addUnder, addWells, addWheel, G, handle, lightbar, mudflap, plate, speedLabel, wheels4, wingMirror } from './parts';
import type { ModelDef, Rect } from './spec';

function glass(v: View, pts: V2[], r = 0.08, rim = 0.025) { v.on('dark').poly(pts, r + 0.01, rim); v.on('glass').poly(pts, r); }

function base(m: Mesh, h: Hull, lod: number, pf: number, pr: number, rim = 0.6) {
  m.both(() => h.emit(m, lod));
  addWells(m, h, lod);
  if (lod < 2) addUnder(m, h);
  h.o.wheels.forEach((w, i) => addWheel(m, w, i + 1, lod, rim, 0, 0.05));
  plate(m, 0, pf, h.frontZ(0, pf) - 0.015, -1, 0.56, 0.13, 0.05, lod);
  plate(m, 0, pr, h.rearZ(0, pr) + 0.015, 1, 0.56, 0.13, 0.03, lod);
  if (lod === 0) {
    m.group = G.fit;
    m.both(() => { for (const w of h.axles) mudflap(m, w, h.floor(h.s(w.z)) + 0.06, 0.14); });
    m.group = 0;
  }
}
/** Lower edge of a cab door that follows the front arch from s0 down to height y1. */
function archSeam(h: Hull, s0: number, y1: number): V2[] {
  const w = h.axles[0], c = h.s(w.z), r = h.archR[0] + 0.06;
  const a0 = Math.acos((c - s0) / r), a1 = Math.PI - Math.asin((y1 - w.y) / r);
  return Array.from({ length: 9 }, (_, i): V2 => { const a = a0 + ((a1 - a0) * i) / 8; return [c - r * Math.cos(a), w.y + r * Math.sin(a)]; });
}
const screens = (h: Hull, f0: number, f1: number, r0: number, r1: number): [Rect, Rect] =>
  [[h.s(h.frontZ(0, f0)), f0, h.s(h.frontZ(0, f1)), f1], [h.s(h.rearZ(0, r0)), r0, h.s(h.rearZ(0, r1)), r1]];

function wipers(m: Mesh, h: Hull, y: number) {
  m.use(M.solid, 0x111111);
  for (const x of [-0.1, 0.55]) m.tube([[x, y, h.frontZ(x, y) - 0.01], [x - 0.25, y + 0.05, h.frontZ(x - 0.25, y + 0.05) - 0.012], [x - 0.5, y + 0.07, h.frontZ(x - 0.5, y + 0.07) - 0.01]], 0.011, 4);
}

const screen = (y0: number, y1: number, w0: number, w1: number): V2[] => [[-1, y0], [w0, y0 + 0.05], [w1, y1], [-1, y1 + 0.03]];

export function van(): ModelDef {
  const L = 4.84, W = 1.88, H = 2.08, wheels = wheels4(2.6, 0.85, L, 0.81, 0.335, 0.21);
  const h = new Hull({
    L, W, H, wheels,
    deck: [[-1, 1.2], [0.1, 1.25], [0.45, 1.42], [1.05, 1.98], [1.35, 2.08], [6, 2.08]],
    floor: [[-1, 0.3], [0.5, 0.3], [4, 0.32], [5, 0.42]],
    nose: [[0.2, 0.04], [0.45, 0], [0.8, 0.04], [1.0, 0.1], [1.15, 0.2], [1.3, 0.42], [1.85, 1.0], [2.2, 1.45]],
    tail: [[0.3, 0.05], [0.5, 0], [1.9, 0.05], [2.2, 0.1]],
    noseR: [0.36, 0.42], tailR: [0.22, 0.24], noseBow: 0.1, tailBow: 0.03,
    tuck: 0.06, waist: 0.45, shoulder: 0.1, crown: 0.06, edge: 0.14, noseEdge: 0.14, tailEdge: 0.1, footR: 0.06,
    flare: 0.015, archGap: 0.05, rakeFix: 1, rows: 6, upRows: 14, pivotH: 0.35, ends: [0.42, 4.45], endSegs: 14,
    sculpt: (s, y) => -0.012 * (smooth(0.82, 0.86, y) - smooth(0.98, 1.02, y)) * smooth(1.9, 2.1, s),
  });
  return {
    id: 'van', L, W, H, wheels, hull: h, fineSeams: 1, ppm: 48, wrapR: 0.42, band: [0.28, H], topRange: [99, 99.1], topCut: 2,
    cabin: { kind: 2, halfW: 0.85, dash: h.z(0.62), seat: h.z(1.72), rear: 0, end: h.z(2.0), belt: 1.2, roof: 1.92 },
    panels: [0.75, 1.86, 3.0, 0.31], screens: screens(h, 1.18, 1.84, 1.2, 1.78), screenW: 0.8,
    grille: [-0.1, 0.6, 0.5, 0.86], grilleStyle: 1, matte: 0.6, pivot: 0.6, lampY: [0.8, 0.9], tailZone: [0.5, 0.79, -0.07],
    paint({ side: S, front: F, rear: R }) {
      glass(F, screen(1.16, 1.84, 1.05, 0.98), 0.1, 0.04);
      const dlo: V2[] = [[0.66, 1.2], [1.2, 1.8], [1.78, 1.82], [1.78, 1.24]];
      glass(S, dlo, 0.06);
      // cab door and sliding door
      S.on('seam').line(chaikin([[0.7, 1.2], [0.6, 0.98], [0.56, 0.74], ...archSeam(h, 0.56, 0.4), [1.86, 0.4], [1.86, 1.9], [1.25, 1.9]], 1));
      S.ring(1.95, 0.42, 3.0, 1.9, 0.06).line([[3.0, 1.12], [4.55, 1.12]]);
      S.on('dark').line([[3.02, 1.1], [4.3, 1.1]], 0.025);
      S.ring(3.2, 1.25, 4.5, 1.85, 0.1, 0.005);
      S.on('dark').rect(-2, 0, 7, 0.38);
      lamp(F, [[0.5, 0.7], [0.95, 0.72], [1.2, 0.78], [1.25, 0.92], [0.95, 0.93], [0.52, 0.88]], [[[0.56, 0.865], [1.15, 0.9]]],
        [[1.02, 0.75], [1.18, 0.79], [1.2, 0.87], [1.02, 0.87]], { proj: [[0.68, 0.79, 0.035], [0.86, 0.8, 0.035]], r: 0.04 });
      F.on('dark').poly([[-0.2, 0.62], [0.46, 0.64], [0.5, 0.86], [-0.2, 0.86]], 0.03);
      F.on('metal').line([[-0.1, 0.88], [0.55, 0.9]], 0.035).circle(0, 0.76, 0.06, 0.04);
      F.on('dark').poly([[-0.2, 0], [1.6, 0], [1.6, 0.5], [1.1, 0.58], [-0.2, 0.6]], 0.04);
      F.on('seam').line([[-0.1, 0.95], [0.8, 0.97], [1.15, 1.1]]);
      glass(R, [[-1, 1.2], [0.82, 1.2], [0.76, 1.78], [-1, 1.78]], 0.1, 0.04);
      lamp(R, [[0.95, 0.7], [1.17, 0.7], [1.17, 1.12], [0.98, 1.12]], [[[1.05, 0.74], [1.05, 0.86]], [[1.06, 0.99], [1.06, 1.08]]], [[0.99, 0.9], [1.15, 0.9], [1.15, 0.96], [0.99, 0.96]], { r: 0.03, gw: 0.03 });
      R.on('seam').line([[-0.1, 0.7], [0.82, 0.7], [0.88, 1.3], [0.82, 1.95], [-0.1, 1.95]]);
      R.on('metal').rect(-0.2, 1.06, 0.4, 1.1, 0.015);
      R.on('dark').poly([[-0.2, 0], [1.6, 0], [1.6, 0.6], [-0.2, 0.62]]);
    },
    build(m, lod) {
      base(m, h, lod, 0.48, 0.94);
      const z = h.z(0.95), y = 1.2;
      m.both(() => {
        wingMirror(m, [h.sideX(z, y - 0.04) - 0.07, y, z], lod, M.gloss, 0x171717, 1.2);
        if (lod === 0) { handle(m, h, h.z(1.65), 1.08, M.solid, 0x151515); handle(m, h, h.z(2.15), 1.08, M.solid, 0x151515); }
        if (lod < 2) { const fz = h.z(1.45); m.use(M.blink); m.box(h.sideX(fz, 0.9), 0.9, fz, 0.016, 0.035, 0.08, 'l'); }
      });
      if (lod < 2) { wipers(m, h, 1.2); m.use(M.tail); m.box(0, 1.88, h.rearZ(0, 1.88), 0.4, 0.04, 0.02); }
      if (lod < 2) speedLabel(m, -0.58, 0.94, h.rearZ(0.58, 0.94) + (lod ? 0.04 : 0.015));
      if (lod === 0) {
        // rear wiper, roof aerial and a step under the sliding door
        m.use(M.solid, 0x111111);
        m.tube([[0, 1.24, h.rearZ(0, 1.24) + 0.012], [0.45, 1.3, h.rearZ(0.45, 1.3) + 0.012]], 0.011, 4);
        m.tube([[0, H - 0.01, h.z(1.4)], [0, H + 0.12, h.z(1.55)]], [0.012, 0.004], 4);
        m.both(() => { const sz = h.z(2.45); m.box(h.sideX(sz, 0.45) - 0.03, 0.33, sz, 0.08, 0.04, 0.9); });
      }
    },
  };
}

export function ambulance(): ModelDef {
  const L = 5.4, W = 1.95, H = 2.6, B = 2.5, wheels = wheels4(3.1, 0.95, L, 0.85, 0.36, 0.235);
  const h = new Hull({
    L, W, H, wheels,
    deck: [[-1, 1.1], [0.1, 1.15], [0.6, 1.3], [1.25, 1.98], [1.5, 2.3], [1.75, 2.46], [2.1, B], [7, B]],
    floor: [[-1, 0.34], [0.5, 0.34], [4.5, 0.36], [5.5, 0.46]],
    nose: [[0.2, 0.04], [0.5, 0], [0.85, 0.04], [1.0, 0.1], [1.08, 0.25], [1.22, 0.7], [1.85, 1.2], [2.2, 1.42], [2.5, 1.8]],
    tail: [[0.3, 0.05], [0.55, 0], [2.4, 0.05], [2.6, 0.1]],
    noseR: [0.38, 0.45], tailR: [0.2, 0.22], noseBow: 0.1, tailBow: 0.02,
    tuck: 0.06, waist: 0.4, shoulder: 0.1, crown: 0.07, edge: 0.16, noseEdge: 0.12, tailEdge: 0.1, footR: 0.06,
    flare: 0.015, archGap: 0.05, rakeFix: 1, rows: 6, upRows: 15, pivotH: 0.3, ends: [0.48, 5.0], longK: 0.85,
  });
  return {
    id: 'ambulance', L, W, H, wheels, hull: h, ppm: 44, wrapR: 0.42, band: [0.3, B], topRange: [99, 99.1], topCut: 2,
    cabin: { kind: 2, halfW: 0.9, dash: h.z(0.95), seat: h.z(2.05), rear: 0, end: h.z(2.35), belt: 1.25, roof: 1.95 },
    panels: [1.05, 2.16, 3.35, 0.35], screens: screens(h, 1.26, 1.84, 1.4, 1.95), screenW: 0.8,
    grille: [-0.1, 0.62, 0.52, 0.92], grilleStyle: 1, matte: 0.85, pivot: 0.65, lampY: [0.85, 1.0], tailZone: [0.5, 0.88, -0.08],
    // letters on the bonnet are stretched along it so they read from the road ahead
    lettering: [[0, 0, 0.39, 1.4, 0.46, 1], [1, 0, 2.13, 1.2, 0.2, 0], [2, 3.2, 2.16, 1.5, 0.24, 0], [2, 3.2, 0.91, 1.3, 0.36, 2]],
    paint({ side: S, front: F, rear: R }) {
      glass(F, screen(1.24, 1.84, 1.06, 0.98), 0.1, 0.04);
      glass(S, [[0.98, 1.25], [1.38, 1.82], [2.08, 1.84], [2.08, 1.28]], 0.06);
      glass(S, [[2.5, 1.4], [3.9, 1.4], [3.9, 1.95], [2.5, 1.95]], 0.08);
      S.on('seam').line(chaikin([[1.03, 1.25], [1.05, 0.95], [1.42, 0.7], [1.45, 0.45], [2.16, 0.45], [2.16, 1.93], [1.45, 1.93]], 1));
      S.ring(2.3, 0.5, 3.35, 2.0, 0.06).line([[3.35, 1.2], [5.1, 1.2]]);
      // livery: thin blue stripe, dark skirt with a chequered edge, blue rear quarter
      S.on('paintB').rect(0.6, 1.1, 4.6, 1.17).poly([[4.3, 0.7], [7.5, 0.7], [7.5, 2.7], [4.75, 2.7], [4.5, 1.6]]);
      S.on('paintB', 'sub').line([[4.75, 0.9], [5.1, 1.5], [4.85, 2.1], [5.2, 2.6]], 0.07).line([[5.1, 1.5], [4.6, 1.7]], 0.05);
      S.on('dark').rect(0.5, 0, 7.5, 0.72);
      S.on('paintC').rect(2.2, 0.58, 3.6, 0.72);
      F.on('paintB').poly([[-1, 0.95], [0.8, 0.95], [1.1, 1.22], [-1, 1.22]], 0.02);
      lamp(F, [[0.52, 0.74], [0.95, 0.76], [1.28, 0.86], [1.36, 1.0], [1.0, 0.98], [0.55, 0.92]], [[[0.58, 0.905], [1.25, 0.975]]],
        [[1.08, 0.82], [1.26, 0.875], [1.3, 0.94], [1.08, 0.925]], { proj: [[0.7, 0.83, 0.04], [0.9, 0.85, 0.04]], r: 0.04 });
      F.on('dark').poly([[-0.2, 0.64], [0.46, 0.64], [0.52, 0.92], [-0.2, 0.92]], 0.04);
      F.on('metal').line([[-0.1, 0.72], [0.47, 0.72]], 0.03).line([[-0.1, 0.85], [0.5, 0.85]], 0.03).circle(0, 0.785, 0.08);
      F.on('dark').poly([[-0.2, 0], [1.8, 0], [1.8, 0.56], [1.1, 0.62], [-0.2, 0.62]], 0.03);
      glass(R, [[0.1, 1.4], [0.8, 1.4], [0.78, 1.95], [0.1, 1.95]], 0.08, 0.03);
      lamp(R, [[0.95, 0.75], [1.32, 0.75], [1.32, 1.35], [0.98, 1.35]], [[[1.05, 0.8], [1.06, 0.96]], [[1.07, 1.12], [1.07, 1.3]]], [[0.98, 1.0], [1.3, 1.0], [1.3, 1.08], [0.98, 1.08]], { r: 0.03, gw: 0.035 });
      R.on('seam').line([[-0.1, 0.62], [0.9, 0.62], [0.88, 2.2], [-0.1, 2.2]]).line([[0, 0.62], [0, 2.2]], 0.02);
      R.on('dark').rect(-0.2, 0, 1.8, 0.6);
      R.on('paintB', 'sub').rect(-0.2, 0.7, 0.34, 0.9).rect(-0.2, 1.97, 0.62, 2.3);
      for (const y of [0.95, 1.2]) R.on('paintC').poly([[-0.2, y + 0.12], [0.9, y - 0.1], [0.9, y + 0.02], [-0.2, y + 0.24]]);
      R.on('paintC', 'sub').rect(-0.3, 1.38, 1, 2);
    },
    build(m, lod) {
      base(m, h, lod, 0.5, 0.8, 0.6);
      const z = h.z(1.22), y = 1.28;
      m.both(() => {
        wingMirror(m, [h.sideX(z, y - 0.05) - 0.07, y, z], lod, M.gloss, 0x171717, 1.3);
        if (lod === 0) { handle(m, h, h.z(1.95), 1.12, M.solid, 0x151515); handle(m, h, h.z(2.5), 1.12, M.solid, 0x151515); }
        m.use(M.beacon, 0x1040ff);
        // corner beacons
        const bz = h.z(L - 0.45), by = 2.25;
        m.box(h.sideX(bz, by), by, bz, 0.04, 0.1, 0.4, 'l');
        m.box(0.72, 2.37, h.rearZ(0.72, 2.37), 0.36, 0.09, 0.05, 'f');
        if (lod < 2) { m.use(M.beacon, 0x1040ff); m.box(0.6, 0.56, h.frontZ(0.6, 0.56) - 0.005, 0.16, 0.05, 0.03, 'k'); }
      });
      const lz = h.z(2.0), ly = h.topY(0, lz);
      lightbar(m, ly - 0.01, lz, 1.4, H - ly - 0.02, lod, 1);
      if (lod < 2) wipers(m, h, 1.28);
    },
  };
}
