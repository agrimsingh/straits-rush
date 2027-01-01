// Satay stalls, dining tables and festoon lights of Boon Tat Street. Stalls are drawn in a frame on the front edge
// of their footprint: +z faces customers, the body runs back to -z and `near` is the end that faces approaching drivers.
import { S, bulb, canopy, cloth, mix, mixHex, scaleHex, sheet, steel, tri, type G, type Pen, type Rect, type V } from '../chinatown-d/pen';

const LIGHT = 0xffe8cc, EMBER = 0xff6a28;
/** Canvas of each gazebo, matching the hem printed for it. */
const ROOFS = [0x2a3a5c, 0x2c2b2c, 0x2a3a5c, 0x2c2b2c, 0x4e2a26, 0x2a5446];
const DIM = 0xe4ded6;

export interface Pitch { w: number; d: number; i: number; near: number; drinks?: boolean; /** Gabled roof of a wheeled stand. */ gable?: boolean; /** Stands behind others, where one cook is enough. */ back?: boolean }

const alu = (g: G) => g.flat(0x9c9e9e, 0.45);
const inox = (g: G, hex = 0xa4a6a6) => g.flat(hex, 0.35);

/** `eat` keeps diners with the stock crowd; other seated poses would wake a second spectator renderer. */
export function diner(P: Pen, x: number, z: number, yaw: number, seat = 0.45) {
  const p = P.g.f.p(x, 0, z);
  P.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: P.g.f.heading(yaw), pose: 'eat', seatHeight: seat, style: P.rng.pick(['office', 'tourist', 'mixed', 'office', 'nightlife']) });
}
export function guest(P: Pen, x: number, z: number, yaw: number, pose = 'queue', style?: string) {
  const p = P.g.f.p(x, 0, z);
  P.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: P.g.f.heading(yaw), pose, style: style ?? P.rng.pick(['office', 'tourist', 'mixed', 'office']) });
}

/** Cut-out standing on y, `h` tall. */
function stand(P: Pen, r: Rect, x: number, y: number, z: number, h: number, yaw = 0, hex = 0xe8e2da) { P.stand(r, x, y, z, h * P.aspect(r), yaw, 0, hex, h); }

/** Backlit board in a slim frame, facing +z. */
function lightbox(P: Pen, r: Rect, x: number, y: number, z: number, w: number, em = 0.3, two = false) {
  const g = P.g, h = w / P.aspect(r);
  steel(g, 0x2a2c2e).bx(x - w / 2 - 0.03, y - 0.03, z - 0.06, x + w / 2 + 0.03, y + h + 0.03, z);
  g.board(r, em, DIM).panel(x - w / 2, y, x + w / 2, y + h, z + 0.005);
  if (two) g.back(x - w / 2, y, x + w / 2, y + h, z - 0.065);
  return h;
}

/** Tall menu on two feet. */
export function tower(P: Pen, x: number, z: number, yaw: number, i: number, w = 0.7) {
  const g = P.g;
  g.in(g.f.at(x, 0, z, yaw), () => {
    steel(g, 0x2a2c2e);
    for (const s of [-1, 1]) { g.box(s * w * 0.36, 0, -0.03, 0.05, 0.05, 0.5); g.box(s * w * 0.36, 0, -0.03, 0.04, 0.55, 0.04, 12); }
    lightbox(P, P.img('tower', i), 0, 0.5, 0, w, 0.34, true);
  });
  P.blob(x, z, 0.5, 0.3);
}

