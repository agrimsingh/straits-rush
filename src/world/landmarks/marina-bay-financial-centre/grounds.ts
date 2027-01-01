// Forecourt furniture: beds, bollards, wayfinding totems, sign fins, lamps and benches.
import type { MeshBuilder, Vec2, Vec3 } from '../_kit/kit';
import { M } from './facade';
import { APRONS, BEDS, BENCHES, BOLLARDS, LAMPS, SIGN_FINS, TOTEMS, type Run } from './grounds-plan';
import type { TowerFrame } from './layout';

const G = 0.12;
const inFrame = (b: MeshBuilder, F: TowerFrame, fn: () => void) => b.at(F.x, 0, F.z, F.rot, fn);
/** Work along a run with +x from a to b and +z to its right. */
function onRun(b: MeshBuilder, r: Run, fn: (len: number) => void) {
  const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1];
  inFrame(b, r.F, () => b.at(r.a[0], 0, r.a[1], Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz))));
}

function bollard(b: MeshBuilder, x: number, z: number) {
  b.lathe(M.steel, [[0.17, 0], [0.17, 0.62], [0.14, 0.7], [0, 0.72]], x, G, z, 10);
}

function bed(b: MeshBuilder, len: number, w: number) {
  const h = 0.45, e = 0.25;
  if (b.lod > 0) { b.block(M.granite, len / 2, -0.5, 0, len, h + 0.5, w, { top: M.soil }); return; }
  for (const s of [-1, 1]) {
    b.block(M.granite, len / 2, -0.5, s * (w / 2 - e / 2), len, h + 0.5, e, { bevel: 0.04 });
    b.block(M.granite, s < 0 ? e / 2 : len - e / 2, -0.5, 0, e, h + 0.5, w - 2 * e);
  }
  b.cap(M.soil, [[e, -w / 2 + e], [len - e, -w / 2 + e], [len - e, w / 2 - e], [e, w / 2 - e]], h - 0.08);
}

export function grounds(b: MeshBuilder) {
  if (b.lod === 2) return;
  for (const a of APRONS) inFrame(b, a.F, () => b.extrude(M.granite, a.ring, -1.5, G - 0.02, { top: M.paving }));
  for (const r of BEDS) onRun(b, r, (len) => bed(b, len, r.w));

  // Leaning fins that carry the name of the complex.
  onRun(b, SIGN_FINS, (len) => {
    for (let i = 0; i < 4; i++) {
      const x = (i / 3) * len, w = i === 2 ? 0.45 : 1.1, h = 5.8, lean = 1.1;
      const ring = (y: number, o: number): Vec3[] => [[x + o, y, -0.14], [x + o + w, y, -0.14], [x + o + w, y, 0.14], [x + o, y, 0.14]];
      b.loft(M.signFin, [ring(0, 0), ring(h, lean)], { smooth: 0, smoothAlong: false, capEnd: true });
      if (b.lod === 0 && w > 1) {
        // upright lettering on the street face
        for (let k = 0; k < 9; k++) {
          const y = 1.8 + k * 0.4, o = x + (lean * y) / h + w / 2, e = k % 3 ? 0.13 : 0.18;
          b.quad(M.totem, [o + e, y, -0.155], [o - e, y, -0.155], [o - e + 0.06, y + 0.28, -0.155], [o + e + 0.06, y + 0.28, -0.155]);
        }
      }
    }
  });
  for (const t of TOTEMS) inFrame(b, t.F, () => b.at(t.p[0], 0, t.p[1], 0.6, () => {
    b.block(M.totem, 0, G, 0, 1.1, 3.6, 0.3, { bevel: 0.03 });
    if (b.lod === 0) {
      b.block(M.dark, 0, 0, 0, 1.16, 0.3, 0.36);
      for (const s of [-1, 1]) {
        const z = s * 0.16, P = (x: number, y: number): Vec3 => [x * s, y, z];
        b.poly(M.totem2, [P(-0.55, 0.6), P(0.55, 1.3), P(0.55, 2.0), P(-0.55, 1.5)]);
        for (let i = 0; i < 4; i++) b.quad(M.paint, P(-0.35, 2.3 + i * 0.18), P(0.3 - (i % 2) * 0.2, 2.3 + i * 0.18), P(0.3 - (i % 2) * 0.2, 2.4 + i * 0.18), P(-0.35, 2.4 + i * 0.18));
        b.quad(M.paint, P(-0.2, 3.15), P(0.2, 3.15), P(0.2, 3.5), P(-0.2, 3.5));
      }
    }
  }));
  if (b.lod > 0) return;

  for (const r of BOLLARDS) onRun(b, r, (len) => {
    const step = r.pots ? 2.2 : 1.6, n = Math.max(1, Math.round(len / step)), w = len / n;
    for (let i = 0; i <= n; i++) {
      bollard(b, i * w, 0);
      if (r.pots && i < n) {
        b.block(M.paleStone, (i + 0.5) * w, G, 0, w - 0.6, 0.6, 0.7, { bevel: 0.03, top: M.soil });
        for (const s of [-1, 1]) b.block(M.granite, (i + 0.5) * w, G + 0.1, s * 0.355, w - 0.85, 0.4, 0.02);
      }
    }
    if (r.lines) for (const o of [1.1, 1.35]) {
      const z = (x: number) => r.lines! * (o + 0.25 * Math.abs(((x / 2.4) % 2) - 1));
      for (let x = 0; x < len - 0.01; x += 1.2) {
        const x1 = Math.min(len, x + 1.2);
        b.cap(M.paint, [[x, z(x)], [x1, z(x1)], [x1, z(x1) + 0.1], [x, z(x) + 0.1]] as Vec2[], G + 0.015);
      }
    }
  });
  for (const l of LAMPS) inFrame(b, l.F, () => {
    const [x, z] = l.p;
    b.cylinder(M.dark, x, 0, z, 0.08, 4.6, 8, { rTop: 0.06 });
    b.cylinder(M.dark, x, 0, z, 0.14, 0.5, 8);
    b.block(M.dark, x, 4.6, z, 0.9, 0.08, 0.3, { bevel: 0.02 });
    b.block(M.lamp, x, 4.57, z, 0.7, 0.03, 0.2, { top: false, bottom: true });
  });
  for (const s of BENCHES) inFrame(b, s.F, () => b.at(s.p[0], 0, s.p[1], s.rot, () => {
    for (const x of [-0.9, 0.9]) b.block(M.granite, x, G, 0, 0.3, 0.36, 0.5);
    for (let i = 0; i < 4; i++) b.block(M.wood, 0, G + 0.36, -0.24 + i * 0.16, 2.4, 0.07, 0.13, { bottom: true });
    b.cylinder(M.steel, 1.9, G, 0, 0.25, 0.85, 10);
    b.cylinder(M.dark, 1.9, G + 0.85, 0, 0.26, 0.06, 10);
  }));
  b.detail('high', (d) => {
    // collars on the bollards and uplights in the beds
    for (const r of BOLLARDS) onRun(d, r, (len) => {
      const n = Math.max(1, Math.round(len / (r.pots ? 2.2 : 1.6)));
      for (let i = 0; i <= n; i++) d.cylinder(M.dark, (i * len) / n, G + 0.5, 0, 0.175, 0.04, 10, { top: false });
    });
    for (const r of BEDS) onRun(d, r, (len) => {
      for (let i = 0; i < r.trees; i++) d.cylinder(M.dark, ((i + 0.5) / r.trees) * len + 0.8, 0.35, 0.3, 0.1, 0.15, 8);
    });
  });
}
