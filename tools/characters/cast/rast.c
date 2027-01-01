// Small z-buffered triangle rasterizer: writes triangle id and barycentrics per pixel.
#include <math.h>
void rast(int W, int H, int nt, const float *P, const int *T, int *id, float *bc, float *zb, float eps) {
  for (int t = 0; t < nt; t++) {
    const float *a = P + 3 * T[3 * t], *b = P + 3 * T[3 * t + 1], *c = P + 3 * T[3 * t + 2];
    float den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (fabsf(den) < 1e-10f) continue;
    int x0 = (int)floorf(fminf(a[0], fminf(b[0], c[0]))), x1 = (int)ceilf(fmaxf(a[0], fmaxf(b[0], c[0])));
    int y0 = (int)floorf(fminf(a[1], fminf(b[1], c[1]))), y1 = (int)ceilf(fmaxf(a[1], fmaxf(b[1], c[1])));
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > W - 1) x1 = W - 1; if (y1 > H - 1) y1 = H - 1;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float px = x + 0.5f, py = y + 0.5f;
      float u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den;
      float v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den;
      float w = 1 - u - v;
      if (u < -eps || v < -eps || w < -eps) continue;
      float z = u * a[2] + v * b[2] + w * c[2];
      int i = y * W + x;
      if (z < zb[i]) { zb[i] = z; id[i] = t; bc[2 * i] = u; bc[2 * i + 1] = v; }
    }
  }
}
