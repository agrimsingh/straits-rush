// Rule-driven dressing for any circuit: no hand placement.
import type { Probe } from './chinatown';
import { M, S, type G, type V } from './geo';
import { bulb, cable, foliage, parasol } from './props';
import type { Site } from './site';
import { gantry, sweep } from './trackside';

const TEAM = [0x2a3a50, 0x8a3a34, 0x3a5a44, 0xa8784a, 0xd8d8d4];

function flagPole(site: Site, g: G, i: number) {
  g.metal(0x9aa0a6, 0.4).cyl(0, 0, 0, 0.06, 6.5, 8, 0.04);
  g.m(M.concrete, 0x8a8a88).cbox(0, -0.3, 0, 0.5, 0.6, 0.5, 0.04);
  g.in(g.f.at(0, 0, 0, Math.PI / 2), () => {
    g.metal(0x9aa0a6, 0.4).rod([0, 6.2, 0], [1.0, 6.2, 0], 0.02, 4); g.rod([0, 3.4, 0], [1.0, 3.4, 0], 0.02, 4);
    g.img(site.img('flag', i), 0.3, S.atlas, 0xd0d0d0).grid(4, 4, (u, v) => [0.1 + u * 0.9, 3.45 + v * 2.7, Math.sin(u * 5 + v * 3) * 0.04]);
    g.grid(4, 4, (u, v) => [1.0 - u * 0.9, 3.45 + v * 2.7, Math.sin((1 - u) * 5 + v * 3) * 0.04 - 0.005]);
  });
}

function stand(site: Site, g: G, w: number, rows: number, i: number) {
  const r = site.rng, h = w / 2;
  g.m(M['steel-dark'], 0x3a3e44).bx(-h, -1, -0.2, h, 0.9, 0.1, 8);
  g.img(site.img('race', i), 0.1, S.atlas, 0xc8c8c8).panel(-h + 0.2, 0.05, -h + 3.6, 0.85, 0.11);
  g.img(site.img('race', i + 3), 0.1, S.atlas, 0xc8c8c8).panel(h - 3.6, 0.05, h - 0.2, 0.85, 0.11);
  for (let k = 0; k < rows; k++) {
    const y = 0.9 + k * 0.45, z = -k * 0.85;
    g.m(M.concrete, 0x8e9094).bx(-h, y - 0.45, z - 0.85, h, y, z, 8 | 32, 0.7);
    g.gloss(TEAM[(i + (k >> 1)) % 4]).bx(-h + 0.2, y + 0.3, z - 0.75, h - 0.2, y + 0.42, z - 0.35, 8);
    g.bx(-h + 0.2, y + 0.42, z - 0.8, h - 0.2, y + 0.75, z - 0.74, 8);
    for (let x = -h + 0.6; x < h - 0.5; x += 0.75) if (r.p(0.55)) site.person(g.f.at(0, y, 0), x, z - 0.5, r.r(-0.2, 0.2), r.pick(['sit', 'sitCheer', 'sit']), { seat: 0.42, style: 'spectator' });
  }
  const back = -rows * 0.85, top = 0.9 + rows * 0.45;
  g.m(M.corrugated, 0x6a7078).bx(-h, -1, back - 0.1, h, top + 1, back, 8);
  g.metal(0xd0d4d8, 0.4);
  for (let x = -h; x <= h + 0.01; x += w / 3) { g.rod([x, top, back], [x, top + 3.6, back], 0.1, 6); g.rod([x, top + 3.6, back], [x, top + 3.0, 0.6], 0.07, 6); }
  g.m(S.cloth, 0xe4e4e0).grid(6, 2, (u, v) => [-h - 0.3 + u * (w + 0.6), top + 3.0 + v * 0.6 + Math.sin(u * Math.PI * 3) ** 2 * 0.5, 0.8 - v * (-back + 1.2)], w, 6, true);
}

function tent(site: Site, g: G, i: number) {
  const c = TEAM[i % TEAM.length];
  g.metal(0xc0c0c0); for (const x of [-1.8, 1.8]) for (const z of [-1.8, 1.8]) g.rod([x, 0, z], [x, 2.6, z], 0.04, 5);
  g.m(S.cloth, i % 2 ? 0xe8e8e4 : c);
  const C: V[] = [[-1.9, 2.6, 1.9], [1.9, 2.6, 1.9], [1.9, 2.6, -1.9], [-1.9, 2.6, -1.9]];
  for (let k = 0; k < 4; k++) { const a = C[k], b = C[(k + 1) % 4]; g.tri(a, b, [0, 4.2, 0]); g.tri(b, a, [0, 4.2, 0]); g.quad2([a[0], 2.3, a[2]], [b[0], 2.3, b[2]], b, a); }
  g.m(S.cloth, 0xd8d8d4).quad2([-1.8, 0, -1.8], [1.8, 0, -1.8], [1.8, 2.6, -1.8], [-1.8, 2.6, -1.8]);
  g.m(M.panel, c).box(0, 0, 1.2, 3, 1.0, 0.6); g.img(site.img('race', i)).panel(-1.4, 0.2, 1.4, 0.87, 1.51);
  site.person(g.f, 0.4, 0.4, 0, 'work', { style: 'staff' });
  site.blob(g.f, 0, 0, 3.6, 3.6, 0.4);
}

