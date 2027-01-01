// Glide gates, route guides and the updraft, kept slim so the bay and the skyline stay in view.
import type { Glide } from '../../../../sim/track';
import { flightAt, routeAt, skyPlan } from '../../../../tracks/skyline-glide/sky-routes';
import { sightlines } from '../bayfix/sight';
import { SHELL, bright, carrier, fan, lattice, level, marker, pontoon, rotorUnit, sock, spar, sparGate, streamer, trussGate, type Livery } from './craft';
import { CLOTH, LAMP, METAL, PAINT, PRINT, UP, Xf, add, cross, norm, up, type Pen, type V3 } from './geo';
import { DARK, WHITE, cable, galv } from './props';
import type { Site } from './site';

const TAU = Math.PI * 2;
const LIVERY: Record<string, Livery> = {
  main: { col: 0xcc9a36, lamp: 0xf0c060, skin: 'skinGold', sign: 'gate' },
  low: { col: 0x2f8f82, lamp: 0x60d0bc, skin: 'skinTeal', sign: 'low' },
  high: { col: 0xc4643a, lamp: 0xf09058, skin: 'skinRust', sign: 'high' },
};

/** Frame of a gate: facing the approach and leaning back part of the way toward the descent. */
function gateFrame(o: V3, dir: { x: number; y: number; z: number }, lean: number) {
  const h = norm([dir.x, 0, dir.z]), z = norm([-h[0], -dir.y * lean, -h[2]]), x = norm(cross(UP, z));
  return new Xf(o, x, cross(z, x), z);
}

