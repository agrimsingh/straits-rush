// Bus shelters measured from photographs. Each runs along local x, centred on its frame, with +z toward the road.
import { M, S, scaleHex, type G } from '../../../lookdev/stretch/dress/geo';
import { cabinet, plate } from './models';
import type { Fit } from './site';

const STEEL = 0x8c8e8e, DECK = 0x9a9a96, UNDER = 0xb4b2ac;

/** Paved floor under a shelter. */
function apron(g: G, x0: number, x1: number, z0: number, z1: number, hex = 0x9a9894) {
  g.m(M.paving, hex).top(x0, z0, x1, z1, 0.04, 0.9);
  g.m(M.concrete, 0x8a8884).bx(x0, -0.3, z0, x1, 0.04, z1, 12, 0.7);
}

/** Thin mono-pitch roof rising toward the road, with rafters and a slim fascia. */
function roof(g: G, x0: number, x1: number, z0: number, z1: number, y: number, rise: number, o: { frame?: number; under?: number; fascia?: number; pitch?: number } = {}) {
  const fr = o.frame ?? STEEL, fa = o.fascia ?? 0.12, Y = (z: number) => y + ((z - z0) / (z1 - z0)) * rise;
  const n = Math.max(1, Math.round((x1 - x0) / 3));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
    g.m(M.panel, scaleHex(o.under ?? UNDER, 0.96 + 0.03 * (i % 3))).quad([a, Y(z0), z0], [b, Y(z0), z0], [b, Y(z1), z1], [a, Y(z1), z1], 0.75, 0.95);
    g.m(M.roof, DECK).quad([a, Y(z1) + 0.06, z1], [b, Y(z1) + 0.06, z1], [b, Y(z0) + 0.06, z0], [a, Y(z0) + 0.06, z0]);
  }
  g.m(M.paint, fr, 0, 0.45);
  g.bx(x0 - 0.03, Y(z1) - fa + 0.08, z1 - 0.03, x1 + 0.03, Y(z1) + 0.08, z1 + 0.03, 0);
  g.bx(x0 - 0.03, Y(z0) - fa + 0.08, z0 - 0.03, x1 + 0.03, Y(z0) + 0.08, z0 + 0.03, 0);
  for (const x of [x0, x1]) g.bar([x, Y(z0) + 0.08 - fa / 2, z0], [x, Y(z1) + 0.08 - fa / 2, z1], 0.06, fa);
  const k = Math.max(2, Math.round((x1 - x0) / (o.pitch ?? 1.5)));
  for (let i = 1; i < k; i++) { const x = x0 + ((x1 - x0) * i) / k; g.bar([x, Y(z0) - 0.05, z0 + 0.03], [x, Y(z1) - 0.05, z1 - 0.03], 0.06, 0.1); }
  for (const q of [0.3, 0.7]) { const z = z0 + (z1 - z0) * q; g.bx(x0, Y(z) - 0.06, z - 0.025, x1, Y(z), z + 0.025, 7); }
  return Y;
}

function column(f: Fit, g: G, x: number, z: number, h: number, round: boolean, w = 0.14, hex = STEEL) {
  g.m(M.paint, hex, 0, 0.45);
  if (round) g.lathe(x, 0, z, [[w / 2, 0], [w / 2, 0.6], [w / 2, h]], 12, { ao: (t) => (t < 0.1 ? 0.65 : 1) });
  else { g.box(x, 0, z, w, 0.6, w, 12, 0.65); g.box(x, 0.6, z, w, h - 0.6, w, 12); }
  g.m(M.paint, scaleHex(hex, 0.75));
  if (round) g.cyl(x, 0, z, w / 2 + 0.03, 0.1, 10); else g.box(x, 0, z, w + 0.06, 0.1, w + 0.06);
  f.blob(g.f, x, z, 0.3, 0.3, 0.3);
}

/** Backless slatted steel bench. */
export function bench(f: Fit, g: G, x: number, z: number, w = 1.8, hex = 0xa4a8aa) {
  g.m(M.paint, 0x6a6e70, 0, 0.45);
  for (const s of [-0.38, 0.38]) { g.box(x + s * w, 0, z, 0.06, 0.4, 0.3); }
  g.bx(x - w / 2 + 0.05, 0.36, z - 0.04, x + w / 2 - 0.05, 0.41, z + 0.04, 0);
  g.metal(hex, 0.4);
  for (let i = 0; i < 5; i++) g.bx(x - w / 2, 0.41, z - 0.22 + i * 0.09, x + w / 2, 0.45, z - 0.15 + i * 0.09, 0);
  f.blob(g.f, x, z, w, 0.5, 0.35);
}

