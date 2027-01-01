// Curtain wall, lobby, louvre, lit-cladding and paving shading for One Raffles Quay, all in one draw call.
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BAY_LIT, BAY_PARS, BAY_UNIFORMS } from '../the-sail/baynight';
import { orqMat } from './orq-mat';

const PARS = BAY_PARS + /* glsl */`
// Gain on the reflected environment, handed from the surface code to the lit pass.
vec3 qSpec = vec3(1.0);
float qNeutral = 0.0;
// Box-filtered coverage of the periodic interval [lo, hi) (in periods).
float qCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float qIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// Distance to the exit of an axis-aligned box from a point inside it.
vec3 qExit(vec3 o, vec3 d, vec3 lo, vec3 hi) {
  vec3 s = vec3(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0);
  vec3 inv = s / max(abs(d), vec3(1e-4));
  vec3 t = mix((lo - o), (hi - o), step(0.0, d)) * inv;
  return max(t, vec3(0.0));
}
// Share of offices lit: fewer show while the sky is still bright.
float qDusk() { return mix(0.55, 1.0, smoothstep(0.7, 0.97, uLmNight)); }
float qSq(float x) { x = max(x, 0.0); return x * x; }

// Office light of one room. x: 0..1 on, y: level, z: warmth 0 (warm) .. 1 (cool).
// rid: room, zid: lighting zone, fl: floor, p: occupancy.
vec3 qOffice(vec2 rid, vec2 zid, float fl, float seed, float p) {
  float floorK = lmH(vec2(fl * 1.37, seed + 0.5));
  float blockK = lmH(vec2(floor(fl / 4.0 + seed), seed + 8.0));
  float r2 = lmH(rid + 5.3), r3 = lmH(zid + 1.9);
  // Whole floors tend to switch together; zones and single rooms break the runs.
  float prob = p * (0.2 + 1.7 * floorK) * (0.7 + 0.6 * blockK);
  float on = step(mix(r3, r2, 0.3), prob) * step(0.12, lmH(rid + 41.0));
  on = max(on, step(0.965, r2) * step(0.05, p));
  float dim = lmH(rid + 23.0);
  float lvl = (0.15 + 0.7 * dim * dim + 0.8 * lmH(zid + 29.0)) * (0.7 + 0.7 * lmH(vec2(fl, seed + 3.3)));
  float warm = clamp(0.55 * lmH(vec2(fl, seed + 17.0)) + 0.45 * lmH(zid + 17.0) + (r2 - 0.5) * 0.25, 0.0, 1.0);
  return vec3(on, lvl, warm);
}

// Hall wall: three cove-lit tiers over a bright ground storey.
float qWash(vec2 p, float w) {
  float y = p.y;
  if (y < 6.0) {
    float shop = floor(p.x / 9.0 + 3.0);
    float k = 0.6 + 0.6 * lmH(vec2(shop, 4.0));
    float head = 0.4 + 0.9 * smoothstep(0.5, 5.2, y);
    float sx = fract(p.x / 9.0 + 3.0);
    float desk = qIn(sx, 0.2, 0.62, w / 9.0) * qIn(y, -1.0, 1.15, w);
    float post = max(qIn(sx, -0.1, 0.1, w / 9.0), qIn(y, 5.3, 7.0, w));
    float lift = qIn(sx, 0.7, 0.9, w / 9.0) * qIn(y, -1.0, 3.0, w) * step(0.4, lmH(vec2(shop, 9.0)));
    float scal = 0.75 + 0.5 * qSq(0.5 + 0.5 * cos(p.x * 2.8)) * smoothstep(1.0, 5.0, y);
    return 1.25 * k * head * scal * (1.0 - 0.65 * desk) * (1.0 - 0.8 * post) * (1.0 - 0.55 * lift);
  }
  float tier = (y - 6.0) / 9.333;
  float f = fract(tier);
  float below = (0.9 - f) * 9.333; // metres under the cove
  float bay = p.x / 4.5;
  float pool = 0.7 + 0.45 * qSq(0.5 + 0.5 * cos(bay * 6.2832));
  float vary = 0.75 + 0.5 * lmH(vec2(floor(bay + 0.5), floor(tier) + 3.0));
  float joint = qCov(p.x / 2.25, -0.008, 0.008, w / 2.25);
  float b = max(below, 0.0);
  float wash = (0.05 + 0.7 * exp(-b / 1.6) * pool + 0.2 * exp(-b / 4.5) * pool) * vary;
  wash += 0.06 * exp(-f * 9.333 / 1.2);
  float cove = qIn(f, 0.865, 0.9, w / 9.3);
  return wash * (1.0 - 0.35 * joint) + cove * 2.2 * vary;
}
// Raking column inside the hall on the plane z = cz.
float qRake(vec3 o, vec3 d, float cz, float x0, float x1, float r, float w, out float t) {
  t = (cz - o.z) / d.z;
  if (t <= 0.0) return 0.0;
  vec3 h = o + d * t;
  if (h.y < 0.0 || h.y > 40.0) return 0.0;
  float cx = mix(x0, x1, min(h.y, 34.0) / 34.0);
  return qIn(h.x, cx - r, cx + r, w);
}
// Stand-in neighbours and cloud mirrored in the glass, fixed in the world. Returns a gain on the reflection.
float qMirror(vec3 P, vec3 R, float px) {
  vec2 o = P.xz - vec2(-120.0, 185.0);
  float hl = max(length(R.xz), 0.05);
  vec2 dh = R.xz / hl;
  float g = 1.0, cover = 0.0;
  for (int i = 0; i < 3; i++) {
    float rad = i == 0 ? 170.0 : i == 1 ? 300.0 : 560.0;
    float bq = dot(o, dh), tq = -bq + sqrt(max(bq * bq - dot(o, o) + rad * rad, 0.0));
    vec2 hp = o + dh * tq;
    float hy = P.y + R.y / hl * tq;
    float n = i == 0 ? 18.0 : i == 1 ? 28.0 : 44.0;
    float az = (atan(hp.y, hp.x) / 6.2832 + 0.5) * n + 2.0;
    float blk = floor(az) + float(i) * 50.0, fb = fract(az);
    float h1 = lmH(vec2(blk, 31.0)), h2 = lmH(vec2(blk, 7.0)), h3 = lmH(vec2(blk, 13.0));
    // Fewer and lower towers toward the bay in the north-east.
    float open_ = smoothstep(0.75, 1.0, dot(normalize(hp), vec2(0.6, -0.8)));
    float top = (i == 0 ? 120.0 + 150.0 * h1 : i == 1 ? 200.0 + 170.0 * h1 : 280.0 + 200.0 * h1) * (1.0 - 0.45 * open_);
    float bw = 6.2832 * rad / n;
    float e = (px * (1.0 + tq / 300.0) + 0.6);
    float hit = qIn(fb, 0.08, 0.62 + 0.33 * h2, e / bw) * qIn(hy, -50.0, top, e) * step(0.3 + 0.3 * open_, h3);
    float sideK = mix(0.7, 1.0, smoothstep(0.3, 0.34, fb - 0.2 * h3));
    float rows = 0.92 + 0.16 * qCov(hy / 12.0, 0.3, 1.0, e / 12.0);
    float tone = (0.38 + 0.32 * h2) * sideK * rows * (0.85 + 0.3 * clamp(hy / top, 0.0, 1.0));
    g = mix(g, tone, hit * (1.0 - cover));
    cover = max(cover, hit);
  }
  vec2 cp = (P.xz + R.xz * (1100.0 - P.y) / max(R.y, 0.15)) / 380.0;
  float cl = smoothstep(0.35, 0.75, lmN(cp) * 0.65 + lmN(cp * 2.3 + 5.0) * 0.35);
  float sky = smoothstep(-0.06, 0.03, R.y) * (1.0 - cover);
  // The sky brightens up the shaft.
  float lift = mix(1.05, 1.5, smoothstep(20.0, 240.0, P.y));
  return mix(mix(0.6, g, cover), (1.0 + 0.45 * cl) * lift, sky);
}
`;

