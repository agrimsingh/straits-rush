/** Cab-over 10-foot lorry, with an open dropside bed or an enclosed box body. */
import { chaikin } from './atlas';
import { lamp } from './cars';
import { Hull } from './hull';
import { M, mix, norm, type Mesh, type V2, type V3 } from './kit';
import { addWells, addWheel, G, handle, plate, speedLabel, wheels4 } from './parts';
import type { ModelDef } from './spec';

const box4 = (u0: number, v0: number, u1: number, v1: number): V2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** Upright mirror on a tubular bracket, right side. */
function armMirror(m: Mesh, x: number, y: number, z: number, lod: number) {
  const c: V3 = [x + 0.17, y + 0.02, z - 0.06];
  m.use(M.solid, 0x161616);
  if (lod === 2) { m.box(...c, 0.16, 0.3, 0.06, 'ltb'); return; }
  m.tube([[x - 0.03, y + 0.2, z], [x + 0.15, y + 0.22, z - 0.06], [x + 0.17, y - 0.2, z - 0.06], [x - 0.03, y - 0.18, z]], 0.014, lod ? 3 : 5);
  m.use(M.gloss, 0x1a1a1a);
  if (lod === 0) {
    m.blob([c[0], c[1] + 0.05, c[2]], [0.09, 0.13, 0.05], 6, 10, 0.5, (p) => [p[0], p[1], p[2] > c[2] ? c[2] + (p[2] - c[2]) * 0.4 : p[2]]);
    m.blob([c[0], c[1] - 0.15, c[2]], [0.07, 0.055, 0.04], 4, 8, 0.7, (p) => [p[0], p[1], p[2] > c[2] ? c[2] + (p[2] - c[2]) * 0.4 : p[2]]);
  } else m.box(...c, 0.17, 0.34, 0.07);
  m.use(M.mirror);
  const g = c[2] + 0.04;
  m.quad([c[0] - 0.07, c[1] - 0.06, g], [c[0] + 0.07, c[1] - 0.06, g], [c[0] + 0.07, c[1] + 0.16, g], [c[0] - 0.07, c[1] + 0.16, g], [0, 0, 1]);
}