/** Dark granite block seat. */
function slab(f: Fit, g: G, x: number, z: number, w = 1.7) {
  g.m(M['granite-polished'], 0x3e4244).cbox(x, 0, z, w, 0.45, 0.5, 0.03, 0.6);
  f.blob(g.f, x, z, w, 0.5, 0.35);
}

/** Framed board seen from both sides. */
export function cased(f: Fit, g: G, name: string, i: number, x: number, y: number, z: number, w: number, h: number, hex = 0xd0d0d0) {
  g.m(M.paint, 0x5e6062, 0, 0.45).bx(x - w / 2 - 0.04, y - 0.04, z - 0.035, x + w / 2 + 0.04, y + h + 0.04, z + 0.035, 0);
  g.img(f.img(name, i), 0.05, S.atlas, hex).panel(x - w / 2, y, x + w / 2, y + h, z + 0.04);
  g.back(x - w / 2, y, x + w / 2, y + h, z - 0.04);
}

function batten(g: G, x: number, y: number, z: number) {
  g.flat(0xc8c8c4).bx(x - 0.6, y - 0.08, z - 0.07, x + 0.6, y, z + 0.07, 4);
  g.glow(0xf2f4ff, 2).bx(x - 0.58, y - 0.12, z - 0.05, x + 0.58, y - 0.08, z + 0.05, 4);
}

/** Stop 03129 on Shenton Way: thin roof on slim round posts, timetable boards and dark stone seats (kartaview-1881259673-f119). */
export function shentonShelter(f: Fit, g: G, L = 12) {
  const D = 3, H = 3.05, hl = L / 2, zb = -0.9, n = Math.round(L / 2.4), bay = (L - 1) / n;
  apron(g, -hl - 0.4, hl + 0.4, -D / 2 - 0.3, D / 2 + 0.6);
  const Y = roof(g, -hl, hl, -D / 2, D / 2, H, 0.25, { frame: 0x6e6a64, under: 0xb0aca4, fascia: 0.2, pitch: 1.2 });
  g.m(M.paint, 0x84827e, 0, 0.45).bx(-hl + 0.3, Y(zb) - 0.22, zb - 0.06, hl - 0.3, Y(zb) - 0.08, zb + 0.06, 0);
  for (let i = 0; i <= n; i++) {
    const x = -hl + 0.5 + i * bay;
    column(f, g, x, zb, Y(zb) - 0.2, true, 0.15, 0xa09c94);
    g.m(M.paint, 0x84827e, 0, 0.45).bar([x, Y(zb) - 0.5, zb], [x, Y(0.6) - 0.1, 0.6], 0.06, 0.08);
    if (i === n) break;
    const m = x + bay / 2;
    // One timetable board a bay, hung between rails.
    cased(f, g, i === 1 ? 'map' : 'table', i, m, 1.5, zb, 1.3, 1.04, 0xd8d8d4);
    g.m(M.paint, 0x84827e, 0, 0.45);
    for (const y of [1.6, 2.4]) g.bx(x, y, zb - 0.08, x + bay, y + 0.05, zb - 0.04, 3);
    g.bx(x, 0.3, zb - 0.03, x + bay, 0.35, zb + 0.03, 3);
    if (i % 2 === 0) slab(f, g, m, zb + 0.65);
    if (i % 2) batten(g, m, Y(0.2) - 0.02, 0.2);
  }
  plate(g, f.img('fascia', 0), -hl + 2.2, Y(D / 2) + 0.08, D / 2 + 0.02, 2.2, 0.4, true);
  f.blob(g.f, 0, 0, L, D, 0.3);
  // Commuters.
  const F = g.f.at(0, 0.04, 0);
  f.who(F, -hl + 0.5 + bay * 0.4, zb + 0.75, 0, 'sit', { seat: 0.45, wait: true });
  f.who(F, -hl + 0.5 + bay * 2.6, zb + 0.75, 0, 'sitphone', { seat: 0.45, wait: true });
  f.who(F, -hl + 0.5 + bay * 4.5, zb + 0.75, 0, 'sitCheer', { seat: 0.45, wait: true });
  f.who(F, -hl + 0.5 + bay * 1.5, 0.6, 0.3, 'cheer', { wait: true });
  f.who(F, -hl + 0.5 + bay * 2.2, 0.9, 0.5, 'clap', { wait: true });
  f.who(F, -hl + 0.5 + bay * 5.3, 0.7, 0.4, 'cheer', { wait: true });
  f.who(F, -hl + 0.5 + bay * 3.4, 0.8, 0.4, 'cheer', { wait: true });
  f.tally('shelters');
}

