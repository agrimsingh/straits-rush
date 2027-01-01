// Extra trim for the high tier. It lives in its own mesh so the baked geometry stays the same on every tier.
import { MeshBuilder, type Vec2 } from '../_kit/kit';
import { run } from './facade';
import { arc, band, blk, rake, type B } from './geom';
import { CENTRE, CLOCK_R, CLOCK_Y, CORNICE, FLOOR, FRONT, ORDER, OUTER, PORTICO_W, PORTICO_X, PORTICO_Z, SHAFT, TH, TZ } from './layout';
import { S } from './look';

function teeth(b: B, L: number) {
  const n = Math.round(L / 0.2);
  for (let i = 0; i < n; i++) { const x = -L / 2 + ((i + 0.5) * L) / n; blk(b, S.small, x - 0.05, CORNICE - 1.02, x + 0.05, CORNICE - 0.88, 0.26, 0.36, 't'); }
}

function towerDetail(b: B) {
  // Raised hour marks and hands
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, x = Math.sin(a) * CLOCK_R * 0.85, y = CLOCK_Y + Math.cos(a) * CLOCK_R * 0.85;
    b.ellipsoid(S.metal, [x, y, 0.1], 0.06, 6, 4);
  }
  for (const [a, l] of [[-1.05, 0.42], [1.05, 0.56]]) b.beam(S.metal, [0, CLOCK_Y, 0.16], [Math.sin(a) * l * CLOCK_R, CLOCK_Y + Math.cos(a) * l * CLOCK_R, 0.16], 0.08, 0.05);
  band(b, S.small, 0, CLOCK_Y, CLOCK_R + 0.08, CLOCK_R + 0.18, 0.16, 0.06, 32, Math.PI * 2, 0);
  const path: Vec2[] = Array.from({ length: 13 }, (_, i) => [-2.3 + (4.6 * i) / 12, SHAFT - 0.7 + 0.95 * Math.sin((Math.PI * i) / 12)]);
  rake(b, S.small, path, [[0.2, 0.12], [0.36, 0.14], [0.36, 0.26], [0.2, 0.28]]);
}

function frontDetail(b: B) {
  const inner = PORTICO_X - PORTICO_W, outer = PORTICO_X + PORTICO_W;
  for (const [x0, x1] of [[OUTER, outer], [inner, CENTRE], [-CENTRE, -inner], [-outer, -OUTER]]) run(b, [x0, FRONT], [x1, FRONT], (L) => {
    teeth(b, L);
    for (const x of [-L / 4, L / 4]) {
      rake(b, S.small, arc(x, 5.3 - 1.05, 1.05, 10), [[0, 0], [0.1, 0.03], [0.1, 0.18], [0, 0.2]]);
      for (const k of [-1, 1]) b.ellipsoid(S.small, [x + k * 0.9, FLOOR + 5.05, 0.2], [0.1, 0.25, 0.12], 6, 4);
    }
  });
  for (const k of [-1, 1]) b.at(k * PORTICO_X, 0, PORTICO_Z, Math.PI, () => {
    teeth(b, 2 * PORTICO_W);
    for (const x of [-4.3, 0, 4.3]) {
      for (let i = -6; i <= 6; i++) blk(b, S.steel, x + i * 0.2 - 0.015, 1.1, x + i * 0.2 + 0.015, 4.15 + Math.sqrt(Math.max(0, 1.35 ** 2 - (i * 0.2) ** 2)), -0.7, -0.66, 'tb');
      blk(b, S.steel, x - 1.2, FLOOR + 1.6, x + 1.2, FLOOR + 1.66, -1.3, -1.22, 'lr');
    }
    blk(b, S.small, -PORTICO_W, ORDER + 0.72, PORTICO_W, ORDER + 0.8, 0.16, 0.22);
  });
}

/** Build the high-tier trim as a separate mesh outside the lightmap. */
export function richDetail(b: B) {
  const d = new MeshBuilder(0, 'victoria-detail');
  for (let i = 0; i < 4; i++) d.at(0, 0, TZ, (i * Math.PI) / 2, () => { d.translate(0, 0, TH); towerDetail(d); });
  frontDetail(d);
  for (const m of [...d.finish().children]) {
    m.name = 'lm-victoria-detail';
    m.userData.lmPart = 'detail';
    m.userData.lmNoShadow = true;
    m.castShadow = false;
    b.add(m);
  }
}
