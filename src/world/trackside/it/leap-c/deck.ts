// Race furniture along the rooftop deck: an open edge that leaves the pool, planting and pavilions in view, and the grind rail.
import { rampProfile } from '../../../../sim/track';
import { PERGOLAS } from '../../../landmarks/marina-bay-sands/garden';
import { CORES, GARDEN_E, GARDEN_W, PAVILIONS, PAV_SW, POOL0, POOL1, POOL_IN, R0, edgeE, edgeW, eIn, wIn } from '../../../landmarks/marina-bay-sands/layout';
import { CONCRETE, LAMP, METAL, PAINT, PLASTIC, PRINT, RUBBER, UP, WIRE, Xf, add, mul, norm, sub, tone, up, type Pen, type V3 } from './geo';
import { DARK, WHITE, galv, gantry, steel, tower, windsock } from './props';
import type { Chunk, Site } from './site';

/** Arc coordinates of the roof: metres north from its south tip and metres east of its centre line. */
const CX = 369.7, CZ = -288.9, A0 = (41.8 * Math.PI) / 180;
const arc = (p: V3): [number, number] => [(A0 - Math.atan2(p[2] - CZ, p[0] - CX)) * R0, Math.hypot(p[0] - CX, p[2] - CZ) - R0];

/** Metres of open deck outside the edge at route position s. */
export function roomAt(S: Site, s: number, side: number) {
  const [a, d] = arc(S.O(s, side, 0));
  let lim = side > 0 ? edgeW(a) + 0.7 : edgeE(a) - 0.7;
  const inR = (r: readonly [number, number, ...unknown[]], pad = 1) => a > r[0] - pad && a < r[1] + pad;
  if (side > 0) {
    if (inR(PAV_SW)) lim = wIn(a) - 1.2 + 1.1;
    for (const c of CORES) if (Math.abs(a - c.s) < 11.5) lim = c.d + 5.8;
    if (inR([57.8, POOL0 - 1]) || inR([POOL1 + 1.5, CORES[1]!.s - 10]) || inR(GARDEN_W)) lim = wIn(a);
    if (inR([POOL0, POOL1], 0)) lim = PERGOLAS.some((r) => inR(r, 1)) ? POOL_IN + 6.1 : POOL_IN + 3.6;
    if (inR([289, 310])) lim = Math.min(wIn(a) - 0.5, (wIn(a) + edgeW(a) + 2) / 2) + 1.2;
  } else {
    if (PAVILIONS.some((r) => inR(r))) lim = eIn(a) + 0.1;
    if (inR(GARDEN_E)) lim = eIn(a);
  }
  return Math.max(0, side > 0 ? d - lim : lim - d);
}

const stainless = (g: Pen) => g.m(METAL, 0xaeb2b6, 0.4, 0.7);