/** Higher link canopy from the back of the shelter to the building's own canopy. */
export function linkCanopy(f: Fit, g: G, L: number, W: number, H = 3.7) {
  const Y = roof(g, -L / 2, L / 2, -W / 2, W / 2, H, -0.15, { frame: 0x6e6a64, under: 0xa8a6a0, fascia: 0.16 });
  for (const x of [-L / 2 + 0.4, L / 2 - 0.4]) for (const z of [-W / 2 + 0.5, W / 2 - 0.7]) column(f, g, x, z, Y(z) - 0.02, true, 0.16, 0xa09c94);
}

/** Framed glazing between two posts. */
function glazing(f: Fit, g: G, x0: number, x1: number, z: number, y0: number, y1: number, panes: number, hex = 0x74787a) {
  g.m(M.paint, hex, 0, 0.45);
  g.bx(x0, y0 - 0.05, z - 0.035, x1, y0, z + 0.035, 3); g.bx(x0, y1, z - 0.035, x1, y1 + 0.06, z + 0.035, 3);
  for (let i = 0; i < panes; i++) {
    const a = x0 + ((x1 - x0) * i) / panes, b = a + (x1 - x0) / panes;
    if (i) g.m(M.paint, hex, 0, 0.45).bx(a - 0.025, y0, z - 0.03, a + 0.025, y1, z + 0.03, 12);
    g.img(f.img('frost', 0), 0, S.atlas, 0xd8dcd8).quad2([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z]);
  }
}

/** Stop 03549 on Park Street: flat roof on square posts over frosted glazing, a cabinet on a plinth at its head (kartaview-1880799353-f195). */
export function parkShelter(f: Fit, g: G, L = 12) {
  const D = 2.8, H = 3.05, hl = L / 2, zb = -0.95, n = Math.round(L / 4), bay = (L - 0.8) / n, fr = 0x7e8284;
  apron(g, -hl - 2.6, hl + 0.4, -D / 2 - 0.2, D / 2 + 0.5, 0xa09e98);
  const Y = roof(g, -hl, hl, -D / 2, D / 2, H, 0.15, { frame: 0x8a8c8c, under: 0xb8b8b4, fascia: 0.18 });
  g.m(M.paint, fr, 0, 0.45).bx(-hl + 0.2, Y(zb) - 0.22, zb - 0.06, hl - 0.2, Y(zb) - 0.08, zb + 0.06, 0);
  for (let i = 0; i <= n; i++) {
    const x = -hl + 0.4 + i * bay;
    column(f, g, x, zb, Y(zb) - 0.2, false, 0.16, fr);
    g.m(M.paint, fr, 0, 0.45).bar([x, Y(zb) - 0.55, zb], [x, Y(0.5) - 0.1, 0.5], 0.07, 0.09);
    if (i === n) break;
    glazing(f, g, x + 0.08, x + bay - 0.08, zb, 0.25, 2.7, 3);
    bench(f, g, x + bay / 2, zb + 0.5, 2.2);
    batten(g, x + bay / 2, Y(0.1) - 0.02, 0.1);
  }
  // Glazed return at the head.
  g.in(g.f.at(-hl + 0.4, 0, zb + 0.7, Math.PI / 2), () => glazing(f, g, -0.7, 0.7, 0, 0.25, 2.7, 1));
  plate(g, f.img('fascia', 1), -hl + 1.4, Y(D / 2) + 0.08, D / 2 + 0.02, 1.9, 0.34, true);
  // Cabinet on its plinth.
  g.m(M.concrete, 0xb0a898).cbox(-hl - 1.3, 0, 0.1, 1.7, 0.4, 1.0, 0.03, 0.7);
  g.in(g.f.at(-hl - 1.3, 0.4, 0.1), () => cabinet(f, g, 1.1, 1.2, 0.55, 0x9a9c98, true));
  f.blob(g.f, 0, 0, L, D, 0.3);
  const F = g.f.at(0, 0.04, 0);
  f.who(F, -hl + 0.4 + bay * 0.45, zb + 0.55, 0, 'sitphone', { seat: 0.45, wait: true });
  f.who(F, -hl + 0.4 + bay * 1.6, zb + 0.55, 0, 'sitCheer', { seat: 0.45, wait: true });
  f.who(F, -hl + 0.4 + bay * 2.4, 0.7, 0.4, 'wait', { wait: true });
  f.who(F, -hl + 0.4 + bay * 0.9, 0.9, 0.5, 'clap', { wait: true });
  f.tally('shelters');
}

