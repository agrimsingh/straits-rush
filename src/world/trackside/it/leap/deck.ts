// Temporary race hardware on the rooftop deck and the take-off gate at its end.
import { rampProfile } from '../../../../sim/track';
import { Frame, UP, add, lerp, lerp3, mul, norm, sub, v3, type V3 } from '../../geo';
import { cushion, fence, type Line } from './edges';
import { GOLD, K, type B, type Yard } from './kit';
import { trussRing } from './launch';
import { camTower, gantry, mast } from './rigs';
import { onDeck, type Site } from './site';

export function buildDeck(y: Yard, S: Site) {
  const d = S.t.data, gl = d.glides[0]!, tr = d.transfers[0]!;
  const s0 = tr.s1 + 3, s1 = gl.s0 - 2.5, clad = y.look.clad;
  const ramp = d.ramps.find((r) => r.glide && r.path === 0);
  const hop = d.ramps.find((r) => !r.glide && r.path === 0 && r.s > s0 && r.s < s1);
  const plan = (s: number) => { const p = S.p(s); return onDeck(p[0], p[2])[0]; };
  const at = (q: number) => s0 + (q - plan(s0));
  const A = y.look.blockA, C = y.look.blockB;

  // ---- Barriers.
  const cuts = [s0];
  for (let s = s0 + 40; s < s1 - 10; s += 40) cuts.push(s);
  cuts.push(s1);
  // Heavier blocks where the hop lands.
  const h0 = hop ? hop.s - 8 : 0, h1 = hop ? hop.s + 24 : 0;
  for (const side of [1, -1]) {
    const cs = side > 0 && hop ? [...cuts.filter((c) => c < h0 - 4 || c > h1 + 4), h0, h1].sort((a, c) => a - c) : cuts;
    for (let i = 0; i < cs.length - 1; i++) {
      const s = cs[i]!, l = S.edge(s, cs[i + 1]!, side), heavy = side > 0 && s === h0;
      const low = (b: B) => {
        if (heavy) cushion(b, l, { h: 1.05, d: 0.6, a: C, c: A, group: 2 });
        else cushion(b, l, { h: 0.8, d: 0.5, a: A, c: C, group: 6, alt: 2, boards: i + (side > 0 ? 1 : 3), every: clad ? 4 : 8, seed: i * 2 });
      };
      const high = (b: B) => { if (clad) rail(b, l); else fence(b, l, 0.68, 0.3, 2.3, 0); };
      if (y.lend) { y.lendable('cushions', s / 40, 500 + i * 2 + side, low); y.lendable('fence', s / 40, 500 + i * 2 + side, high); }
      else y.draw(s / 40, 500 + i * 2 + side, (b) => { low(b); high(b); });
    }
  }

  // ---- Gantries.
  const gate = (s: number, kind: 'deck' | 'leap' | 'twin', seed: number) => {
    const f = S.across(s), x = S.hw(s) + 1.15;
    y.draw(s / 40, seed, (b) => gantry(b, f, { xl: x, xr: x, h: kind === 'twin' ? 5.6 : 6.2, leg: 0.5, cell: kind === 'deck' ? b.art.deck : kind === 'leap' ? b.art.leap : undefined, twin: kind === 'twin', cladLegs: clad }));
  };
  gate(at(30), clad ? 'deck' : 'twin', 61);
  gate(at(124), 'deck', 62);
  gate(at(250), 'leap', 63);

  // ---- Count-down masts toward the take-off, on the right where the garden backs them.
  [150, 100, 50].forEach((m, i) => {
    const s = gl.s0 - m;
    const f = S.beside(s, -1, 1.2, 1.25, true);
    y.draw(s / 40, 70 + i, (b) => mast(b, f, 3.4, b.art.count[i]!, 1.5));
  });
  // Signal masts along the right.
  for (const [q, i] of [[96, 0], [160, 1], [205, 2]] as const) {
    const s = at(q), f = S.beside(s, -1, 1.2, 1.1, true);
    y.draw(s / 40, 80 + i, (b) => mast(b, f, 3.6, b.art.signal, 1.5));
  }
  // Banners on slim poles beside the garden.
  for (let q = 80, i = 0; q < 256; q += clad ? 14 : 22, i++) {
    const s = at(q);
    if ([124, 250].some((g) => Math.abs(g - q) < 5) || [96, 160, 205].some((g) => Math.abs(g - q) < 4) || [150, 100, 50].some((m) => Math.abs(gl.s0 - m - s) < 4)) continue;
    const f = S.beside(s, -1, 1.3, 0.9, true);
    y.lendable('banners', s / 40, 600 + i, (b) => { b.ballast(f, 0, -0.05, 0, 0.6, 0.35, 0.6); b.banner(f, 4.6, b.art.boards[(i * 2 + (clad ? 0 : 1)) % 6]!); });
  }

  // ---- Open deck at the north end.
  const east = at(294), west = at(313);
  camTower(y, east / 40, S.beside(east, -1, 5.5, 0.6, true), 5, { w: 2.4, skirt: 0, roof: clad, seed: 31 });
  camTower(y, west / 40, S.beside(west, 1, 3.2, 0.8, true), 3.5, { w: 1.8, skirt: 1, seed: 32 });
  {
    const f = S.beside(at(306), -1, 4.5, 0.3, true);
    y.draw(east / 40, 33, (b) => {
      for (let i = 0; i < 4; i++) b.tyres(f.p(i * 0.75, 0, 0), 4, i % 2 ? C : A);
      b.crate(f, -1.6, 0, 0); b.crate(f, -1.6, 0.7, 0, 0.8, 0.5, 0.5); b.crate(f, -2.8, 0, 0.2, 1.1, 0.9, 0.7);
      b.cabinet(f, 4, 0, 0, 1.2, 1.6, 0.6);
      b.extinguisher(f, 3.1, 0, 0.3);
      b.shadow(f.p(0.5, 0, 0), 3.5, 0.7);
    });
  }
  // South landing: guide posts either side of the touchdown.
  for (const side of [1, -1]) {
    const f = S.beside(s0 + 2, side, 1.3, 1.4, true);
    y.draw(s0 / 40, 40 + side, (b) => mast(b, f, 4.2, b.art.signal, 1.6));
  }

  // ---- Take-off gate.
  const g0 = gl.s0 - 30;
  if (clad) {
    for (let i = 0; i < 3; i++) {
      const s = g0 + 6 + i * 8, H = 5 + i * 1.3;
      y.draw(s / 40, 700 + i, (b) => {
        for (const side of [1, -1]) {
          const f = S.beside(s, side, 1.5, 0, true);
          b.ballast(f, 0, -0.05, -0.4, 1.6, 0.6, 2.4);
          b.shadow(f.p(0, 0, -0.4), 1.8);
          b.girder(f.p(0, 0.5, 0), f.p(0, H, 0.4), 0.4, 0.7, b.k.main, f.z);
          b.girder(f.p(0, H - 0.2, 0.2), f.p(0, H + 1.2, 3.2), 0.35, 0.55, b.k.main);
          b.girder(f.p(0, 0.5, -1.5), f.p(0, H * 0.6, 0.1), 0.25, 0.3, b.k.second, f.x);
          b.t(f.p(0, 1.2, 0.45), f.p(0, H - 0.3, 0.8), 0.07, K.led(GOLD, 1.2), 4);
          b.t(f.p(0, H - 0.5, 0.8), f.p(0, H + 0.8, 3.1), 0.07, K.led(GOLD, 1.2), 4);
          const g = f.child(0, 0, 0, -side * Math.PI / 2);
          const c = new Frame(g.p(0, H * 0.55, 0.3), UP, mul(g.x, -1), g.z);
          b.box(c, 0, 0, -0.08, H * 0.6, 1.0, 0.14, b.k.iron, 0, true);
          b.panel(c, 0, 0, 0, H * 0.6 - 0.15, 0.85, K.chase(GOLD, 0.9));
        }
      });
    }
  } else {
    // Two scaffold towers joined by a high truss over the lip.
    const s = gl.s0 - 12, f = S.across(s), x = S.hw(s) + 2.6, H = 11;
    y.draw(s / 40, 710, (b) => {
      for (const sg of [-1, 1]) {
        const g = f.child(sg * x, 0, 0);
        b.shadow(g.o, 2.6);
        b.scaffold(g, -1.2, 1.2, -2, 2, 0, H, 2, 2.2);
        for (const [a, c] of [[-1, -1.6], [1, -1.6], [-1, 1.6], [1, 1.6]]) b.ballast(g, a!, -0.05, c!, 0.8, 0.7, 0.8);
        b.box(g, 0, 6.6, 0, 2.6, 0.12, 4.2, K.grate(), 0, true);
        b.rail(g.p(-sg * 1.2, 6.6, -2), g.p(-sg * 1.2, 6.6, 2)); b.rail(g.p(-1.2, 6.6, 2), g.p(1.2, 6.6, 2)); b.rail(g.p(-1.2, 6.6, -2), g.p(1.2, 6.6, -2));
        b.camera(g, 0, 6.66, 0.8, -sg * 0.6);
        const c = new Frame(g.p(0, 3.6, 2.12), UP, mul(g.x, -1), g.z);
        b.panel(c, 0, 0, -0.02, 4.6, 2.2, K.skin(b.k.dark), false, true);
        b.panel(c, 0, 0, 0, 4.4, 1.6, K.chase(GOLD, 0.9));
        b.ladder(g, 0.5, -2.15, 0, 6.6);
        b.flood(g.child(0, 0, 0, -sg * Math.PI / 2), 0, H - 2, 1.5, 1.2);
      }
      b.truss(f.p(-x, H - 0.5, 0), f.p(x, H - 0.5, 0), 1.0, b.k.alu, UP, 1.2, 0.06);
      b.box(f, 0, H - 0.5, 0.6, 11.2, 1.6, 0.12, b.k.iron, 0, true);
      b.print(f, 0, H - 0.5, 0.67, 11, 1.375, b.art.leap, 0.1, 0.4);
      b.signals(f, 0, H - 2.0, 0.3, 5, GOLD, 0.8);
    });
  }

  // ---- The take-off ramp itself.
  if (ramp) y.draw(ramp.s / 40, 720, (b) => kicker(b, S, ramp.s, ramp.length, ramp.height));

  // ---- First glide gate.
  const r = gl.rings[0];
  if (r) y.lendable('ring', 300, 730, (b) => {
    const f = Frame.along(v3(r.pos), norm(v3(r.dir)));
    trussRing(b, f, r.radius + 0.3, 1.0, b.k.alu, GOLD, 36, clad ? b.k.accent : 0xd8a01c);
    // Lift pods on outriggers.
    const right = norm([f.x[0], 0, f.x[2]]);
    for (const sx of [-1, 1]) for (const up of [-1, 1]) {
      const root = f.p(sx * (r.radius + 0.8) * 0.707, up * (r.radius + 0.8) * 0.707, 0), p = add(add(root, right, sx * 2.4), UP, 0.6), g = Frame.at(p, 0);
      b.truss(root, p, 0.4, b.k.alu);
      b.turn(g, [[0.01, -0.7, 0.6, -0.5, K.block(0xc8c8c4)], [0.6, -0.5, 0.7, 0.3, K.block(0xc8c8c4)], [0.7, 0.3, 0.01, 0.6, K.block(GOLD)]], 10);
      for (let i = 0; i < 4; i++) {
        const q = g.child(0, 0, 0, i * 1.5708 + 0.78);
        b.bar(q.p(0, 0, 0.5), q.p(0, 0.1, 1.9), 0.16, 0.16, b.k.iron);
        b.turn(q.child(0, 0.1, 2.4), [[0.9, -0.15, 0.95, 0.15, b.k.iron], [0.95, 0.15, 0.85, 0.15, b.k.iron], [0.85, 0.15, 0.85, -0.15, b.k.iron], [0.85, 0, 0.01, 0, K.coat(0x55585c)]], 12);
      }
      b.g.tube(g.p(0, -0.75, 0), g.p(0, -0.95, 0), 0.2, 0.2, K.led(GOLD, 1.5), 6, true);
    }
  });
}