const CODE = /* glsl */`
// lmU1.x marks One Raffles Quay's own surfaces; other towers share this program.
if (lmU1.x > 0.0) {
  bayK = bayOn();
  if (lmU1.y > 0.0) { bayK *= smoothstep(25.0, 45.0, vLmWorld.y - 4.0); bayBody = uBayB.z; bayKeep = 1.0; }
}
if (t7.x < 0.0) {
  int kind = int(-t7.x + 0.5);
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  float seed = t4.y + vLmInfo.z;
  vec3 V = normalize(vViewPosition);
  float ndv = clamp(dot(V, lmN0), 0.0, 1.0);
  vec3 Tg = lmTg / max(length(lmTg), 1e-6), Bt = lmBt / max(length(lmBt), 1e-6);
  if (abs(lmWorldN.y) < 0.3) {
    // Stable wall frame; derivatives only choose the handedness.
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 side = normalize(cross(up, lmN0));
    Tg = dot(side, Tg) < 0.0 ? -side : side;
    Bt = up;
  }
  vec3 rd = vec3(dot(-V, Tg), dot(-V, Bt), max(dot(V, lmN0), 0.12));
  vec3 col = vLmColor.rgb, em = vec3(0.0);
  float rough = t0.x, metal = t0.y, occ = 1.0, glassK = 0.0;
  vec2 bump = vec2(0.0);
  float glow = vLmInfo.y;
  float fres = pow(1.0 - ndv, 4.0);

  if (kind == 1) {
    // ---- curtain wall. t1: cell, mullion half width (m), spandrel share. t5.x: slab shading; t5.y: major fin every N panes.
    // t8.x = 1: ground-floor glazing, lit in every bay. lmU0.x: transom spacing (m).
    vec2 cell = t1.xy;
    vec2 g = uv / cell, w = fw / cell;
    vec2 id = floor(g), f = fract(g);
    float aa = 1.0 - smoothstep(0.2, 0.65, w.x);
    float aaY = 1.0 - smoothstep(0.3, 0.9, w.y);
    float mh = t1.z / cell.x, sp = t1.w;
    float always = t8.x;
    float mull = qCov(g.x, -mh, mh, w.x);
    if (t5.y > 0.5) mull = max(mull, qCov(g.x / t5.y, -mh * 1.9 / t5.y, mh * 1.9 / t5.y, w.x / t5.y));
    float spand = qCov(g.y, -sp * 0.5, sp * 0.5, w.y);
    float transom = qCov(g.y, sp * 0.5 - 0.005, sp * 0.5 + 0.005, w.y) + qCov(g.y, -sp * 0.5 - 0.005, -sp * 0.5 + 0.005, w.y);
    if (lmU0.x > 0.0) transom += qCov(uv.y / lmU0.x, -0.05 / lmU0.x, 0.05 / lmU0.x, fw.y / lmU0.x);
    transom = min(transom, 1.0);
    float slab = t5.x * qCov(g.y, -0.022, 0.022, w.y);
    glassK = (1.0 - spand) * (1.0 - mull);

    // rooms and floors
    float rp = t7.w, rw = rp * cell.x;
    float off = floor(lmH(vec2(id.y, seed)) * rp) * cell.x;
    float rx = (uv.x + off) / rw;
    vec2 rid = vec2(floor(rx), id.y) + seed;
    float zoneW = max(t7.z, 2.0) * cell.x;
    float zx = (uv.x + lmH(vec2(id.y, seed + 2.0)) * zoneW) / zoneW;
    vec2 zid = vec2(floor(zx), id.y) + seed * 1.7;
    float r1 = lmH(id + seed * 3.1), r2 = lmH(rid + 5.3), r3 = lmH(zid + 1.9);
    float ch = cell.y * (1.0 - sp);
    float dep = t5.z;
    float pf = (f.y - sp * 0.5) / (1.0 - sp);
    float iw = max(fw.x, fw.y) * 1.2 + 0.02;
    float detail = 1.0 - smoothstep(0.07, 0.14, max(w.y, w.x * 0.3));
    float shape, blind = 0.0;
    vec3 E = vec3(0.0);

    if (always > 0.5) {
      // Ground-floor bays: each bay has its own fit-out and level.
      vec3 o = vec3(fract(rx) * rw, clamp((f.y - sp * 0.5) * cell.y, 0.0, ch), 0.0);
      vec3 rr = vec3(rd.x * 0.7, rd.y, rd.z);
      vec3 tt = qExit(o, rr, vec3(0.0), vec3(rw, ch, dep));
      float tm = min(tt.x, min(tt.y, tt.z));
      vec3 h = o + rr * tm;
      float fit = lmH(rid + 61.0);
      float L;
      if (tm == tt.y && rd.y > 0.0) {
        float graze = iw / max(abs(rd.y), 0.1);
        float dl = qCov(h.x / 1.8, 0.4, 0.6, iw / 1.8) * qCov(h.z / 2.0, 0.4, 0.6, graze / 2.0);
        float slot = qCov(h.z / 3.0, 0.45, 0.55, graze / 3.0) * qIn(h.x, 0.8, rw - 0.8, iw);
        L = 0.1 + 0.12 * smoothstep(dep - 3.0, dep, h.z) + (fit < 0.5 ? dl * 5.0 : slot * 2.5);
      } else if (tm == tt.y) {
        L = 0.12 + 0.3 * h.z / dep;
      } else if (tm == tt.x) {
        L = (0.08 + 0.3 * qSq(h.y / ch)) * (1.0 - 0.4 * h.z / dep);
        L *= 1.0 - 0.5 * qCov(h.z / 3.0, 0.0, 0.08, iw / 3.0);
      } else {
        float top = ch - h.y;
        float sc = 0.5 + 0.8 * qSq(0.5 + 0.5 * cos(h.x / 2.4 * 6.2832));
        L = 0.07 + 0.9 * exp(-top / (0.25 * ch + 0.3)) * sc + 0.25 * exp(-top / (0.6 * ch));
        float door = qIn(h.x, rw * (0.15 + 0.4 * fit), rw * (0.35 + 0.4 * fit), iw) * qIn(h.y, -1.0, min(2.8, ch * 0.7), iw);
        L *= 1.0 - 0.7 * door;
        L *= 1.0 - 0.3 * qCov(h.x / 1.2, -0.01, 0.01, iw / 1.2);
        if (fit > 0.6) L *= 1.0 - 0.45 * qCov(h.y / 0.6, 0.0, 0.3, iw / 0.6) * qIn(h.y, 0.3, 2.4, iw) * qIn(h.x, 0.5, rw * 0.5, iw);
      }
      // Mezzanine edge in tall bays, counters and columns inside.
      float tz = 4.5 / rd.z;
      vec3 m = o + rr * tz;
      if (ch > 6.0 && tz < tm) {
        float edge = qIn(m.y, 3.7, 4.25, iw) * step(0.3, fit);
        float rail = qIn(m.y, 4.25, 5.3, iw) * step(0.3, fit);
        L = mix(L, 0.05 + 0.5 * qIn(m.y, 4.15, 4.25, iw), edge) * (1.0 - 0.25 * rail);
      }
      float tc = 2.5 / rd.z;
      vec3 c = o + rr * tc;
      if (tc < tm) {
        L *= 1.0 - 0.7 * qIn(c.y, -1.0, 1.05, iw) * qIn(c.x, rw * 0.2, rw * (0.5 + 0.3 * r2), iw) * step(0.25, r3 + fit * 0.5);
        L *= 1.0 - 0.75 * qIn(c.x, rw - 1.6, rw - 0.9, iw) * step(0.4, r2);
      }
      float lvl = 0.15 + 1.0 * qSq(lmH(rid + 23.0));
      lvl *= step(0.1, r3 * 0.7 + 0.3 * r2 + 0.02) * 0.85 + 0.15;
      if (ch < 3.5) { lvl = 0.55 + 0.3 * lvl; L = 0.3 + 0.7 * L; } // low ribbon glazing stays evenly lit
      vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.3, 0.9, lmH(rid + 17.0)));
      shape = mix(0.3, L, 1.0 - smoothstep(0.1, 0.3, max(w.y, w.x * 0.5)));
      E = lc * shape * lvl * 0.9;
    } else {
      float litP = clamp(t4.x * uLmOccupancy, 0.0, 1.0) * qDusk();
      vec3 of = qOffice(rid, zid, id.y, seed, litP);
      // Mostly neutral white; a minority of floors stay warm.
      vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.12, 0.62, of.z));
      lc = mix(lc, lc * vec3(0.94, 1.03, 0.95), lmH(vec2(id.y, seed + 71.0)));
      float pane = 0.7 + 0.6 * r1;
      float near_ = 0.0;
      if (detail > 0.0 && (of.x > 0.0 || uLmNight < 0.99)) {
        // Open-plan ceiling shared along the floor; some rooms are enclosed.
        float closed = step(0.6, lmH(rid + 77.0));
        vec3 o = vec3(fract(rx) * rw, clamp((f.y - sp * 0.5) * cell.y, 0.0, ch), 0.0);
        vec3 rr = vec3(rd.x * 0.8, rd.y, rd.z);
        float dd = dep * (0.6 + 0.7 * r3);
        vec3 tt = qExit(o, rr, vec3(0.0), vec3(rw, ch, dd));
        if (closed < 0.5) tt.x = 1e4;
        float tm = min(tt.x, min(tt.y, tt.z));
        vec3 h = o + rr * tm;
        float ax = uv.x + rr.x * tm;
        float inter, lamp = 0.0;
        float style = lmH(vec2(id.y, seed + 91.0));
        if (tm == tt.y && rd.y > 0.0) {
          float gz = max(fw.y, 0.01) / max(abs(rd.y), 0.06);
          float gx = max(fw.x, 0.01);
          vec2 pitch = style < 0.55 ? vec2(1.5, 1.8) : vec2(1.8, 1.5);
          vec2 q = vec2(ax, h.z + 0.3) / pitch;
          vec2 hs = style < 0.55 ? vec2(0.2, 0.09) : vec2(0.11, 0.11);
          float lx = qCov(q.x, 0.5 - hs.x, 0.5 + hs.x, gx / pitch.x), lz = qCov(q.y, 0.5 - hs.y, 0.5 + hs.y, gz / pitch.y);
          float fade = 1.0 - 0.55 * h.z / dd;
          float each = mix(0.55 + 0.9 * lmH(floor(q) + id.y * 7.0), 1.0, smoothstep(0.2, 0.6, gz / pitch.y));
          lamp = lx * lz * fade * each * (0.09 / (4.0 * hs.x * hs.y));
          vec2 cq = (fract(q) - 0.5) * pitch;
          float halo = mix(exp(-dot(cq, cq) * 3.0), 0.35, smoothstep(0.2, 0.8, gz / pitch.y));
          inter = (0.07 + 0.16 * halo) * (1.0 - 0.5 * h.z / dd);
        } else if (tm == tt.y) {
          inter = 0.08 + 0.06 * lmN(vec2(ax, h.z));
        } else if (tm == tt.x) {
          inter = (0.08 + 0.22 * qSq(h.y / ch)) * (1.0 - 0.5 * h.z / dd);
        } else {
          float sc = 0.6 + 0.6 * (0.5 + 0.5 * cos(ax / 3.0 * 6.2832));
          inter = 0.06 + 0.3 * qSq(h.y / ch) * sc + 0.1 * lmN(vec2(ax * 0.5, id.y * 3.0));
          inter *= 1.0 - 0.6 * qIn(h.y, -1.0, 1.0 + 0.8 * lmH(vec2(floor(ax / 2.0), id.y)), iw);
          lamp = qIn(h.y, ch - 0.25, ch - 0.1, iw) * qCov(ax / 1.5, 0.3, 0.7, iw / 1.5) * 0.4;
        }
        // Desks, columns and partitions just inside.
        float t2_ = 1.6 / rd.z;
        vec3 m = o + rr * t2_;
        float mx = uv.x + rr.x * t2_;
        float row = lmH(vec2(floor(mx / 1.8), id.y));
        float block_ = qIn(m.y, -1.0, 0.65 + 0.7 * row, iw) * step(t2_, tm) * step(0.25, row) * 0.7;
        float t4_ = 4.0 / rd.z;
        block_ = max(block_, qCov((uv.x + rr.x * t4_) / 9.0, 0.0, 0.09, iw / 9.0) * step(t4_, tm) * 0.8);
#if LM_TIER >= 2
        // Second row of desks and cabinets, and a few small screens.
        float t6_ = 6.0 / rd.z;
        if (t6_ < tm) {
          vec3 m2 = o + rr * t6_;
          float x2 = uv.x + rr.x * t6_;
          float r6 = lmH(vec2(floor(x2 / 2.4), id.y + 3.0));
          block_ = max(block_, qIn(m2.y, -1.0, 0.8 + 1.0 * r6, iw) * step(0.4, r6) * 0.6);
          lamp += qIn(m2.y, 0.85, 1.2, iw) * qCov(x2 / 2.4, 0.4, 0.65, iw / 2.4) * step(r6, 0.2) * 0.15;
        }
#endif
        near_ = (inter * 0.7 + lamp * 2.2) * (1.0 - block_);
      }
      // Mid distance: a thin bright strip under the ceiling over a dimmer room, broken pane by pane.
      float strip = qCov(g.y, 1.0 - sp * 0.5 - 0.32 * (1.0 - sp), 1.0 - sp * 0.5 - 0.04, w.y) / max(1.0 - spand, 0.3);
      float clump = lmH(vec2(floor(g.x * 0.5 + 0.3 * id.y), id.y) + 13.0);
      float dots = qCov(g.x + 0.37 * id.y, 0.15, 0.75, w.x);
      float mid = (0.06 + clamp(strip, 0.0, 1.0) * (0.4 + 1.15 * dots)) * (0.45 + 1.1 * mix(0.5, clump * clump * 1.5, 1.0 - smoothstep(0.6, 1.8, w.x)));
      shape = mix(0.5, mix(mid, near_, detail), aaY);
      float blindH = smoothstep(0.75, 1.0, lmH(rid + 11.0)) * 0.6;
      blind = qCov(g.y, 1.0 - sp * 0.5 - blindH * (1.0 - sp), 1.0 - sp * 0.5, w.y) * step(0.02, blindH);
      blind = mix(0.03, blind, aaY);
      // Far rooms carry more light per lit area, so the strips stay crisp.
      float gain = mix(1.5, 0.75, detail);
      vec3 nearE = lc * of.x * of.y * mix(1.0, pane, aa) * mix(shape * gain, 0.12, blind);
      vec3 mean = mix(t3.rgb, t6.rgb, 0.75);
      float keep = 1.0 - smoothstep(0.35, 1.0, max(w.y, w.x * cell.x / rw));
      vec3 farE = vec3(0.0);
      if (keep < 1.0) {
        float fzw = zoneW * exp2(max(ceil(log2(max(fw.x * 2.5 / zoneW, 1e-3))), 0.0));
        float fz = (uv.x + lmH(vec2(id.y, seed + 2.0)) * fzw) / fzw;
        vec3 fo = qOffice(vec2(floor(fz), id.y) + seed, vec2(floor(fz), id.y) + seed * 1.7, id.y, seed, litP);
        vec3 fc = mix(t3.rgb, t6.rgb, smoothstep(0.12, 0.62, fo.z));
        farE = mix(mean * litP * 0.3, fc * fo.x * (0.2 + fo.y) * 0.75, 1.0 - smoothstep(0.6, 1.6, w.y));
      }
      E = mix(farE, nearE, keep);
      // Daylight sees only a soft gradient inside each room.
      shape = mix(0.5, mix(0.35 + 0.3 * clamp(pf, 0.0, 1.0), clamp(near_ * 1.5, 0.0, 1.0), detail), aaY);
    }

    // daylight response
    float tone = 1.0 + (r1 - 0.5) * 0.05 * aa + (lmH(zid + 3.0) - 0.5) * 0.05;
    vec3 glass = vLmColor.rgb * tone * mix(1.0, 0.9 + 0.2 * clamp(shape, 0.0, 1.0), aaY);
    glass = mix(glass, vLmColor.rgb * 1.15 + vec3(0.03), blind * 0.3);
    vec3 spC = vLmColor.rgb * 0.72;
    vec3 frC = t2.rgb;
    vec3 outer = mix(spC, glass, 1.0 - spand);
    float frK = clamp(mull + transom * mix(0.5, 1.0, always), 0.0, 1.0);
    col = mix(outer, frC, frK);
    col = mix(col, frC * 1.1, slab);
    col *= 1.0 - 0.5 * always * uLmNight;
    float coat = clamp(t2.w + (1.0 - t2.w) * fres, 0.0, 1.0);
    rough = mix(mix(0.16, 0.05 + 0.025 * r1 * aa + blind * 0.08, 1.0 - spand), 0.38, max(frK, slab));
    metal = mix(mix(coat * 0.85, coat * (1.0 - blind * 0.3), 1.0 - spand), 0.45, max(frK, slab));
    vec2 wave = vec2(lmN(uv * 0.04 + seed), lmN(uv * 0.06 + 7.0 + seed)) - 0.5;
    bump = (wave * 0.022 + (vec2(r1, lmH(id + 9.1)) - 0.5) * 0.008 * aa) * t4.w * (1.0 - frK);
    // shadow under the shading ledge
    float under = smoothstep(0.8, 1.0, pf) * t5.x * aaY;
    occ = 1.0 - 0.45 * under - 0.15 * slab;
    col *= 1.0 - 0.3 * under;

    // Probes leave these faces nearly even, so part of the shading stays where they apply.
    float fake = (1.0 - 0.15 * lmProbe) * (1.0 - frK) * (1.0 - always) * (1.0 - 0.6 * smoothstep(0.7, 1.0, uLmNight));
    if (fake > 0.01) {
      vec3 R = inverseTransformDirection(reflect(-V, normalize(lmN0 + lmTg * bump.x + lmBt * bump.y)), viewMatrix);
      float mg = qMirror(vLmWorld, R, max(fw.x, fw.y));
      qSpec = mix(vec3(1.0), vec3(mg) * vec3(1.03, 1.0, 0.97), fake);
    }
    // After dark the unlit glass stays neutral and dim.
    qNeutral = smoothstep(0.6, 1.0, uLmNight) * (1.0 - always);
    qSpec *= 1.0 - 0.6 * smoothstep(0.7, 1.0, uLmNight) * (1.0 - always);

    em = E * glassK * (1.0 - transom) * glow * max(uLmNight, t5.w);
    if (lmU1.x > 0.0 && bayOn() > 0.0) {
      if (always > 0.5) bayE = E * vec3(1.0, 0.85, 0.65) * glassK * glow * 1.6;
      else {
        bayE = bayOffice(g, w, seed, clamp(uBayA.y * lmU1.x * uLmOccupancy, 0.0, 1.0), clamp(uBayA.w + 0.15, 0.0, 1.0), sp * 0.5 + 0.06, 1.0 - sp * 0.5 - 0.04);
        bayE += vec3(0.003, 0.004, 0.006) * glassK;
        bayBody = uBayB.z;
      }
    }
  } else if (kind == 2) {
    // ---- North Tower lobby: a 56 x 34 x 16 m hall traced behind the glass. t1.z: face (0 front, 1 +x, 2 -x), t1.w: columns on.
    vec3 o, d;
    if (t1.z < 0.5) { o = vec3(uv.x, uv.y, 0.0); d = rd; }
    else if (t1.z < 1.5) { o = vec3(28.0, uv.y, uv.x); d = vec3(-rd.z, rd.y, rd.x); }
    else { o = vec3(-28.0, uv.y, uv.x); d = vec3(rd.z, rd.y, rd.x); }
    d = normalize(d);
    if (abs(d.z) < 0.02) d.z = 0.02;
    vec3 tt = qExit(o, d, vec3(-28.0, 0.0, 0.0), vec3(28.0, 34.0, 16.0));
    float tm = min(tt.x, min(tt.y, tt.z));
    vec3 h = o + d * tm;
    float iw = max(fw.x, fw.y) * 1.3 + 0.01;
    float L, warmK = 0.0;
    if (tm == tt.y && d.y > 0.0) {
      float gz = iw / max(d.y, 0.1);
      float dl = qCov(h.x / 2.25, 0.42, 0.58, iw / 2.25) * qCov(h.z / 2.5, 0.42, 0.58, gz / 2.5);
      float beam = qCov(h.x / 9.0, -0.05, 0.05, iw / 9.0);
      L = (0.05 + 0.3 * smoothstep(11.0, 14.5, h.z)) * (1.0 - 0.6 * beam) + dl * 5.0;
    } else if (tm == tt.y) {
      L = 0.15 + 0.6 * smoothstep(6.0, 16.0, h.z); warmK = 1.0;
    } else if (tm == tt.x) {
      L = h.z < 7.0 ? 0.06 : qWash(vec2(h.z, h.y), iw) * 0.6; warmK = h.z < 7.0 ? 0.0 : step(h.y, 6.0);
    } else {
      L = qWash(h.xy, iw); warmK = step(h.y, 6.0);
    }
    // Projecting fascia at the head of each tier, 1.6 m deep.
    if (d.z > 0.0 && h.z > 14.4 && o.z < 14.4) {
      float tf = (14.4 - o.z) / d.z;
      vec3 a = o + d * tf;
      float ya = (a.y - 6.0) / 9.333, yb = (h.y - 6.0) / 9.333;
      // Fascia occupies [k - 0.1, k + 0.03] around each tier line k.
      float ka = floor(ya + 0.1);
      float fa = ya - ka;
      float vary = 0.8 + 0.4 * lmH(vec2(floor(a.x / 4.5), ka));
      if (fa < 0.03 && ka > 0.5 && ka < 2.5) {
        // front face with a lit lower lip
        L = 0.07 + 0.9 * vary * qIn(fa, -0.1, -0.075, iw / 9.3) + 0.12 * smoothstep(-0.02, 0.03, fa);
        warmK = 0.0; tm = tf;
      } else {
        float kb = d.y > 0.0 ? ka + 1.0 : ka;
        float plane = 6.0 + (kb + (d.y > 0.0 ? -0.1 : 0.03)) * 9.333;
        if (abs(d.y) > 1e-3 && kb > 0.5 && kb < 2.5 && (d.y > 0.0 ? yb > kb - 0.1 : yb < kb + 0.03)) {
          float tp = (plane - o.y) / d.y;
          vec3 s = o + d * tp;
          float sz = (s.z - 14.4) / 1.6;
          // dark soffit with a row of downlights, or a softly lit top
          float dl = qCov(s.x / 1.5, 0.4, 0.6, iw / 1.5) * qIn(sz, 0.35, 0.6, iw / 1.6 / max(abs(d.y), 0.15));
          L = d.y > 0.0 ? 0.02 + dl * 6.0 + 0.5 * smoothstep(0.8, 1.0, sz) : 0.3;
          warmK = 0.0; tm = tp;
        }
      }
    }
    if (t1.w > 0.5) {
      float tc;
      float c = qRake(o, d, 4.5, 17.0, 17.0, 0.55, iw, tc);
      float c2 = qRake(o, d, 5.5, 12.0, 0.0, 0.6, iw, tc);
      float c3 = qRake(o, d, 5.5, -22.0, -10.0, 0.6, iw, tc);
      c = max(c, max(c2, c3));
      L = mix(L, 0.02 + 0.03 * (1.0 - uv.y / 34.0), c);
#if LM_TIER >= 2
      // Pendant lamps over the entrance strip.
      float tp = (9.0 - o.z) / d.z;
      if (tp > 0.0 && tp < tm) {
        vec3 p = o + d * tp;
        L += 3.0 * qCov(p.x / 6.0, 0.47, 0.53, iw / 6.0) * qIn(p.y, 4.2, 4.7, iw) * (1.0 - c);
      }
#endif
    }
    vec2 g = uv / t1.xy, w = fw / t1.xy;
    float fr = max(qCov(g.x, -0.03 / t1.x, 0.03 / t1.x, w.x), qCov(g.y, -0.035 / t1.y, 0.035 / t1.y, w.y));
    glassK = 1.0 - fr;
    float r1 = lmH(floor(g) + 3.0);
    // While the sky is bright the upper glass keeps its reflection.
    float dusk = 1.0 - smoothstep(0.75, 1.0, uLmNight);
    float upper = smoothstep(6.0, 26.0, uv.y) * dusk;
    float night = uLmNight * (1.0 - 0.8 * upper);
    vec3 glass = vLmColor.rgb * (0.92 + 0.2 * min(L, 1.0)) * (0.97 + 0.06 * r1) * (1.0 - 0.6 * night);
    col = mix(glass, t2.rgb, fr);
    rough = mix(0.06 + 0.02 * r1, 0.4, fr);
    metal = mix(clamp(t2.w * (1.0 - 0.7 * night) + fres * 0.4, 0.0, 1.0), 0.4, fr);
    bump = (vec2(r1, lmH(floor(g) + 8.0)) - 0.5) * 0.01;
    vec3 lc = mix(t3.rgb, t6.rgb, warmK);
    float lit = L / (1.0 + 0.12 * L);
    // Less interior shows at grazing angles and by day.
    em = lc * lit * glassK * (1.0 - 0.6 * fres) * (1.0 - 0.55 * upper) * max(uLmNight, t5.w * (0.6 + warmK)) * glow;
  } else if (kind == 3) {
    // ---- lantern crown, v measured up from its base; t1.w = height.
    vec2 g = uv / vec2(t1.x, t1.y), w = fw / t1.xy;
    float fr = max(qCov(g.x, -0.04 / t1.x, 0.04 / t1.x, w.x), qCov(g.y, -0.05 / t1.y, 0.05 / t1.y, w.y));
    float y = clamp(uv.y / t1.w, 0.0, 1.0);
    float bay = (uv.x + rd.x / rd.z * 1.5) / 4.5;
    float scal = 0.55 + 0.45 * pow(0.5 + 0.5 * cos(bay * 6.2832), 1.5);
    scal = mix(scal, 0.75, smoothstep(0.2, 0.8, fw.x / 4.5));
    float vary = 0.7 + 0.45 * lmH(vec2(floor(bay + 0.5), seed));
    float L = (0.28 + 0.8 * exp(-y * 2.4) * (0.5 + 0.7 * scal * scal) + 0.1 * smoothstep(0.8, 1.0, y)) * vary;
    glassK = 1.0 - fr;
    // Damp the sky reflection after dusk so the uplight carries the crown.
    float dusk = 1.0 - 0.5 * uLmNight;
    col = mix(vLmColor.rgb, t2.rgb, fr) * dusk;
    rough = mix(0.1 + 0.15 * uLmNight, 0.4, fr);
    metal = mix(clamp(t2.w + fres * 0.3, 0.0, 1.0), 0.45, fr) * dusk;
    em = t3.rgb * L * (glassK + 0.12) * uLmNight * glow;
    if (lmU1.x > 0.0 && bayOn() > 0.0) {
      float ln = bayCov(g.y * 2.0, 0.15, 0.85, w.y * 2.0);
      float fin = bayCov(g.x, 0.12, 0.88, w.x);
      bayE = mix(vec3(0.85, 0.9, 1.0), vec3(0.6, 0.75, 1.0), uBayB.y) * (0.35 + 0.9 * ln) * (0.6 + 0.5 * fin) * (0.7 + 0.6 * exp(-y * 2.0)) * (0.8 + 0.3 * scal) * glow * uBayB.x * lmU1.x;
      bayBody = uBayB.z;
    }
  } else if (kind == 4) {
    // ---- deep louvres. t1.x blade length, t1.y pitch, t1.z blade share.
    float q = uv.y / t1.y, w = fw.y / t1.y;
    float row = floor(q), f = fract(q);
    float aa = 1.0 - smoothstep(0.2, 0.7, w);
    float sh = lmH(vec2(row, seed));
    float len = t1.x * (1.0 + floor(sh * 2.0));
    float bx = uv.x / len + sh;
    float seg = lmH(vec2(floor(bx), row) + seed);
    float cover = t1.z + (seg - 0.5) * t4.w;
    float blade = qCov(q, 0.0, cover, w);
    float back = qCov(uv.x / 1.5, -0.012, 0.012, fw.x / 1.5);
    vec3 backC = t2.rgb * (0.9 + 0.2 * lmN(uv * 0.3)) * (1.0 - 0.35 * back);
    backC *= mix(0.85, 0.6 + 0.5 * (1.0 - f), aa);
    float vary = (seg - 0.5) * t0.w * mix(0.25, 1.0, aa);
    // Occasional shadowed gaps where blades stop.
    float gap = mix(1.0, 0.35 + 0.65 * step(t8.x, seg), aa * step(0.001, t8.x));
    gap = mix(1.0 - t8.x * 0.65, gap, aa);
    blade *= gap;
    col = mix(backC, vLmColor.rgb * (1.0 + vary), blade);
    rough = mix(0.6, t0.x + vary * 0.2, blade);
    metal = mix(0.4, t0.y, blade);
    occ = mix(0.7, 1.0, blade);
    bump.y = 0.35 * blade * aa - 0.1 * blade;
    em = t3.rgb * (1.0 - blade) * (0.4 + 1.2 * smoothstep(0.4, 0.9, lmN(uv * vec2(0.15, 0.3) + seed))) * glow * uLmNight;
  } else if (kind == 6) {
    // ---- link screen: mid-grey mesh, fine mullions behind, thin bright blade edges. t1.x segment, t1.y pitch.
    float q = uv.y / t1.y, w = fw.y / t1.y;
    float row = floor(q), f = fract(q);
    float aa = 1.0 - smoothstep(0.2, 0.7, w);
    float sh = lmH(vec2(row, seed));
    float len = t1.x * (1.0 + floor(sh * 2.0));
    float bx = uv.x / len + sh * 3.0;
    float seg = lmH(vec2(floor(bx), row) + seed);
    float deep = step(0.68, seg);
    // mesh and mullions sit a little behind the blades
    vec2 bu = uv + rd.xy / rd.z * 0.25;
    float mul = qCov(bu.x / 1.5, -0.025, 0.025, fw.x / 1.5);
    float mesh = qCov(bu.y / 0.12, 0.0, 0.5, fw.y / 0.12);
    float panelK = 0.94 + 0.12 * lmH(vec2(floor(bu.x / 1.5), floor(bu.y / 4.0)));
    float shadeB = mix(0.95, 0.86 + 0.16 * smoothstep(0.1, 0.9, f), aa);
    vec3 backC = t2.rgb * panelK * shadeB * (0.95 + 0.1 * mesh) * (1.0 - 0.3 * mul);
    float edge = qCov(q, 0.0, t1.z, w);
    // Deeper blades show their underside when seen from below.
    float body = deep * qCov(q, t1.z, t1.z + 0.06 + 0.22 * clamp(rd.y, 0.0, 1.0), w);
    float vary = 1.0 + (seg - 0.5) * t0.w * mix(0.3, 1.0, aa);
    col = mix(backC, t2.rgb * 0.62, body);
    col = mix(col, vLmColor.rgb * vary, edge);
    rough = mix(0.62 + 0.1 * (mesh - 0.5), t0.x, edge);
    metal = mix(0.15, t0.y, edge);
    occ = 1.0 - 0.2 * body;
    bump.y = 0.15 * edge * aa;
  } else if (kind == 7) {
    // ---- plaza paving: granite fields framed by darker bands, in the landmark frame.
    vec2 p = uv;
    vec2 field = vec2(7.2, 6.0);
    vec2 fid = floor(p / field), ff = fract(p / field) * field;
    float band = max(qCov(p.x / field.x, -0.3 / field.x, 0.3 / field.x, fw.x / field.x), qCov(p.y / field.y, -0.3 / field.y, 0.3 / field.y, fw.y / field.y));
    float turn = mod(fid.x + fid.y, 2.0);
    vec2 cs = vec2(1.2, 0.6);
    vec2 sp_ = turn > 0.5 ? p.yx : p;
    vec2 sw = turn > 0.5 ? fw.yx : fw;
    vec2 g = sp_ / cs;
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 w = sw / cs;
    float aa = 1.0 - smoothstep(0.15, 0.6, max(w.x, w.y));
    float r = lmH(floor(g) + fid * 3.7);
    float joint = max(qCov(g.x, -0.008, 0.008, w.x), qCov(g.y, -0.015, 0.015, w.y));
    float fk = lmH(fid + 5.0);
    vec3 slabC = vLmColor.rgb * (0.9 + 0.16 * fk) * mix(1.0, 0.86 + 0.28 * r, aa);
    slabC *= mix(vec3(1.0), vec3(1.04, 1.0, 0.95), step(0.6, fk));
    float fine = 1.0 - smoothstep(0.01, 0.05, max(fw.x, fw.y));
    slabC *= 1.0 + (lmN(p * 40.0) - 0.5) * 0.12 * fine;
    // Gentle wear along the walking line under the link.
    vec2 a = vec2(-48.0, 14.0), b = vec2(-33.0, -27.0);
    vec2 ab = b - a;
    float dl = length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
    float wear = 1.0 - smoothstep(1.0, 6.0, dl);
    col = mix(slabC, t2.rgb * (0.95 + 0.1 * lmH(floor(p / 1.2))), band);
    col *= (1.0 - 0.35 * joint) * (1.0 - 0.06 * wear);
    rough = mix(t0.x + (r - 0.5) * 0.12 * aa, 0.5, band) - 0.1 * wear;
    metal = 0.0;
#ifndef SR_LIT
    col *= 1.0 - 0.3 * uLmWetU; rough = mix(rough, 0.25, uLmWetU);
#endif
    bump = (vec2(r, lmH(floor(g) + 2.0)) - 0.5) * 0.02 * aa;
  } else {
    // ---- lit metal or stone cladding with pooled light.
    // t5.x mode: 0 downlight grid, 1 pooled fixtures every t5.y m at height t5.z, 2 even wash from t5.z.
    // lmU0.x: weathering of podium cladding.
    col = diffuseColor.rgb; rough = roughnessFactor; metal = metalnessFactor; occ = lmOcc; bump = lmBump;
    float L = 0.0;
    vec3 extra = vec3(0.0);
    float grime = lmN(vec2(uv.x * 1.1 + seed, uv.y * 0.08));
    col *= 1.0 - t4.z * 0.5 * smoothstep(0.45, 0.95, grime) * lmVert;
    if (lmU0.x > 0.0) {
      float pr = lmH(floor(uv / t1.xy) + 3.0);
      float aa = 1.0 - smoothstep(0.2, 0.7, max(fw.x / t1.x, fw.y / t1.y));
      float course = lmH(vec2(floor(uv.y / (t1.y * 4.0)), 9.0));
      col *= (1.0 + (pr - 0.5) * 0.22 * aa * lmU0.x) * (0.94 + 0.12 * course);
      col *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), pr * aa);
      rough += (pr - 0.5) * 0.2 * aa;
      // streaks below the parapet and dirt at the foot
      float streak = lmN(vec2(uv.x * 2.3, uv.y * 0.25 + seed));
      col *= 1.0 - 0.18 * lmU0.x * smoothstep(0.55, 0.9, streak) * smoothstep(lmU0.y - 8.0, lmU0.y, uv.y) * lmVert;
      col *= mix(0.72, 1.0, smoothstep(0.0, 1.6, uv.y + (1.0 - lmVert) * 10.0));
    }
    if (t5.x < 0.5) {
      vec2 c = (fract(uv / t5.y) - 0.5) * t5.y;
      float r = length(c);
      float fw_ = max(fw.x, fw.y);
      float pool = exp(-r * r / (t5.y * t5.y * 0.08));
      float aa = 1.0 - smoothstep(0.3, 1.2, fw_);
      L = mix(0.3, 0.22 + 0.35 * pool, aa);
      float dot_ = clamp((0.16 - r) / fw_ + 0.5, 0.0, 1.0) * min(1.0, 0.3 / fw_);
      extra = t3.rgb * mix(0.05, dot_ * 4.0, aa);
    } else if (t5.x < 1.5) {
      float dx = (fract(uv.x / t5.y) - 0.5) * t5.y;
      float dy = uv.y - t5.z;
      float spread = 0.5 + abs(dy) * 0.45;
      float aa = 1.0 - smoothstep(0.15, 0.6, fw.x / t5.y);
      L = mix(0.5, exp(-dx * dx / (spread * spread)), aa) * exp(-abs(dy) / t8.x) * 1.4 + 0.12;
    } else {
      L = 0.25 + 0.9 * exp(-abs(uv.y - t5.z) / t8.x);
      // ground grime on wall feet
      occ *= mix(0.75, 1.0, smoothstep(0.0, 1.2, uv.y + (1.0 - lmVert) * 10.0));
    }
    em = (t3.rgb * col * L * occ + extra) * max(uLmNight, t5.w) * glow;
  }

  if (kind != 5) {
#ifndef SR_LIT
    col *= 1.0 - 0.2 * uLmWetU * (1.0 - glassK);
#endif
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
    metal *= 0.35; rough = max(rough, 0.3);
#endif
  }
  diffuseColor.rgb = col;
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance = em * uLmGlow;
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef SR_LIT
  srPorosity = (1.0 - clamp(metal, 0.0, 1.0)) * smoothstep(0.2, 0.9, rough);
#endif
}
`;