function marshal(site: Site, g: G) {
  g.m(M.paint, 0xe8e8e4).cbox(0, -0.5, 0, 1.8, 1.6, 1.4, 0.04);
  g.m(M.paint, 0xe87a1a).panel(-0.9, 0.4, 0.9, 0.7, 0.71);
  g.metal(0x888888); for (const x of [-0.85, 0.85]) g.rod([x, 1.1, -0.6], [x, 3.2, -0.6], 0.04, 5);
  g.m(M.paint, 0xe86a1a).bx(-1.1, 3.2, -0.9, 1.1, 3.3, 0.9);
  g.flat(0x111111).box(0.6, 1.1, 0.6, 0.5, 0.5, 0.1, 0); g.glow(0x30ff60, 3).panel(0.4, 1.15, 0.8, 1.55, 0.66);
  for (let k = 0; k < 2; k++) g.gloss(0xc01818).cyl(-1.2 - k * 0.25, 0, 0.3, 0.09, 0.55, 8);
  site.person(g.f.at(0, 1.1, 0), -0.2, 0, 0, 'watch', { style: 'staff' });
}

function planter(site: Site, g: G, w: number) {
  g.m(M.concrete, 0x9a968e).cbox(0, -0.3, 0, w, 0.85, 1.0, 0.04, 0.6);
  for (let x = -w / 2 + 0.5; x < w / 2; x += 0.8) foliage(site, g, x, 0.45, 0, 1.0, Math.round(x * 3) % 3 === 0 ? 2 : 0);
}