/** Tall shelter at the head of stop 03549: a high roof over a dark mesh screen and glazing (kartaview-1880799241-f175). */
export function tallShelter(f: Fit, g: G, L = 9.6) {
  const D = 3.2, H = 4.5, hl = L / 2, zb = -0.9, n = 2, bay = (L - 1.6) / n, fr = 0x7a7e80, mid = 2.65;
  apron(g, -hl, hl, -D / 2, D / 2 + 0.5, 0xa09e98);
  const Y = roof(g, -hl, hl, -D / 2, D / 2, H, 0.15, { frame: 0x8a8c8c, under: 0xb4b4b0, fascia: 0.12, pitch: 1.2 });
  g.m(M.paint, fr, 0, 0.45);
  for (const y of [Y(zb) - 0.2, mid]) g.bx(-hl + 0.75, y, zb - 0.06, hl - 0.75, y + 0.14, zb + 0.06, 0);
  // A lower roof at the height of the ordinary shelter.
  roof(g, -hl + 0.8, hl - 0.8, zb - 0.5, zb + 1.1, mid - 0.04, 0.06, { frame: fr, under: 0xa8a8a4, fascia: 0.08, pitch: 1.6 });
  for (let i = 0; i <= n; i++) {
    const x = -hl + 0.8 + i * bay;
    column(f, g, x, zb, Y(zb) - 0.15, false, 0.17, fr);
    g.m(M.paint, fr, 0, 0.45).bar([x, Y(zb) - 0.12, zb], [x, Y(D / 2) - 0.08, D / 2 - 0.1], 0.08, 0.12);
    if (i === n) break;
    g.img(f.img('mesh', 0), 0, S.atlas, 0xc8c8c8).quad2([x + 0.08, mid + 0.14, zb], [x + bay - 0.08, mid + 0.14, zb], [x + bay - 0.08, Y(zb) - 0.2, zb], [x + 0.08, Y(zb) - 0.2, zb]);
    glazing(f, g, x + 0.09, x + bay - 0.09, zb, 0.3, mid - 0.12, 3, fr);
    bench(f, g, x + bay / 2, zb + 0.5, 2.0);
    batten(g, x + bay / 2, mid - 0.04, 0.2);
  }
  // Amber name plate hanging under the leading corner.
  g.in(g.f.at(hl - 0.4, 0, D / 2 - 0.7, Math.PI / 2), () => {
    g.m(M.paint, 0x3a3a3a).bx(-0.6, H - 0.75, -0.04, 0.6, H - 0.35, 0.04, 0);
    g.m(M.paint, 0xc88a20, 0, 0.5).bx(-0.56, H - 0.71, -0.05, 0.56, H - 0.39, 0.05, 0);
    g.m(M.paint, 0x3a3a3a); for (const x of [-0.45, 0.45]) g.box(x, H - 0.35, 0, 0.03, 0.5, 0.03, 12);
  });
  f.blob(g.f, 0, 0, L, D, 0.3);
  const F = g.f.at(0, 0.04, 0);
  f.who(F, -hl + 0.8 + bay * 0.45, zb + 0.55, 0, 'sit', { seat: 0.45, wait: true });
  f.who(F, 0.3, 0.5, 0.4, 'phone', { wait: true });
  f.who(F, 1.0, 0.8, 0.2, 'cheer', { wait: true });
  f.tally('shelters');
}
