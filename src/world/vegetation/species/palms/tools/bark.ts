import { Rng, clamp01, mix, type V3 } from '../../../core/build';
import { BARK_PX, BARK_STRIPS, STRIP_PAD, type Strip } from '../cells';
import { fbm, makeImg, type Img } from './raster';

const sm = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** scars: count per tile, jitter, thickness (m), contrast, scar colour. */
interface BarkStyle { col: V3; alt: V3; scar: V3; rings: number; jit: number; thick: number; k: number; streak: number; mottle: number; lichen: number; rough: number; bump: number; fibre?: boolean; blotch?: number; lean?: number; calm?: number }
const S: Record<string, BarkStyle> = {
  royal: { col: [0.4, 0.39, 0.36], alt: [0.35, 0.34, 0.315], scar: [0.29, 0.28, 0.26], rings: 26, jit: 0.25, thick: 0.008, k: 0.45, streak: 0.12, mottle: 0.7, lichen: 0, rough: 0.78, bump: 0.5, blotch: 0.3, calm: 0.35 },
  ringed: { col: [0.2, 0.195, 0.175], alt: [0.12, 0.125, 0.1], scar: [0.29, 0.28, 0.25], rings: 22, jit: 0.15, thick: 0.009, k: 0.9, streak: 0.3, mottle: 0.8, lichen: 0.35, rough: 0.75, bump: 1.6 },
  coco: { col: [0.17, 0.145, 0.12], alt: [0.1, 0.09, 0.075], scar: [0.085, 0.075, 0.065], rings: 34, jit: 0.35, thick: 0.01, k: 0.55, streak: 0.8, mottle: 1, lichen: 0.4, rough: 0.9, bump: 2.4, lean: 1 },
  culm: { col: [0.1, 0.125, 0.06], alt: [0.15, 0.125, 0.085], scar: [0.38, 0.36, 0.28], rings: 11, jit: 0.15, thick: 0.012, k: 1.2, streak: 0.4, mottle: 0.9, lichen: 0.2, rough: 0.6, bump: 1.2 },
  grey: { col: [0.16, 0.145, 0.125], alt: [0.1, 0.095, 0.085], scar: [0.1, 0.09, 0.08], rings: 0, jit: 0, thick: 0, k: 0, streak: 0.9, mottle: 0.8, lichen: 0.4, rough: 0.88, bump: 1.5, blotch: 0.6 },
  fibre: { col: [0.15, 0.11, 0.075], alt: [0.07, 0.055, 0.04], scar: [0.05, 0.04, 0.03], rings: 8, jit: 0.4, thick: 0.01, k: 0.5, streak: 1.5, mottle: 0.8, lichen: 0, rough: 0.95, bump: 2.5, fibre: true },
  sheath: { col: [0.085, 0.16, 0.035], alt: [0.11, 0.17, 0.04], scar: [0.1, 0.1, 0.05], rings: 0, jit: 0, thick: 0, k: 0, streak: 0.5, mottle: 0.5, lichen: 0, rough: 0.36, bump: 0.5 },
  red: { col: [0.24, 0.022, 0.02], alt: [0.3, 0.04, 0.025], scar: [0.3, 0.05, 0.02], rings: 0, jit: 0, thick: 0, k: 0, streak: 0.4, mottle: 0.7, lichen: 0, rough: 0.42, bump: 0.5 },
  skin: { col: [0.4, 0.4, 0.38], alt: [0.36, 0.36, 0.34], scar: [0, 0, 0], rings: 0, jit: 0, thick: 0, k: 0, streak: 0.5, mottle: 0.4, lichen: 0, rough: 0.5, bump: 0.4 },
};