const LIT = /* glsl */`
if (qNeutral > 0.0) {
  vec3 s = reflectedLight.indirectSpecular;
  reflectedLight.indirectSpecular = mix(s, dot(s, vec3(0.3, 0.59, 0.11)) * vec3(0.92, 1.0, 1.1), 0.8 * qNeutral);
  vec3 df = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse;
  vec3 n = dot(df, vec3(0.3, 0.59, 0.11)) * vec3(0.92, 1.0, 1.1) * 0.6;
  reflectedLight.indirectDiffuse = mix(df, n, 0.8 * qNeutral);
  reflectedLight.directDiffuse = vec3(0.0);
}
reflectedLight.indirectSpecular *= qSpec;
` + BAY_LIT;

const uber = extendUber(orqMat({ id: 'one-raffles-quay-facade', pars: PARS, code: CODE, lit: LIT, uniforms: BAY_UNIFORMS }));

/** Kit surface in the shared One Raffles Quay draw call. */
export const surf = (s: SurfaceSpec): Surface => surface({ ...s, uber });
/** Surface of One Raffles Quay itself. `bay` scales its night light; without it the body only darkens high up. */
export const own = (s: SurfaceSpec, bay = 0): Surface => surf({ ...s, params: [0, 1, 2, 3].map((i) => s.params?.[i] ?? 0).concat(bay || 1, bay ? 0 : 1) });
/** The same for a surface already made by one of the helpers below. */
export const ownOf = (s: Surface, bay = 0): Surface => own(s.spec, bay);

