import { offsetRing, ringEdges, type MeshBuilder, type Vec2, type Vec3 } from '../_kit/kit';
import { along, bx, cbx, column, face, front, pierced, recess, run, type Hole } from './geom';
import { GALLERY as G, GALLERY_TOP as GT, PARAPET as PAR, WING, wing } from './layout';
import { M } from './materials';


/** Street front of the viewing gallery. */
function street(b: MeshBuilder, a: Vec2, c: Vec2, main: boolean) {
  along(b, a, c, (len) => {
    const holes: Hole[] = [];
    if (b.lod < 2) {
      if (main) holes.push([10.5, 0.3, 18.5, 2.7], [19.8, 0, 21.6, 2.6]);
    }
    pierced(b, M.wall, 0, -1, len, 3.1, holes);
    for (const h of holes) {
      recess(b, M.trim, main && h[0] < 15 ? M.glass : M.shutter, ...h, 0.35);
      if (b.near) for (let x = h[0] + 1.3; x < h[2] - 0.5; x += 1.35) bx(b, M.metal, x, h[1], -0.35, x + 0.06, h[3], -0.3);
    }
    // red band
    run(b, M.red, -0.05, len + 0.05, b.near ? [[0, 3.0], [0.12, 3.1], [0.2, 3.25], [0.2, 3.45], [0.05, 3.6], [-0.3, 3.6], [-0.3, 3.0]] : [[0, 3.0], [0.2, 3.25], [0.05, 3.6], [-0.3, 3.6], [-0.3, 3.0]]);
    // parapet
    bx(b, M.wallTall, 0, 3.55, -0.3, len, PAR - 0.12, 0.05);
    cbx(b, M.red, -0.05, PAR - 0.12, -0.38, len + 0.05, PAR, 0.12, 0.03, true);
    if (main) {
      // curved shelter roof over the side entrance
      const arc: Vec2[] = [[0, 3.0], [0.5, 3.02], [1.0, 2.95], [1.3, 2.8], [1.4, 2.6]];
      run(b, M.canopy, 10, 19, [...arc.map(([z, y]): Vec2 => [z, y - 0.06]).reverse(), ...arc]);
      if (b.near) for (const x of [10.2, 14.5, 18.8]) b.strut(M.metal, [x, 0, 1.3], [x, 2.75, 1.3], 0.035);
      if (b.near) {
        for (const x of [12, 14.5, 17]) b.block(M.lamp, x, 2.88, 0.6, 0.6, 0.06, 0.2, { bottom: true });
        b.strut(M.metal, [2, 1, 1.0], [9, 1, 1.0], 0.025);
        for (let x = 2; x <= 9; x += 1.75) b.strut(M.metal, [x, 0, 1.0], [x, 1, 1.0], 0.025);
      }
    }
    // festive festoons along both street fronts
    if (main || b.near) for (let k = 0; k < 3; k++) for (let x = 1; x < len - 3; x += 3) {
      const pts = Array.from({ length: b.pick(7, 4) }, (_, i): Vec3 => { const t = i / (b.pick(7, 4) - 1), j = Math.sin(x * 1.7 + k * 2.3) * 0.07; return [x + t * 3, 5.0 - k * 0.2 - Math.sin(t * Math.PI) * (0.4 + k * 0.08 + j), 0.1]; });
      b.tube(k ? M.festoonB : M.festoonA, pts, b.pick(0.025, 0.06), { radial: 3, caps: false });
    }
  });
}

const isStreet = (m: Vec2, a: Vec2, c: Vec2) => Math.hypot(m[0] - (a[0] + c[0]) / 2, m[1] - (a[1] + c[1]) / 2) < 0.5;

export function southWing(b: MeshBuilder) {
  const A = wing(0, 0.3), B = wing(27.9, 0.3), C = wing(28.3, 65.6);
  if (b.lod === 2) {
    b.extrude(M.wallTall, WING, -1, G);
    b.extrude(M.wallTall, WING, G, PAR, { top: false });
    b.extrude(M.dark, offsetRing(WING, -2), G, GT, { top: false });
    b.extrude(M.trim, WING, GT, GT + 0.5, { top: M.roof });
    along(b, B, A, (l) => front(b, M.red, 0, 3.0, l, 3.6, 0.05));
    return;
  }
  // B -> A faces the road; C -> B faces Temple Street
  street(b, B, A, true);
  street(b, C, B, false);
  b.cap(M.court, WING, G);
  const edges = ringEdges(WING);
  edges.forEach((e) => {
    if (isStreet(e.mid, A, B) || isStreet(e.mid, B, C)) return;
    b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      const h = e.len / 2, holes: Hole[] = [];
      for (let x = -h + 2.5; x < h - 2; x += 4.5) holes.push([x - 0.7, 1.1, x + 0.7, 2.8]);
      pierced(b, M.wallTall, -h, -1, h, G, holes);
      for (const o of holes) recess(b, M.trim, M.shutter, ...o, 0.2);
      // dark railing on the court side
      bx(b, M.red, -h, G - 0.25, -0.1, h, G + 0.05, 0.08, true);
      bx(b, M.iron, -h, G + 0.95, -0.12, h, G + 1.0, -0.06, true);
      if (b.near) for (let x = -h + 0.2; x < h; x += 0.4) front(b, M.iron, x, G, x + 0.04, G + 0.95, -0.09);
    });
  });
  // open colonnade
  const inner = offsetRing(WING, -1.3);
  for (const e of ringEdges(inner)) {
    const n = Math.max(1, Math.round(e.len / 4.2));
    b.at(e.a[0], 0, e.a[1], e.rotY, () => {
      for (let i = 0; i < n; i++) column(b, M.trim, M.red, (i / n) * e.len, G, 0, GT - G, 0.42, 0.3);
      if (b.near && e.len > 20) for (let i = 0; i < n; i += 2) b.block(M.lamp, ((i + 0.5) / n) * e.len, GT - 0.08, -1.2, 1, 0.08, 0.2, { bottom: true });
    });
  }
  // roof slab and balustrade
  const slab = offsetRing(WING, 0.5);
  b.extrude(M.trim, slab, GT, GT + 0.45, { top: M.roof, bottom: M.wallTall });
  for (const e of ringEdges(offsetRing(WING, -0.4))) b.at(e.a[0], 0, e.a[1], e.rotY, () => {
    bx(b, M.trim, 0, GT + 1.0, -0.2, e.len, GT + 1.15, 0.05, true);
    if (b.near) {
      if (e.len > 20) for (let x = 0.15; x < e.len; x += 0.3) bx(b, M.trimFine, x, GT + 0.45, -0.12, x + 0.14, GT + 1.0, -0.02);
      else for (let x = 0.15; x < e.len; x += 0.3) front(b, M.trimFine, x, GT + 0.45, x + 0.14, GT + 1.0, -0.05);
      bx(b, M.trimFine, 0, GT + 0.45, -0.18, e.len, GT + 0.6, 0.03);
    } else front(b, M.trimFine, 0, GT + 0.45, e.len, GT + 1.0, -0.05);
  });
  // red line under the slab edge
  if (b.near) b.extrude(M.redFine, offsetRing(WING, 0.52), GT, GT + 0.06, { top: false });
}
