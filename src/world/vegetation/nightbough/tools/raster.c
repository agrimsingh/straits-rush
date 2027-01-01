// Small z-buffered triangle rasterizer for the offline bough bake and previews.
#include <math.h>
#include <stdlib.h>

// V: n*3 vertices of (x, y, z, a[na]). x, y in pixels; smaller z is nearer.
// tex: optional RGBA float texture (tw*th), sampled with the first two attributes; alpha < 0.5 is cut.
// out: w*h*(na + 4) floats when tex is given, else w*h*na.
void raster(int n, int na, const float *V, int w, int h, float *Z, float *out, const float *tex, int tw, int th) {
  int st = 3 + na, so = na + (tex ? 4 : 0);
  for (int t = 0; t < n; t++) {
    const float *a = V + (size_t)t * 3 * st, *b = a + st, *c = b + st;
    float area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (fabsf(area) < 1e-9f) continue;
    int x0 = (int)floorf(fminf(a[0], fminf(b[0], c[0]))), x1 = (int)ceilf(fmaxf(a[0], fmaxf(b[0], c[0])));
    int y0 = (int)floorf(fminf(a[1], fminf(b[1], c[1]))), y1 = (int)ceilf(fmaxf(a[1], fmaxf(b[1], c[1])));
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > w - 1) x1 = w - 1; if (y1 > h - 1) y1 = h - 1;
    float inv = 1.0f / area;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float px = x + 0.5f, py = y + 0.5f;
      float w1 = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) * inv;
      float w2 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) * inv;
      float w0 = 1 - w1 - w2;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      float z = w0 * a[2] + w1 * b[2] + w2 * c[2];
      int i = y * w + x;
      if (z >= Z[i]) continue;
      const float *s = 0;
      if (tex) {
        float u = w0 * a[3] + w1 * b[3] + w2 * c[3], v = w0 * a[4] + w1 * b[4] + w2 * c[4];
        u -= floorf(u); v -= floorf(v);
        int tx = (int)(u * tw), ty = (int)((1 - v) * th);
        if (tx >= tw) tx = tw - 1; if (ty >= th) ty = th - 1;
        s = tex + (ty * tw + tx) * 4;
        if (s[3] < 0.5f) continue;
      }
      Z[i] = z;
      float *o = out + (size_t)i * so;
      for (int k = 0; k < na; k++) o[k] = w0 * a[3 + k] + w1 * b[3 + k] + w2 * c[3 + k];
      if (s) for (int k = 0; k < 4; k++) o[na + k] = s[k];
    }
  }
}

// Sky visibility of points through a density grid. For each point and direction, march and sum extinction.
// vis[i] = weighted mean transmittance; bent[i*3] = transmittance-weighted direction.
void visibility(int n, const float *P, const float *G, int gx, int gy, int gz, float cell, const float *lo,
                int nd, const float *D, const float *W, int steps, float k, float *vis, float *bent) {
  for (int i = 0; i < n; i++) {
    float acc = 0, tot = 0, bx = 0, by = 0, bz = 0;
    for (int d = 0; d < nd; d++) {
      const float *q = D + d * 3;
      float o = 0;
      for (int s = 1; s <= steps; s++) {
        float f = (s + 0.5f) * cell;
        int x = (int)floorf((P[i * 3] + q[0] * f - lo[0]) / cell), y = (int)floorf((P[i * 3 + 1] + q[1] * f - lo[1]) / cell), z = (int)floorf((P[i * 3 + 2] + q[2] * f - lo[2]) / cell);
        if (x < 0 || y < 0 || z < 0 || x >= gx || y >= gy || z >= gz) break;
        o += G[((size_t)x * gy + y) * gz + z];
        if (o * k > 6) break;
      }
      float t = expf(-o * k) * W[d];
      acc += t; tot += W[d]; bx += q[0] * t; by += q[1] * t; bz += q[2] * t;
    }
    vis[i] = acc / tot; bent[i * 3] = bx / tot; bent[i * 3 + 1] = by / tot; bent[i * 3 + 2] = bz / tot;
  }
}
