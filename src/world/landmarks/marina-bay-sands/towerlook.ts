// GLSL for the hotel towers and SkyPark, spliced into the shared facade shader.
import { NL, nf, nv } from './nightlook';

// Gains tuned in the game renderer at 20:00.
const FLOOD = 0.45, GLASS_SKY = 0.25;
const f = (n: number) => n.toFixed(3);

export const TOWER_PARS = /* glsl */`
// Box-filtered coverage of the periodic interval [c - h, c + h].
float mbCov(float x, float c, float h, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - c + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
// Light inside a hotel room: lamp pools on the back wall, ceiling glow, furniture at the sill.
float mbHotel(vec2 p, vec3 r, vec3 size, float seed) {
  vec4 h = mbRoom(p, r, size);
  float lamp = fract(seed * 7.13) * 0.6 + 0.2;
  float l;
  if (h.w == 1.0) l = mix(1.0, 0.75, h.z) ;
  else if (h.w == 2.0) l = 0.3;
  else if (h.w == 3.0) l = mix(0.45, 0.6, h.z) * (0.7 + 0.4 * h.y);
  else {
    vec2 q = (h.xy - vec2(lamp, 0.5)) * vec2(2.6, 1.8);
    l = 0.45 + 0.9 * exp(-dot(q, q) * 2.0) + 0.25 * smoothstep(0.7, 1.0, h.y);
    l *= mix(0.5, 1.0, smoothstep(0.2, 0.35, h.y));
  }
  float desk = (1.0 - smoothstep(0.12, 0.2, p.y + (fract(seed * 3.7) - 0.5) * 0.1)) * step(0.4, fract(seed * 5.1));
  return l * mix(1.0, 0.4, desk);
}
vec3 mbWarm(float t) { return mix(${nv(NL.warm)}, ${nv(NL.cool)}, t); }
// Lit window cells gather in short vertical stacks and loose groups.
float mbLit(vec2 c, float seed, float dens) {
  float run = floor((c.y + floor(lmH(vec2(c.x, seed)) * 4.0)) / 3.0);
  float grp = lmN(vec2(c.x * 0.3, c.y * 0.12) + seed);
  float p = clamp(dens * (0.35 + 1.3 * smoothstep(0.25, 0.75, grp)) * (0.25 + 1.5 * lmH(vec2(c.x, run) + seed * 3.1)) * uLmOccupancy, 0.0, 0.95);
  return step(lmH(c + seed * 7.7), p);
}
// A lit window seen from the street: a shallow room with a lamp pool, drapes at the sides and sometimes a blind.
float mbPane(vec2 p, vec3 r, float seed) {
  vec4 h = mbRoom(p, vec3(r.xy * 0.6, r.z), vec3(2.6, 2.3, 2.4));
  float lamp = 0.2 + 0.6 * fract(seed * 9.1);
  float l;
  if (h.w == 1.0) { vec2 q = (h.xz - vec2(lamp, 0.6)) * vec2(2.0, 1.6); l = 0.55 + 0.9 * exp(-dot(q, q) * 2.0); }
  else if (h.w == 2.0) l = 0.22;
  else if (h.w == 3.0) l = mix(0.35, 0.75, h.z) * (0.6 + 0.6 * h.y);
  else {
    vec2 q = (h.xy - vec2(lamp, 0.48)) * vec2(2.4, 1.7);
    l = 0.4 + 1.3 * exp(-dot(q, q) * 2.2) + 0.3 * smoothstep(0.75, 1.0, h.y);
    l *= mix(0.4, 1.0, smoothstep(0.22, 0.32, h.y));
  }
  float dl = 0.04 + 0.26 * fract(seed * 5.3), dr = 0.04 + 0.26 * fract(seed * 11.7);
  float open = smoothstep(dl, dl + 0.05, p.x) * smoothstep(dr, dr + 0.05, 1.0 - p.x);
  float folds = 0.3 + 0.1 * sin(p.x * 60.0);
  l = mix(folds, l, open);
  float drop = fract(seed * 17.3) < 0.35 ? 0.2 + 0.4 * fract(seed * 23.0) : 0.0;
  l = mix(l, 0.55, drop > 0.0 ? smoothstep(1.0 - drop, 1.04 - drop, p.y) : 0.0);
  return l;
}
// Coarse, stable stand-in for lit rooms smaller than a few pixels.
float mbFarLit(vec2 g, vec2 w, float prob, float seed) {
  vec2 fs = exp2(max(ceil(log2(max(w * 1.6, vec2(1e-3)))), vec2(0.0)));
  vec2 fg = g / fs - 0.5, fi = floor(fg), ff = fract(fg);
  float k = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)), q = mix(1.0 - ff, ff, o);
    float r = lmH(fi + o + seed);
    k += q.x * q.y * step(r, prob) * (0.5 + fract(r * 91.7));
  }
  return k;
}
// Atrium behind a glass wall: galleries on the far side, columns, and a bright lobby level. m in metres.
// Daylight keeps the earlier, softer galleries.
float mbAtriumDay(vec2 m, vec3 r, float w, float depth) {
  vec2 par = clamp(r.xy / r.z, vec2(-3.0), vec2(3.0));
  vec2 q = m + par * depth;
  float st = q.y / 3.0, fl = floor(st), fs = fract(st);
  float res = 1.0 - smoothstep(0.25, 0.8, w / 3.0);
  float gal = mix(0.35, smoothstep(0.1, 0.25, fs) * (0.4 + fs), res);
  vec2 cell = vec2(floor(q.x / 5.5), fl);
  float door = step(0.55, lmH(cell)) * mix(0.4, lmBand(fract(q.x / 5.5), 0.5, 0.3, 0.15), res);
  float l = gal * 0.12 + door * gal * 0.7;
  l *= 0.35 + 1.0 * lmN(vec2(q.x * 0.06, q.y * 0.07));
  // mezzanines and the lobby floor
  float mz = mbCov(q.y / 12.0, 0.02, 0.06, w / 12.0);
  l = mix(l, 0.08, mz * 0.7);
  float near = exp(-max(q.y, 0.0) / 9.0);
  float pools = 0.6 + 0.6 * pow(0.5 + 0.5 * cos(q.x * 0.7), 2.0);
  l += near * 0.6 * pools;
  // columns in the middle distance
  vec2 c = m + par * depth * 0.4;
  l *= 1.0 - 0.6 * mbCov(c.x / 11.0, 0.5, 0.06, w / 11.0 + 0.01);
  return l;
}
float mbAtrium(vec2 m, vec3 r, float w, float depth) {
  vec2 par = clamp(r.xy / r.z, vec2(-3.0), vec2(3.0));
  vec2 q = m + par * depth;
  float st = q.y / 3.0, fl = floor(st), fs = fract(st);
  float res = 1.0 - smoothstep(0.25, 0.8, w / 3.0);
  // Stacked galleries washed from above, brightest low down.
  float gal = mix(0.5, smoothstep(0.12, 0.24, fs) * (0.2 + 1.2 * fs * fs), res);
  vec2 cell = vec2(floor(q.x / 5.5), fl);
  float door = step(0.55, lmH(cell)) * mix(0.3, lmBand(fract(q.x / 5.5), 0.5, 0.2, 0.12), res);
  float l = gal * (0.3 + 0.25 * lmH(vec2(fl, 4.0))) + door * gal * 0.35;
  l *= 0.6 + 0.8 * lmN(vec2(q.x * 0.08, q.y * 0.07));
  float mz = mbCov(q.y / 12.0, 0.02, 0.06, w / 12.0);
  l = mix(l, 0.04, mz * 0.85);
  float hgt = max(m.y, 0.0);
  l *= 0.45 + 0.9 * exp(-hgt / 20.0);
  float pools = 0.7 + 0.5 * pow(0.5 + 0.5 * cos(q.x * 0.7), 2.0);
  l += exp(-hgt / 7.0) * 0.45 * pools;
  // columns in the middle distance
  vec2 c = m + par * depth * 0.4;
  l *= 1.0 - 0.65 * mbCov(c.x / 11.0, 0.5, 0.05, w / 11.0 + 0.01);
  return l;
}
// Restaurant or lounge behind glass: pendants, tables in the foreground, a lit bar at the back.
float mbBell(float x) { return exp(-x * x); }
float mbCafe(vec2 p, vec3 r, vec3 size, float seed, float w) {
  vec4 h = mbRoom(p, r, size);
  vec3 m = h.xyz * size;
  float depth = 0.0;
  float l;
  if (h.w == 1.0) {
    float slat = mbCov(m.x / 0.5, 0.5, 0.3, w * 4.0);
    l = (0.3 + 0.2 * slat) + 1.2 * (1.0 - smoothstep(0.08, 0.25, length(fract(m.xz / 1.5) - 0.5))) * (1.0 - smoothstep(0.1, 0.4, w));
  } else if (h.w == 2.0) {
    l = 0.22 + 0.15 * smoothstep(0.3, 1.0, h.z);
  } else if (h.w == 3.0) {
    l = (0.18 + 0.2 * smoothstep(0.2, 1.0, h.y)) * (1.0 - 0.4 * h.z);
  } else {
    float bar = mbCov(h.y, 0.5, 0.2, 0.03);
    float shelves = mbCov(m.y / 0.45, 0.5, 0.35, w * 3.0) * (0.5 + lmN(vec2(m.x * 9.0, floor(m.y / 0.45))));
    l = 0.25 + 0.55 * bar * shelves * smoothstep(0.1, 0.25, h.x) * (1.0 - smoothstep(0.75, 0.9, h.x));;
    l += 0.35 * smoothstep(0.75, 1.0, h.y) + 0.2 * (1.0 - smoothstep(0.0, 0.5, abs(fract(m.x / 2.0) - 0.5))) * step(0.7, h.y);
  }
  depth = length(m - vec3(p * size.xy, 0.0));
  // foreground layers: pendants, tables and plants
  for (int i = 0; i < 2; i++) {
    float d = 1.2 + float(i) * 2.2;
    vec3 q = vec3(p * size.xy, 0.0) + vec3(r.xy, max(r.z, 0.12)) / max(r.z, 0.12) * d;
    if (length(q - vec3(p * size.xy, 0.0)) > depth) break;
    float cx = q.x / 2.0 + float(i) * 0.5 + seed, id = floor(cx), fx = (fract(cx) - 0.5) * 2.0;
    float pend = length(vec2(fx, q.y - 2.3));
    l += 0.5 * exp(-pend * 1.5) + 2.5 * (1.0 - smoothstep(0.12, 0.18 + w, pend));
    float tab = step(abs(fx), 0.55) * mbBell((q.y - 0.8) / 0.08);
    float chair = step(abs(abs(fx) - 0.75), 0.2) * step(q.y, 0.95) ;
    float guest = step(0.4, lmH(vec2(id, seed))) * (1.0 - smoothstep(0.9, 1.0, length(vec2((fx - 0.65) * 4.0, (q.y - 1.05) * 2.2))));
    l = mix(l, 0.06, clamp(max(tab, max(chair, guest)), 0.0, 1.0) * 0.9);
  }
  return l;
}
`;