export function bakeBark(): Img {
  const N = BARK_PX, im = makeImg(N, N);
  BARK_STRIPS.forEach((st: Strip, si) => {
    const s = S[st.name], r = new Rng(st.name), w = st.w, [mw, mh] = st.sizeM;
    const sph = r.range(0, 6.28); const rings = Array.from({ length: s.rings }, (_, i) => ({ y: (i + 0.5 + r.range(-1, 1) * s.jit) / s.rings, ph: sph + r.range(-0.6, 0.6), amp: r.range(0.0008, 0.003) * (s.lean ? 1.8 : 1) * (3 / mh), k: r.range(0.4, 1.15), th: s.thick / mh * r.range(0.7, 1.3) }));
    const marks = st.name === 'grey' ? Array.from({ length: 70 }, () => [r.next(), r.next(), r.range(0.03, 0.08), r.range(0.004, 0.01)]) : [];
    const H = new Float32Array(w * N), C = new Float32Array(w * N * 3), Rr = new Float32Array(w * N), O = new Float32Array(w * N);
    const fx = Math.max(2, Math.round(mw * 4)), fy = Math.max(2, Math.round(mh * 4));
    const o = si * 13.7;
    for (let y = 0; y < N; y++) for (let x = 0; x < w; x++) {
      const u = x / w, v = y / N, i = y * w + x;
      const nb = (a: number, b: number, oc = 3, sh = 0) => fbm(u * a + sh, v * b + Math.floor(o) * 0 + sh * 3, a, b, oc);
      const big = nb(fx, fy, 4, si + 1), fine = nb(fx * 8, fy * 10, 2, si + 3);
      const sx = Math.max(8, Math.round(w / 3)), sy = Math.max(4, Math.round(mh * 6));
      const streak = nb(sx, sy, 2, si + 5);
      const crack = 1 - Math.abs(2 * nb(Math.max(6, sx >> 1), sy * 2, 2, si + 7) - 1);
      let m = sm(0.38, 0.64, big) * s.mottle;
      let c = mix(s.col, s.alt, m);
      let k = 1 + (fine - 0.5) * 0.28 * (s.calm ?? 1) + (streak - 0.5) * 0.5 * s.streak;
      let h = fine * 0.3 + streak * s.streak * 0.6 + big * 0.3;
      let ao = 1, rough = s.rough + (fine - 0.5) * 0.15;
      if (s.streak > 0.6) { const cr = sm(0.93, 0.99, crack) * (st.name === 'coco' ? sm(0.4, 0.6, fine + 0.05) : 0.8); k *= 1 - cr * 0.4; h -= cr * 0.8; ao -= cr * 0.3; }
      if (s.fibre) { const d = Math.sin((u * 24 + v * 48) * Math.PI) * Math.sin((u * 24 - v * 48) * Math.PI); h += d * 0.5; k *= 1 + d * 0.15; }
      if (s.blotch) { const run = nb(fx * 5, Math.max(2, fy >> 2), 3, 21); k *= 1 - sm(0.55, 0.75, run) * 0.3 * s.blotch; }
      for (let q = 0; q < rings.length; q++) {
        const g = rings[q];
        let d = v - g.y - g.amp * Math.sin(u * 6.283 + g.ph) - (fine - 0.5) * 0.001;
        if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
        const sp = 1 / s.rings;
        if (Math.abs(d) > sp) continue;
        if (d > 0 && d < sp) { const g2 = 1 - d / sp; k *= 1 + (g2 - 0.5) * 0.18 * s.k * (st.name === 'coco' ? 1.2 : 1); h += g2 * 0.5 * s.k; }
        const band = sm(g.th * 1.3, g.th * 0.5, Math.abs(d)) * g.k * s.k;
        if (band > 0) { c = mix(c, s.scar, Math.min(1, band * (0.3 + 1.1 * sm(0.3, 0.7, fbm(u * 6 + q, g.y * 50, 6, 0, 2))))); h -= band * 0.9; ao -= band * 0.3; rough += 0.1 * band; }
        const halo = sm(g.th * 5, 0, Math.abs(d + g.th * 2)) * s.k; k *= 1 - halo * 0.12;
      }
      for (const [mx, my, a, b] of marks) {
        let dx = Math.abs(u - mx), dy = Math.abs(v - my); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
        const e = (dx / a) ** 2 + (dy / b) ** 2; if (e < 1) { k *= 0.8 + 0.2 * e; h -= (1 - e) * 0.5; }
      }
      if (s.lichen) {
        const li = sm(0.63, 0.7, nb(fx * 5, fy * 5, 3, 31 + si)) * s.lichen;
        c = mix(c, [0.25, 0.255, 0.23], li * 0.5); rough += li * 0.1;
      }
      C[i * 3] = c[0] * k; C[i * 3 + 1] = c[1] * k; C[i * 3 + 2] = c[2] * k;
      H[i] = h; Rr[i] = clamp01(rough); O[i] = clamp01(ao - (0.5 - fine) * 0.2);
    }
    const at = (x: number, y: number) => H[((y + N) % N) * w + ((x + w) % w)];
    // metres per pixel
    const ax = mw / w, ay = mh / N, amp = 0.004 * s.bump;
    for (let y = 0; y < N; y++) for (let x = -STRIP_PAD; x < w + STRIP_PAD; x++) {
      const xx = (x + w) % w, i = y * w + xx, j = y * N + st.x + x;
      const dx = ((at(xx + 1, y) - at(xx - 1, y)) / (2 * ax)) * amp, dy = ((at(xx, y + 1) - at(xx, y - 1)) / (2 * ay)) * amp;
      const l = Math.hypot(dx, dy, 1);
      im.nrm[j * 2] = Math.max(-0.8, Math.min(0.8, -dx / l)); im.nrm[j * 2 + 1] = Math.max(-0.8, Math.min(0.8, -dy / l));
      for (let q = 0; q < 3; q++) im.col[j * 3 + q] = C[i * 3 + q];
      im.ao[j] = O[i]; im.tr[j] = Rr[i]; im.a[j] = 1;
    }
  });
  return im;
}
