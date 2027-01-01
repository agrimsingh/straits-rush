import { clearanceMask, type Track } from '../../sim/track';
import type { BuildingIndex } from '../../world/buildings/api';
import type { LocalLightDesc } from '../../render/lighting/shared';
import { awning, bed, blade, NANYANG, nanyang, type CornerHouse } from './facade';
import { SIGN, at, child, frame, P, up, type F, type Mesh, type V } from './kit';
import { bench, bin, condenser, pot, rng, shopfront, stall, storey, table } from './props';
import { windows, type Site } from './street';

const hex = (c: unknown, d: number) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : d);
type XZ = [number, number];

/**
 * Rebuilds each removed corner unit, set back from the track, in the unit's own colours and height.
 * This closes the party walls its neighbours leave open. Leftover ground gets market dressing.
 */
export function infill(g: Mesh, track: Track, index: BuildingIndex, ids: string[], site: Site, lights: LocalLightDesc[] = [], house?: CornerHouse): (x: number, z: number) => boolean {
  const mask = clearanceMask(track), rich = site.rich, GAP = 1.1;
  const clear = (x: number, z: number) => mask.distance(x, z, 30);
  const built: { f: F; w: number; d: number }[] = [];
  const inside = (x: number, z: number, m = 0) => built.some(({ f, w, d }) => { const dx = x - f.x, dz = z - f.z, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c; return Math.abs(lx) < w / 2 + m && lz < m && lz > -d - m; });
  const lots: { f: F; w: number; d: number; seed: number }[] = [];
  // Units are dressed once all are placed, so each face knows whether a neighbour stands in front of it.
  const dress: (() => void)[] = [];
  const blocked = (q: V) => { const o = index.buildingAt(q[0], q[2], q[1]); return (!!o && !ids.includes(o.id)) || inside(q[0], q[2]); };

  ids.forEach((id, n) => {
    const b = index.resolved(id), part = b?.parts[0];
    if (!b || !part || part.p.kit === 'utility') return;
    const p = part.p as unknown as Record<string, unknown>, o = part.obb;
    // The Nanyang corner house straddles the start of the authored stretch, whose rows begin beyond it.
    if (site.skip && id !== NANYANG) { const s = track.locateOn(0, o.c[0], 5, o.c[1]).s; if (s > site.skip[0] && s < site.skip[1]) return; }
    const front = part.edges.find((e) => e.front) ?? part.edges[0];
    // Frame on the front edge, +z out to the street, body running back along -z.
    const alongU = Math.abs(front.n[0] * o.u[0] + front.n[1] * o.u[1]) > 0.7;
    const ax = alongU ? o.u : o.v, sg = front.n[0] * ax[0] + front.n[1] * ax[1] > 0 ? 1 : -1;
    const nx = ax[0] * sg, nz = ax[1] * sg, D = 2 * (alongU ? o.hu : o.hv), W = 2 * (alongU ? o.hv : o.hu);
    const lot = frame([o.c[0] + (nx * D) / 2, b.groundY, o.c[1] + (nz * D) / 2], Math.atan2(nx, nz));
    lots.push({ f: lot, w: W, d: D, seed: n * 31 + 7 });
    if (id === NANYANG) { const r = nanyang(g, track, index, site, lights, house); if (r) { built.push(r); return; } }
    const ok = (x: number, z: number) => { const q = at(lot, x, 0, z); return clear(q[0], q[2]) >= GAP; };
    const free = (x0: number, x1: number, z0: number, z1: number) => {
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 8; j++) if (!ok(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 8)) return false;
      return true;
    };
    // Largest clear rectangle, preferring full width so party walls stay covered.
    let best = null as number[] | null, score = 0;
    for (const cut of [0, 1, 2, 3, 4, 6]) for (const side of cut ? [-1, 1] : [1]) {
      const x0 = -W / 2 + (side < 0 ? cut : 0), x1 = W / 2 - (side > 0 ? cut : 0);
      if (x1 - x0 < 3) continue;
      let run = -1;
      for (let z = 0; z <= D + 0.01; z += 0.5) {
        const good = z + 0.5 <= D + 0.01 && free(x0, x1, -z - 0.5, -z);
        if (good && run < 0) run = z;
        if (!good && run >= 0) {
          const len = z - run, sc = len * (x1 - x0) * (cut ? 0.8 : 1);
          if (len >= 3 && sc > score) { score = sc; best = [x0, x1, run, len]; }
          run = -1;
        }
      }
      if (best && !cut && best[3] > D * 0.6) break;
    }
    if (!best) return;
    const [x0, x1, z0, len] = best, w = x1 - x0;
    const f = child(lot, (x0 + x1) / 2, 0, -z0, 0);
    built.push({ f, w, d: len });
    dress.push(() => {
      const R = rng(n + 21);
      const wall = hex(p.wall, 0xc8b898), trim = hex(p.trim, 0xd6d0c2), shut = hex(p.frame, 0x4a3a2a), roof = hex(p.roof, 0x8a5a48);
      const gf = Number(p.gf) || 4.4, fl = Number(p.floor) || 3.4, rh = Number(p.roofH) || 0;
      const H = Math.max(gf + fl, part.y1 - b.groundY - rh);
      const nf = Math.max(1, Math.round((H - gf) / fl)), fh = (H - gf) / nf;
      const C = at(f, 0, H / 2, -len / 2);
      const sides: [F, number][] = [[f, w], [child(f, w / 2, 0, -len / 2, Math.PI / 2), len], [child(f, 0, 0, -len, Math.PI), w], [child(f, -w / 2, 0, -len / 2, -Math.PI / 2), len]];
      const shop = p.kit === 'shophouse';
      g.cover = 0.1; g.fill = 0.4;
      sides.forEach(([s, sw], k) => {
        const nb = Math.max(1, Math.round(sw / 5.5)), bw = sw / nb;
        // The footprint of a removed unit hides nothing; only what still stands there does.
        const open = Array.from({ length: nb }, (_, i) => [-0.3, 0, 0.3].filter((u) => !blocked(at(s, -sw / 2 + bw * (i + 0.5 + u), gf + 1.5, 1.2))).length >= 2);
        const show = open.some(Boolean);
        const depth = k % 2 ? w : len, rooms = open.every(Boolean) && shop && bw > 3.4 && depth > 2.8 && (k === 0 || sw > 6);
        // Core behind the rooms.
        g.m(wall, P.plaster);
        if (!rooms) g.quad(at(s, -sw / 2, -0.6, 0), at(s, sw / 2, -0.6, 0), at(s, sw / 2, gf, 0), at(s, -sw / 2, gf, 0), C, 0.65, 0.95);
        g.quad(at(s, -sw / 2, gf, 0), at(s, sw / 2, gf, 0), at(s, sw / 2, H, 0), at(s, -sw / 2, H, 0), C, 0.85, 1);
        if (!show) return;
        for (let i = 0; i < nb; i++) {
          if (!open[i]) continue;
          const c = child(s, -sw / 2 + bw * (i + 0.5), 0, 0, 0);
          if (rooms) {
            const sd = n * 5 + k + i, kind = sd % 6;
            shopfront(g, c, bw, gf, wall, shut, sd, rich && k === 0, Math.min(2.4, depth - 0.6), { kind, sign: kind === 5 ? SIGN.kopi : SIGN.more + (sd % SIGN.moreN) });
            if (sd % 3 === 0) awning(g, c, 0, Math.min(3.3, gf - 1.3), bw - 1.2, 0.8, [0x7a2e2a, 0x2e4a3e, 0x34445e][n % 3]);
            if (rich && sd % 2) blade(g, c, bw / 2 - 0.2, gf + 0.6, sd, 0.25);
          }
          else {
            g.m(0x7a746a, P.stone).box(c, 0, -0.4, 0.05, bw, 1.0, 0.1, 0.7, 1);
            if (bw > 2.5) {
              g.m(0x3a2a20, P.wood).box(c, 0, 1.1, 0.05, 1.5, 2.0, 0.1); g.m(0xffc890, P.window, R() < 0.6 ? 1.2 : 0.05).panel(c, 0, 1.2, 0.11, 1.3, 1.8);
              g.m(0x3a2a20, P.wood);
              for (const x of [-0.22, 0.22]) g.box(c, x, 1.2, 0.13, 0.05, 1.8, 0.04, 1, 0);
              g.box(c, 0, 2.45, 0.13, 1.3, 0.05, 0.04, 1, 0);
              g.m(trim, P.plaster).box(c, 0, 0.98, 0.12, 1.8, 0.12, 0.24); g.box(c, 0, 3.1, 0.1, 1.8, 0.16, 0.2);
              g.m(shut, P.shutters); for (const e of [-1, 1]) g.box(c, e * 1.02, 1.15, 0.05, 0.5, 1.9, 0.06, 1, 0);
            }
          }
          g.m(trim, P.plaster).box(c, 0, gf - 0.25, 0.15, bw, 0.25, 0.3);
          for (let l = 0; l < nf; l++) storey(g, child(c, 0, gf + l * fh, 0, 0), bw, fh, windows(bw, R, Math.max(1, Math.round(bw / 1.8))), wall, trim, shut, rich && k === 0, 0.75, Math.min(2.3, fh - 1.4));
        }
        if (k % 2 && rh > 1.6 && sw > 3) {
          // Vent in the gable.
          g.m(trim, P.plaster).box(s, 0, H + rh * 0.12, 0.05, 0.9, 0.7, 0.1);
          g.m(shut, P.shutters).panel(s, 0, H + rh * 0.12 + 0.12, 0.11, 0.66, 0.46);
        }
      });
      g.fill = 0.15; g.cover = 0;
      const Q = (x: number, y: number, z: number): V => at(f, x, y, z);
      if (rh > 0.5) {
        const e = 0.4, r0 = Q(-w / 2, H + rh, -len / 2), r1 = Q(w / 2, H + rh, -len / 2);
        g.m(roof, P.roof).quad(Q(-w / 2, H - 0.1, e), Q(w / 2, H - 0.1, e), r1, r0, C);
        g.quad(Q(w / 2, H - 0.1, -len - e), Q(-w / 2, H - 0.1, -len - e), r0, r1, C);
        g.m(wall, P.plaster).tri(Q(-w / 2, H, 0), Q(-w / 2, H, -len), r0, C); g.tri(Q(w / 2, H, 0), Q(w / 2, H, -len), r1, C);
        g.m(0x6a5a50, P.stone).beam(up(r0, 0.05), up(r1, 0.05), 0.3, 0.25);
      } else {
        g.m(roof, P.stone).quad(Q(-w / 2, H, 0), Q(w / 2, H, 0), Q(w / 2, H, -len), Q(-w / 2, H, -len), C);
        g.m(trim, P.plaster); for (const [s, sw] of sides) g.box(s, 0, H, 0, sw + 0.4, 0.7, 0.4, 1, 1);
      }
    });
  });
  for (const d of dress) d();

  // Cap any party wall of a surviving neighbour that no infill covers.
  const done = new Set<string>();
  for (const id of ids) {
    const b = index.resolved(id);
    if (!b) continue;
    const c = b.parts[0].obb.c;
    if (site.skip) { const s = track.locateOn(0, c[0], 5, c[1]).s; if (s > site.skip[0] && s < site.skip[1]) continue; }
    for (const nb of index.buildingsNear(c[0], c[1], 30)) {
      if (done.has(nb.id) || ids.includes(nb.id)) continue;
      done.add(nb.id);
      const r = index.resolved(nb.id);
      for (const part of r?.parts ?? []) for (const e of part.edges) {
        if (!e.ctx?.abut) continue;
        // Exposed runs of this party wall.
        const open: boolean[] = [], N = Math.ceil(e.len), st = e.len / N;
        for (let i = 0; i < N; i++) {
          const u = (i + 0.5) * st, x = e.a[0] + e.t[0] * u + e.n[0] * 0.8, z = e.a[1] + e.t[1] * u + e.n[1] * 0.8, hit = index.buildingAt(x, z);
          open.push(!!hit && ids.includes(hit.id) && !inside(x, z));
        }
        const pp = part.p as unknown as Record<string, unknown>, wall = hex(pp.wall, 0xa8a090), trim = hex(pp.trim, 0xb8b0a0), shut = hex(pp.frame, 0x4a3a2a);
        const rh = Number(pp.roofH) || 0, top = part.y1 - r!.groundY - rh, y0 = r!.groundY;
        const A = (u: number, y: number): V => [e.a[0] + e.t[0] * u + e.n[0] * 0.05, y, e.a[1] + e.t[1] * u + e.n[1] * 0.05];
        const mid: XZ = [e.a[0] + e.t[0] * e.len / 2, e.a[1] + e.t[1] * e.len / 2], back: V = [mid[0] - e.n[0] * 3, y0 + 2, mid[1] - e.n[1] * 3];
        g.fill = 0.35; g.cover = 0.1;
        if (rh > 0.5 && open.some(Boolean)) g.m(wall, P.plaster).tri(A(0, y0 + top), A(e.len, y0 + top), A(e.len / 2, part.y1), back);
        for (let i = 0; i < N; i++) {
          if (!open[i]) continue;
          let j = i; while (j < N && open[j]) j++;
          const u0 = i * st, u1 = j * st, L = u1 - u0; i = j;
          const m = A((u0 + u1) / 2, y0);
          g.m(wall, P.plaster).quad(A(u0, y0 - 0.5), A(u1, y0 - 0.5), A(u1, y0 + top), A(u0, y0 + top), back, 0.65, 0.95);
          const cf = frame(m, Math.atan2(e.n[0], e.n[1]));
          const room = Math.min(clear(m[0], m[2]), ...[u0, u1].map((u) => { const q = A(u, 0); return clear(q[0], q[2]); }));
          if (L >= 3.6 && room > 2.6 && top > 7.4 && pp.kit === 'shophouse') {
            // A shallow shopfront bay built against the exposed wall.
            const nbay = Math.max(1, Math.round(L / 5)), bw = L / nbay, gf = 4.3, D = 1.3;
            for (let k = 0; k < nbay; k++) {
              const x = -L / 2 + bw * (k + 0.5), sd = Math.round(Math.abs(m[0])) + k;
              shopfront(g, child(cf, x, 0, D + 0.35, 0), bw, gf, wall, shut, sd, false, D, { kind: sd % 5, sign: SIGN.more + (sd % SIGN.moreN) });
              storey(g, child(cf, x, gf, 0.06, 0), bw, Math.min(3.6, top - gf), windows(bw, rng(sd), 2), wall, trim, shut, false, 0.8, 2.0);
            }
            g.m(wall, P.plaster).box(cf, 0, gf - 0.1, (D + 0.35) / 2, L, 0.3, D + 0.4);
            for (const s of [-1, 1]) g.box(cf, s * (L / 2 - 0.1), -0.4, (D + 0.35) / 2, 0.2, gf + 0.4, D + 0.35, 0.7, 0);
            built.push({ f: child(cf, 0, 0, D + 0.35, 0), w: L, d: D + 0.35 });
          } else {
            g.m(0x7a746a, P.stone).box(cf, 0, -0.3, 0.08, L, 1.1, 0.1, 0.7, 1);
            g.m(trim, P.plaster).box(cf, 0, 4.2, 0.1, L, 0.2, 0.14);
            if (L > 5 && top > 6) condenser(g, cf, 0, 3.2);
            for (let x = -L / 2 + 2; x < L / 2 - 1; x += 4) for (let y = 5.2; y + 2.6 < top; y += 3.4) {
              g.m(trim, P.plaster).box(cf, x, y - 0.12, 0.1, 1.4, 0.12, 0.2);
              g.m(shut, P.shutters).box(cf, x, y, 0.08, 1.1, 1.9, 0.1);
            }
          }
          g.m(trim, P.plaster).box(cf, 0, top - 0.35, 0.12, L, 0.35, 0.2, 0.8, 1);
        }
      }
    }
  }

  // A few pieces of street furniture on what is left of each lot.
  g.fill = 0.5; g.cover = 0;
  const used: V[] = [];
  for (const { f, w, d, seed } of lots) {
    const R = rng(seed);
    for (let z = -1.5; z > -d; z -= 3.5) for (let x = -w / 2 + 1.5; x < w / 2; x += 3.5) {
      const p = at(f, x, 0, z), c = clear(p[0], p[2]);
      if (c < 2.4 || site.tree?.(p[0], p[2]) || inside(p[0], p[2], 1.8) || used.some((u) => Math.hypot(u[0] - p[0], u[2] - p[2]) < 5)) continue;
      used.push(p);
      p[1] = site.ground(p[0], p[2], p[1]);
      const l = track.locate(p[0], p[1], p[2]), q = track.pointAt(l.path, l.s), fr = frame(p, Math.atan2(q.x - p[0], q.z - p[2])), k = Math.floor(R() * 4), sd = seed + used.length;
      if (k === 0 && c > 3.2 && !inside(p[0], p[2], 2.4)) stall(g, fr, sd, rich);
      else if (k === 1) table(g, fr, sd, rich);
      else if (k === 2) { bench(g, fr); bin(g, at(fr, 1.4, 0, 0)); }
      else if (c > 3 && !inside(p[0], p[2], 2.2)) bed(g, fr, 3.2, 1.4, sd, rich);
      else pot(g, p, 1.5, sd, rich);
    }
  }
  g.fill = 0; g.cover = 0;
  return (x, z) => inside(x, z);
}