export function laySky(S: Site) {
  const { t, open } = S, plan = skyPlan(t.data), gl = t.data.glides[0];
  if (!gl) return;
  const floor = (p: V3): V3 => [p[0], S.w.ground(p[0], p[2]), p[2]];
  const routeOf = (id: string) => Object.keys(LIVERY).find((k) => id.startsWith(k + '-')) ?? 'main';
  const rings = [...gl.rings].sort((a, b) => a.s - b.s), last = rings[rings.length - 1];

  for (const [i, r] of rings.entries()) {
    const route = routeOf(r.id), lead = rings.find((q) => routeOf(q.id) === route) === r;
    const c = S.chunk(`a${i}`, 160, 1400, false), o: V3 = [r.pos.x, r.pos.y, r.pos.z];
    const f = gateFrame(o, r.dir, 0.6), R = r.radius + 0.4, base = floor(o);
    // The last gate stands low enough over the water to rest on legs.
    const lf0 = level(base, f), spread = R + 7;
    const feet = [-1, 1].map((s) => lf0.p(s * spread, 0, 0));
    // Side of a branch gate that faces the other route across the middle of the corridor.
    const inner = route === 'main' ? 0 : Math.sign(t.locateOn(0, o[0], o[1], o[2]).offset);
    const stood = r === last && o[1] - base[1] < 60 && feet.every((p) => S.w.afloat(p[0], p[2], 5));
    // Only the first gate of a route carries its name.
    const L: Livery = lead ? { ...LIVERY[route]! } : { ...LIVERY[route]!, sign: undefined, lead: stood };
    const on = (a: number, k: number) => f.p(Math.cos(a) * k, Math.sin(a) * k, 0);
    const side = (s: number, e: number) => (s > 0 ? e : Math.PI - e);
    // Lift units on short outriggers, hung below the waist of the ring and closer in on the corridor side.
    const rim = R + (open ? 1.95 : 1.7);
    const pod = (s: number, e: number, top = rim) => {
      const low = s === inner, a = side(s, e), k = low ? 0.75 : 0.9;
      return { a, k, p: add(up(on(a, top), low ? -0.8 : 0.3), f.x, s * (open ? 2.0 : 2.8) * (low ? 0.85 : 1)) };
    };
    const mount = new Map<number, number>([[-1, inner === -1 ? -0.8 : -0.15], [1, inner === 1 ? -0.8 : -0.15]]);
    if (S.w.clear && !stood) {
      // Raise whichever fitting would stand in front of the museum on the approach.
      const see = sightlines(t, gl, r.s);
      let moved = false;
      for (const s of [-1, 1]) {
        const e0 = mount.get(s)!, cost = (e: number) => see(pod(s, e).p, 3);
        if (cost(e0) === 0) continue;
        let best = e0, low = cost(e0);
        for (const e of s === inner ? [-0.5, -0.2, 0.1] : [0.2, 0.5, 0.8, 1.0]) { const q = cost(e); if (q < low - 0.02) { best = e; low = q; } }
        mount.set(s, best); moved ||= best !== e0;
      }
      if (L.sign && (moved || see(on(-Math.PI / 2, rim + 1.3), 3) > 0) && inner) L.hang = side(inner, -1.25);
      else if (!L.sign && see(on(-Math.PI / 2, rim + 0.5), 1.5) > 0) L.hang = null;
    }
    S.draw(c, f, (g) => {
      const top = open ? trussGate(g, R, L) : sparGate(g, R, L);
      if (stood) {
        [-1, 1].forEach((s, j) => {
          const mf = level(feet[j]!, f), hold = on(side(s, -0.45), top - 0.3), knee = on(side(s, -1.0), top - 0.3);
          const H = hold[1] - base[1] - 7;
          g.in(mf, () => {
            pontoon(g, 6, 6, 0.7);
            if (open) lattice(g, 0.7, H, 3.0, 1.2, 0xd0d0ca, 0xa85a48);
            else {
              // Four tubes gathering to a waist, after the splayed piers of the footbridge.
              const leg = (i: number, k: number, y: number) => { const q = 2.2 * (1 - y / H) + 0.5 * (y / H); return mf.p(i * q, y, k * q); };
              const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
              C.forEach(([i, k], j) => {
                spar(g, leg(i, k, 0.7), leg(i, k, H), 0.5, 0.3);
                const [i2, k2] = C[(j + 1) % 4]!;
                for (let n = 0; n < 4; n++) {
                  const y0 = 0.9 + (n * (H - 0.9)) / 4, y1 = 0.9 + ((n + 1) * (H - 0.9)) / 4;
                  spar(g, leg(i, k, y1), leg(i2, k2, y1), 0.14, 0.14);
                  if (g.hi) spar(g, leg(i, k, y0), leg(i2, k2, y1), 0.09, 0.09);
                }
              });
              spar(g, mf.p(0, H - 0.5, 0), mf.p(0, H + 5, 0), 0.8, 0.3);
              g.m(PAINT, L.col).rod(mf.p(0, H - 0.6, 0), mf.p(0, H + 1.4, 0), 0.95, 10, true);
            }
            g.m(LAMP, L.lamp).lathe([[0.3, 0], [0.3, 0.5], [0.01, 0.7]], 0, open ? H : H + 5, 0, 8);
            g.sign('down', PRINT).panel(-1.1, 2.2, 1.1, 4.4, 2.5);
            g.m(PAINT, DARK).box(-1.18, 2.12, 2.38, 1.18, 4.48, 2.48, 0, true);
            for (const k of [-1, 1]) galv(g).rod(mf.p(k * 0.8, 0.7, 2.4), mf.p(k * 0.8, 2.2, 2.4), 0.06, 4);
          });
          if (open) {
            bright(g).truss(mf.p(0, H, 0), hold, 0.8, 0.08, 1.3, mf.z);
            g.truss(mf.p(0, H - 7, 0), knee, 0.6, 0.07, 1.3, mf.z);
            for (const k of [-1, 1]) cable(g, mf.p(0, 0.8, k * 2.8), mf.p(0, H * 0.8, 0), 0.06);
          } else {
            for (const k of [-1, 1]) spar(g, mf.p(0, H, k * 0.5), add(hold, mf.z, k * 0.6), 0.32, 0.24);
            spar(g, mf.p(0, H - 7, 0), knee, 0.3, 0.24);
            spar(g, mf.p(0, H - 7, 0), mf.p(0, H, 0), 0.4, 0.4);
            for (const e of [0.1, 0.6]) cable(g, mf.p(0, H + 5, 0), on(side(s, e), top - 0.2), g.n(0.07, 0.12), 0, 0x8a8d90);
          }
        });
        return;
      }
      for (const s of [-1, 1]) {
        const { a, k, p } = pod(s, mount.get(s)!, top), lf = level(p, f);
        g.in(lf, () => (open ? carrier(g, k, L.col) : rotorUnit(g, k * 1.1, L.col)));
        if (open) bright(g).truss(on(a, top - 0.3), lf.p(0, 0, 0), 0.4, 0.05, 0.8);
        else spar(g, on(a, top - 0.6), lf.p(0, 0, 0), 0.14, 0.12);
        cable(g, lf.p(0, 0.3, 0), on(a + s * 0.5, top), g.n(0.05, 0.09));
      }
      // Steadying tethers down to the ground.
      for (const s of [-1, 1]) { const q = on(-Math.PI / 2 + s * 0.6, top); cable(g, q, floor(add(q, f.x, s * 8)), g.n(0.05, 0.09), 0, 0x6a6d70); }
    }, -1e4);
  }

  if (plan) for (const r of plan.routes) {
    const L = LIVERY[r.id] ?? LIVERY.main!, own = rings.filter((q) => q.id.startsWith(r.id + '-'));
    const c = S.chunk(`r${r.id}`, 160, 1100, false);
    const F = (s: number, h: number): V3 => { const a = routeAt(r, (s - gl.s0) / plan.length), p = S.P(s, a.off); p[1] = flightAt(gl, s) + a.dy + h; return p; };
    const s0 = gl.s0 + (plan.fork + 0.05) * plan.length, s1 = gl.s0 + (plan.join - 0.06) * plan.length;
    // Marker drones with short pennants under the route, between and before the gates.
    for (let s = s0 + 8; s < s1; s += 22) {
      if (own.some((q) => Math.abs(q.s - s) < 18) || gl.updrafts.some((u) => Math.abs(u.s - s) < u.radius + 8 && Math.sign(u.offset) === Math.sign(routeAt(r, plan.pick).off))) continue;
      const d = S.dir(s), f = Xf.facing(F(s, -9), -d[0], -d[2]);
      S.draw(c, f, (g) => {
        marker(g, 1.6, L.lamp);
        g.m(CLOTH, L.col).quad2(f.p(-1.2, -1.3, 0), f.p(1.2, -1.3, 0), f.p(0, -3.8, 0), f.p(0, -3.8, 0));
        g.m(CLOTH, WHITE).quad2(f.p(-0.6, -2.55, 0.03), f.p(0.6, -2.55, 0.03), f.p(0, -3.8, 0.03), f.p(0, -3.8, 0.03));
        for (const k of [-1, 1]) cable(g, f.p(0, -0.4, 0), f.p(k * 1.2, -1.3, 0), 0.05);
      });
    }
  }

  for (const u of gl.updrafts) lift(S, gl, u, floor);
}

