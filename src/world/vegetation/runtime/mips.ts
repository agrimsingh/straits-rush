/** CPU texture preparation. Pure, so it also runs in the worker. */

export interface Img { w: number; h: number; data: Uint8Array }

/** Resample RGBA to dw×dh with box filtering (or bilinear-ish nearest when enlarging). */
export function resample(src: Img, dw: number, dh: number): Uint8Array {
  const { w, h, data } = src;
  if (w === dw && h === dh) return data;
  const out = new Uint8Array(dw * dh * 4);
  const sx = w / dw, sy = h / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.min(h - 1, Math.floor(y * sy)), y1 = Math.min(h, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.min(w - 1, Math.floor(x * sx)), x1 = Math.min(w, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
      let r = 0, g = 0, b = 0, a = 0, ws = 0, n = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const o = (j * w + i) * 4, al = data[o + 3], k = al + 4;
        r += data[o] * k; g += data[o + 1] * k; b += data[o + 2] * k; a += al; ws += k; n++;
      }
      const o = (y * dw + x) * 4;
      out[o] = r / ws; out[o + 1] = g / ws; out[o + 2] = b / ws; out[o + 3] = a / n;
    }
  }
  return out;
}

function half(w: number, h: number, s: Uint8Array, weightByAlpha: boolean, opaque: boolean): Uint8Array {
  const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), d = new Uint8Array(nw * nh * 4);
  const dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0, o = 0; y < nh; y++) for (let x = 0; x < nw; x++, o += 4) {
    const a = (y * 2 * w + x * 2) * 4, b = a + dx, c = a + dy, e = c + dx;
    const A = s[a + 3], B = s[b + 3], C = s[c + 3], D = s[e + 3];
    if (weightByAlpha) {
      const ka = A + 4, kb = B + 4, kc = C + 4, kd = D + 4, inv = 1 / (ka + kb + kc + kd);
      for (let k = 0; k < 3; k++) d[o + k] = (s[a + k] * ka + s[b + k] * kb + s[c + k] * kc + s[e + k] * kd) * inv + 0.5;
    } else for (let k = 0; k < 3; k++) d[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[e + k] + 2) >> 2;
    d[o + 3] = opaque ? 255 : (A + B + C + D + 2) >> 2;
  }
  return d;
}

export type MipKind = 'coverage' | 'opaque' | 'plain';

/** Full mip chain down to 1×1. 'coverage' rescales alpha per tile so alpha-tested area holds at distance. */
export function buildMips(img: Img, kind: MipKind, tile = 0, max = Infinity): Img[] {
  const { w, h } = img;
  const out: Img[] = [img];
  if (kind === 'opaque') for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  const T = tile || Math.max(w, h);
  const tilesFor = (ww: number, hh: number, t: number) => [Math.ceil(ww / t), Math.ceil(hh / t)];
  let targets: Float32Array | null = null;
  const hist = new Uint32Array(256);
  const count = (d: Uint8Array, ww: number, hh: number, t: number, tx: number, ty: number) => {
    hist.fill(0);
    let n = 0;
    for (let y = ty * t; y < Math.min(hh, (ty + 1) * t); y++) for (let x = tx * t; x < Math.min(ww, (tx + 1) * t); x++) { hist[d[(y * ww + x) * 4 + 3]]++; n++; }
    return n;
  };
  if (kind === 'coverage') {
    const [nx, ny] = tilesFor(w, h, T);
    targets = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = count(img.data, w, h, T, i, j);
      let c = 0; for (let k = 128; k < 256; k++) c += hist[k];
      targets[j * nx + i] = c / n;
    }
  }
  const [TNX] = tilesFor(w, h, T);
  let raw = img, t = T;
  while ((raw.w > 1 || raw.h > 1) && out.length < max) {
    raw = { w: Math.max(1, raw.w >> 1), h: Math.max(1, raw.h >> 1), data: half(raw.w, raw.h, raw.data, kind === 'coverage', kind === 'opaque') };
    if (!targets || t < 4) { out.push(raw); if (t < 4) targets = null; continue; }
    t >>= 1;
    const d = raw.data.slice();
    const [nx, ny] = tilesFor(raw.w, raw.h, t);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = count(d, raw.w, raw.h, t, i, j), want = targets[j * TNX + i] * n;
      let acc = 0, th = 255;
      for (; th > 0; th--) { acc += hist[th]; if (acc >= want) break; }
      // Many texels can share one value; keep or drop that bin, whichever lands closer.
      if (th < 255 && acc > want && acc - want > want - (acc - hist[th])) th++;
      // Scale alpha so `th` lands on the cutoff; never much thinner than the source.
      const sc = want <= 0 ? 1 : Math.max(0.7, Math.min(3.5, 128.5 / (th + 0.25)));
      for (let y = j * t; y < Math.min(raw.h, (j + 1) * t); y++) for (let x = i * t; x < Math.min(raw.w, (i + 1) * t); x++) {
        const o = (y * raw.w + x) * 4 + 3;
        d[o] = Math.min(255, d[o] * sc);
      }
    }
    out.push({ w: raw.w, h: raw.h, data: d });
  }
  return out;
}

