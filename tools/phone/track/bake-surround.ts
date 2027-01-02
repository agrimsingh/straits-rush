// Fits each track to the baked phone city and landmarks around it.
// npm run headless -- tools/phone/track/bake-surround.ts [id] [--report]
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { FIT, Surround, surroundPath } from '../../../src/phone/track/surround';
import { tracks } from '../../../src/sim/registry';
import { trackOf } from '../../../src/sim/track/adapter';
import { loadWorld } from '../../../src/sim/world';
import { hasCity, readCity, readLandmarks, type Tri } from './surround-src';

const C = 2, REACH = 44;

export default async function (args: string[]) {
  await loadWorld();
  const only = args.find((a) => !a.startsWith('--'));
  for (const def of tracks.values()) {
    if ((only && def.id !== only) || !hasCity(def.id)) continue;
    const t = trackOf(def);
    if (!t) continue;
    const b = t.data.bounds, x0 = Math.floor((b.minX - REACH) / C) * C, z0 = Math.floor((b.minZ - REACH) / C) * C;
    const W = Math.ceil((b.maxX + REACH - x0) / C), H = Math.ceil((b.maxZ + REACH - z0) / C), N = W * H;
    const ref = new Float32Array(N).fill(NaN), dd = new Float32Array(N).fill(1e9);
    for (const st of t.strips) for (let i = 0; i < st.segs; i += 2) {
      if (!st.solid[i]) continue;
      const R = Math.ceil((REACH + st.hw[i]) / C), ci = Math.floor((st.x[i] - x0) / C), cj = Math.floor((st.z[i] - z0) / C);
      for (let a = -R; a <= R; a++) for (let e = -R; e <= R; e++) {
        const I = ci + a, J = cj + e; if (I < 0 || J < 0 || I >= W || J >= H) continue;
        const d = Math.hypot(a, e) * C - st.hw[i], k = J * W + I;
        // Lower roads win where routes cross.
        const score = d + (d > 12 ? st.y[i] * 0.2 : 0);
        if (d < REACH && score < dd[k]) { dd[k] = score; ref[k] = st.y[i]; }
      }
    }
    const gnd = new Float32Array(N).fill(NaN), fl = new Uint8Array(N);
    const cx = (i: number) => x0 + (i + 0.5) * C, cz = (j: number) => z0 + (j + 0.5) * C;
    const each = (ax: number, az: number, bx: number, bz: number, qx: number, qz: number, f: (k: number, u: number, v: number) => void) => {
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, qx) - x0) / C)), i1 = Math.min(W - 1, Math.floor((Math.max(ax, bx, qx) - x0) / C));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, qz) - z0) / C)), j1 = Math.min(H - 1, Math.floor((Math.max(az, bz, qz) - z0) / C));
      const den = (bz - qz) * (ax - qx) + (qx - bx) * (az - qz);
      if (Math.abs(den) < 1e-9) return;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = cx(i), z = cz(j), u = ((bz - qz) * (x - qx) + (qx - bx) * (z - qz)) / den, v = ((qz - az) * (x - qx) + (ax - qx) * (z - qz)) / den;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) f(j * W + i, u, v);
      }
    };
    const ground: Tri = (ax, ay, az, bx, by, bz, qx, qy, qz) => each(ax, az, bx, bz, qx, qz, (k, u, v) => { gnd[k] = ay * u + by * v + qy * (1 - u - v); });
    const hiG = new Float32Array(N).fill(-1e9);
    const solid = (mark: boolean): Tri => (ax, ay, az, bx, by, bz, qx, qy, qz) => {
      const L = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(qx - ax, qy - ay, qz - az), Math.hypot(qx - bx, qy - by, qz - bz));
      if (Math.max(ax, bx, qx) < x0 || Math.min(ax, bx, qx) > x0 + W * C || Math.max(az, bz, qz) < z0 || Math.min(az, bz, qz) > z0 + H * C) return;
      const n = Math.min(400, Math.max(1, Math.ceil(L / 1)));
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = qx - ax, vy = qy - ay, vz = qz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, flat = Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1) > 0.8;
      for (let p = 0; p <= n; p++) for (let q = 0; q <= n - p; q++) {
        const s = p / n, r = q / n, x = ax + ux * s + vx * r, y = ay + uy * s + vy * r, z = az + uz * s + vz * r;
        const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C);
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const k = j * W + i, R = ref[k];
        if (R !== R) continue;
        const base = gnd[k] === gnd[k] && R - gnd[k] < 4 ? Math.min(R, gnd[k]) : R;
        const dy = y - base;
        if (flat && Math.abs(y - R) < 1.5 && mark) fl[k] |= FIT.deck;
        if (Math.abs(y - R) < 0.6 && flat && y > hiG[k]) hiG[k] = y;
        if (dy > (mark ? 1.0 : 1.2) && dy < 7) fl[k] |= FIT.solid | (mark ? FIT.mark : 0);
        else if (dy >= 7 && dy < 16) fl[k] |= FIT.roof;
      }
    };
    const trees = readCity(def.id, ground, solid(false), [x0, z0, x0 + W * C, z0 + H * C]);
    await readLandmarks(def.id, solid(true));
    const stamp = (x: number, z: number, r: number, f: number) => {
      for (let i = Math.floor((x - r - x0) / C); i <= Math.floor((x + r - x0) / C); i++) for (let j = Math.floor((z - r - z0) / C); j <= Math.floor((z + r - z0) / C); j++)
        if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(cx(i) - x, cz(j) - z) <= r + 0.7) fl[j * W + i] |= f;
    };
    for (const tr of trees) {
      const i = Math.floor((tr.x - x0) / C), j = Math.floor((tr.z - z0) / C);
      if (i < 0 || j < 0 || i >= W || j >= H || Math.abs(ref[j * W + i] - tr.y) > 12) continue;
      if (tr.bush) stamp(tr.x, tr.z, 0.8, FIT.crown); else { stamp(tr.x, tr.z, 1.2, FIT.tree); stamp(tr.x, tr.z, Math.min(8, tr.w * 0.4), FIT.crown); }
    }
    const S = Surround.make(x0, z0, C, W, H);
    for (let k = 0; k < N; k++) if (ref[k] === ref[k]) S.set(k * 3, fl[k] | (gnd[k] === gnd[k] ? FIT.land : 0), Math.max(1, ref[k]), gnd[k] === gnd[k] ? gnd[k] : 0);
    const out = gzipSync(S.pack(), { level: 9 });
    writeFileSync(`public/__cursor/assets/${surroundPath(def.id)}`, out);
    console.log(def.id, `${W}x${H}`, `${(out.length / 1024).toFixed(0)} KB`);

    if (!args.includes('--report')) continue;
    for (const st of t.strips) {
      let line: string[] = [], prev = '';
      for (let i = 0; i < st.segs; i += 4) {
        if (!st.solid[i]) continue;
        const at = (d: number) => { const x = st.x[i] + st.fz[i] * d, z = st.z[i] - st.fx[i] * d; return Math.floor((z - z0) / C) * W + Math.floor((x - x0) / C); };
        let poke = -9, gap = 0, wet = 0, deck = 0, intr = 0;
        for (let d = -st.hw[i] + 1; d < st.hw[i]; d += 2) {
          const k = at(d), y = st.y[i] + st.g[i] * d;
          if (gnd[k] === gnd[k]) { poke = Math.max(poke, gnd[k] - y); gap = Math.max(gap, y - gnd[k]); } else wet++;
          if (hiG[k] > -1e9 && hiG[k] > y - 0.1) deck++;
          if (fl[k] & FIT.solid && Math.abs(d) < st.hw[i] - 2.5) intr++;
        }
        const side = (sg: number) => { const e = st.hw[i] + (sg > 0 ? st.shL[i] : st.shR[i]); let s = 30, tr = 30; for (let o = 30; o >= 1; o--) { const f = fl[at(sg * (e + o))]; if (f & FIT.solid) s = o; if (f & FIT.tree) tr = o; } const g = gnd[at(sg * (e + 2))]; return `${s}/${tr}/${g === g ? (st.y[i] - g).toFixed(1) : 'w'}`; };
        const msg = `${st.kind[i]} ${st.style[i]} poke=${poke > -9 ? poke.toFixed(2) : '-'} gap=${gap.toFixed(1)} wet=${wet} deck=${deck} intr=${intr} L=${side(1)} R=${side(-1)}`;
        if (i % 16 === 0 || (poke > -0.05 && st.kind[i] !== 'water') || intr || deck) if (msg !== prev) line.push(`  ${st.id}:${i * st.sp} ${msg}`);
        prev = msg;
      }
      console.log(line.join('\n'));
    }
  }
}