export function layDeck(S: Site) {
  const { t, st, open, kit, w } = S, d = t.data;
  const s0 = d.transfers[0]!.s1, gl = d.glides[0]!, s1 = gl.s0;
  const ramp = d.ramps.find((r) => r.glide && r.path === 0);
  const hop = d.ramps.find((r) => !r.glide && r.path === 0 && r.s > s0 && r.s < s1);
  const lip0 = ramp ? ramp.s - ramp.length : s1 - 10;
  const chunk = (s: number) => S.chunk(`d${Math.floor((s - s0) / 40)}`, 60, 420);
  const room = (s: number, side: number) => roomAt(S, s, side);
  const gc = S.chunk('gate', 160, 800);
  const sock = (s: number, side: number, e: number, H = 6.5) => {
    if (room(s, side) < e + 0.8) return;
    const p = S.O(s, side, e);
    S.draw(gc, S.beside(p, s, 0.8), (g) => windsock(g, H, 3, [0.8, 0, -0.6])); S.blob(p, 0.8);
  };

  let to = s1 - 2.5;
  if (w.shared) {
    // Fixtures of the launch infrastructure are laid out in metres along the roof.
    const a0 = arc(S.P(s0 + 3))[0], at = (q: number) => s0 + 3 + (q - a0);
    sock(at(311), -1, 8.5, 7);
  } else {
    const gate = lip0 - 3, e = 1.1, span = 2 * (S.hw(gate) + e), f = S.across(gate);
    to = gate - 1;
    S.draw(gc, f, (g) => gantry(g, span, 8, { sign: 'leap', sleeve: st.main, depth: 1.4, board: span - 1.2, lamps: 5, w: 0.6 }));
    for (const k of [-1, 1]) S.blob(f.p((k * span) / 2, 0, 0), 1.1);
    sock(lip0 - 14, -1, 5);
  }

  // ---- edge line. Solid blocks only where karts touch down and beside the landing of the hop.
  const solid = (s: number, side: number) => s < s0 + 22 || (!!hop && side > 0 && s > hop.s && s < hop.s + 18);
  for (const side of [1, -1]) {
    const runs: { a: number; b: number; k: boolean }[] = [];
    for (let s = s0 + 3; s < to - 0.01; s += 1) {
      const b = Math.min(to, s + 1), k = solid(s + 0.5, side), last = runs[runs.length - 1];
      if (last && last.k === k && (k || b - last.a <= 20)) last.b = b; else runs.push({ a: s, b, k });
    }
    for (const r of runs) {
      const L = r.b - r.a, mod = kit.modules[r.k ? 'waterlow' : 'crowd'];
      if ((r.k || !open) && mod) {
        const n = Math.max(1, Math.round(L / mod.len)), len = L / n, e = r.k ? 0.3 : 0.42;
        for (let i = 0; i < n; i++) {
          const a = r.a + i * len, b = a + len;
          S.along(chunk(a), r.k ? 'waterlow' : 'crowd', S.O(a, side, e), S.O(b, side, e), S.P(a + len / 2), r.k ? { a: (i >> 1) % 2 ? st.pale : st.main } : {});
        }
      }
      if (!r.k) {
        const n = Math.max(1, Math.round(L / 2.5));
        const at = (i: number, e: number, h = 0) => S.O(r.a + (L * i) / n, side, e, h);
        S.draw(chunk(r.a), null, (g) => (open ? balustrade(g, n, at, st.stone, st.accent) : kerb(g, n, at, 0.02, 0.2, 0.16, st.dark, PAINT)), S.P(r.a)[1]);
      }
      const pts: V3[] = [], m = Math.max(1, Math.ceil(L / 3));
      for (let i = 0; i <= m; i++) pts.push(S.O(r.a + (L * i) / m, side, 0.3));
      S.strip(pts, r.k ? 0.75 : 0.5, r.k ? 0.5 : 0.3);
    }
  }

  // ---- one open camera platform in a wider pocket beside the pool
  for (let s = s0 + 60; s < lip0 - 80; s += 2) {
    if ([-3, 0, 3].some((o) => room(s + o, 1) < 3.5) || (w.shared && Math.abs(arc(S.P(s))[0] - 124) < 6)) continue;
    const p = S.O(s, 1, 2.2);
    S.draw(chunk(s), S.beside(p, s, 0.35), (g) => tower(g, 2.2));
    S.blob(p, 1.5, 0.35);
    break;
  }

  for (const r of d.rails) if (r.path === 0 && r.s0 > s0 && r.s1 < s1) rail(S, r.points.map((p): V3 => [p.x, p.y, p.z]), r.s0, r.s1, chunk);
  // The fabricated ramp of the launch infrastructure stays where it stands.
  if (ramp && !w.shared) takeoff(S, ramp.s - ramp.length, ramp.s - 0.02, ramp.height, Math.min(S.hw(lip0), S.hw(ramp.s - 3)), (g) => S.draw(gc, null, g, S.P(lip0)[1]));
}

type Along = (i: number, e: number, h?: number) => V3;

/** Low kerb in jointed lengths between `e0` and `e1` metres outside the edge. */
function kerb(g: Pen, n: number, at: Along, e0: number, e1: number, h: number, col: number, kind: number) {
  const step = g.hi ? 1 : 2;
  for (let i = 0; i < n; i += step) {
    const j = Math.min(n, i + step), gap = g.hi ? 0.006 : 0, a = i + gap, b = j - gap;
    const inward = sub(at(i, e0), at(i, e1)), c = 0.03;
    g.m(kind, tone(col, 0.96 + 0.06 * (((i * 7) % 5) / 4)), 0.7);
    g.quad(at(a, e0), at(b, e0), at(b, e0, h - c), at(a, e0, h - c), inward, 0.6, 1);
    g.quad(at(a, e0, h - c), at(b, e0, h - c), at(b, e0 + c, h), at(a, e0 + c, h), add(inward, UP, 0.3));
    g.quad(at(a, e0 + c, h), at(b, e0 + c, h), at(b, e1, h), at(a, e1, h), UP);
    g.quad(at(a, e1), at(b, e1), at(b, e1, h), at(a, e1, h), mul(inward, -1), 0.6, 1);
    if (g.hi) for (const [q, sg] of [[a, -1], [b, 1]] as const) g.quad(at(q, e0), at(q, e1), at(q, e1, h), at(q, e0, h), mul(sub(at(j, e0), at(i, e0)), sg), 0.5, 0.6);
  }
}