/** Open steel rail on posts behind the cushions. */
function rail(b: B, l: Line) {
  const n = Math.max(1, Math.round(l.length / 2.5)), w = l.length / n, m = b.k.alu;
  for (let i = 0; i <= n; i++) b.bar(l.at(i * w, 0.65, 0), l.at(i * w, 0.65, 1.35), 0.07, 0.07, m);
  const step = b.fine ? 1 : 3;
  for (let i = 0; i < n; i += step) {
    const a = i * w, c = Math.min(n, i + step) * w;
    b.t(l.at(a, 0.65, 1.35), l.at(c, 0.65, 1.35), 0.04, m, 5);
    if (b.fine) for (const h of [1.0, 1.17]) b.g.tube(l.at(a, 0.65, h), l.at(c, 0.65, h), 0.012, 0.012, b.k.galv, 3);
  }
}

/** Fabricated take-off ramp following the simulated profile. */
function kicker(b: B, S: Site, s: number, L: number, H: number) {
  const s0 = s - L, s1 = s - 0.02, hw = Math.min(S.hw(s0), S.hw(s - 3)), lift = S.ctx.lift + 0.03;
  const y0 = S.p(s0)[1];
  const G = (u: number, x: number, h = 0): V3 => { const p = S.p(lerp(s0, s1, u), x); p[1] = y0 + h; return p; };
  const T = (u: number, x: number, h = 0) => G(u, x, lift + rampProfile(H, Math.max(0, Math.min(1, u))) + h);
  const fwd = norm(sub(G(1, 0), G(0, 0))), left = norm(sub(G(0, 1), G(0, 0)));
  const n = b.fine ? 10 : 5;
  b.use(hw, L);
  b.grid(b.fine ? 6 : 1, n, (a, c) => T(c, lerp(-hw, hw, a)), K.deck(false, 0x55595e, 0), UP, (a, c) => [lerp(-hw, hw, a), c * L]);
  b.use();
  for (const sg of [-1, 1]) {
    const x = sg * (hw - 0.2);
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      b.quad(T(u0, x - 0.18, 0.06), T(u0, x + 0.18, 0.06), T(u1, x + 0.18, 0.06), T(u1, x - 0.18, 0.06), UP, K.hazard(GOLD, 0.7), [u0 * L, 0, u0 * L, 0.36, u1 * L, 0.36, u1 * L, 0]);
      b.quad(T(u0, x - sg * 0.18, 0), T(u1, x - sg * 0.18, 0), T(u1, x - sg * 0.18, 0.06), T(u0, x - sg * 0.18, 0.06), mul(left, -sg), b.k.iron);
      b.quad(G(u0, sg * hw, -0.1), G(u1, sg * hw, -0.1), T(u1, sg * hw), T(u0, sg * hw), mul(left, sg), K.coat(b.k.dark), [u0 * L, 0, u1 * L, 0, u1 * L, H, u0 * L, H], 0.6, 1);
    }
    b.t(T(0.1, sg * (hw - 0.5), 0.03), T(1, sg * (hw - 0.5), 0.03), 0.04, K.led(GOLD, 1.0), 4);
  }
  // Lit chevrons in two lanes.
  for (const cx of [-hw / 2, hw / 2]) for (const u of [0.35, 0.7]) for (const sg of [-1, 1]) {
    const w = 0.5 / L, tip = T(u + 0.12, cx, 0.02), tail = T(u - 0.04, cx + sg * 1.6, 0.02);
    b.quad(tail, tip, T(u + 0.12 + w, cx, 0.02), T(u - 0.04 + w, cx + sg * 1.6, 0.02), UP, K.mark(GOLD, 1.2));
  }
  b.quad(G(-0.05, -hw, S.ctx.lift + 0.005), G(-0.05, hw, S.ctx.lift + 0.005), T(0.03, hw, 0.012), T(0.03, -hw, 0.012), UP, K.tread(0x6a6c6e));
  b.rod(T(1, -hw, -0.02), T(1, hw, -0.02), 0.07, b.k.iron, 8);
  b.quad(G(1, -hw, -0.3), G(1, hw, -0.3), T(1, hw), T(1, -hw), fwd, K.hazard(GOLD, 0.8), [0, 0, hw * 2, 0, hw * 2, H, 0, H]);
  if (b.fine) for (let x = -hw; x <= hw; x += 1.5) b.bar(G(1, x, 0), lerp3(G(1, x, 0), T(1, x), 0.95), 0.1, 0.1, b.k.iron);
}
