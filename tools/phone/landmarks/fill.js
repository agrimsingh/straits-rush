// Image helpers for baked charts.

/** Push-pull fill of texels with alpha below `cut` inside one rect of an RGBA image. Returns the mean or null. */
export function fillRect(img, W, x0, y0, w, h, cut = 96) {
  let cnt = 0, sr = 0, sg = 0, sb = 0;
  const L0 = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y0 + y) * W + x0 + x) * 4, o = (y * w + x) * 4;
    if (img[i + 3] >= cut) { L0[o] = img[i]; L0[o + 1] = img[i + 1]; L0[o + 2] = img[i + 2]; L0[o + 3] = 1; cnt++; sr += img[i]; sg += img[i + 1]; sb += img[i + 2]; }
  }
  if (!cnt) return null;
  if (cnt < w * h) {
    const lv = [{ d: L0, w, h }];
    while (lv[lv.length - 1].w > 1 || lv[lv.length - 1].h > 1) {
      const a = lv[lv.length - 1], nw = Math.ceil(a.w / 2), nh = Math.ceil(a.h / 2), d = new Float32Array(nw * nh * 4);
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4, k = a.d[i + 3]; if (!k) continue;
        const o = ((y >> 1) * nw + (x >> 1)) * 4;
        d[o] += a.d[i] * k; d[o + 1] += a.d[i + 1] * k; d[o + 2] += a.d[i + 2] * k; d[o + 3] += k;
      }
      for (let o = 0; o < d.length; o += 4) if (d[o + 3]) { d[o] /= d[o + 3]; d[o + 1] /= d[o + 3]; d[o + 2] /= d[o + 3]; d[o + 3] = Math.min(1, d[o + 3] / 2); }
      lv.push({ d, w: nw, h: nh });
    }
    for (let l = lv.length - 2; l >= 0; l--) {
      const a = lv[l], b = lv[l + 1];
      for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const i = (y * a.w + x) * 4, k = a.d[i + 3]; if (k >= 1) continue;
        const o = ((y >> 1) * b.w + (x >> 1)) * 4;
        for (let c = 0; c < 3; c++) a.d[i + c] = a.d[i + c] * k + b.d[o + c] * (1 - k);
        a.d[i + 3] = 1;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * W + x0 + x) * 4, o = (y * w + x) * 4;
      if (img[i + 3] < cut) { img[i] = L0[o]; img[i + 1] = L0[o + 1]; img[i + 2] = L0[o + 2]; }
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img[((y0 + y) * W + x0 + x) * 4 + 3] = 255;
  return [sr / cnt, sg / cnt, sb / cnt, cnt / (w * h)];
}

export function paintRect(img, W, x0, y0, w, h, c) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * W + x0 + x) * 4; img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = 255; }
}