export function lorry(): ModelDef {
  const L = 4.84, W = 1.88, H = 2.3, cabL = 1.62, roof = 2.1, bed = 0.92;
  const wheels = wheels4(2.6, 0.95, L, 0.76, 0.34, 0.2);
  wheels[2].w = wheels[3].w = 0.34; wheels[2].x = 0.72; wheels[3].x = -0.72;
  const back = L - cabL;
  const h = new Hull({
    L, W, H, wheels, split: 1.0, density: 1.25,
    deck: [[-1, roof - 0.04], [0.5, roof], [6, roof]],
    floor: [[-1, 0.36], [6, 0.36]],
    plan: [[0, 0.88]],
    nose: [[0.3, 0.03], [0.5, 0], [1.1, 0.03], [1.3, 0.1], [1.95, 0.3], [2.2, 0.45]],
    tail: [[0, back], [3, back]],
    noseR: [0.2, 0.22], tailR: [0.08, 0.08], noseBow: 0.07, tailBow: 0,
    tuck: 0.04, waist: 0.4, shoulder: 0.08, crown: 0.05, edge: 0.12, noseEdge: 0.12, tailEdge: 0.08, footR: 0.05,
    flare: 0.02, archGap: 0.05, rakeFix: 1, rows: 6, upRows: 12, pivotH: 0.4, ends: [0.45, 1.45], endSegs: 16,
  });
  const z0 = h.z(cabL + 0.08), z1 = h.zr - 0.04, zc = (z0 + z1) / 2, len = z1 - z0, hw = W / 2 - 0.02;
  const lampX = 0.62, lampY = 0.68;
  const at: [V3, V3] = [[0.67, 0.7, h.frontZ(0.67, 0.7)], [lampX - 0.04, lampY, z1 - 0.05]];
  return {
    id: 'lorry', lampAt: [at, at], L, W, H, wheels, hull: h, fineSeams: 1, ppm: 44, wrapR: 0.3, band: [0.34, roof], topRange: [99, 99.1], topCut: 2,
    cabin: { kind: 2, halfW: 0.8, dash: h.z(0.2), seat: h.z(1.15), rear: 0, end: h.z(1.5), belt: 1.3, roof: 1.95 },
    panels: [0.3, 1.46, 3, 0.36], screenW: 0.8,
    screens: [[h.s(h.frontZ(0, 1.26)), 1.26, h.s(h.frontZ(0, 1.95)), 1.95], [cabL, 1.52, cabL, 1.83]],
    grille: [-0.1, 0.86, 0.62, 1.06], grilleStyle: 1, matte: 0.6, pivot: 0.6, lampY: [0.7, lampY], livery: 'lorry', variants: 0.5,
    cargo: [[0, bed + 0.15, zc, hw * 2, 0.4, len, G.alt], [0, (bed + H) / 2, zc, hw * 2, H - bed, len, G.extra]],
    backPane: [cabL, 0.55, 1.52, 1.84],
    // owner's name and address on both doors
    lettering: [[2, 1.08, 1.0, 0.54, 0.17, 4]],
    paint({ side: S, front: F }) {
      const scr: V2[] = [[-1, 1.24], [0.86, 1.27], [0.84, 1.94], [-1, 1.97]];
      F.on('dark').poly(scr, 0.1, 0.04); F.on('glass').poly(scr, 0.1);
      const win: V2[] = [[0.36, 1.22], [0.42, 1.4], [0.56, 1.92], [1.36, 1.92], [1.38, 1.3], [0.7, 1.3]];
      S.on('dark').poly(win, 0.06, 0.025); S.on('glass').poly(win, 0.06);
      S.on('seam').line(chaikin([[0.3, 1.2], [0.3, 0.62], [0.55, 0.62], [0.72, 0.8], [1.2, 0.8], [1.46, 0.6], [1.46, 1.98], [0.55, 1.98]], 1));
      S.on('dark').rect(0.2, 0.3, 0.55, 0.5);
      // headlamps low in the bumper corners, indicators above
      lamp(F, [[0.46, 0.6], [0.92, 0.6], [0.96, 0.8], [0.5, 0.82]], [[[0.54, 0.79], [0.9, 0.775]]], box4(0.82, 0.62, 0.94, 0.76), { proj: [[0.6, 0.7, 0.04], [0.74, 0.7, 0.04]], r: 0.03 });
      F.on('dark').poly([[-0.2, 0.87], [0.6, 0.88], [0.56, 1.05], [-0.2, 1.05]], 0.03);
      F.on('metal').line([[-0.1, 1.08], [0.6, 1.08], [0.75, 1.12]], 0.03).circle(0, 0.96, 0.07, 0.045);
      F.on('seam').line([[-0.1, 0.58], [1.2, 0.58]]).line([[-0.1, 1.16], [0.8, 1.18]]);
      F.on('dark').rect(-0.2, 0.2, 1.3, 0.4);
    },
    build(m, lod) {
      m.both(() => h.emit(m, lod));
      const all = h.axles.splice(1); addWells(m, h, lod); h.axles.push(...all);
      wheels.forEach((w, i) => addWheel(m, w, i + 1, lod, 0.58, 0, 0));
      plate(m, 0, 0.48, h.frontZ(0, 0.48) - 0.015, -1, 0.52, 0.12, 0.03, lod);
      plate(m, 0, lampY, z1 - 0.06, 1, 0.52, 0.12, 0, lod);
      if (lod < 2) {
        m.use(M.liner);
        m.quad([-0.7, 0.4, h.z(0.2)], [0.7, 0.4, h.z(0.2)], [0.7, 0.4, h.z(1.5)], [-0.7, 0.4, h.z(1.5)], [0, -1, 0]);
        m.use(M.solid, 0x111111);
        for (const x of [-0.05, 0.6]) m.tube([[x, 1.3, h.frontZ(x, 1.3) - 0.012], [x - 0.5, 1.38, h.frontZ(x - 0.5, 1.38) - 0.014]], 0.012, 4);
        m.both(() => {
          const z = h.z(1.25);
          if (lod === 0) handle(m, h, z, 1.18, M.solid, 0x151515);
          m.use(M.blink); m.box(h.sideX(h.z(0.4), 1.0), 1.0, h.z(0.4), 0.016, 0.05, 0.1, 'l');
        });
      }
      m.both(() => armMirror(m, h.sideX(h.z(0.42), 1.5), 1.5, h.z(0.42), lod));

      // chassis rails, tank, side guards, rear bar and lamps
      m.use(M.solid, 0x1c1c1d);
      const c0 = h.z(1.4);
      if (lod === 2) m.box(0, 0.72, (c0 + z1) / 2, 1.0, 0.3, z1 - c0 - 0.1, 'tf');
      else {
        m.both(() => m.box(0.4, 0.74, (c0 + z1) / 2, 0.08, 0.2, z1 - c0 - 0.1, 'f'));
        m.box(0, 0.84, zc, 1.5, 0.06, len - 0.1);
        m.box(0, 0.34, wheels[2].z, 1.2, 0.1, 0.1, 'lr');
        m.box(0, 0.42, z1 - 0.12, 1.6, 0.08, 0.06);
        m.box(0, lampY, z1 - 0.12, 1.7, 0.16, 0.08);
        m.both(() => {
          m.box(0.4, 0.55, z1 - 0.14, 0.06, 0.3, 0.05);
          if (lod === 0) m.box(0.76, 0.3, wheels[0].z + 0.42, 0.2, 0.26, 0.02);
          m.box(0.72, 0.36, wheels[2].z + 0.42, 0.36, 0.4, 0.02);
          for (const y of lod ? [0.6] : [0.52, 0.68]) m.box(hw - 0.08, y, (z0 + wheels[2].z - 0.45) / 2, 0.04, lod ? 0.2 : 0.08, wheels[2].z - 0.5 - z0);
        });
        m.use(M.metal, 0x8a8c8e);
        if (lod === 0) m.rbox([-0.62, 0.62, z0 + 0.6], [0.36, 0.34, 0.7], 0.06, 1); else m.box(-0.62, 0.62, z0 + 0.6, 0.36, 0.34, 0.7);
        m.use(M.solid, 0x222222); m.box(0.62, 0.64, z0 + 0.5, 0.34, 0.3, 0.5);
      }
      m.both(() => {
        m.use(M.tail); m.box(lampX - 0.04, lampY, z1 - 0.07, 0.24, 0.11, 0.04, 'f');
        m.use(M.blink); m.box(lampX + 0.14, lampY, z1 - 0.07, 0.1, 0.11, 0.04, 'f');
      });

      // open dropside bed with a headboard
      m.group = G.alt;
      const side = 0.38;
      m.use(M.cargo);
      if (lod === 2) m.box(0, bed + side / 2 - 0.03, zc, hw * 2, side + 0.06, len, 'b');
      else {
        m.box(0, bed - 0.03, zc, hw * 2, 0.08, len);
        m.use(M.solid, 0x5a4a3a); m.quad([-hw + 0.04, bed + 0.015, z1 - 0.04], [hw - 0.04, bed + 0.015, z1 - 0.04], [hw - 0.04, bed + 0.015, z0 + 0.04], [-hw + 0.04, bed + 0.015, z0 + 0.04], [0, 1, 0]);
        m.use(M.cargo);
        m.both(() => m.box(hw - 0.02, bed + side / 2, zc, 0.04, side, len, 'b'));
        if (lod === 0) {
          // lashing hooks along the bed edge
          m.use(M.solid, 0x2a2a2a);
          m.both(() => { for (let z = z0 + 0.4; z < z1 - 0.2; z += 0.6) m.box(hw + 0.01, bed - 0.05, z, 0.03, 0.04, 0.06, 'l'); });
          m.use(M.cargo);
        }
        m.box(0, bed + side / 2, z1 - 0.02, hw * 2 - 0.08, side, 0.04, 'blr');
        if (lod < 2) speedLabel(m, -hw + 0.3, bed + side / 2, z1 + 0.03);
        m.use(M.cargo);
        m.box(0, bed + 0.3, z0 + 0.03, hw * 2, 0.6, 0.05, 'b');
        // headboard frame
        m.use(M.solid, 0x2a2a2a);
        m.box(0, roof - 0.04, z0 + 0.03, hw * 2, 0.06, 0.06);
        for (const x of lod ? [-0.88, 0, 0.88] : [-0.88, -0.44, 0, 0.44, 0.88]) m.box(x, (bed + 0.6 + roof) / 2, z0 + 0.03, 0.05, roof - bed - 0.64, 0.05, 'tb');
        if (lod === 0) {
          m.box(0, 1.47, z0 + 0.03, hw * 2, 0.04, 0.04);
          // pressed ribs and stakes
          m.use(M.cargo);
          m.both(() => {
            for (const y of [0.12, 0.26]) m.tube([[hw, bed + y, z0 + 0.1], [hw, bed + y, z1 - 0.1]], 0.018, 4);
            m.box(hw, bed + side, zc, 0.06, 0.03, len);
            m.use(M.solid, 0x2a2a2a);
            for (const t of [0.02, 0.5, 0.98]) m.box(hw + 0.005, bed + side / 2, mix(z0, z1, t), 0.03, side + 0.08, 0.07, 'l');
            m.use(M.cargo);
          });
          for (const y of [0.12, 0.26]) m.tube([[-hw + 0.1, bed + y, z1], [hw - 0.1, bed + y, z1]], 0.018, 4);
        }
        // a few crates and a tarp-covered load
        const crate = (c: V3, s: V3, col: number) => { m.use(M.solid, col); if (lod === 0) m.rbox(c, s, 0.02, 1); else m.box(...c, ...s, 'b'); };
        crate([-0.4, bed + 0.3, z0 + 0.5], [0.8, 0.6, 0.7], 0x9a7a52);
        crate([0.45, bed + 0.22, z0 + 0.45], [0.6, 0.44, 0.5], 0x3a5a78);
        crate([-0.45, bed + 0.78, z0 + 0.5], [0.55, 0.36, 0.5], 0x8a6c48);
        m.use(M.cloth, 0x3d6b4a);
        if (lod === 0) m.blob([0.1, bed + 0.05, z1 - 0.9], [0.65, 0.5, 0.6], 6, 10, 0.6, (p) => [p[0], Math.max(p[1], bed + 0.02), p[2]]);
        else m.box(0.1, bed + 0.25, z1 - 0.9, 1.2, 0.5, 1.1, 'b');
      }

      // enclosed box body
      m.group = G.extra;
      const bh = H - bed + 0.04, by = bed - 0.04 + bh / 2;
      m.use(M.cargo);
      if (lod === 0) m.rbox([0, by, zc], [hw * 2, bh, len], 0.03, 1); else m.box(0, by, zc, hw * 2, bh, len, lod === 2 ? 'b' : '');
      if (lod < 2) {
        m.use(M.metal, 0xb4b6b8);
        m.both(() => {
          for (const y of [by - bh / 2 + 0.03, by + bh / 2 - 0.03]) m.box(hw, y, zc, 0.02, 0.07, len, 'l');
          for (const z of [z0 + 0.03, z1 - 0.03]) m.box(hw, by, z, 0.02, bh, 0.07, 'l');
        });
        // rear roller door and its frame
        m.use(M.solid, 0x9c9e9e);
        m.box(0, by, z1 + 0.005, hw * 2 - 0.2, bh - 0.16, 0.012, 'f');
        speedLabel(m, -hw + 0.3, bed + 0.3, z1 + 0.025);
        if (lod === 0) {
          m.use(M.solid, 0x6e7070);
          for (let y = bed + 0.15; y < H - 0.1; y += 0.14) m.quad([-hw + 0.1, y, z1 + 0.014], [hw - 0.1, y, z1 + 0.014], [hw - 0.1, y + 0.015, z1 + 0.014], [-hw + 0.1, y + 0.015, z1 + 0.014], norm([0, -0.3, 1]));
          m.use(M.solid, 0x222222); m.box(0, bed + 0.14, z1 + 0.02, 0.3, 0.04, 0.03, 'f');
          m.use(M.cargo);
          m.both(() => { for (let z = z0 + 0.5; z < z1 - 0.3; z += 0.5) m.box(hw + 0.004, by, z, 0.012, bh - 0.14, 0.04, 'ltb'); });
        }
      }
      m.group = 0;
    },
  };
}
