// Minimal z-buffer rasterizer for overlays and depth bakes. Built on demand by kit.py.
#include <math.h>
#include <stdlib.h>
// tri: n*9 floats (x, y, z per vertex in pixels; smaller z is nearer). w: n*3 perspective weights.
void raster(int n, const float *tri, const float *w, int W, int H, float *zb, int *id, float *bc, int cull) {
  for (int t = 0; t < n; t++) {
    const float *p = tri + t * 9;
    float x0 = p[0], y0 = p[1], x1 = p[3], y1 = p[4], x2 = p[6], y2 = p[7];
    float area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (fabsf(area) < 1e-9f || (cull && area > 0)) continue;
    int ax = (int)floorf(fminf(x0, fminf(x1, x2))), bx = (int)ceilf(fmaxf(x0, fmaxf(x1, x2)));
    int ay = (int)floorf(fminf(y0, fminf(y1, y2))), by = (int)ceilf(fmaxf(y0, fmaxf(y1, y2)));
    if (ax < 0) ax = 0; if (ay < 0) ay = 0; if (bx > W - 1) bx = W - 1; if (by > H - 1) by = H - 1;
    float inv = 1.0f / area;
    for (int y = ay; y <= by; y++) for (int x = ax; x <= bx; x++) {
      float px = x + .5f, py = y + .5f;
      float b1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) * inv;
      float b2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) * inv;
      float b0 = 1 - b1 - b2;
      if (b0 < -1e-4f || b1 < -1e-4f || b2 < -1e-4f) continue;
      float z = b0 * p[2] + b1 * p[5] + b2 * p[8];
      int k = y * W + x;
      if (z >= zb[k]) continue;
      zb[k] = z; id[k] = t;
      float c0 = b0 * w[t * 3], c1 = b1 * w[t * 3 + 1], c2 = b2 * w[t * 3 + 2], s = 1 / (c0 + c1 + c2);
      bc[k * 2] = c1 * s; bc[k * 2 + 1] = c2 * s;
    }
  }
}
