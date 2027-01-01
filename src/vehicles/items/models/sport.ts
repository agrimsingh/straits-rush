import * as THREE from 'three';
import { Kit, PAT, RIG, mat, mix, mulc, v3, TAU, sstep, noise3, type Mat, type Surf } from '../kit';

/** Axes of the six hoops of a takraw ball: the fivefold axes of an icosahedron. */
const AXES: THREE.Vector3[] = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  return [v3(-1, t, 0), v3(1, t, 0), v3(0, -1, t), v3(0, 1, t), v3(t, 0, -1), v3(t, 0, 1)].map((v) => v.normalize());
})();
/** Half width of a hoop on the unit sphere. Must match the weave in material.ts. */
const HB = 0.3;
/** Hoops that carry one orange synthetic strip. */
const ORANGE = [0, 1, 2, 3, 4];

/** +1 where hoop i passes over hoop j at the crossing nearest p. One handedness weaves every crossing over-under. */
function over(i: number, j: number, p: THREE.Vector3) {
  const c = new THREE.Vector3().crossVectors(AXES[i], AXES[j]);
  return Math.sign(c.dot(p) * AXES[i].dot(AXES[j]));
}

/**
 * A woven takraw ball: six hoops of split rattan that pass over and under
 * one another, leaving the twelve pentagonal holes open. Far away and in groups it is a shaded shell.
 */
export function takraw(k: Kit): void {
  const R = 0.4;
  if (!k.hi || k.density < 1) {
    k.use(mat(0xc08c48, 0.5, 0, { p: PAT.weave, s: 0.1 }));
    k.sphere(R, k.q(28, 14), k.q(18, 10));
    return;
  }
  const rich = k.density > 1;
  const segs = rich ? 60 : 30, amp = 0.012, thick = 0.009;
  // Cross-section: [across -1..1, depth]. The skirts give each bundle its thickness.
  const sec: [number, number][] = rich ? [[-1, -1], [-0.93, 0], [0, 0.25], [0.93, 0], [1, -1]] : [[-1, -1], [-0.88, 0.1], [0.88, 0.1], [1, -1]];
  for (let i = 0; i < 6; i++) {
    const n = AXES[i], u = new THREE.Vector3().crossVectors(n, v3(0.3, 0.5, 0.8)).normalize(), w = new THREE.Vector3().crossVectors(n, u);
    // Ten crossings per turn, evenly spaced and alternating over and under.
    const j0 = (i + 1) % 6, c0 = new THREE.Vector3().crossVectors(n, AXES[j0]);
    const start = Math.atan2(c0.dot(w), c0.dot(u)), s0 = over(i, j0, c0);
    for (let b = 0; b < 2; b++) {
      const mid = (b ? 0.5 : -0.5) * HB, half = HB * 0.48;
      const orange = b === 0 && ORANGE.includes(i);
      const m: Mat = mat(mix(0xb8823e, 0xd09c52, k.rng.next()), 0.46, 0, { p: PAT.rattan, s: orange ? 1 : 0 });
      k.use(m);
      const dir = (a: number, lat: number) => {
        const r = Math.sqrt(1 - lat * lat);
        return n.clone().multiplyScalar(lat).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
      };
      const lift = (a: number) => { const c = s0 * Math.cos(5 * (a - start)); return Math.sign(c) * Math.pow(Math.abs(c), 0.7); };
      const rows = Array.from({ length: segs + 1 }, (_, s) => {
        const a = start + ((s % segs) / segs) * TAU, l = lift(a);
        return sec.map(([e, z]) => {
          const lat = mid + e * half, d = dir(a, lat);
          return { d, l, p: d.clone().multiplyScalar(R - 0.012 + l * amp + z * thick), e, z };
        });
      });
      const off = k.rng.range(0, 5);
      const base = k.solid.n;
      for (let s = 0; s <= segs; s++) {
        const prev = rows[(s + segs - 1) % segs], next = rows[(s + 1) % segs];
        rows[s].forEach((q, c) => {
          const along = next[c].p.clone().sub(prev[c].p);
          const L = rows[s][Math.max(0, c - 1)].p, Rr = rows[s][Math.min(sec.length - 1, c + 1)].p;
          const nn = Rr.clone().sub(L).cross(along).normalize();
          const out = q.d.clone().addScaledVector(n, q.e * 0.6);
          if (nn.dot(out) < 0) nn.negate();
          const surf: Surf = { m, ao: (0.72 + 0.28 * sstep(-1, 1, q.l)) * (q.z < 0 ? 0.6 : 1) };
          k.vert(q.p, nn, off + (s / segs) * TAU * R, (q.e + 1) / 2, surf);
        });
      }
      const N = sec.length, P = k.solid.pos;
      const at = (x: number) => v3(P[x * 3], P[x * 3 + 1], P[x * 3 + 2]);
      const a0 = base + 1, flip = at(a0 + 1).sub(at(a0)).cross(at(a0 + N).sub(at(a0))).dot(rows[0][1].d) < 0;
      for (let s = 0; s < segs; s++) for (let c = 0; c < N - 1; c++) {
        const a = base + s * N + c, d = a + N;
        if (flip) { k.tri(a, d, a + 1); k.tri(a + 1, d, d + 1); } else { k.tri(a, a + 1, d); k.tri(a + 1, d + 1, d); }
      }
    }
  }
}