/** Open balustrade: a low stone kerb with a rub strip, round steel posts, a handrail and tensioned cables. */
function balustrade(g: Pen, n: number, at: Along, stone: number, accent: number) {
  const H = 0.36, e = 0.26, top = 1.1;
  kerb(g, n, at, 0.06, 0.46, H, stone, CONCRETE);
  const line = (q: number, h: number) => { const k = g.hi ? 1 : 2, o: V3[] = []; for (let i = 0; i < n; i += k) o.push(at(i, q, h)); o.push(at(n, q, h)); return o; };
  // Rub strip along the face of the kerb.
  g.m(RUBBER, 0x3a3b3d);
  for (let i = 0; i < n; i++) g.quad(at(i, 0.045, 0.12), at(i + 1, 0.045, 0.12), at(i + 1, 0.045, 0.22), at(i, 0.045, 0.22), sub(at(i, 0), at(i, 1)));
  stainless(g).tube(line(e, top), g.n(0.035, 0.05), g.n(8, 4));
  g.m(WIRE, 0x9a9ea2);
  for (const h of g.hi ? [0.52, 0.66, 0.8, 0.94] : [0.72]) { const l = line(e, h); for (let i = 0; i + 1 < l.length; i++) g.wire(l[i]!, l[i + 1]!, g.n(0.016, 0.04)); }
  for (let i = 0; i < n; i += g.n(1, 2)) {
    const p = at(i, e, H), dir = norm(sub(at(i + 1, e), at(i, e))), f = Xf.facing(p, dir[0], dir[2]);
    g.in(f, () => {
      stainless(g).rod(p, up(p, top - H), g.n(0.03, 0.04), g.n(8, 4));
      if (g.hi) g.cbox(0, 0, 0, 0.16, 0.015, 0.14);
      // A small reflector band on every fourth post marks the line.
      if (i % 4 === 0) g.m(PRINT, accent, 0.5).rod(up(p, top - H - 0.16), up(p, top - H - 0.08), 0.034, g.n(8, 4));
    });
  }
}

/** Steel grind rail on bolted feet over a rubber runner, with a ramped entry. */
function rail(S: Site, pts: V3[], s0: number, s1: number, chunk: (s: number) => Chunk) {
  const y0 = S.P(s0)[1], n = pts.length - 1, sOf = (i: number) => s0 + ((s1 - s0) * i) / n, R = 0.09;
  const mark = 0x8a7fb0, body = 0x4a4e54;
  const top = pts.map((p) => up(p, -R * 0.6));
  for (let i = 0; i < n; i++) {
    const a = top[i]!, b = top[i + 1]!, dir = norm(sub(b, a));
    S.draw(chunk(sOf(i)), null, (g) => {
      g.m(METAL, 0xc0c3c6, 0.35, 0.75).rod(a, b, R, g.n(12, 6));
      if (i % 4 === 2) g.m(PAINT, mark, 0.5).rod(add(a, dir, 0.5), add(a, dir, 1.1), R + 0.006, g.n(12, 6));
      if (g.hi && i % 2) g.m(METAL, 0x8a8d90, 0.4, 0.8).rod(add(a, dir, -0.04), add(a, dir, 0.04), R + 0.01, 12);
      if (i % 2) return;
      const f = Xf.facing([a[0], y0, a[2]], dir[0], dir[2]), h = a[1] - y0;
      g.in(f, () => {
        g.m(RUBBER, 0x2e2e30).cbox(0, 0, 0, 0.7, 0.015, 0.45);
        g.m(PAINT, body, 0.55).cbox(0, 0.015, 0, 0.6, 0.03, 0.28, 0.01);
        g.cbox(0, 0.045, 0, 0.09, Math.max(0.04, h - 0.08), 0.1);
        if (g.hi) {
          for (const s of [-1, 1]) g.beam(f.p(s * 0.24, 0.045, 0), f.p(0, h - 0.08, 0), 0.035, 0.035, f.z);
          galv(g); for (const s of [-1, 1]) for (const z of [-0.1, 0.1]) g.cbox(s * 0.26, 0.045, z, 0.03, 0.02, 0.03);
        }
      });
    }, y0);
  }
  const a = top[0]!, dir = norm(sub(top[1]!, a)), e = top[n]!, out = norm(sub(e, top[n - 1]!));
  S.draw(chunk(s0), null, (g) => {
    // Bent-down nose with a painted sleeve and a small marker lamp.
    const nose: V3 = [a[0] - dir[0] * 0.9, y0 + 0.06, a[2] - dir[2] * 0.9];
    g.m(PAINT, mark, 0.5).rod(nose, a, R, g.n(12, 6), true);
    g.rod(a, add(a, dir, 1.6), R + 0.006, g.n(12, 6));
    g.m(LAMP, 0xa898d8).rod(add(a, dir, 1.6), add(a, dir, 1.8), R + 0.01, g.n(12, 6));
    // Steel entry wedge under the nose.
    const f = Xf.facing([a[0], y0, a[2]], dir[0], dir[2]), h = a[1] - y0 - 0.06, w = 0.3;
    g.m(PAINT, body, 0.55);
    for (const s of [-1, 1]) g.quad(f.p(s * w, 0, -1.1), f.p(s * w, 0, 0.3), f.p(s * w, h, 0.3), f.p(s * w, h, 0), mul(f.x, s), 0.6, 0.9);
    g.quad(f.p(-w, 0, 0.3), f.p(w, 0, 0.3), f.p(w, h, 0.3), f.p(-w, h, 0.3), f.z, 0.6, 0.9);
    g.m(METAL, 0x8a8d90, 0.5, 0.6);
    g.quad(f.p(-w, 0.01, -1.1), f.p(w, 0.01, -1.1), f.p(w, h, 0), f.p(-w, h, 0), UP);
    g.quad(f.p(-w, h, 0), f.p(w, h, 0), f.p(w, h, 0.3), f.p(-w, h, 0.3), UP);
  }, y0 - 0.3);
  S.draw(chunk(s1), null, (g) => { g.m(METAL, 0xc0c3c6, 0.35, 0.75).rod(e, [e[0] + out[0] * 0.7, y0 + 0.06, e[2] + out[2] * 0.7], R, g.n(12, 6), true); }, y0 - 0.3);
  S.strip(pts.map((p): V3 => [p[0], y0, p[2]]), 0.45, 0.3);
}