/** Updraft: an open fan frame held under the column, with short streamers standing up in its blast. */
function lift(S: Site, gl: Glide, u: Glide['updrafts'][number], floor: (p: V3) => V3) {
  const L = LIVERY.high!, c = S.chunk('lift', 200, 1200, false), y = flightAt(gl, u.s) - 18, R = u.radius * 0.9;
  const d = S.dir(u.s), f = Xf.facing([u.x, y, u.z], -d[0], -d[2]);
  const at = (r: number, a: number, h = 0) => f.p(Math.cos(a) * r, h, Math.sin(a) * r);
  // Local +x is the driver's right, where offset is negative.
  const outer = u.offset < 0 ? 0 : Math.PI;
  S.draw(c, f, (g: Pen) => {
    const N = g.n(24, 12), ring = (r: number, h: number) => Array.from({ length: N }, (_, i) => at(r, (i / N) * TAU, h));
    bright(g);
    for (const [r, h] of [[R, 0.45], [R, -0.45], [R - 0.9, 0]] as const) g.tube(ring(r, h), g.n(0.11, 0.18), g.n(5, 3), false, true);
    for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; g.rod(at(R, a, i % 2 ? 0.45 : -0.45), at(R, b, i % 2 ? -0.45 : 0.45), 0.06, 3); }
    for (let i = 0; i < 6; i++) g.truss(at(0, 0, -1), at(R - 0.8, (i / 6) * TAU, -0.4), 0.45, 0.05, 1.2);
    g.in(f.at(0, 0.3, 0), () => fan(g, 2.7, L.col, 7));
    for (let i = 0; i < 6; i++) g.in(level(at(R * 0.62, (i / 6) * TAU + 0.52, 0.1), f), () => fan(g, 1.65, L.col, 5));
    // Narrow band around the rim.
    g.m(CLOTH, L.col).grid(N, 1, (q, v) => at(R + 0.15, q * TAU, -0.5 + v), { hint: f.d(-1, 0, 0), wrap: true, both: true });
    for (let i = 0; i < 6; i++) { const p = at(R, (i / 6) * TAU, 0.55); g.m(LAMP, L.lamp).rod(p, up(p, 0.3), g.n(0.18, 0.28), 6, true); }
    // Machinery under the deck and tethers to the ground.
    g.m(PAINT, 0x5a5d61, 0.6).lathe([[0.4, -3.2], [1.8, -2.4], [2.1, -1]], 0, 0, 0, g.n(12, 6));
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.8, q = at(R, a, -0.45); cable(g, q, floor(at(R + 12, a)), g.n(0.06, 0.1), 0, 0x6a6d70); }
    // One sign on the outer side, facing the approach.
    const sx = Math.cos(outer), x = sx * (R + 1.8);
    galv(g).rod(f.p(sx * R, 0, 0), f.p(x, 0, 0), 0.1, 5);
    g.m(METAL, DARK).box(x - 1.2, -1.2, -0.1, x + 1.2, 1.2, 0.1, 0, true);
    g.sign('updraft', PRINT).panel(x - 1.1, -1.1, x + 1.1, 1.1, 0.12);
    // Streamers in the blast, kept under the flight line.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.5, p = at(R - 0.4, a, 0.5), out = f.d(Math.cos(a), 0, Math.sin(a)), swirl = f.d(-Math.sin(a), 0, Math.cos(a));
      streamer(g, p, add(add(UP, out, -0.08), swirl, 0.25), 7 + (i % 3) * 1.5, 0.7, L.col, WHITE, i * 1.3);
    }
    // A mast with a sock on the outer rim marks the height of the column.
    const p = at(R, outer - 0.7, 0.45), m = up(p, 12), out = f.d(Math.cos(outer - 0.7), 0, Math.sin(outer - 0.7));
    if (S.open) bright(g).truss(p, m, 0.4, 0.05, 1.2); else spar(g, p, m, 0.18, 0.1);
    g.m(LAMP, L.lamp).rod(m, up(m, 0.4), 0.22, 6, true);
    sock(g, up(m, -0.6), add(UP, out, 0.45), 4.5, L.col, SHELL);
  });
}