export function buildGeneric(site: Site, pr: Probe) {
  const R = site.route, T = R.t.data, r = site.rng;
  const busy = [...T.wallRides, ...T.gaps, ...T.glides].filter((w) => w.path === 0);
  const ok = (s: number, side: number) => { const q = R.t.sampleAt(0, s); return q.solid && (side > 0 ? q.wallL : q.wallR) && !busy.some((w) => s > w.s0 - 25 && s < w.s1 + 10); };
  const room = (s: number, side: number, half: number) => {
    let d = Math.min(pr.free(s - half, side, 20), pr.free(s, side, 20), pr.free(s + half, side, 20));
    // Keep clear of trees and of the kit's own furniture.
    if (pr.taken) for (let e = 2; e < d; e += 2) for (let k = -half; k <= half; k += 4) { const p = R.out(s + k, side, e); if (pr.taken(p[0], p[2], 2)) { d = e - 1; break; } }
    return d;
  };
  const place = (s: number, side: number, e: number) => { const f = R.face(s, side, e); f.o[1] = pr.ground(f.o[0], f.o[2]); return f; };

  // Lane markings of the public road under the circuit: white dashes and a bus lane on the left.
  for (let s = R.s0; s < R.s1 - 3; s += 3) {
    const q = R.t.sampleAt(0, s); if (!q.solid || busy.some((w) => s > w.s0 - 10 && s < w.s1 + 10)) continue;
    site.at(s); const g = site.g('ground'), hw = q.halfWidth;
    // The city road pokes through the track surface in places, so sit on whichever is higher.
    const on = (ss: number, d: number): V => { const p = R.p(ss, d); p[1] = Math.max(p[1], pr.ground(p[0], p[2])) + 0.035; return p; };
    const line = (d: number, w: number, hex: number) => { g.flat(hex, 0.8); const a = d + w / 2, b = d - w / 2; for (let k = 0; k < 3; k++) g.quadW(on(s + k, a), on(s + k, b), on(s + k + 1, b), on(s + k + 1, a)); };
    const lanes = Math.max(2, Math.round((hw * 2) / 3.4)), lw = (hw * 2) / lanes;
    line(hw - lw, 0.2, 0xc8a020); line(hw - lw - 0.35, 0.12, 0xa83a30);
    if (Math.round((s - R.s0) / 3) % 3 === 0) for (let k = 2; k < lanes; k++) line(hw - k * lw, 0.12, 0xc8c8c4);
  }

  for (const side of [1, -1]) {
    // Hoardings and catch fencing on the existing wall.
    for (let s = R.s0, i = 0; s < R.s1 - 6; s += 6, i++) {
      if (!ok(s, side) || !ok(s + 6, side)) continue;
      site.at(s); const g = site.g('barrier');
      const P = (ss: number, y: number, o = 0.1) => R.out(ss, side, o, y);
      if (i % 3 !== 2) {
      g.m(M['steel-dark'], 0x2a2c30); sweep(site, g, s, s + 6, side, [[0.1, 0.3], [0.1, 1.25], [0.2, 1.25], [0.2, 1.0]], 3);
      const [a, b] = side > 0 ? [s + 0.05, s + 5.95] : [s + 5.95, s + 0.05], m = (a + b) / 2;
      const k = [0, 2, 6, 4, 1, 3][(Math.floor(i / 3) + (side > 0 ? 0 : 3)) % 6];
      for (const [u, v] of [[a, m], [m, b]]) g.img(site.img('race', k), 0.15, S.atlas, 0xa8a8a8).quadW(P(u, 0.4, 0.09), P(v, 0.4, 0.09), P(v, 1.18, 0.09), P(u, 1.18, 0.09));
      }
      if (Math.floor(s / 36) % 2 === (side > 0 ? 0 : 1)) {
        g.metal(0x7a8086, 0.45);
        for (const ss of [s, s + 3]) g.tubeW([P(ss, 1.0, 0.4), P(ss, 3.6, 0.4), P(ss, 4.3, -0.2)], 0.045, 6);
        for (const [y, o] of [[3.6, 0.4], [4.3, -0.2], [1.4, 0.4]]) g.tubeW([P(s, y, o), P(s + 6, y, o)], 0.02, 4);
        const st = site.hi ? 0.3 : 0.6;
        for (let y = 1.4 + st; y < 3.6; y += st) g.barW(P(s, y, 0.4), P(s + 6, y, 0.4), 0.012);
        for (let ss = s + st; ss < s + 6; ss += st) g.barW(P(ss, 1.4, 0.4), P(ss, 3.6, 0.4), 0.012);
      }
    }
    let i = side > 0 ? 0 : 2;
    for (let s = R.s0 + 10; s < R.s1 - 10; i++) {
      site.at(s); const g = site.g('props');
      const c = s + 8, fr = room(c, side, 8), kind = i % 4;
      if (!ok(c, side)) { s += 10; continue; }
      if (kind === 0 && fr > 10) { g.f = place(c, side, 3.5); stand(site, g, 14, 6, i); s += 20; }
      else if (kind === 1 && fr > 8) { for (const d of [-2.2, 2.2]) { g.f = place(s + 5 + d, side, 5); tent(site, g, i + (d > 0 ? 1 : 0)); } s += 12; }
      else if (kind === 2 && fr > 4) { g.f = place(s + 2, side, 2.6); marshal(site, g); g.f = place(s + 7, side, 2.2); planter(site, g, 4); s += 12; }
      else {
        if (fr > 3) for (let d = 0; d < 12; d += r.r(0.8, 2.2)) if (r.p(0.7)) site.person(place(s + d, side, r.r(1.6, 2.8)), 0, 0, r.r(-0.4, 0.4), r.pick(['watch', 'cheer', 'clap', 'photo', 'watch']));
        if (fr > 6) { g.f = place(s + 6, side, 4.5); parasol(g, 0, 0, TEAM[i % 4], 1.6, 2.8); }
        s += 14;
      }
      if (ok(s, side) && room(s + 1, side, 0) > 2) { g.f = place(s + 1, side, 1.4); flagPole(site, g, i); }
      s += 3;
    }
  }
  {
    for (let s = R.s0 + 75; s < R.s1 - 20; s += 110) if (ok(s, 1) && ok(s, -1)) gantry(site, s);
    for (let s = R.s0 + 30; s < R.s1 - 10; s += 110) {
      if (!ok(s, 1) || !ok(s, -1)) continue;
      site.at(s); const g = site.g('overhead'), a = R.out(s, 1, 1.2, 8), b = R.out(s + 6, -1, 1.2, 8);
      g.metal(0x8a9096); for (const p of [a, b]) g.cyl(p[0], p[1] - 9, p[2], 0.1, 9.2, 8, 0.07);
      const at = cable(g, a, b, 1.0, 12, 0.015);
      for (let k = 1; k < 24; k++) {
        const p = at(k / 24), q = at((k + 0.8) / 24), m: V = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.7, (p[2] + q[2]) / 2];
        g.m(S.cloth, TEAM[k % 5]); g.triW(p, q, m); g.triW(q, p, m);
        if (k % 3 === 0) bulb(g, p);
      }
    }
  }
}