/** Kinds 0–4. */
export const TOWER_CODE = /* glsl */`
  float probe = 0.0;
  #if defined(SR_BAKE_API) && defined(SR_LIT)
  probe = srProbeCover(vLmWorld);
  #endif
  vec3 sky = vec3(0.020, 0.030, 0.052) * ${f(GLASS_SKY)} * (1.0 - 0.7 * probe);
  float occ = 1.0;
  if (kind == 0) {
    // West curtain wall: eleven bays of three panes, 3 m floors. uv.x = metres from the south end + 183 per tower.
    float tower = floor(uv.x / 183.0 + 0.2), x = uv.x - tower * 183.0, y = uv.y;
    float bx = x / bay, fl = y / 3.0;
    vec2 g = vec2(bx * 3.0, fl), id = floor(g), fr = fract(g), w = vec2(fw.x * 3.0 / bay, fw.y / 3.0);
    float rw = w.x / 3.0;
    float res = 1.0 - smoothstep(0.3, 0.8, max(w.y, rw));      // rooms resolved
    float pres = 1.0 - smoothstep(0.2, 0.55, max(w.x, w.y));    // panes resolved
    vec2 room = vec2(floor(bx) + tower * 31.0, id.y);
    float rr = lmH(room + 7.7), r = lmH(id + tower * 13.0);
    float bf = fract(bx);
    bool core = tower < 0.5 ? (bx > 5.0 && bx < 7.0 && y < 162.0)
      : tower < 1.5 ? (bx > 5.0 && bx < 8.0 && (bx < 7.0 || y < 129.0 || mod(id.y, 2.0) < 0.5) && y < 168.0)
      : (bx > 5.0 && bx < 8.0 && y < 165.0);

    // Broad, coherent reflection across and up each curved face.
    float lean = (x - 30.5) / 30.5;
    vec2 rp = vec2(uv.x * 0.03 + rv.x * 1.5 + tower * 3.7, y * 0.012 - rv.y * 1.2);
    float cloud = lmN(rp) * 0.65 + lmN(rp * vec2(2.6, 2.3) + 5.0) * 0.35;
    float grad = mix(mix(0.86, 1.26, smoothstep(0.25, 0.8, cloud)), 1.05, probe * 0.7) * (0.97 + 0.06 * lmH(vec2(floor(bx), tower + 9.0)));
    grad *= 0.92 + 0.16 * smoothstep(-1.0, 1.0, lean * (tower > 1.5 ? -1.0 : 1.0));
    grad *= 0.92 + 0.16 * smoothstep(20.0, 160.0, y);
    grad *= 0.98 + 0.04 * lmH(vec2(id.x, tower + 40.0));

    // framing: one fin on each bay line, fine joints between panes, slab edges
    float major = mbCov(bx, 0.0, 0.03, rw);
    float minor = mbCov(g.x, 0.0, 0.025, w.x);
    float slab = mbCov(fl, 0.02, 0.06, w.y);
    float frame = clamp(max(major, max(minor * 0.65, slab * 0.6)), 0.0, 1.0);

    // Dark louvred slots of the plant floor, either side of the core.
    float slotX = max(lmBand(bx, 2.25, 1.25, rw), lmBand(bx, 9.1, 1.0, rw));
    float slot = slotX * lmBand(y, 76.6, 1.2, fw.y);

    float sheer = core ? 0.0 : step(0.62, rr);
    float drop = 0.45 + fract(rr * 17.0) * 0.55;
    float sheerM = mix(core ? 0.0 : 0.22, sheer * mbCov(fl, 0.98 - drop * 0.45, drop * 0.45, w.y), res);

    vec3 glass = col * grad * (0.96 + 0.08 * (r - 0.5) * pres + 0.04);
    float hot = 0.7;
    if (!core && res > 0.01) hot = mix(0.7, mbHotel(vec2(bf, fr.y), rv, vec3(bay, 3.0, 5.5), rr), res);
    #if LM_TIER >= 2
    // gathered curtain folds and a lamp shade inside each room
    hot *= 1.0 - 0.25 * mbCov(bx * 28.0, 0.5, 0.2, rw * 28.0) * step(0.55, abs(bf - 0.5) * 2.0) * res;
    vec2 shadeP = vec2((bf - (0.2 + 0.6 * fract(rr * 7.13))) * 2.0, fr.y - 0.42);
    hot += 1.6 * (1.0 - smoothstep(0.05, 0.09, length(shadeP))) * res * step(0.4, fract(rr * 23.0));
    #endif
    if (core) {
      glass *= 0.78 * (0.95 + 0.1 * mbCov(g.x * 2.0, 0.5, 0.25, w.x * 2.0));
      glass *= 1.0 - 0.15 * mbCov(fl, 0.5, 0.3, w.y) * res;
    } else {
      glass *= 0.96 + 0.07 * hot;
      glass = mix(glass, glass * 1.35 + 0.007, sheerM * 0.45);
    }
    // Seen from above the glass takes on a little more blue.
    float above = smoothstep(0.0, 0.45, -rv.y);
    glass *= mix(vec3(1.0), vec3(0.86, 1.04, 1.4), above);
    dayEmit = vec3(0.004, 0.012, 0.03) * above * (1.0 - frame) * (1.0 - slot) * (1.0 - probe);
    float finHi = mbCov(bx, 0.05, 0.015, rw) + 0.3 * mbCov(g.x, 0.05, 0.015, w.x);
    col = mix(glass, vec3(0.06, 0.07, 0.08), frame * 0.7) + glass * finHi * 0.3;
    col = mix(col, vec3(0.012, 0.014, 0.017) * (0.7 + 0.6 * mbCov(y / 0.35, 0.5, 0.25, fw.y / 0.35)), slot);
    float fres = pow(1.0 - ndv, 3.0);
    metal = mix(mix(clamp(0.78 + 0.2 * fres - sheerM * 0.08, 0.0, 1.0), 0.3, frame), 0.0, slot);
    rough = mix(mix(0.12 + 0.04 * cloud + 0.03 * r * pres, 0.45, frame), 0.8, slot);
    bump = (vec2((cloud - 0.5) * 0.01 + lean * 0.02, (lmN(rp * 0.7 + 2.0) - 0.5) * 0.01) + (vec2(r, fract(r * 13.0)) - 0.5) * 0.004 * pres) * (1.0 - frame);

    if (night > 0.0) {
      emit = sky * (0.5 + cloud) * (0.6 + 0.8 * smoothstep(0.0, 170.0, y)) * (core ? 0.6 : 1.0) * (1.0 - frame * 0.5);
      if (!core) {
        // Two window cells per bay, each about 2.8 x 3 m.
        float cx = bx * 2.0;
        vec2 cid = vec2(floor(cx) + tower * 40.0, id.y), cp = vec2(fract(cx), fr.y);
        float dens = ${nf(NL.dens)};
        float on = mbLit(cid, 3.0, dens);
        float sd = lmH(cid + 8.8);
        float br = 0.6 + 0.7 * fract(sd * 7.0);
        br *= fract(sd * 31.0) < 0.12 ? 0.4 : 1.0;
        float shape = mbCov(cx, 0.5, 0.4, rw * 2.0) * mbCov(fl, 0.52, 0.37, w.y) * (1.0 - 0.6 * minor);
        float sh = mix(0.7, mbPane(clamp((cp - vec2(0.1, 0.15)) / vec2(0.8, 0.74), 0.0, 1.0), rv, sd), res);
        vec3 nearL = mbWarm(fract(sd * 13.0)) * on * br * sh * shape;
        vec3 farL = mbWarm(0.5) * mbFarLit(vec2(cx, fl) + vec2(tower * 64.0, 0.0), vec2(rw * 2.0, w.y), dens, 5.0) * 0.42;
        emit += mix(farL, nearL, res) * 1.5;
      } else {
        // Lit lift lobby strip on the south edge of the core, with short breaks.
        float strip = lmBand(bx, 5.5, 0.15, rw);
        float seg = floor(id.y / 11.0 + tower * 0.37);
        float segOn = mix(0.85, step(1.5, mod(id.y + tower * 4.0, 17.0)) * (0.75 + 0.25 * lmH(vec2(seg, tower))), res);
        float flr = mbCov(fl, 0.5, 0.38, w.y) * (0.75 + 0.4 * fr.y);
        emit += mbWarm(0.5) * strip * flr * segOn * 0.9;
        // Upper floors of the core on towers 2 and 3 glow as one block.
        if (tower > 0.5 && bx > 6.0) {
          float blk = step(tower < 1.5 ? 129.0 : 120.0, y);
          float v = 0.45 + 0.6 * lmH(vec2(id.y, floor(bx) + tower * 9.0));
          float shp = mbCov(g.x, 0.5, 0.42, w.x) * mbCov(fl, 0.5, 0.34, w.y) * (1.0 - major);
          emit += mbWarm(0.4) * blk * shp * mix(0.75, v, res) * 0.9;
        }
        emit += vec3(0.9, 0.6, 0.35) * 0.05 * exp(-max(y, 0.0) / 5.0);
      }
      // One fin per bay, about 0.8 m deep on average. LOD0 and LOD1 model them (lmU0.x = 0, 1) and make up
      // for light that real glass would pass; LOD2 (2) hides the share of each bay they would cover.
      float obl = abs(rv.x) / rv.z;
      float cover = clamp(obl * 0.8 / bay, 0.0, 1.0);
      float hide = lmU0.x > 1.5 ? 1.0 - 0.35 * cover : 1.0 + 0.6 * cover;
      emit *= (1.0 - slot) * hide;
      // spill of the uplights at the foot
      emit += glass * vec3(1.0, 0.75, 0.5) * 0.35 * exp(-max(y, 0.0) / 3.0);
    }
  } else if (kind <= 2) {
    // East facade. Bays: one half bay then five double bays.
    float tower = floor(uv.x / 183.0 + 0.2), x = uv.x - tower * 183.0;
    vec2 g = vec2(x / bay * 2.0, uv.y / 3.0), id = floor(g), fr = fract(g), w = vec2(fw.x * 2.0 / bay, fw.y / 3.0);
    float bb = (x / bay + 1.0) * 0.5;
    vec2 room = vec2(floor(g.x * 0.5 + fract(lmH(vec2(id.y, 2.0)))) + tower * 17.0, id.y);
    float res = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y));
    float rr = lmH(room + 4.2), r = lmH(id + 9.1 + tower);
    float mun = mbCov(g.x * 2.0, 0.0, 0.03, w.x * 2.0);
    float curt = mix(0.25, step(0.6, rr) * mix(0.3, 1.0, step(fr.x, 0.3 + fract(rr * 9.0) * 0.7)), res);
    float hot = res > 0.01 ? mix(0.7, mbHotel(fr, rv, vec3(bay * 0.5, 3.0, 5.0), rr), res) : 0.7;
    vec3 glass = col * (0.8 + 0.3 * hot);
    glass = mix(glass, col * 1.4 + 0.02, curt * 0.5) * (1.0 - mun * 0.5);
    float zoneE = smoothstep(0.3, 0.72, lmN(vec2(room.x * 0.35, id.y * 0.14) + tower));
    float prob = clamp(${nf(NL.dens)} * (0.7 + 0.6 * zoneE) * uLmOccupancy, 0.0, 0.9);
    float br = 0.7 + 0.5 * fract(rr * 7.3);
    vec3 le = mix(mbWarm(0.5) * mbFarLit(g + tower * 50.0, w, prob, 9.0) * 0.5,
      mbWarm(fract(rr * 3.3) * 0.9 + (r - 0.5) * 0.1) * step(lmH(room + 31.0), prob) * br * mix(mbPane(fr, rv, rr), 0.6, curt * 0.7), res) * 1.2;
    le *= mix(0.7, mbCov(g.y, 0.45, 0.33, w.y) * mbCov(g.x, 0.5, 0.4, w.x), res);
    le = le * (1.0 - mun * 0.8) + sky;
    if (kind == 1) {
      col = glass; metal = 0.6 - curt * 0.4; rough = 0.12 + curt * 0.4;
      occ = mix(0.8, mix(1.0, 0.6, smoothstep(0.2, 1.0, fr.y)), res);
      // room light spilling onto the recess keeps oblique views in step with LOD1
      emit = le * (1.0 + 0.9 * smoothstep(0.8, 3.5, abs(rv.x) / rv.z + abs(rv.y) / rv.z * 0.5));
    } else {
      // lmU0.x = 1 where coarse slabs and party walls are modelled in front of this surface.
      float built = lmU0.x;
      float sx = rv.x / rv.z, sy = rv.y / rv.z;
      float wall = mbCov(bb, 0.0, 0.025, w.x / 4.0) * (1.0 - built);
      float slabE = mbCov(g.y, 0.0, 0.13, w.y) * (1.0 - built);
      // recess seen past the slab edge and the party wall
      float dep = 2.0 - built * 1.3;
      float hidY = clamp(abs(sy) * dep / 3.0, 0.0, 0.8), hidX = clamp(abs(sx) * dep / (bay * 2.0), 0.0, 0.8);
      float soff = mbCov(g.y, sy > 0.0 ? 1.0 - hidY * 0.5 : hidY * 0.5, hidY * 0.5, w.y);
      float cheek = mbCov(bb, sx > 0.0 ? 1.0 - hidX * 0.5 : hidX * 0.5, hidX * 0.5, w.x / 4.0);
      float recess = max(soff, cheek);
      float plant = mbCov(g.y, 0.2, 0.06, w.y) * mix(0.4, step(0.6, r), res);
      float solid = max(wall, slabE);
      vec3 inner = mix(glass * mix(0.6, mix(0.9, 0.4, fr.y), res), vec3(0.08, 0.1, 0.05), plant);
      inner = mix(inner, vec3(0.2, 0.195, 0.185) * (sy > 0.0 ? 0.8 : 1.3), recess * 0.85);
      col = mix(inner, vec3(0.36, 0.35, 0.33), solid);
      occ = mix(0.75, 1.0, solid);
      metal = mix(0.4, 0.0, max(max(solid, plant), recess)); rough = mix(0.3, 0.65, max(solid, recess));
      emit = le * (1.0 - solid) * (1.0 - plant * 0.6) * (1.0 - 0.7 * recess) * (1.0 + 0.5 * built) + vec3(0.006, 0.007, 0.011) * solid;
    }
  } else if (kind == 3) {
    // Aluminium hull: lozenge panels. uv = (along, around from the west rim).
    vec2 cs = vec2(3.0, 2.6);
    vec2 g = uv / cs;
    vec2 dg = vec2(g.x + g.y, g.x - g.y);
    vec2 w = vec2(max(fw.x / cs.x, fw.y / cs.y) * 1.2);
    vec2 id = floor(dg);
    float res = 1.0 - smoothstep(0.08, 0.35, w.x);
    float seam = max(mbCov(dg.x, 0.0, 0.012, w.x), mbCov(dg.y, 0.0, 0.012, w.x));
    float r = lmH(id * 1.7 + 3.0);
    float macro = lmN(uv * vec2(0.04, 0.1));
    float around = clamp(uv.y / t1.x, 0.0, 1.0), side = abs(around * 2.0 - 1.0);
    float streak = lmN(vec2(uv.x * 1.2, uv.y * 0.15));
    col *= (1.0 + (r - 0.5) * 0.07 * res) * (1.0 - 0.3 * seam) * (0.93 + 0.12 * macro);
    col *= 1.0 - 0.08 * smoothstep(0.5, 0.9, streak);
    rough = 0.42 + 0.15 * macro + 0.08 * (r - 0.5) * res; metal = 0.2;
    bump = (vec2(r, lmH(id + 4.0)) - 0.5) * 0.035 * res;
    occ = mix(0.82, 1.0, side);
    // Floodlight thrown up from fittings on each tower crown, falling off into dark spans between them.
    float hs = uv.x > 390.0 ? 0.0 : uv.x;
    float pool = max(mbBell((hs - 41.3) / 20.0), max(0.9 * mbBell((hs - 147.4) / 18.0), mbBell((hs - 252.0) / 20.0)));
    pool = max(pool, 0.6 * mbBell((hs - 305.0) / 14.0));
    // separate beams from the individual fittings
    float beams = 0.55 + 0.75 * mbBell((fract(hs / 13.0) - 0.5) * 3.2);
    beams = mix(beams, 0.95, smoothstep(3.0, 8.0, px));
    float fromRim = min(uv.y, t1.x - uv.y);
    float graze = exp(-fromRim / 2.0) * (0.08 + 0.9 * pool) * beams;
    float body = (0.02 + 1.2 * pool * beams) * mix(1.2, 0.25, smoothstep(0.4, 1.0, side)) * (0.95 + 0.1 * macro);
    vec3 wash = mbShow(mix(vec3(0.08, 0.17, 1.0), vec3(0.3, 0.4, 1.0), graze * 0.4));
    emit = col * wash * (body * 0.9 + graze * 0.45) * ${f(FLOOD)} * (1.0 - seam * 0.5);
  } else if (kind == 4) {
    // Pale cladding on the end walls. Each wall owns 100 m of uv.x: 0..15 across the wall, 50+ on returns.
    float wid = floor((uv.x + 10.0) / 100.0), wx = uv.x - wid * 100.0;
    float tower = floor(wid / 4.0 + 0.01);
    bool ret = wx > 40.0;
    float a = ret ? (wx - 50.0) * 3.0 + 6.0 : wx;
    vec2 cs = vec2(3.75, 1.5), g = vec2(wx, uv.y) / cs, w = fw / cs;
    float res = 1.0 - smoothstep(0.1, 0.5, max(w.x, w.y));
    float seam = max(mbCov(g.x, 0.0, 0.006, w.x), mbCov(g.y, 0.0, 0.012, w.y));
    float r = lmH(floor(g) + wid * 13.0);
    float macro = lmN(vec2(wx, uv.y) * vec2(0.08, 0.03) + wid * 7.3);
    float streak = smoothstep(0.55, 0.95, lmN(vec2(wx * 1.6 + wid * 20.0, uv.y * 0.05)));
    col *= (1.0 + (r - 0.5) * 0.05 * res) * (1.0 - 0.25 * seam) * (0.93 + 0.12 * macro) * (1.0 - 0.08 * streak);
    col *= mix(0.9, 1.0, smoothstep(0.0, 8.0, uv.y));
    float edge = min(a, 15.0 - a);
    col *= 1.0 + 0.06 * (1.0 - smoothstep(0.0, 0.4 + fw.x, edge));
    rough = 0.55 + 0.2 * macro; metal = 0.05;
    occ = mix(0.8, 1.0, smoothstep(0.0, 10.0, uv.y));
    // Two narrow beams down from fittings under the crown, leaving the middle of the wall dark.
    float down = max(172.0 - uv.y, 0.0), up = max(uv.y, 0.0);
    float v1 = lmH(vec2(wid, 3.1)), v2 = lmH(vec2(wid, 8.7));
    float reach = (tower < 0.5 ? 26.0 : tower < 1.5 ? 20.0 : 30.0) * (0.8 + 0.4 * v2);
    float gain = (tower < 0.5 ? 0.8 : tower < 1.5 ? 0.65 : 0.85) * (0.75 + 0.45 * v1);
    float spread = 1.6 + down * 0.07;
    float c1 = 3.5 + 2.0 * v1, c2 = 11.0 - 1.5 * v2;
    float across = mbBell((a - c1) / spread) + 0.6 * mbBell((a - c2) / spread);
    float topL = exp(-down / reach) * across * gain * 1.2 + 0.012;
    // A broad flood from below carries up the wall, warm at the foot and cool higher up.
    float beams = 0.55 + 0.75 * (mbBell((a - 4.5) / (2.5 + up * 0.1)) + mbBell((a - 10.5) / (2.5 + up * 0.1)));
    float broad = ${nf(NL.wall)} * (0.7 + 0.6 * exp(-up / 50.0)) * mix(beams, 1.0, smoothstep(20.0, 90.0, up)) * (0.85 + 0.3 * v1);
    vec3 wash = mbShow(mix(${nv(NL.footC)}, ${nv(NL.wallC)}, smoothstep(5.0, 70.0, up)));
    float edgeK = 0.65 + 0.35 * smoothstep(0.0, 4.0, edge);
    vec3 L = wash * (topL + broad);
    if (ret) L = wash * (0.01 + 0.6 * broad + 0.35 * gain * exp(-down / reach));
    emit = col * L * edgeK * (1.0 - 0.15 * seam) * ${f(FLOOD)};
  }`;