/**
 * Turn a resolved impostor bake into coverage-preserving mips.
 * A: sRGB albedo + coverage at w×h. B: normal.xy + ao + translucency at half that resolution,
 * with coverage-weighted mips so background texels never wash it out.
 */
export function impostorMips(a: Uint8Array, b: Uint8Array, w: number, h: number, tile: number, levels: number): { a: Img[]; b: Img[] } {
  const N = w * h, bw = w >> 1, bh = h >> 1, wt = new Float32Array(bw * bh);
  let r = 0, g = 0, bl = 0, total = 0;
  let f = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = i * 4, c = a[o + 3];
    if (!c) continue;
    f[i] = 1; r += a[o] * c; g += a[o + 1] * c; bl += a[o + 2] * c; total += c;
    wt[(y >> 1) * bw + (x >> 1)] += c;
  }
  const fill = total ? [r / total, g / total, bl / total] : [0, 0, 0];
  for (let p = 0; p < 2; p++) {
    const nf = f.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (f[i]) continue;
      const j = f[i - 1] ? i - 1 : f[i + 1] ? i + 1 : f[i - w] ? i - w : f[i + w] ? i + w : -1;
      if (j < 0) continue;
      a[i * 4] = a[j * 4]; a[i * 4 + 1] = a[j * 4 + 1]; a[i * 4 + 2] = a[j * 4 + 2];
      nf[i] = 1;
    }
    f = nf;
  }
  for (let i = 0; i < N; i++) if (!f[i]) { a[i * 4] = fill[0]; a[i * 4 + 1] = fill[1]; a[i * 4 + 2] = fill[2]; }

  // Supersampled coverage: rescale level 0 so that half-coverage texels keep the true area.
  let area = 0; const hist = new Uint32Array(256);
  for (let i = 3; i < a.length; i += 4) { hist[a[i]]++; area += a[i] / 255; }
  let c = 0, th = 255;
  for (; th > 0 && c + hist[th] <= area; th--) c += hist[th];
  const share = th > 0 ? (area - c) / Math.max(1, hist[th]) : 0, up = Math.max(1, 136 / Math.max(th, 1));
  for (let i = 0; i < N; i++) {
    const v = a[i * 4 + 3];
    if (!v) continue;
    const keep = v > th || (v === th && ((i * 0.618034) % 1) < share);
    const o = th === 0 || v > th ? Math.max(136, v * Math.min(up, 2.2)) : keep ? 136 : Math.min(118, v * 1.5);
    a[i * 4 + 3] = Math.min(255, o);
  }

  // Build weighted mips, then push averages back down into empty texels.
  const chain: { m: Img; wt: Float32Array }[] = [{ m: { w: bw, h: bh, data: b }, wt }];
  while (chain.length < levels) {
    const p = chain[chain.length - 1], nw = Math.max(1, p.m.w >> 1), nh = Math.max(1, p.m.h >> 1), d = new Uint8Array(nw * nh * 4), nw8 = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0, k = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const q = Math.min(p.m.h - 1, y * 2 + j) * p.m.w + Math.min(p.m.w - 1, x * 2 + i), v = p.wt[q], o = q * 4;
        s0 += p.m.data[o] * v; s1 += p.m.data[o + 1] * v; s2 += p.m.data[o + 2] * v; s3 += p.m.data[o + 3] * v; k += v;
      }
      if (!k) continue;
      const o = (y * nw + x) * 4;
      d[o] = s0 / k + 0.5; d[o + 1] = s1 / k + 0.5; d[o + 2] = s2 / k + 0.5; d[o + 3] = s3 / k + 0.5; nw8[y * nw + x] = k;
    }
    chain.push({ m: { w: nw, h: nh, data: d }, wt: nw8 });
  }
  const last = chain[chain.length - 1];
  for (let i = 0; i < last.wt.length; i++) if (!last.wt[i]) last.m.data.set([128, 128, 150, 80], i * 4);
  for (let l = chain.length - 2; l >= 0; l--) {
    const { m, wt: q } = chain[l], up2 = chain[l + 1].m, D = new Uint32Array(m.data.buffer), U = new Uint32Array(up2.data.buffer);
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (!q[y * m.w + x]) D[y * m.w + x] = U[Math.min(up2.h - 1, y >> 1) * up2.w + Math.min(up2.w - 1, x >> 1)];
  }
  return { a: buildMips({ w, h, data: a }, 'coverage', tile, levels + 1), b: chain.map((x) => x.m) };
}