/** Take-off ramp where no other stands: grey anti-slip panels on a steel frame with edge lines and two small arrows. */
function takeoff(S: Site, a: number, b: number, H: number, hw: number, draw: (fn: (g: Pen) => void) => void) {
  const L = b - a, y0 = S.P(a)[1];
  const foot = (u: number, x: number, h = 0): V3 => { const p = S.P(a + L * u, x); p[1] = y0 + h; return p; };
  const at = (u: number, x: number, h = 0) => foot(u, x, 0.06 + rampProfile(H, Math.max(0, Math.min(1, u))) + h);
  const fwd = S.dir(b), left: V3 = [fwd[2], 0, -fwd[0]];
  draw((g) => {
    const rows = 8, keep = g.foot;
    g.foot = -1e4;
    for (let i = 0; i < 4; i++) g.sign('grip', PRINT, 0xffffff, 0.8).grid(1, 3, (u, v) => at((i + v) / 4, hw - 2 * hw * u), { hint: UP });
    g.m(PRINT, 0xd8d6ce, 0.75);
    for (const s of [-1, 1]) g.grid(1, rows, (u, v) => at(v, s * (hw - 0.4 - 0.15 * u), 0.03), { hint: UP });
    for (const cx of [-0.45, 0.45]) for (const s of [-1, 1]) g.grid(1, 4, (w, t) => at(0.6 - t * 0.12 + w * 0.05, cx * hw + s * t * 1.0, 0.04), { hint: UP });
    g.m(METAL, 0x6e7174, 0.6, 0.5).grid(1, 1, (u, v) => (v ? at(0.01, hw - 2 * hw * u, 0.012) : foot(-0.05, hw - 2 * hw * u, 0.012)), { hint: UP });
    g.foot = keep;
    for (const s of [-1, 1]) {
      for (let i = 0; i < rows; i++) g.m(PLASTIC, S.st.grey).beam(at(i / rows, s * (hw + 0.12), 0.1), at((i + 1) / rows, s * (hw + 0.12), 0.1), 0.24, 0.3, left);
      g.m(PAINT, S.st.dark).grid(rows, 1, (u, v) => (v ? at(u, s * (hw + 0.15)) : foot(u, s * (hw + 0.15))), { hint: mul(left, s), ao: (_u, v) => 0.6 + 0.4 * v });
      const p = foot(1, s * (hw + 0.6));
      steel(g, WHITE).rod(p, up(p, H + 2.4), 0.07, g.n(8, 4), true);
      g.m(LAMP, 0xe8c070).rod(up(p, H + 2.4), up(p, H + 2.7), 0.11, 8, true);
    }
    g.m(PAINT, DARK).quad(foot(1, hw, -0.2), foot(1, -hw, -0.2), at(1, -hw), at(1, hw), fwd, 0.6, 0.9);
  });
}