interface Curtain {
  glass: number; frame: number; cell?: readonly [number, number];
  mullion?: number; spandrel?: number; reflect?: number; ledge?: number; major?: number;
  lit?: number; panes?: number; zone?: number; depth?: number; glow?: number; warm?: number; cool?: number;
  always?: boolean; day?: number; seed?: number; wobble?: number; transom?: number;
  /** Weight of the shared CBD night light; 0 keeps the original. */
  bay?: number;
}
export const curtain = (o: Curtain): Surface => (o.bay ? (s: SurfaceSpec) => own(s, o.bay) : surf)({
  color: o.glass, color2: o.frame, cell: o.cell ?? [1.5, 4.25], fill: [o.mullion ?? 0.04, o.spandrel ?? 0.24], reflect: o.reflect ?? 0.8,
  shift: o.ledge ?? 0, panes: o.panes ?? 6, seed: o.seed ?? 1, relief: o.wobble ?? 1, variation: 0, grime: 0, params: [o.transom ?? 0],
  glow: { mode: 'emit', speed: -1, color: o.warm ?? 0xffd9ae, color2: o.cool ?? 0xf4f8e6, intensity: o.glow ?? 1, lit: o.lit ?? 0.3, cluster: o.zone ?? 12,
    base: o.major ?? 0, reach: o.depth ?? 8, day: o.day ?? 0, floor: o.always ? 1 : 0 },
});