/** Pop-up gazebo over a rectangle, with lettering on the front and side hems. */
function gazebo(P: Pen, x0: number, x1: number, z0: number, z1: number, y: number, rise: number, k: number) {
  const g = P.g, hex = ROOFS[k]!, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hem = 0.32;
  const C: V[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
  for (let i = 0; i < 4; i++) {
    const a = C[i]!, b = C[(i + 1) % 4]!;
    g.img(P.img('canvas'), 0, S.atlas, mixHex(hex, 0xffffff, 0.16));
    // Concave slope of a stretched pop-up roof.
    canopy(g, 3, 3, (u, v) => {
      const e: V = [mix(a[0], b[0], u), y, mix(a[2], b[2], u)], t = Math.min(v, 0.98);
      return [mix(e[0], cx, t), y + rise * (0.55 * t + 0.45 * t * t) - 0.04 * Math.sin(t * Math.PI) * Math.sin(u * Math.PI), mix(e[2], cz, t)];
    }, 2, 1, [1.6, 1.4, 1.15]);
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    g.in(g.f.at(a[0], 0, a[2], yaw), () => {
      const r = P.img('hem', k), w = Math.min(L, hem * P.aspect(r)), m = (L - w) / 2;
      P.lit(0.45, () => {
        P.pic(r, m, y - hem, m + w, y, 0.004, 0, 0xe8e2da);
        cloth(g, hex);
        if (m > 0.01) { g.panel(0, y - hem, m, y, 0.004); g.panel(m + w, y - hem, L, y, 0.004); }
      }, LIGHT);
      cloth(g, hex);
      P.lit(1.0, () => g.back(0, y - hem, L, y, -0.004), LIGHT);
      // Scissor truss under the hem.
      if (i !== 2) {
        alu(g);
        const n = 2, s = (L - 0.1) / n;
        for (let j = 0; j < n; j++) {
          const p = 0.05 + j * s;
          g.bar([p, y - 0.02, -0.05], [p + s, y - 0.4, -0.05], 0.022); g.bar([p, y - 0.4, -0.05], [p + s, y - 0.02, -0.05], 0.022);
        }
      }
    });
    alu(g).box(a[0] + (cx - a[0]) * 0.03, 0, a[2] + (cz - a[2]) * 0.03, 0.045, y, 0.045, 12);
    g.flat(0x26282a).box(a[0] + (cx - a[0]) * 0.03, 0, a[2] + (cz - a[2]) * 0.03, 0.26, 0.08, 0.26);
  }
  cloth(g, hex).box(cx, y + rise - 0.04, cz, 0.12, 0.08, 0.12);
}

/** Gabled canopy of a wheeled satay stand, with a scalloped hem. */
function gable(P: Pen, x0: number, x1: number, z0: number, z1: number, y: number, rise: number, k: number) {
  const g = P.g, hex = mixHex(ROOFS[k]!, 0xffffff, 0.14), cz = (z0 + z1) / 2, w = x1 - x0;
  for (const z of [z1, z0]) {
    const s = z === z1 ? 1 : -1;
    g.img(P.img('canvas'), 0, S.atlas, hex);
    canopy(g, 4, 2, (u, v) => [s > 0 ? mix(x0, x1, u) : mix(x1, x0, u), y + rise * v - 0.03 * Math.sin(v * Math.PI), mix(z, cz, v)], w, 1.5, [1.5, 1.3, 1.05]);
    g.in(g.f.at(0, 0, z, s > 0 ? 0 : Math.PI), () => {
      cloth(g, hex);
      const n = Math.round(w / 0.3);
      P.lit(0.6, () => {
        g.quad2([x0, y - 0.16, 0], [x1, y - 0.16, 0], [x1, y, 0], [x0, y, 0]);
        for (let i = 0; i < n; i++) {
          const a = x0 + (w * i) / n, b = a + w / n, m = (a + b) / 2;
          g.quad2([m - 0.07, y - 0.25, 0], [m + 0.07, y - 0.25, 0], [b, y - 0.16, 0], [a, y - 0.16, 0]);
        }
      }, LIGHT);
    });
  }
  cloth(g, hex);
  for (const x of [x0, x1]) {
    const a: V = [x, y, z1], b: V = [x, y, z0], c: V = [x, y + rise, cz];
    P.lit(0.5, () => { tri(g, a, b, c, [1, 0, 0]); tri(g, a, b, c, [-1, 0, 0]); }, LIGHT);
  }
  steel(g, 0x4a4c4e);
  for (const x of [x0 + 0.15, x1 - 0.15]) for (const z of [z0 + 0.15, z1 - 0.3]) g.box(x, 0, z, 0.045, y + 0.05, 0.045, 12);
  for (const z of [z0 + 0.15, z1 - 0.3]) g.bar([x0 + 0.15, y + 0.03, z], [x1 - 0.15, y + 0.03, z], 0.035);
}

/** Stainless work table on legs. */
function bench(P: Pen, x0: number, x1: number, z0: number, z1: number, top: number, shelf = true) {
  const g = P.g;
  inox(g).bx(x0, top - 0.04, z0, x1, top, z1);
  inox(g, 0x8a8c8c);
  for (const x of [x0 + 0.04, x1 - 0.04]) for (const z of [z0 + 0.04, z1 - 0.04]) g.box(x, 0, z, 0.04, top - 0.04, 0.04, 12, 0.7);
  if (shelf) g.bx(x0 + 0.03, 0.16, z0 + 0.03, x1 - 0.03, 0.19, z1 - 0.03, 8);
}

/** Long charcoal grill on a wheeled cart, from x0 to x1 with its front at z. */
function grill(P: Pen, x0: number, x1: number, z: number, i: number) {
  const g = P.g, d = 0.56, zb = z - d, top = 0.86, L = x1 - x0;
  // Cart body clad in patterned sheet, as on the carts outside the hall.
  const n = Math.max(1, Math.round(L / 1.1));
  g.flat(0x3a3a3a).bx(x0 + 0.04, 0.16, zb + 0.04, x1 - 0.04, top - 0.16, z - 0.04, 8, 0.6);
  P.lit(0.35, () => {
    for (let j = 0; j < n; j++) {
      const a = x0 + 0.04 + ((L - 0.08) * j) / n, b = x0 + 0.04 + ((L - 0.08) * (j + 1)) / n;
      g.img(P.crop(P.img(i % 2 ? 'mosaic' : 'steel'), (b - a) / (top - 0.32)), 0, S.atlas, i % 2 ? 0x8a8680 : 0xb0aca8).panel(a, 0.16, b, top - 0.16, z - 0.035, 0.7, 1);
    }
  }, LIGHT);
  g.flat(0x1c1c1c);
  for (const x of [x0 + 0.15, x1 - 0.15]) for (const q of [zb + 0.1, z - 0.1]) g.box(x, 0, q, 0.12, 0.16, 0.06);
  // Trough.
  g.img(P.img('steel'), 0, S.atlas, 0x6a6460).bx(x0, top - 0.16, zb + 0.06, x1, top, z - 0.06, 4 | 8, 0.7);
  g.flat(0x4a4644).bx(x0, top - 0.16, zb + 0.06, x1, top - 0.14, z - 0.06, 55);
  g.glow(EMBER, 0.9).top(x0 + 0.03, zb + 0.09, x1 - 0.03, z - 0.09, top - 0.05);
  const m = Math.max(1, Math.round(L / 1.2)), w = (L - 0.06) / m;
  for (let j = 0; j < m; j++) g.img(P.img('grill', i + j), 0.25, S.atlas).top(x0 + 0.03 + j * w, zb + 0.09, x0 + 0.03 + (j + 1) * w, z - 0.09, top - 0.02);
  // Ledge for the sticks and a guard toward customers.
  inox(g).bx(x0, top - 0.03, zb - 0.08, x1, top - 0.01, zb + 0.06);
  g.img(P.img('steel'), 0, S.atlas, 0x9a9692).bx(x0, top - 0.02, z - 0.07, x1, top + 0.12, z - 0.05);
  P.lamp((x0 + x1) / 2, top + 0.3, z - d / 2, 0.5, 1.4, EMBER);
}

function tray(P: Pen, r: Rect, x: number, y: number, z: number, w: number, d: number) {
  inox(P.g).box(x, y, z, w + 0.04, 0.05, d + 0.04, 12);
  P.heap(r, x, y + 0.04, z, w, d, 0.04);
}

function chiller(P: Pen, x: number, z: number, yaw = 0) {
  const g = P.g;
  g.in(g.f.at(x, 0, z, yaw), () => {
    g.flat(0x3a3c3e, 0.5).box(0, 0, 0, 0.66, 1.85, 0.6, 8, 0.7);
    g.board(P.img('chiller'), 0.32, DIM).panel(-0.28, 0.3, 0.28, 1.62, 0.305);
  });
}

function crates(P: Pen, x: number, z: number, n: number, k: number) {
  for (let i = 0; i < n; i++) P.g.in(P.g.f.at(x, i * 0.28, z, P.rng.r(-0.1, 0.1)), () => P.clad(P.img('crate', k), 0, 0, 0, 0.5, 0.28, 0.36, 0xc8c0b8));
}

/** Satay or drinks stall under a pop-up gazebo or the gabled canopy of a wheeled stand. */
export function satayStall(P: Pen, o: Pitch) {
  const g = P.g, r = P.rng, hw = o.w / 2, D = o.d, zb = -D, near = o.near, drinks = !!o.drinks;
  const k = drinks ? 5 : o.i % 5, menu = drinks ? 4 : [0, 1, 2, 3, 0][k]!, H = 2.5, zf = 0.3;
  P.lamp(0, H - 0.1, -D * 0.45, 2.6, 3.8, LIGHT);
  P.lamp(0, 2.1, 0.9, 1.1, 3.2, LIGHT);
  P.lamp(near * (hw + 0.8), 2.0, -D * 0.4, 1.0, 3.0, LIGHT);
  if (o.gable) gable(P, -hw - 0.1, hw + 0.1, zb - 0.1, zf, H, 0.45, k);
  else gazebo(P, -hw - 0.05, hw + 0.05, zb - 0.05, zf, H, 0.8, k);
  // Tube light along the front and bare bulbs.
  g.glow(LIGHT, 3).bx(-hw + 0.3, H - 0.4, zf - 0.14, hw - 0.3, H - 0.36, zf - 0.09, 4);
  g.glow(LIGHT, 3).bx(-0.6, H + 0.1, -D / 2 - 0.03, 0.6, H + 0.14, -D / 2 + 0.03, 4);
  for (const s of [-1, 1]) { g.flat(0x181818).bx(s * hw * 0.6 - 0.006, H - 0.55, -0.6, s * hw * 0.6 + 0.006, H + 0.1, -0.59, 12); bulb(g, s * hw * 0.6, H - 0.62, -0.6, 0xffd8a0, 5, 0.08); }

  // Customers' side: a serving table, with the grill beside it.
  const X = (t: number) => near * mix(-hw + 0.12, hw - 0.12, t);
  const span = (a: number, b: number): [number, number] => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
  const top = 0.9, deep = D > 1.9;
  if (drinks) {
    const [a, b] = span(0, 1);
    P.lit(0.25, () => g.img(P.img('cabinet'), 0, S.atlas, 0xb8b8b8).bx(a, 0.08, -0.62, b, top - 0.04, -0.06, 8 | 4, 0.6), LIGHT);
    inox(g).bx(a - 0.03, top - 0.04, -0.65, b + 0.03, top, -0.02);
    lightbox(P, P.img('menu', 4), 0, 0.36, -0.0, Math.min(1.5, b - a - 0.3), 0.26);
    P.lit(0.5, () => {
      stand(P, P.img('stock', 2), X(0.2), top, -0.3, 0.42, near * 0.3);
      stand(P, P.img('fruit'), X(0.55), top, -0.25, 0.48, near * 0.3);
      stand(P, P.img('stock', 1), X(0.86), top, -0.35, 0.42, near * 0.4);
      P.drum(P.img('cups'), X(0.38), top, -0.15, 0.045, 0.26, 0xc8b8a0, 8);
    }, LIGHT);
    if (deep) {
      chiller(P, X(0.14), zb + 0.36); chiller(P, X(0.14) + near * 0.7, zb + 0.36);
      bench(P, ...span(0.55, 1), zb + 0.08, zb + 0.6, top);
      P.lit(0.45, () => stand(P, P.img('row', 3), X(0.78), top, zb + 0.3, 0.3), LIGHT);
    }
  } else {
    const [a, b] = span(0.48, 1);
    grill(P, a, b, -0.12, o.i);
    P.lit(0.5, () => stand(P, P.img('heap', o.i + 1), (a + b) / 2, top - 0.04, -0.42, 0.2, near * 0.15), LIGHT);
    const [c, e] = span(0, 0.45);
    bench(P, c, e, -0.68, -0.08, top);
    P.lit(0.4, () => {
      g.img(P.crop(P.img('under', o.i), (e - c) / 0.6, r.next()), 0, S.atlas, 0xd0c8c0).panel(c + 0.06, 0.2, e - 0.06, top - 0.08, -0.4, 0.8, 1);
    }, LIGHT);
    lightbox(P, P.img('menu', menu), (c + e) / 2, top - 0.42, -0.02, Math.min(1.25, e - c - 0.1), 0.26);
    const foods = [[0, 2, 1], [1, 0, 4], [0, 2, 0], [6, 0, 1], [0, 1, 2]][k]!;
    P.lit(0.5, () => {
      const n = Math.max(2, Math.floor((e - c) / 0.42)), w = (e - c) / n;
      for (let j = 0; j < n; j++) tray(P, P.img('tray', foods[j % 3]!), c + (j + 0.5) * w, top, -0.36, w - 0.08, 0.4);
      stand(P, P.img('heap', o.i), (c + e) / 2, top + 0.05, -0.4, 0.2, near * 0.2);
      P.drum(P.img('pot'), X(0.08), top + 0.05, -0.5, 0.1, 0.12, 0x8a5a30, 8);
    }, LIGHT);
    // Preparation bench at the back.
    if (deep) {
      const [p, q] = span(0.3, 1);
      bench(P, p, q, zb + 0.1, zb + 0.62, top);
      P.lit(0.45, () => {
        tray(P, P.img('tray', 0), X(0.45), top, zb + 0.36, 0.45, 0.36);
        stand(P, P.img('row', 4), X(0.72), top, zb + 0.3, 0.28);
        stand(P, P.img('item', 5), X(0.92), top, zb + 0.36, 0.32);
        g.img(P.crop(P.img('under', 0), (q - p) / 0.6), 0, S.atlas, 0xc0b8b0).panel(p + 0.06, 0.2, q - 0.06, top - 0.08, zb + 0.4, 0.8, 1);
      }, LIGHT);
      if (o.i % 2) chiller(P, X(0.12), zb + 0.38);
      else P.lit(0.35, () => { crates(P, X(0.12), zb + 0.35, 3, o.i); stand(P, P.img('sack'), X(0.12) + near * 0.45, 0, zb + 0.5, 0.6, 0.3, 0xc0b8b0); }, LIGHT);
    }
  }

  // Back: canvas with the kitchen behind the cooks, a numbered card and a lit menu.
  g.img(P.img('canvas'), 0, S.atlas, scaleHex(ROOFS[k]!, 1.1)).bx(-hw, 0.1, zb - 0.02, hw, H, zb + 0.01, 8 | 4, 0.6);
  const src = P.img('kitchen', drinks ? 1 : [0, 2, 3, 0, 2][k]!);
  P.lit(k === 2 ? 0.4 : 0.6, () => { g.img(P.crop(src, (o.w - 0.2) / 1.4, r.next()), 0, S.atlas, 0xf0eae2); sheet(g, -hw + 0.1, 0.9, hw - 0.1, 2.3, zb + 0.02, 1, 0.9); }, LIGHT);
  if (!drinks) {
    lightbox(P, P.img('num', k), X(0.62), 1.45, zb + 0.1, 0.55, 0.3);
    if (deep) { inox(g).bx(-hw + 0.2, 1.3, zb + 0.02, hw - 0.2, 1.33, zb + 0.3); P.lit(0.5, () => stand(P, P.img('row', 2 + (o.i % 3)), X(0.3), 1.33, zb + 0.2, 0.3), LIGHT); }
    P.lit(0.5, () => P.card(P.img('hang', 0), X(0.86), 2.1, zb + 0.08, 0.5), LIGHT);
  }

  // Wide numbered board over the front of the canopy.
  const bw = drinks ? 1.8 : 1.9, by = H - (o.gable ? 0.12 : 0.2);
  steel(g); for (const s of [-0.35, 0.35]) g.bar([s * bw, H - 0.1, zf - 0.08], [s * bw, by + 0.3, zf + 0.02], 0.03);
  g.in(g.f.at(0, 0, zf + 0.08, near * 0.12), () => lightbox(P, P.img('board', k), 0, by, 0, bw, 0.5, true));
  // A menu facing drivers on the near end.
  g.in(g.f.at(near * (hw + 0.04), 0, -D / 2, (near * Math.PI) / 2), () => {
    const c = -near * (D / 2 - 0.45);
    if (D > 1.5) {
      lightbox(P, P.img('tower', menu), c, 0.95, 0.04, 0.56, 0.32, true);
      alu(g).bar([-D / 2 + 0.05, H - 0.36, 0], [D / 2 - 0.05, H - 0.36, 0], 0.025);
      g.bar([c, 2.05, 0.01], [c, H - 0.36, 0], 0.02);
      P.lit(0.5, () => { P.card(P.img('hang', 0), near * (D / 2 - 0.5), H - 0.37, 0.02, 0.45, 0.2, 0, 0xd8d0c8); if (D > 2) P.card(P.img('hang', 1), near * (D / 2 - 1.0), H - 0.37, 0.02, 0.5); }, LIGHT);
    }
  });
  // Cooks.
  const mid = Math.max(-1.1, -0.75 - Math.max(0.3, (D - 1.4) / 2));
  guest(P, X(drinks ? 0.5 : 0.75), mid, near * r.r(0, 0.4), 'work', 'staff');
  if (!drinks && deep && !o.back) guest(P, X(0.3), mid - 0.05, near * r.r(0.2, 0.7), 'work', r.pick(['staff', 'hawker']));
  P.shade(0, -D / 2, o.w, D, 0.5);
  P.tally(drinks ? 'drinks' : 'satay');
}

/** Moulded stool. */
function stool(g: G, x: number, z: number, hex: number) {
  g.flat(hex, 0.5).lathe(x, 0, z, [[0.17, 0], [0.13, 0.4], [0.16, 0.42], [0.16, 0.45], [0, 0.45]], 8, { ao: (t) => 0.55 + 0.45 * t });
}

/** Drinks among the table cut-outs. */
const CUPS = [1, 2, 3, 1, 2];

/** Folding table with stools and diners, centred on the frame. */
export function dining(P: Pen, i: number, fill = 0.8, long = false) {
  const g = P.g, r = P.rng, top = 0.74, hw = long ? 0.9 : 0.4, hd = 0.36;
  P.lamp(0, 2.4, 0, 2.0, 3.8, 0xffd8a8);
  alu(g);
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.12);
    g.bar([x, 0, -hd + 0.06], [x, top - 0.03, hd - 0.08], 0.03); g.bar([x, 0, hd - 0.06], [x, top - 0.03, -hd + 0.08], 0.03);
  }
  g.bar([-hw + 0.12, 0.36, 0], [hw - 0.12, 0.36, 0], 0.025);
  g.flat([0xa09e98, 0x8a8c8e, 0xa8a49c][i % 3]!, 0.5).bx(-hw, top - 0.035, -hd, hw, top, hd);
  const hex = [0x3a3c40, 0x4a4440, 0x7a342c, 0x3a3c40][i % 4]!;
  const cols = long ? [-0.48, 0.48] : [0];
  for (const cx of cols) {
    for (const s of [-1, 1]) {
      const x = cx + r.r(-0.05, 0.05), z = s * 0.68;
      stool(g, x, z, hex);
      if (!r.p(fill)) continue;
      diner(P, x, s * 0.62, (s > 0 ? Math.PI : 0) + r.r(-0.2, 0.2));
      const k = i * 2 + (s > 0 ? 1 : 0) + (cx > 0 ? 3 : 0), cup = CUPS[k % CUPS.length]!;
      P.lit(0.4, () => {
        g.flat(0xd8d4cc, 0.5).lathe(cx, top, s * 0.17, [[0.1, 0], [0.135, 0.02]], 10);
        g.in(g.f.tilt(cx, top + 0.022, s * 0.17, -Math.PI / 2), () => g.img(P.img('plate', k)).disc(0, 0, 0, 0.13, 10));
        stand(P, P.img('table', cup), cx + 0.22 * s, top, s * 0.08, cup === 3 ? 0.11 : 0.17, 0.6);
        stand(P, P.img('table', cup), cx + 0.22 * s, top, s * 0.08, cup === 3 ? 0.11 : 0.17, 2.1);
      });
    }
  }
  if (!long && r.p(0.4)) { stool(g, 0.72, 0, hex); if (r.p(fill)) diner(P, 0.66, 0, -Math.PI / 2); }
  P.shade(0, 0, hw * 2 + 0.3, 1.6, 0.4);
  P.tally('tables');
}