/** A whole durian: five uneven lobes packed with broad pyramidal thorns, on a short woody stalk. */
export function durian(k: Kit, base = 0.4) {
  const H = 0.52, W = base * 1.04, rich = k.density > 1;
  const husk = mat(0x7c7a34, 0.7, 0, { p: PAT.husk });
  k.at([0, 0, 0], [0, 0, 0.24], 1, () => {
    const lobes = 5;
    // Egg-shaped, a little fuller below the middle.
    const prof = (t: number) => { const a = (t - 0.5) * Math.PI; return Math.pow(Math.max(0, Math.cos(a)), 0.8) * (1 - 0.07 * Math.sin(a * 2)); };
    const swell = [1.03, 0.97, 1.05, 0.98, 1.0];
    const at = (t: number, a: number, out: THREE.Vector3) => {
      const ph = (a / TAU) * lobes, lobe = Math.abs(Math.sin(ph * Math.PI));
      const sw = swell[Math.min(4, Math.floor(ph) % 5)];
      const r = W * prof(t) * (0.9 + 0.1 * Math.pow(lobe, 0.5)) * (1 + (sw - 1) * lobe) * (1 + (noise3(Math.cos(a) * 1.5, t * 2.5, Math.sin(a) * 1.5) - 0.5) * 0.1);
      return out.set(Math.cos(a) * r, (t - 0.5) * 2 * H * 0.95, Math.sin(a) * r);
    };
    const A = v3(0), B = v3(0), C = v3(0);
    const nrm = (t: number, a: number) => {
      at(t, a, A); at(Math.min(1, t + 0.01), a, B); at(t, a + 0.02, C);
      return B.sub(A).cross(C.sub(A)).normalize().clone();
    };
    const body: Mat = { ...husk, c: mulc(0x5e5a26, 1) };
    const rows = rich ? 16 : k.hi ? 14 : 8, per0 = rich ? 7.4 : k.hi ? 6.6 : 4.6;
    for (let sg = 0; sg < lobes; sg++) {
      const a0 = (sg / lobes) * TAU, a1 = a0 + TAU / lobes, am = (a0 + a1) / 2;
      const piv = v3(Math.cos(am) * 0.1, -H * 0.85, Math.sin(am) * 0.1).applyMatrix4(k.xf);
      const dir = v3(Math.cos(am), 0, Math.sin(am)).transformDirection(k.xf);
      k.rig(RIG.crack, Math.atan2(dir.z, dir.x) - Math.PI / 2, 0, 1.1, [piv.x, piv.y, piv.z]);
      k.use(body);
      k.grid(4, k.q(7, 5), (s, t) => ({ p: at(0.01 + t * 0.98, a0 + (a1 - a0) * s, v3(0)), u: s, v: t, surf: { m: body, ao: 0.6 } }), { flip: true });
      if (k.hi) {
        // Pith lining, seen when the husk opens.
        k.use(mat(0xd6cba6, 0.65, 0, { s: 0.3 }));
        k.grid(2, 5, (s, t) => ({ p: at(0.02 + t * 0.96, a0 + (a1 - a0) * s, v3(0)).multiplyScalar(0.97), u: s, v: t }));
      }
      for (let j = 0; j < rows; j++) {
        const t = 0.07 + (j / (rows - 1)) * 0.84, pr = prof(t);
        const per = Math.max(1, Math.round(pr * per0 + ((j + sg) % 2) * 0.3));
        for (let i = 0; i < per; i++) {
          const s = (i + 0.5 + (per > 1 ? ((j % 2 ? 0.2 : -0.2) + k.rng.range(-0.15, 0.15)) : 0)) / per;
          const a = a0 + (a1 - a0) * (0.04 + 0.92 * s), tt = t + k.rng.range(-0.3, 0.3) / rows;
          const p = at(tt, a, v3(0)), n = nrm(tt, a);
          // Thorns tile the husk edge to edge.
          const cell = Math.max(((a1 - a0) * W * pr) / per, (Math.PI * H * 0.88) / rows);
          const sz = cell * 0.56 * k.rng.range(0.88, 1.12);
          const len = sz * k.rng.range(1.5, 1.85) * (0.7 + 0.3 * pr);
          const e1 = new THREE.Vector3().crossVectors(n, v3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(e1, n);
          const lean = n.clone().addScaledVector(v3(0, 1, 0), 0.15).addScaledVector(e1, k.rng.range(-0.15, 0.15)).normalize();
          const tip = p.clone().addScaledVector(lean, len);
          const sides = k.hi ? 4 : 3, rot = k.rng.range(0, TAU);
          const ring = Array.from({ length: sides }, (_, q) => {
            const an = (q / sides) * TAU + rot, rr = sz * (sides === 3 ? 1.35 : 1.15);
            return p.clone().addScaledVector(e1, Math.cos(an) * rr).addScaledVector(e2, Math.sin(an) * rr).addScaledVector(n, -sz * 0.25);
          });
          const ripen = sstep(0.35, 0.7, noise3(p.x * 2.2 + 5, p.y * 2.2, p.z * 2.2));
          const cm: Mat = { ...husk, p: PAT.thorn, c: mix(0x70802c, 0xb08c34, Math.min(1, ripen * 0.85 + k.rng.next() * 0.15)) };
          const low: Surf = { m: cm, ao: 0.45, col: mulc(cm.c, 0.68) }, hi: Surf = { m: cm, col: mix(cm.c, 0xc09c48, k.rng.range(0.4, 0.7)), ao: 1, r: 0.6 };
          const mid: Surf = { m: cm, ao: 0.85, col: mix(cm.c, hi.col!, 0.5) };
          const knee = (x: THREE.Vector3) => p.clone().lerp(tip, 0.4).addScaledVector(x.clone().sub(p).addScaledVector(n, sz * 0.25), 0.42);
          const uo = Math.floor(rot * 5) * 5;
          for (let q = 0; q < sides; q++) {
            const P0 = ring[q], P1 = ring[(q + 1) % sides];
            const fn = P1.clone().sub(P0).cross(tip.clone().sub(P0)).normalize();
            const flip = fn.dot(P0.clone().add(P1).multiplyScalar(0.5).sub(p)) < 0;
            if (flip) fn.negate();
            const soft = (x: THREE.Vector3) => fn.clone().addScaledVector(x.clone().sub(p).normalize(), 0.15);
            const tri = (a: number, b: number, c: number) => (flip ? k.tri(a, c, b) : k.tri(a, b, c));
            const i0 = k.vert(P0, soft(P0), uo + q, 0, low), i1 = k.vert(P1, soft(P1), uo + q + 1, 0, low), i2 = k.vert(tip, fn.clone().add(lean), uo + q + 0.5, 1, hi);
            if (rich) {
              // Concave flanks: a broad foot narrowing quickly into the point.
              const m0 = k.vert(knee(P0), fn, uo + q + 0.25, 0.45, mid), m1 = k.vert(knee(P1), fn, uo + q + 0.75, 0.45, mid);
              tri(i0, i1, m1); tri(i0, m1, m0); tri(m0, m1, i2);
            } else tri(i0, i1, i2);
          }
        }
      }
    }
    k.unrig();
    if (k.hi) {
      k.use(mat(0xe2b03c, 0.42, 0, { p: PAT.flesh, s: 0.5 }));
      for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4; k.at([Math.cos(a) * 0.12, -0.26, Math.sin(a) * 0.12], [0, -a, -0.5], 1, () => k.sphere(0.12, 8, 6, [1, 1.4, 0.95])); }
    }
    // Stalk with a swollen joint and a cut end.
    k.use(mat(0x6a5236, 0.85, 0, { p: PAT.wood }));
    const sp = v3(0.1, -H * 0.85, 0).applyMatrix4(k.xf), sd = v3(1, 0, 0).transformDirection(k.xf);
    k.rig(RIG.crack, Math.atan2(sd.z, sd.x) - Math.PI / 2, 0, 1.1, [sp.x, sp.y, sp.z]);
    k.path([[0, H * 0.84, 0], [0.004, H + 0.04, 0], [-0.012, H + 0.13, 0.008]], (t) => 0.062 - 0.022 * t + 0.012 * Math.exp(-(((t - 0.62) / 0.1) ** 2)), k.q(8, 2), k.q(8, 5), { caps: true });
    k.unrig();
  });
}