/** Extra kinds for the towers' own glazing and cladding. */
export const TOWER_CODE2 = /* glsl */`
  } else if (kind == 20) {
    // Atrium glazing. cell = mullion spacing, color2 = frame, relief = depth, glow colour in t3.
    vec2 cs = t1.xy, g = uv / cs, w = fw / cs;
    float frame = max(mbCov(g.x, 0.0, 0.06 / cs.x, w.x), mbCov(g.y, 0.0, 0.06 / cs.y, w.y));
    frame = max(frame, max(mbCov(uv.x / 11.0, 0.0, 0.02, fw.x / 11.0), mbCov(uv.y / 12.0, 0.0, 0.02, fw.y / 12.0)));
    float l = uLmNight < 1.0 ? mbAtriumDay(uv, rv, px, t4.w) : 0.0;
    float fres = pow(1.0 - ndv, 3.0);
    vec3 glass = col * (0.8 + 0.6 * min(l, 1.2));
    col = mix(glass, t2.rgb, frame);
    metal = mix(clamp(0.65 + 0.3 * fres, 0.0, 1.0), 0.3, frame); rough = mix(0.08, 0.4, frame);
    col *= mix(1.0, 0.35, uLmNight); metal *= mix(1.0, 0.4, uLmNight);
    vec3 I = t3.rgb * l * (1.0 - frame);
    if (night > 0.0) emit = ${nv(NL.atrC)} * t3.r * mbAtrium(uv, rv, px, t4.w) * (1.0 - frame) * 1.2 + vec3(0.012, 0.018, 0.03) * (1.0 - frame) + t2.rgb * t3.rgb * 0.05 * frame;
    dayEmit = I * t5.w * (1.0 - fres);
  } else if (kind == 21) {
    // Rooms behind glass. cell = room, fill = panes, relief = depth, glow.lit, glow.floor = ambient.
    vec2 cs = t1.xy, g = uv / cs, w = fw / cs, id = floor(g), fr = fract(g);
    float res = 1.0 - smoothstep(0.25, 0.8, max(w.x, w.y));
    float r = lmH(id + t4.y), r2 = lmH(id + t4.y + 4.0);
    vec2 pg = g * t1.zw, pw = w * t1.zw;
    float pk = t5.y > 0.5 ? 0.4 : 1.0;
    float pier = max(mbCov(g.x, 0.0, min(0.25 / cs.x, 0.3) * pk, w.x), mbCov(g.y, 0.0, 0.3 / cs.y * pk, w.y));
    float mun = max(mbCov(pg.x, 0.0, 0.04 * t1.z / cs.x, pw.x), mbCov(pg.y, 0.0, 0.04 * t1.w / cs.y, pw.y));
    float frame = max(pier, mun * 0.85);
    float lit = min(t4.x * uLmOccupancy, 1.0);
    float hot = res > 0.01 ? (t5.y > 0.5 ? mbCafe(fr, rv, vec3(cs, t4.w), r, px) * 1.6 : mbHotel(fr, rv, vec3(cs, t4.w), r)) : 0.7;
    float blind = t5.y > 0.5 ? 0.0 : step(0.55, r2) * mbCov(g.y, 0.85, 0.15, w.y) * res;
    float nearL = mix(t8.x, 0.35 + 1.0 * fract(r * 7.7) * (t4.x >= 1.0 ? 0.6 : 1.0) + 0.2, step(r, lit)) * mix(hot * 1.2, 0.5, blind);
    float farL = mix(t8.x, 1.0, lit) * 0.8;
    vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.5, 1.0, fract(r2 * 3.1)) * res);
    vec3 I = lc * mix(farL, nearL, res) * (1.0 - frame);
    float fres = pow(1.0 - ndv, 3.0);
    col = mix(col * mix(1.0, 0.8 + 0.35 * hot, res) + blind * 0.04, t2.rgb, frame);
    metal = mix(clamp(t2.w + 0.3 * fres, 0.0, 1.0), 0.3, frame); rough = mix(0.08, 0.45, frame);
    emit = I * (t5.y > 0.5 ? 1.0 : 1.3) + vec3(0.012, 0.018, 0.03) * (1.0 - frame);
    dayEmit = I * t5.w * (1.0 - fres);
  } else if (kind == 22) {
    // Weathered cladding: panels of size cell (0-ish joints via fill.x), flood t3 scaled by per-vertex glow.
    vec2 cs = t1.xy, g = uv / cs, w = fw / cs;
    float res = 1.0 - smoothstep(0.1, 0.6, max(w.x, w.y));
    float seam = t1.z * max(mbCov(g.x, 0.0, 0.012 / cs.x, w.x), mbCov(g.y, 0.0, 0.012 / cs.y, w.y));
    vec2 q = vLmWorld.xz * 0.7 + vLmWorld.y * vec2(0.3, 1.0);
    float macro = lmN(q * 0.35), fine = lmN(q * 4.0);
    float r = lmH(floor(g));
    col *= (0.9 + 0.2 * macro) * (1.0 + (r - 0.5) * 0.1 * res * t1.z) * (1.0 - 0.4 * seam) * (0.96 + 0.08 * fine);
    col *= 1.0 - 0.08 * smoothstep(0.55, 0.95, lmN(vec2(uv.x * 3.0, uv.y * 0.25))) * lmVert;
    rough = t0.x + (macro - 0.5) * 0.25; metal = t0.y;
    emit = t3.rgb * col * (1.0 - 0.5 * seam);
    #if LM_TIER >= 2
    rough += (lmN(q * 9.0) - 0.5) * 0.15;
    #endif
  } else if (kind == 26) {
    // Glass fin. uv = (0 at the glass .. 1 at the tip, height). Catches a little light from lit rooms beside it.
    float lit = step(0.72, lmH(vec2(floor(uv.y / 3.0), floor(vLmWorld.x / 2.0 + vLmWorld.z / 2.0))));
    col *= 0.9 + 0.2 * lmN(vec2(uv.y * 0.05, vLmWorld.z * 0.05));
    float joints = mbCov(uv.y / 3.0, 0.0, 0.02, fw.y / 3.0);
    col *= 1.0 - 0.5 * joints;
    emit = col * t3.rgb + mbWarm(0.5) * lit * 0.05 * (1.0 - 0.7 * uv.x) * (1.0 - smoothstep(0.5, 2.0, px));
`;

