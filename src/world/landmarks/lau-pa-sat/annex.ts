// Corner pavilions outside the octagon.
import { MASK, N_MENUS, N_SIGNS, N_STRIPS, backUV, menuUV, panelUV, signUV, stripUV } from './atlas';
import type { Geo, P3 } from './geo';
import type { Look } from './look';
import { ANNEXES, PAVILION, PAVILION_R, faceRot, onPaving, type Annex } from './plan';
import { tiles } from './roof';
import { awning, counter, counterTop, kitchen, lightbox, stallRand, nameBoard } from './stalls';

const FLOOR = 0.15;

function pavilion(g: Geo, L: Look, a: Annex, n: number) {
  g.at(a.u, a.d, 0, () => {
    const hw = a.w / 2, hd = a.len / 2, e = a.eave, o = 0.8, rise = (hd + o) * 0.55, top = e + rise, rh = hw - hd;
    const lod = g.lod, W = hw + o, D = hd + o;
    const c = (sx: number, sz: number, dy = 0): P3 => [sx * W, e + dy, sz * D];
    const r = (sx: number, dy = 0): P3 => [sx * rh, top + dy, 0];
    for (const [m, hint, dy] of lod < 2 ? [[L.roof, [0, 1, 0], 0], [L.ceil, [0, -1, 0], -0.14]] as const : [[L.roof, [0, 1, 0], 0]] as const) {
      g.set(dy ? 1.0 : 0.05);
      for (const s of [-1, 1]) {
        g.opoly(m, [c(-1, s, dy), c(1, s, dy), r(1, dy), r(-1, dy)], hint);
        g.opoly(m, [c(s, -1, dy), c(s, 1, dy), r(s, dy)], hint);
      }
    }
    g.set(0.2);
    const edge: [P3, P3][] = [[c(-1, 1), c(1, 1)], [c(1, 1), c(1, -1)], [c(1, -1), c(-1, -1)], [c(-1, -1), c(-1, 1)]];
    for (const [p, q] of edge) {
      if (lod === 0) { g.beam(L.trim, p, q, 0.12, 0.2); tiles(g, L.trimCut, p, q, 1.9, -0.4, MASK.teeth); }
      else g.opoly(L.trim, [p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], [p[0] + q[0], 0, p[2] + q[2]]);
    }
    g.set(0.2); g.box(L.kerb, -hw - 0.5, -3, -hd - 0.5, hw + 0.5, FLOOR, hd + 0.5, 'Y');
    g.set(0.9); g.rectY(L.floor, -hw - 0.5, hw + 0.5, -hd - 0.5, hd + 0.5, FLOOR);
    if (lod > 1) { g.set(1); g.box(L.farBand, -hw + 0.5, FLOOR, -hd + 0.5, hw - 0.5, e, hd - 0.5, 'yY'); return; }
    g.set(0.03);
    g.beam(L.ridge, r(-1), r(1), 0.25, 0.2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.beam(L.ridge, c(sx, sz, 0.03), r(sx, 0.03), 0.2, 0.16);
    // tile courses
    for (let t = 0.12; t < 0.95; t += 0.1) {
      const y = e + rise * t, ww = W + (rh - W) * t, dd = D * (1 - t);
      for (const s of [-1, 1]) {
        g.opoly(L.ridge, [[-ww, y + 0.05, s * dd], [ww, y + 0.05, s * dd], [ww, y - 0.01, s * dd], [-ww, y - 0.01, s * dd]], [0, 0.3, s]);
        g.opoly(L.ridge, [[s * ww, y + 0.05, -dd], [s * ww, y + 0.05, dd], [s * ww, y - 0.01, dd], [s * ww, y - 0.01, -dd]], [s, 0.3, 0]);
      }
    }
    if (lod === 0) for (const s of [-1, 1]) { g.lathe(L.trim, [[0.05, 0], [0.12, 0.3], [0.04, 0.5], [0, 1.0]], s * rh, top, 0, 6); g.lathe(L.gutter, [[0.35, -0.3], [0.3, 0.3], [0.45, 0.35], [0, 0.6]], s * rh * 0.7, top - 0.75, 1.2, 8); }
    // enclosed core with counters on the long sides
    const open = 2.05, topY = e - 0.5, core = 2.3;
    g.set(1); g.box(L.walnut, -hw + 0.6, FLOOR, -hd + core, hw - 0.6, e + 0.3, hd - core, 'yY');
    g.rectY(L.kitchen, -hw, hw, -hd, hd, e + 0.2);
    for (let f = 0; f < 4; f++) g.at(0, 0, (f * Math.PI) / 2, () => {
      const long = f % 2 === 0, L2 = long ? hw : hd, z = long ? hd : hw, nb = long ? Math.round(a.w / 3.6) : 2, w = (2 * L2) / nb;
      g.set(1.2);
      g.box(L.iron, -L2, e - 0.35, z - 0.1, L2, e + 0.2, z + 0.1, 'xX');
      for (let i = 0; i < nb; i++) {
        const x = -L2 + i * w, id = 50 + n * 13 + f * 5 + i, R = stallRand(id);
        g.set(1.2);
        if (lod) g.blk(L.iron, x, FLOOR, z, 0.22, e - FLOOR, 0.22, 'yY');
        else g.lathe(L.iron, [[0.2, FLOOR], [0.2, FLOOR + 0.6], [0.11, FLOOR + 0.75], [0.1, e - 0.8], [0.22, e - 0.4], [0.1, e]], x, 0, z, 8);
        g.at(x + w / 2, 0, 0, () => {
          const h = w / 2 - 0.15, zf = z - 0.25;
          if (!long) {
            // clad end walls with a tall menu and an awning
            const zz = z - 0.6, lim = hd - core;
            const a0 = Math.max(-h, -lim - (x + w / 2)), a1 = Math.min(h, lim - (x + w / 2));
            if (a1 - a0 > 0.7) {
              lightbox(g, L, a0 + 0.1, a1 - 0.1, 1.1, 2.3, zz + 0.1, panelUV(id % N_MENUS, i), 0.8, 0.1);
              if (!lod) { g.set(1); for (let xx = a0 + 0.1; xx < a1; xx += 0.2) g.box(L.wood, xx - 0.05, 0, zz, xx + 0.05, 0.95, zz + 0.05, 'yYz'); }
            }
            g.set(1); g.rectZ(L.walnut, -w / 2, w / 2, 0, e, z - 0.62);
            return;
          }
          g.set(0.6); g.rectY(L.kitchen, -w / 2, w / 2, z - core, zf, open);
          for (const s of [-1, 1]) g.rectX(L.kitchen, z - core, zf, 0, open, s * (w / 2 - 0.02));
          g.set(1); g.box(L.black, -w / 2, open, zf - 0.12, w / 2, e, zf, 'z');
          if (lod) {
            g.set(1); g.rectZ(L.back, -h, h, 0.9, open, z - core + 0.4, backUV(id % 2));
            g.rectZ(L.sign, -h, h, open + 0.05, topY + 0.1, zf + 0.03, stripUV(id % N_STRIPS));
            counter(g, L, -h, h, zf, id, false);
          } else {
            kitchen(g, L, -h, h, z - core, open, id, R, f === 0);
            counter(g, L, -h, h, zf, id, f === 0);
            counterTop(g, L, -h, h, zf, id, R, f === 0);
            const mid = open + (topY - open) * 0.58;
            lightbox(g, L, -h + 0.05, h - 0.05, open + 0.06, mid, zf + 0.08, stripUV(id % N_STRIPS), 0.95, 0.08);
            nameBoard(g, L, -h + 0.1, h - 0.1, mid + 0.06, topY + 0.14, zf + 0.08, (id * 5) % N_SIGNS, 1, 0.08);
            g.set(0.7); g.box(L.strip, -h + 0.2, open - 0.04, zf - 0.8, h - 0.2, open, zf - 0.72, 'Y');
          }
        }, FLOOR);
        // dark awnings projecting below the eaves
        const reach = f !== 2 && onPaving(g.wx(x + w / 2, z + 2), g.wz(x + w / 2, z + 2), -1.5) ? 1.6 : 1.1;
        awning(g, L, x + 0.12, x + w - 0.12, e - 0.4, z + 0.1, reach, reach * 0.4, L.awning, L.awningTop);
      }
    });
  });
}

export function buildAnnexes(g: Geo, L: Look) {
  ANNEXES.forEach((a, i) => g.at(0, 0, faceRot(a.k), () => pavilion(g, L, a, i)));
  const [x, z] = PAVILION, r = PAVILION_R, e = 3.2;
  g.at(x, z, Math.PI / 8, () => {
    g.set(0.2); g.band(L.kerb, r + 0.6, -3, r + 0.6, FLOOR);
    g.set(1); g.ngon(L.floor, r + 0.6, FLOOR);
    g.band(L.wood, r - 0.4, FLOOR, r - 0.4, FLOOR + 1); g.set(1.2); g.band(g.lod === 2 ? L.farBand : L.kitchen, r - (g.lod === 2 ? 0.5 : 1.4), FLOOR, r - (g.lod === 2 ? 0.5 : 1.4), e);
    g.set(1); g.band(L.marble, r - 0.3, FLOOR + 1, r - 1.4, FLOOR + 1);
    g.set(0.05); g.band(L.roof, r + 0.7, e, r * 0.45, e + 1.6); g.band(L.roof, r * 0.5, e + 1.9, 0.05, e + 3.0);
    g.set(1.0); g.band(L.ceil, r + 0.7, e - 0.12, 0.1, e + 1.2);
    g.set(0.2); g.band(L.trim, r + 0.71, e - 0.35, r + 0.71, e + 0.03); g.band(L.vent, r * 0.45, e + 1.5, r * 0.45, e + 1.95);
    g.lathe(L.trim, [[0.15, 0], [0.2, 0.3], [0, 1.2]], 0, e + 2.9, 0, 6);
    if (g.lod < 2) for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k + 0.5), () => {
      g.set(1.2); g.lathe(L.iron, [[0.12, FLOOR], [0.09, e]], 0, 0, (r - 0.2) * 1.08, g.lod ? 4 : 6);
      g.at(0, 0, -Math.PI / 8, () => {
        const zf = r - 0.4, h = zf * 0.4;
        g.set(1.2); g.rectZ(L.back, -0.8, 0.8, FLOOR + 1, e, r - 1.38, backUV(k % 2));
        g.set(1); g.box(L.black, -h, 2.2, zf - 0.1, h, e, zf, 'z');
        g.set(0.95); g.rectZ(L.sign, -h + 0.08, h - 0.08, 2.25, 2.75, zf + 0.02, menuUV(k % N_MENUS));
        g.rectZ(L.sign, -h + 0.2, h - 0.2, 2.8, e - 0.05, zf + 0.02, signUV((k * 3) % N_SIGNS));
        if (g.lod) return;
        g.set(1.2);
        for (let x = -h + 0.1; x < h - 0.05; x += 0.16) g.box(L.walnut, x - 0.04, FLOOR + 0.1, zf, x + 0.04, FLOOR + 0.95, zf + 0.04, 'yYz');
        g.lump(L.food[k % 4], -0.4, FLOOR + 1, zf - 0.3, 0.7, 0.08, 0.35, (k % 3 - 1) * 0.1);
        g.lathe(L.steel, [[0.18, 0], [0.18, 0.3], [0, 0.35]], 0.5, FLOOR + 1, zf - 0.35, 7);
      });
    });
  });
}