/** face: 0 front (u = local x), 1 east and 2 west (u = depth behind the front). */
export const hall = (face: 0 | 1 | 2, columns: boolean): Surface => surf({
  color: 0x4c6c74, color2: 0x39444a, cell: [2, 4.25], fill: [face, columns ? 1 : 0], reflect: 0.72,
  glow: { mode: 'emit', speed: -2, color: 0xeae8ae, color2: 0xffc27a, intensity: 0.9, day: 0.07 },
});

export const lantern = (height: number, rows: number, bay = 0): Surface => own({
  color: 0x5f7c86, color2: 0x7f8c90, cell: [1.5, height / rows], fill: [1, height], reflect: 0.7,
  glow: { mode: 'emit', speed: -3, color: 0x9ccaff, intensity: 0.95 },
}, bay || 1);

interface Louvre { pitch?: number; len?: number; cover?: number; jitter?: number; gaps?: number; vary?: number; metal?: number; glow?: number; seed?: number }
export const louvres = (color: number, back: number, o: Louvre = {}): Surface => surf({
  color, color2: back, cell: [o.len ?? 6, o.pitch ?? 0.6], fill: [o.cover ?? 0.3, 1], relief: o.jitter ?? 0, variation: o.vary ?? 0.25,
  metalness: o.metal ?? 0.7, roughness: 0.38, seed: o.seed ?? 3,
  glow: { mode: 'emit', speed: -4, color: 0xffb870, intensity: o.glow ?? 0, floor: o.gaps ?? 0 },
});

/** Mesh screen with thin blade edges over the link. */
export const screen = (edge: number, mesh: number): Surface => surf({
  color: edge, color2: mesh, cell: [4.5, 1.0], fill: [0.09, 1], variation: 0.15, metalness: 0.3, roughness: 0.45, seed: 6,
  glow: { mode: 'emit', speed: -6, intensity: 0 },
});

/** Granite plaza paving with darker framing bands. */
export const paving = (color: number, band: number): Surface => surf({
  color, color2: band, roughness: 0.72, glow: { mode: 'emit', speed: -7, intensity: 0 },
});

interface Wash { mode: 'grid' | 'pools' | 'wash'; spacing?: number; at?: number; reach?: number; color?: number; k?: number; day?: number; weather?: number; top?: number }
export const lit = (s: SurfaceSpec, o: Wash): Surface => surf({
  ...s, shift: o.mode === 'grid' ? 0 : o.mode === 'pools' ? 1 : 2, params: [o.weather ?? 0, o.top ?? 23],
  glow: { mode: 'emit', speed: -5, color: o.color ?? 0xffcf96, intensity: o.k ?? 0.6, base: o.spacing ?? 4, reach: o.at ?? 0, floor: o.reach ?? 5, day: o.day ?? 0 },
});
