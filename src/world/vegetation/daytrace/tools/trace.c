// Offline daylight path tracer for trees. Every tree of the stretch shares one BVH in world space,
// so crowns shade themselves and each other. Foliage is alpha tested against the atlas.
//
// Each probe measures the share of direct sun that reaches it, then follows paths over the whole
// sphere: sky light, and light bounced off leaves, bark, walls and the ground. Sun and sky are kept
// apart so the game can scale each with its own light.
//   sky:    mean incident radiance, scaled so that an open upward face receives 1.
//   bounce: mean incident radiance * pi that began as sunlight, for a sun of irradiance 1.
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { float x, y, z; } V;
static inline V v3(float x, float y, float z) { V r = {x, y, z}; return r; }
static inline V add(V a, V b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V sub(V a, V b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V mul(V a, float k) { return v3(a.x * k, a.y * k, a.z * k); }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V cross(V a, V b) { return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline V nrm(V a) { float l = sqrtf(dot(a, a)); return l > 1e-12f ? mul(a, 1 / l) : v3(0, 1, 0); }
static inline float ss(float a, float b, float x) { float t = fminf(1, fmaxf(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
static inline float ax(V a, int i) { return i == 0 ? a.x : i == 1 ? a.y : a.z; }

typedef struct { uint32_t s; } Rng;
static inline float rnd(Rng *r) { r->s ^= r->s << 13; r->s ^= r->s >> 17; r->s ^= r->s << 5; return (r->s >> 8) * (1.0f / 16777216.0f); }

// Triangle: 9 pos, 6 uv (coverage in uv[0] for occluders), kind (0 bark, 1 leaf, 2 occluder, 3 solid)
#define TS 16
typedef struct { V a, e1, e2; float uv[6]; int kind; } Tri;
typedef struct { V lo, hi; int l, r, first, n; } Node;
// Output per probe: sun, sky, sky dir xyz, bounce rgb, bounce dir xyz, share of bounce from the ground
#define OS 13
// Parameters
enum { P_SUNX, P_SUNY, P_SUNZ, P_CONE, P_LEAFT, P_DENS, P_SKIP, P_GLOW, P_R, P_G, P_B, P_BARK, P_WALL, P_SCAT, P_N };

typedef struct {
  Tri *t; int nt; int *idx; V *cen; Node *nodes; int nn;
  const unsigned char *alpha; int aw;
  const float *S; int ns; float *O;
  // ground map: height, albedo rgb, sun visibility, sky visibility
  float *G; int gw, gh; float gx, gz, gc;
  float P[P_N]; V sun; float jitter;
  int rays, shadow, depth;
} Ctx;

static Ctx C;

static void bounds(int f, int n, V *lo, V *hi) {
  *lo = v3(1e30f, 1e30f, 1e30f); *hi = v3(-1e30f, -1e30f, -1e30f);
  for (int i = f; i < f + n; i++) {
    Tri *t = &C.t[C.idx[i]];
    V p[3] = {t->a, add(t->a, t->e1), add(t->a, t->e2)};
    for (int k = 0; k < 3; k++) {
      lo->x = fminf(lo->x, p[k].x); lo->y = fminf(lo->y, p[k].y); lo->z = fminf(lo->z, p[k].z);
      hi->x = fmaxf(hi->x, p[k].x); hi->y = fmaxf(hi->y, p[k].y); hi->z = fmaxf(hi->z, p[k].z);
    }
  }
}

static int build(int f, int n) {
  int id = C.nn++;
  Node *nd = &C.nodes[id];
  bounds(f, n, &nd->lo, &nd->hi);
  nd->first = f; nd->n = n; nd->l = nd->r = -1;
  if (n <= 4) return id;
  V lo = v3(1e30f, 1e30f, 1e30f), hi = v3(-1e30f, -1e30f, -1e30f);
  for (int i = f; i < f + n; i++) {
    V c = C.cen[C.idx[i]];
    lo = v3(fminf(lo.x, c.x), fminf(lo.y, c.y), fminf(lo.z, c.z)); hi = v3(fmaxf(hi.x, c.x), fmaxf(hi.y, c.y), fmaxf(hi.z, c.z));
  }
  V e = sub(hi, lo);
  int a = e.x > e.y ? (e.x > e.z ? 0 : 2) : (e.y > e.z ? 1 : 2);
  float w = ax(e, a);
  if (w < 1e-5f) return id;
  // Binned SAH.
  enum { B = 12 };
  int cnt[B] = {0}; V bl[B], bh[B];
  for (int b = 0; b < B; b++) { bl[b] = v3(1e30f, 1e30f, 1e30f); bh[b] = v3(-1e30f, -1e30f, -1e30f); }
  float o = ax(lo, a), k = B / w * 0.99999f;
  for (int i = f; i < f + n; i++) {
    int ti = C.idx[i], b = (int)((ax(C.cen[ti], a) - o) * k);
    Tri *t = &C.t[ti]; cnt[b]++;
    V p[3] = {t->a, add(t->a, t->e1), add(t->a, t->e2)};
    for (int j = 0; j < 3; j++) {
      bl[b] = v3(fminf(bl[b].x, p[j].x), fminf(bl[b].y, p[j].y), fminf(bl[b].z, p[j].z));
      bh[b] = v3(fmaxf(bh[b].x, p[j].x), fmaxf(bh[b].y, p[j].y), fmaxf(bh[b].z, p[j].z));
    }
  }
#define AREA(l, h) ({ V d_ = sub(h, l); d_.x < 0 ? 0 : d_.x * d_.y + d_.y * d_.z + d_.z * d_.x; })
#define UNI(l, h, l2, h2) { l = v3(fminf(l.x, l2.x), fminf(l.y, l2.y), fminf(l.z, l2.z)); h = v3(fmaxf(h.x, h2.x), fmaxf(h.y, h2.y), fmaxf(h.z, h2.z)); }
  float ra[B]; int rc[B];
  V l = v3(1e30f, 1e30f, 1e30f), h = v3(-1e30f, -1e30f, -1e30f); int c = 0;
  for (int b = B - 1; b > 0; b--) { UNI(l, h, bl[b], bh[b]); c += cnt[b]; ra[b] = AREA(l, h); rc[b] = c; }
  l = v3(1e30f, 1e30f, 1e30f); h = v3(-1e30f, -1e30f, -1e30f); c = 0;
  float best = 1e30f; int sb = 1;
  for (int b = 0; b < B - 1; b++) {
    UNI(l, h, bl[b], bh[b]); c += cnt[b];
    float cost = AREA(l, h) * c + ra[b + 1] * rc[b + 1];
    if (cost < best) { best = cost; sb = b + 1; }
  }
  int i = f, j = f + n - 1;
  while (i <= j) {
    int b = (int)((ax(C.cen[C.idx[i]], a) - o) * k);
    if (b < sb) i++; else { int t = C.idx[i]; C.idx[i] = C.idx[j]; C.idx[j--] = t; }
  }
  if (i == f || i == f + n) i = f + n / 2;
  int L = build(f, i - f), R = build(i, f + n - i);
  C.nodes[id].l = L; C.nodes[id].r = R; C.nodes[id].n = 0;
  return id;
}

static inline int box(const Node *n, V o, V inv, float tm) {
  float t1 = (n->lo.x - o.x) * inv.x, t2 = (n->hi.x - o.x) * inv.x;
  float a = fminf(t1, t2), b = fmaxf(t1, t2);
  t1 = (n->lo.y - o.y) * inv.y; t2 = (n->hi.y - o.y) * inv.y; a = fmaxf(a, fminf(t1, t2)); b = fminf(b, fmaxf(t1, t2));
  t1 = (n->lo.z - o.z) * inv.z; t2 = (n->hi.z - o.z) * inv.z; a = fmaxf(a, fminf(t1, t2)); b = fminf(b, fmaxf(t1, t2));
  return b >= fmaxf(a, 0) && a < tm;
}
static inline int hit(const Tri *t, V o, V d, float tm, float *tt, float *uu, float *vv) {
  V p = cross(d, t->e2); float det = dot(t->e1, p);
  if (fabsf(det) < 1e-10f) return 0;
  float id = 1 / det; V s = sub(o, t->a);
  float u = dot(s, p) * id; if (u < 0 || u > 1) return 0;
  V q = cross(s, t->e1); float v = dot(d, q) * id; if (v < 0 || u + v > 1) return 0;
  float r = dot(t->e2, q) * id; if (r <= 1e-3f || r >= tm) return 0;
  *tt = r; *uu = u; *vv = v; return 1;
}
static inline float cover(const Tri *t, float u, float v) {
  if (t->kind == 2) return t->uv[0];
  float w = 1 - u - v;
  float s = t->uv[0] * w + t->uv[2] * u + t->uv[4] * v, r = t->uv[1] * w + t->uv[3] * u + t->uv[5] * v;
  int x = (int)(s * C.aw), y = (int)(r * C.aw);
  x = x < 0 ? 0 : x >= C.aw ? C.aw - 1 : x; y = y < 0 ? 0 : y >= C.aw ? C.aw - 1 : y;
  return C.alpha[y * C.aw + x] * (1 / 255.f);
}
static inline V invd(V d) { return v3(1 / (fabsf(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (fabsf(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (fabsf(d.z) < 1e-9f ? 1e-9f : d.z)); }

// Share of light that gets through along the ray.
static float transmit(V o, V d, float tm) {
  V inv = invd(d); int st[96], sp = 0; st[sp++] = 0; float T = 1;
  while (sp) {
    const Node *n = &C.nodes[st[--sp]];
    if (!box(n, o, inv, tm)) continue;
    if (n->n) {
      for (int i = n->first; i < n->first + n->n; i++) {
        const Tri *t = &C.t[i]; float r, u, v;
        if (!hit(t, o, d, tm, &r, &u, &v)) continue;
        if (t->kind == 0 || t->kind == 3) return 0;
        float c = cover(t, u, v);
        if (t->kind == 1) { c = fminf(1, c * C.P[P_DENS]); if (r < C.P[P_SKIP]) c *= r / C.P[P_SKIP]; }
        T *= 1 - c * (1 - C.P[P_LEAFT]);
        if (T < 0.01f) return 0;
      }
    } else if (sp < 94) { st[sp++] = n->l; st[sp++] = n->r; }
  }
  return T;
}

static int closest(V o, V d, float *tm, Rng *g, float skip) {
  V inv = invd(d); int st[96], sp = 0, best = -1; st[sp++] = 0;
  while (sp) {
    const Node *n = &C.nodes[st[--sp]];
    if (!box(n, o, inv, *tm)) continue;
    if (n->n) {
      for (int i = n->first; i < n->first + n->n; i++) {
        const Tri *t = &C.t[i]; float r, u, v;
        if (!hit(t, o, d, *tm, &r, &u, &v)) continue;
        if (t->kind == 1 || t->kind == 2) {
          float c = cover(t, u, v);
          if (t->kind == 1) { c *= C.P[P_DENS]; if (r < skip) c *= r / skip; }
          if (rnd(g) > c) continue;
        }
        *tm = r; best = i;
      }
    } else if (sp < 94) { st[sp++] = n->l; st[sp++] = n->r; }
  }
  return best;
}

static V sphere(Rng *g) {
  float z = rnd(g) * 2 - 1, a = rnd(g) * 6.2831853f, r = sqrtf(fmaxf(0, 1 - z * z));
  return v3(r * cosf(a), z, r * sinf(a));
}
static V hemi(V n, Rng *g) { return nrm(add(n, mul(sphere(g), 0.999f))); }
static inline V vmul(V a, V b) { return v3(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float lum(V a) { return 0.2126f * a.x + 0.7152f * a.y + 0.0722f * a.z; }

static float skyNorm = 1;
// Clear sky, brighter overhead and around the sun.
static float skyRaw(V d) {
  if (d.y <= 0) return 0;
  float c = fmaxf(0, dot(d, C.sun));
  return (0.55f + 0.45f * d.y) * (1 + C.P[P_GLOW] * c * c * c * c);
}

static float *ground(float x, float z) {
  int i = (int)floorf((x - C.gx) / C.gc), j = (int)floorf((z - C.gz) / C.gc);
  i = i < 0 ? 0 : i >= C.gw ? C.gw - 1 : i; j = j < 0 ? 0 : j >= C.gh ? C.gh - 1 : j;
  return C.G + (j * C.gw + i) * 6;
}

static float sunVis(V p, Rng *g) {
  V d = nrm(add(C.sun, mul(sphere(g), C.P[P_CONE])));
  return transmit(p, d, 400);
}

// Follows one path. Returns bounced sunlight (radiance * pi) and sky light.
static void path(V o, V d, Rng *g, V *sunOut, float *skyOut, float *fromGround) {
  V thr = v3(1, 1, 1), acc = v3(0, 0, 0); float sky = 0, fg = 0;
  V leaf = v3(C.P[P_R], C.P[P_G], C.P[P_B]);
  for (int b = 0; b <= C.depth; b++) {
    float gy = ground(o.x, o.z)[0], tm = 600; int onG = 0;
    if (d.y < -1e-4f) { float tg = (gy - o.y) / d.y; if (tg < 0) tg = 0.01f; if (tg < tm) { tm = tg; onG = 1; } }
    int h = closest(o, d, &tm, g, b == 0 ? C.P[P_SKIP] : 0.05f);
    if (h < 0 && !onG) {
      if (d.y > 0) { sky += lum(thr) * skyRaw(d) * skyNorm; break; }
      onG = 1; tm = 200;
    }
    V p = add(o, mul(d, tm));
    if (h < 0) {
      float *G = ground(p.x, p.z); V alb = v3(G[1], G[2], G[3]);
      thr = vmul(thr, alb);
      V e = mul(thr, G[4] * C.sun.y);
      acc = add(acc, e); fg += lum(e);
      sky += lum(thr) * G[5];
      break;
    }
    const Tri *t = &C.t[h];
    if (t->kind == 1 || t->kind == 2) {
      // A cluster of leaves at many angles: what it sends out in any direction is about a quarter of
      // the beam times its reflectance and transmittance together.
      thr = vmul(thr, leaf);
      if (b < C.depth) {
        float v = transmit(p, C.sun, 400);
        acc = add(acc, mul(thr, v * C.P[P_SCAT]));
      } else { sky += lum(thr) * 0.3f; break; }
      o = p; d = sphere(g);
    } else {
      V n = nrm(cross(t->e1, t->e2)); if (dot(n, d) > 0) n = mul(n, -1);
      float a = t->kind == 0 ? C.P[P_BARK] : C.P[P_WALL];
      thr = vmul(thr, t->kind == 0 ? v3(a * 1.1f, a, a * 0.85f) : v3(a, a, a));
      o = add(p, mul(n, 0.02f));
      float c = dot(n, C.sun);
      if (c > 0) acc = add(acc, mul(thr, c * transmit(o, C.sun, 400)));
      if (b == C.depth) { sky += lum(thr) * 0.4f; break; }
      d = hemi(n, g);
    }
  }
  *sunOut = acc; *skyOut = sky; *fromGround = fg;
}

static void probe(int i) {
  const float *s = C.S + i * 3; float *o = C.O + i * OS;
  V p = v3(s[0], s[1], s[2]);
  Rng g = {(uint32_t)(i * 2654435761u + 12345u) | 1}; rnd(&g); rnd(&g);
  float vis = 0;
  for (int j = 0; j < C.shadow; j++) vis += sunVis(add(p, mul(sphere(&g), C.jitter * sqrtf(rnd(&g)))), &g);
  o[0] = vis / C.shadow;
  float sky = 0, fg = 0; V sd = v3(0, 0, 0), B = v3(0, 0, 0), bd = v3(0, 0, 0);
  int N = C.rays; float rot = rnd(&g) * 6.2831853f;
  for (int j = 0; j < N; j++) {
    // Fibonacci sphere, turned per probe.
    float y = 1 - 2 * (j + rnd(&g)) / N, r = sqrtf(fmaxf(0, 1 - y * y)), a = j * 2.399963f + rot + rnd(&g) * 0.5f;
    V d = v3(r * cosf(a), y, r * sinf(a));
    V q = add(p, mul(sphere(&g), C.jitter * 0.7f * rnd(&g)));
    V e; float k, f;
    path(q, d, &g, &e, &k, &f);
    sky += k; sd = add(sd, mul(d, k)); B = add(B, e); bd = add(bd, mul(d, lum(e))); fg += f;
  }
  float bl = lum(B);
  o[1] = sky / N;
  sd = mul(sd, 1 / fmaxf(sky, 1e-6f)); o[2] = sd.x; o[3] = sd.y; o[4] = sd.z;
  B = mul(B, 1.0f / N); o[5] = B.x; o[6] = B.y; o[7] = B.z;
  bd = mul(bd, 1 / fmaxf(bl, 1e-9f)); o[8] = bd.x; o[9] = bd.y; o[10] = bd.z;
  o[11] = fg / fmaxf(bl, 1e-9f); o[12] = 0;
}

static void groundCell(int i) {
  float *G = C.G + i * 6; Rng g = {(uint32_t)(i * 2246822519u + 77u) | 1};
  float x = C.gx + (i % C.gw) * C.gc, z = C.gz + (i / C.gw) * C.gc, v = 0, k = 0, w = 0;
  for (int j = 0; j < 4; j++) v += sunVis(v3(x + rnd(&g) * C.gc, G[0] + 0.15f, z + rnd(&g) * C.gc), &g);
  V p = v3(x + C.gc / 2, G[0] + 0.3f, z + C.gc / 2);
  for (int j = 0; j < 12; j++) {
    float y = sqrtf((j + 0.5f) / 12), r = sqrtf(1 - y * y), a = j * 2.4f; V d = v3(r * cosf(a), y, r * sinf(a));
    float e = skyRaw(d) * skyNorm; k += e * transmit(p, d, 150); w += 1;
  }
  G[4] = v / 4; G[5] = k / w;
}

typedef struct { int a, b, mode, n; } Job;
static void *work(void *arg) {
  Job *j = arg;
  for (int i = j->a; i < j->n; i += j->b) { if (j->mode == 0) groundCell(i); else probe(i); }
  return 0;
}
static void run(int mode, int n, int th) {
  pthread_t t[32]; Job j[32];
  for (int i = 0; i < th; i++) { j[i] = (Job){i, th, mode, n}; pthread_create(&t[i], 0, work, &j[i]); }
  for (int i = 0; i < th; i++) pthread_join(t[i], 0);
}

void setup(const float *T, int nt, const unsigned char *alpha, int aw, const float *P) {
  memset(&C, 0, sizeof C);
  C.nt = nt; Tri *t = malloc(sizeof(Tri) * nt); C.t = t; C.idx = malloc(sizeof(int) * nt); C.cen = malloc(sizeof(V) * nt);
  C.nodes = malloc(sizeof(Node) * (nt * 2 + 1));
  for (int i = 0; i < nt; i++) {
    const float *r = T + i * TS;
    t[i].a = v3(r[0], r[1], r[2]); t[i].e1 = sub(v3(r[3], r[4], r[5]), t[i].a); t[i].e2 = sub(v3(r[6], r[7], r[8]), t[i].a);
    memcpy(t[i].uv, r + 9, 24); t[i].kind = (int)r[15];
    C.idx[i] = i; C.cen[i] = add(t[i].a, mul(add(t[i].e1, t[i].e2), 1 / 3.f));
  }
  build(0, nt);
  Tri *s = malloc(sizeof(Tri) * nt);
  for (int i = 0; i < nt; i++) s[i] = t[C.idx[i]];
  free(t); C.t = s;
  C.alpha = alpha; C.aw = aw; memcpy(C.P, P, sizeof C.P);
  C.sun = nrm(v3(P[P_SUNX], P[P_SUNY], P[P_SUNZ]));
  double sum = 0, w = 0;
  for (int j = 0; j < 4096; j++) {
    float y = (j + 0.5f) / 4096, r = sqrtf(1 - y * y), a = j * 2.399963f;
    sum += skyRaw(v3(r * cosf(a), y, r * sinf(a))) * y; w += y;
  }
  skyNorm = (float)(w / sum);
}

void trace(const float *S, int ns, float *O, float *G, int gw, int gh, float gx, float gz, float gc, float jitter, int rays, int shadow, int depth, int th) {
  C.S = S; C.ns = ns; C.O = O; C.G = G; C.gw = gw; C.gh = gh; C.gx = gx; C.gz = gz; C.gc = gc;
  C.jitter = jitter; C.rays = rays; C.shadow = shadow; C.depth = depth;
  run(0, gw * gh, th);
  run(1, ns, th);
}

// Sun visibility at points, for checks.
void visibility(const float *S, int ns, float *O) {
  for (int i = 0; i < ns; i++) O[i] = transmit(v3(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]), C.sun, 400);
}