/** Pole carrying festoon lights. */
export function pole(P: Pen, H = 3.6) {
  const g = P.g;
  g.flat(0x2a2c2e).box(0, 0, 0, 0.45, 0.12, 0.45);
  steel(g, 0x2e3032).box(0, 0.1, 0, 0.07, H - 0.1, 0.07, 4);
}

/** String of warm bulbs between two world points. */
export function festoon(P: Pen, a: V, b: V, sag = 0.45, gap = 0.6) {
  const g = P.g, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.round(L / gap));
  const at = (t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t) - sag * 4 * t * (1 - t), mix(a[2], b[2], t)];
  g.flat(0x151515);
  const m = Math.max(3, Math.round(L / 1.5));
  for (let j = 0; j < m; j++) g.barW(at(j / m), at((j + 1) / m), 0.018);
  for (let j = 1; j < n; j++) { const p = at(j / n); bulb(g, p[0], p[1] - 0.08, p[2], 0xffc880, 5, 0.08); }
}

/** Curtain of small lights dropping from a wire between two world points, as strung along Boon Tat Street. */
export function curtain(P: Pen, a: V, b: V, sag = 0.3) {
  const g = P.g, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.round(L / 0.45)), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
  const at = (t: number, dy = 0): V => [mix(a[0], b[0], t), mix(a[1], b[1], t) - sag * 4 * t * (1 - t) - dy, mix(a[2], b[2], t)];
  g.flat(0x151515);
  const m = Math.max(3, Math.round(L / 2));
  for (let j = 0; j < m; j++) g.barW(at(j / m), at((j + 1) / m), 0.016);
  g.glow(0xffc27a, 3.2);
  const r = 0.035;
  for (let j = 1; j < n; j++) {
    const drops = [3, 2, 4, 2][j % 4]!;
    for (let i = 0; i < drops; i++) {
      const [x, y, z] = at(j / n, 0.05 + i * 0.2);
      g.quad2([x - ux * r, y - r, z - uz * r], [x + ux * r, y - r, z + uz * r], [x + ux * r, y + r, z + uz * r], [x - ux * r, y + r, z - uz * r]);
      g.quad2([x + uz * r, y - r, z - ux * r], [x - uz * r, y - r, z + ux * r], [x - uz * r, y + r, z + ux * r], [x + uz * r, y + r, z - ux * r]);
    }
  }
}