/** Kinds for modelled near-view surfaces. lmU0 = (pattern, gain, daylight share or weather, cell x), lmU1.x = cell y. */
export const NEAR_CODE = /* glsl */`
  } else if (kind == 23 || kind == 24) {
    int pat = int(lmU0.x + 0.5);
    vec2 cs = vec2(max(lmU0.w, 0.05), max(lmU1.x, 0.05));
    vec2 g = uv / cs;
    if (pat == 3) g.x += mod(floor(g.y), 2.0) * 0.5;
    vec2 w = fw / cs;
    float res = 1.0 - smoothstep(0.15, 0.7, max(w.x, w.y));
    float r = lmH(floor(g) + 3.0);
    vec2 q = vLmWorld.xz * 0.7 + vLmWorld.y * vec2(0.3, 1.0);
    float macro = lmN(q * 0.4);
    float seam = 0.0;
    if (pat == 1 || pat == 3) { // jointed panels or staggered slabs
      seam = max(mbCov(g.x, 0.0, 0.008 / cs.x, w.x), mbCov(g.y, 0.0, 0.008 / cs.y, w.y));
      col *= (1.0 + (r - 0.5) * 0.1 * res) * (1.0 - 0.45 * seam);
      rough += (r - 0.5) * 0.16 * res;
    } else if (pat == 2) { // timber slats
      seam = mbCov(g.x, 0.0, 0.12, w.x);
      col *= (1.0 + (lmH(vec2(floor(g.x), 1.0)) - 0.5) * 0.3 * res) * (1.0 - 0.7 * seam);
    } else if (pat == 4) { // backlit onyx or alabaster
      float vein = lmN(uv * vec2(1.3, 0.7) + lmN(uv * 2.0) * 1.5);
      col *= 0.55 + 0.9 * vein;
      seam = max(mbCov(g.x, 0.0, 0.01 / cs.x, w.x), mbCov(g.y, 0.0, 0.01 / cs.y, w.y));
      col *= 1.0 - 0.6 * seam;
    } else if (pat == 7) { // abstract canvas
      vec2 a = uv / cs;
      float n1 = lmN(a * 2.2 + floor(a) * 3.0), n2 = lmN(a * vec2(5.0, 1.5) + 4.0);
      vec3 c1 = mix(vec3(0.05, 0.09, 0.12), vec3(0.45, 0.22, 0.08), smoothstep(0.35, 0.65, n1));
      col = mix(c1, vec3(0.6, 0.55, 0.46), smoothstep(0.55, 0.7, n2) * 0.7) * (0.85 + 0.3 * lmN(a * 30.0));
    } else if (pat == 8) { // coffered soffit
      vec2 e = abs(fract(g) - 0.5) * 2.0;
      float rib = smoothstep(0.78, 0.84, max(e.x, e.y));
      float inner = 0.55 + 0.35 * smoothstep(0.8, 0.2, max(e.x, e.y));
      seam = (1.0 - rib) * 0.5;
      col *= mix(0.8, mix(inner, 1.05, rib), res);
      bump = (fract(g) - 0.5) * (1.0 - rib) * smoothstep(0.6, 0.8, max(e.x, e.y)) * res;
    } else if (pat == 5) { // louvres
      seam = mbCov(g.y, 0.0, 0.25, w.y);
      col *= 1.0 - 0.7 * seam;
      bump.y = (fract(g.y) - 0.5) * 0.8 * res;
    } else if (pat == 6) { // foliage mass
      col *= 0.7 + 0.6 * lmN(q * 5.0) * (0.6 + 0.8 * macro);
    }
    #if LM_TIER >= 2
    float grain = lmN(q * 14.0) * (1.0 - smoothstep(0.02, 0.1, px));
    rough += (grain - 0.3) * 0.12;
    #endif
    if (kind == 23) {
      col *= 1.0 + (macro - 0.5) * 0.3 * lmU0.z;
      col *= mix(1.0 - 0.2 * lmU0.z, 1.0, smoothstep(4.0, 6.0, vLmWorld.y));
      // rain streaks on walls, worn and dusty patches on paving, broken-up roughness
      float streakE = smoothstep(0.55, 0.95, lmN(vec2(uv.x * 3.5, uv.y * 0.22))) * lmVert;
      col *= 1.0 - 0.12 * lmU0.z * streakE;
      rough += (lmN(q * 1.7) - 0.5) * 0.2 + (lmN(q * 11.0) - 0.5) * 0.1 * (1.0 - smoothstep(0.02, 0.1, px));
      emit = col * (1.0 - metal * 0.5) * t3.rgb * lmU0.y;
      litK = lmU0.y;
    } else {
      // Interior: vLmInfo.y is the lamp level, vLmColor.a the daylight reaching in.
      // Soft pools from ceiling fittings keep the rooms from reading flat.
      vec2 lp = fract(vLmWorld.xz / 5.0) - 0.5;
      float shapeI = 0.65 + 0.6 * exp(-dot(lp, lp) * 7.0) + 0.15 * cos(vLmWorld.y * 1.4);
      #if LM_TIER >= 2
      // directional shading on furniture and scalloped wall washes
      shapeI *= 0.85 + 0.3 * lmWorldN.y + 0.12 * lmWorldN.x;
      float sc = fract(uv.x / 2.6) - 0.5, sy2 = fract(uv.y / 4.0);
      shapeI *= mix(1.0, 0.75 + 0.6 * exp(-sc * sc / (0.02 + (1.0 - sy2) * 0.15)) * (0.4 + sy2), lmVert);
      #endif
      float I = vLmInfo.y * lmU0.y * shapeI;
      vec3 lc = t3.rgb;
      emit = col * lc * lmU0.y * shapeI * 0.55;
      litK = lmU0.y;
      indoorK = 1.0;
      indoorL = lc * I * 0.8 + vec3(0.85, 0.92, 1.0) * lmU0.z * vLmColor.a * vLmColor.a * 1.6;
      #ifndef SR_LIT
      dayEmit = col * lc * I * 0.25;
      #endif
    }
  } else if (kind == 25) {
    emit = t3.rgb;
    dayEmit = t3.rgb * lmU0.z * vLmInfo.y;
`;
