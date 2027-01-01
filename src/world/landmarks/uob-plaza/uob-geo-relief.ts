// Cladding, relief and frontage of UOB Plaza by day, laid over uob-light-front.ts.
// One tartan of granite panels registered to the openings, deeper recesses, neutral glazing and a shaded undercroft.
import { PIERS, POD, T2 } from './plan';
import { FRONT, G1, G2, MARK, PART } from './uob-geo-plan';

const f = (v: number) => v.toFixed(3);
const CX = (POD.x0 + POD.x1) / 2;

const GF_DEFS = /* glsl */ `
const vec4 GF_GRID = vec4(0.500, 0.050, 0.025, 0.260); // panel joints, tone of spandrel panels, spread between panels, grey courses
const vec4 GF_DEEP = vec4(0.700, 0.600, 0.800, 0.800); // reveal shade, shadow in openings, shadow under ledges, pale surrounds
const vec4 GF_GLASS = vec4(0.900, 0.600, 0.400, 0.600); // glass gain, saturation, spread between panes, sky in panes
const vec4 GF_FORM = vec4(0.180, 0.250, 1.100, 1.100); // extra light, extra shade, near gain, far gain
const vec4 GF_POD = vec4(0.980, 0.300, 0.035, 0.025); // podium gain, shade in upper bays, link radiance, radiance of upper lights
const vec4 GF_STREET = vec4(0.550, 0.800, 0.400, 0.550); // hall gain, lobby one gain, lobby two gain, shade under the podium
const vec4 GF_TONE = vec4(0.030, 0.120, 0.900, 1.300); // warmth, weathering, far share, frost gain
const vec4 GF_X = vec4(1.200, 0.900, 0.500, 0.100); // bow gain, strip gain, transoms, link grid radiance
const vec4 GF_Y = vec4(0.900, 0.650, 1.000, 0.400); // far glass gain, cap gain, frame gain, falloff with height
const vec4 GF_Z = vec4(0.800, 0.200, 0.220, 0.040); // frosted entrance, extra light and shade from afar, far warmth
const vec4 GF_W = vec4(0.300, 0.040, 0.350, 1.100); // shade cast across inside corners, growth of openings from afar, cool shade, pier gain
`;

/** Shared by the opaque and the glass pass. Needs UF_PARS. */
export const GF_COMMON = GF_DEFS + /* glsl */`
// Street glazing over that of uob-light-front.ts.
vec3 gfStreet(vec3 c, vec2 lp, float y, vec2 n, vec3 ray, vec2 fw, bool frost) {
  bool slot = lp.x > 28.0 && lp.x < 86.0 && (abs(lp.x - ${f(PIERS.xw)}) < 1.0 || abs(lp.x - ${f(PIERS.xe)}) < 1.0) && (abs(lp.y - ${f(PIERS.zn)}) < 2.5 || abs(lp.y - ${f(PIERS.zs)}) < 2.5);
  if (slot) return c;
  bool hall = lp.x > 50.0 && lp.x < 88.5;
  bool two = lp.x > 88.5;
  float x = pAlong(lp, n);
  if (hall) {
    // darker glass with a few fittings left bright
    float l = ufL(c);
    float pr = 0.85 + 0.3 * lmH(floor(vec2(x / 2.2, (y - 0.3) / 3.4)) + 9.0);
    return c * mix(GF_STREET.x, 1.0, smoothstep(0.04, 0.1, l) * 0.5) * pr * mix(1.0, 0.6, smoothstep(6.0, 11.5, y));
  }
  float top = two ? ${f(G2.lobby - 1.2)} : ${f(G1.lobby - 0.6)};
  if (two) {
    // deep, nearly neutral glass behind the colonnade of Plaza Two
    vec2 r = pRot(ray.xz);
    vec2 d = clamp(vec2(pAlong(r, n), ray.y) / max(-dot(r, n), 0.3), vec2(-1.6), vec2(1.6));
    vec2 p = vec2(pAlong(lp - vec2(${f(T2[0])}, ${f(T2[1])}), n), y) + d * 2.5;
    vec3 rm = pTex(P_LOBBY, vec2(0.02 + 0.38 * pFold(p.x / 12.0 + n.x), 1.0 - clamp(0.15 + p.y / 11.0, 0.0, 1.0)), fw / 14.0);
    float l = ufL(rm);
    vec3 o = ufSat(rm, 0.5) * vec3(0.95, 1.02, 1.0) * 0.1 * (0.4 + l);
    o += vec3(1.0, 0.88, 0.7) * smoothstep(0.55, 0.85, l) * 0.04;
    o += ufMirror(x, y, ray, n, fw, 0.006) * 0.025;
    c = o * GF_STREET.z * 1.6;
  } else {
    bool front = max(abs(n.x), abs(n.y)) > 0.97 && dot(lp, n) > 20.0;
    vec3 fk = vec3(0.92, 1.06, 0.96) * GF_TONE.w;
    if (frost) c *= fk;
    else {
      c *= GF_STREET.y;
      // the entrance front is frosted down to the doors
      float fz = front ? ufIn(y, 4.6, 20.0, fw.y) * GF_Z.x : 0.0;
      if (fz > 0.0) c = mix(c, ufFrost(lp, y, n, ray, fw) * fk, fz);
    }
  }
  // shade gathers under the head of each opening
  return c * mix(0.55, 1.0, smoothstep(0.0, 2.5, top - y));
}
`;

export const GF_PARS = GF_COMMON + /* glsl */`
vec3 gfTint = vec3(1.0);
float gfK = 1.0;
float gfUnder(float y, float top, float reach) { return y < top ? exp(-(top - y) / reach) : 0.0; }
// Joint at position a within each period. hw and w in periods. Joints keep some weight at street distance.
float gfJ(float x, float a, float hw, float w) {
  float h = max(hw, min(w * 0.3, hw * 2.2));
  return fCov(x, a - h, a + h, w) * mix(1.0, hw / h, 0.6);
}
// Separation of facets and overall tone. Returns the gain and sets gfTint.
float gfForm(vec2 n, float ny, float farK, float share) {
  float wk = (1.0 - smoothstep(0.5, 0.8, abs(ny))) * ufDay();
  float sd = ufSide(n) * wk;
  vec2 fs = mix(GF_FORM.xy, GF_Z.yz, farK) * share;
  float wm = mix(GF_TONE.x, GF_Z.w, farK) * ufDay();
  gfTint = vec3(1.0 + wm, 1.0, 1.0 - wm * 1.3) * mix(vec3(1.0), vec3(0.94, 0.99, 1.07), GF_W.z * max(-sd, 0.0));
  return (sd > 0.0 ? 1.0 + fs.x * sd : 1.0 + fs.y * sd) * mix(1.0, mix(GF_FORM.z, GF_FORM.w, farK), ufDay());
}
`;

/** Runs in the layout, so openings drawn in the shader grow by day only. */
export const GF_LAYOUT = /* glsl */`
if (uLmNight < 0.5 && fTag > 10.5 && fTag < 14.5 && lmU0.x < 0.5 && fill.y > 0.1) fill = min(fill + GF_W.y * vec2(1.0, 0.6), vec2(0.85));
`;

/** Drop the earlier, unregistered joint grids and courses from the daylight layers, and skip work that ends up hidden. */
export function gfRetune(src: string) {
  let s = src;
  const swap = (a: string | RegExp, b: string) => {
    const t = s.replace(a, () => b);
    if (t === s) throw new Error('uob-geo-relief: no match for ' + a);
    s = t;
  };
  if (s.includes('UL_JOINT =')) {
    swap(/const float UL_JOINT = [^;]*;/, 'const float UL_JOINT = 0.0;');
    swap(/const float UL_COURSE = [^;]*;/, 'const float UL_COURSE = 0.0;');
    swap(/const float UF_COURSE = [^;]*;/, 'const float UF_COURSE = 0.0;');
    swap(/const float UF_JOINT = [^;]*;/, 'const float UF_JOINT = 0.0;');
  } else if (s.includes('tex = mix(tex, 1.45, pick * outer * 0.6);')) {
    swap('if (uPOn > 0.5) {', 'if (uPOn > 0.5 && !(deep && cov >= 1.0)) {');
    swap('if (stoneF && ndl > 0.02) {', 'if (stoneF && ndl > 0.02 && gK > 0.0) {');
    swap('// ---- glass', 'if (gK > 0.0 || strip) {');
    swap('  if (strip) {\n', '  }\n  if (strip) {\n');
    swap('if (stoneF && !jamb && fill.y > 0.1) {', 'if (stoneF && !jamb && fill.y > 0.1 && ulG > 0.0) {');
    const link = `y < ${f(POD.top)} && y > ${f(POD.soffit - 0.5)}) {`;
    swap('} else if (' + link, '} else if (ufW < 1.0 && ' + link);
    swap('ufC = ufClear(lp, y, n, ray, fw);', 'if (lp.x <= 88.5) ufC = ufClear(lp, y, n, ray, fw);');
    swap('tex = mix(tex, 1.45, pick * outer * 0.6);', '');
    swap(/if \(abs\(gFam - 15\.0\) < 0\.5 && y < 21\.0\) tex \*=[^;]*;/, '');
    swap('tex *= 1.0 - 0.18 * sur * UL_RECESS;', 'tex *= 1.0 - 0.1 * sur * UL_RECESS;');
  } else if (s.includes('ufC = ufClear(lp,')) {
    swap('ufC = ufClear(lp,', 'if (lp.x <= 88.5) ufC = ufClear(lp,');
  }
  return s;
}

export const GF_POST = /* glsl */`
if (ufW > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  vec3 ray = normalize(vLmWorld - cameraPosition);
  if (t4.x > 0.5) {
    ufC = gfStreet(ufC, lp, mod(y, 12.0), n, ray, fw, false);
  } else {
    bool jamb = lmU0.y > 0.5;
    bool pod = abs(gFam - 15.0) < 0.5;
    bool tower = gFam > 10.5 && !pod;
    bool strip = abs(gFam - 18.0) < 0.5;
    bool stoneF = t0.y < 0.2;
    bool open = stoneF && fill.y > 0.1 && !jamb;
    float part = gFam > 10.5 && lmU1.z > 10.0 ? floor(lmU1.z - 10.0 + 0.5) : 0.0;
    float along = pAlong(lp, n);
    float res = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y));
    float farK = ufFar();
    float amt = tower ? mix(1.0, GF_TONE.z, farK) : 1.0;
    float sd = ufSide(n), fm = ufForm(n);
    vec2 key = ufKey();
    vec3 tgW = inverseTransformDirection(lmTg, viewMatrix);
    float toKey = dot(pRot(tgW.xz), key);
    float k = 1.0;
    bool upper = pod && open && cell.y < 6.0;

    // pale surrounds on a few windows
    float pick = 0.0;
    if (open) {
      if (pod) pick = cell.y > 8.0 ? step(abs(mod(id.x, 15.0) - 1.5), 1.0) + step(abs(mod(id.x, 15.0) - 12.5), 1.0) : 0.0;
      else {
        float blk = floor(id.y / 11.0), at = 2.0 + floor(lmH(vec2(blk, side)) * 7.0);
        pick = cell.y < 6.0 ? step(abs(mod(id.y, 11.0) - at), 0.5) * step(0.5, mod(id.x, 2.0)) * step(lmH(vec2(blk, side + 4.0)), 0.6) : 0.0;
      }
    }

    // ---- glazing
    if (open && (ulG > 0.0 || upper)) {
      float h1 = lmH(sid + 71.0), h2 = lmH(grp + 83.0);
      float gk = mix(GF_GLASS.x, GF_GLASS.x * GF_Y.x, farK);
      // runs of panes that catch the sky
      float sky = smoothstep(0.6, 0.95, h2 * 0.7 + h1 * 0.3) * GF_GLASS.w;
      gk *= 1.0 + (h1 - 0.5) * GF_GLASS.z * res + sky * 1.4 * res;
      // shadow thrown by the head and the jamb toward the key
      float head = pane.y - pm.y, sideD = toKey > 0.0 ? pane.x - pm.x : pm.x;
      float sh = mix(0.45, 1.0, smoothstep(0.15, 0.75, head)) * mix(0.6, 1.0, smoothstep(0.05, 0.45, sideD));
      gk *= mix(1.0, mix(0.88, sh, res), GF_DEEP.y);
      // transom low in each pane
      if (cell.y < 6.0 || pod) {
        float tr = fIn(pf.y, 0.22, 0.26, fw.y / pane.y) * res * GF_X.z;
        gk *= (1.0 - 0.5 * tr) * (pf.y < 0.24 ? 1.0 - 0.3 * res * GF_X.z : 1.0);
      }
      if (upper) gk *= 1.0 - 0.4 * GF_POD.y;
      ufGK *= mix(1.0, gk, amt);
      ufGS *= mix(1.0, GF_GLASS.y, amt);
      if (upper) {
        // narrow lights flanking each window of the top floor
        float dx = abs(f.x - 0.5);
        float sl = fIn(dx, fill.x * 0.5 + 0.05, fill.x * 0.5 + 0.16, w.x) * fIn(pm.y, 0.0, pane.y, fw.y);
        ufG = vec3(0.9, 1.0, 1.08) * GF_POD.w * mix(1.0, fm / 1.4, 0.5) * mix(1.1, 0.6, pf.y);
        ufGM = sl * ufW;
        ulG = max(ulG, sl * ufW);
      }
    }
    if (strip) { ufGK *= mix(1.0, GF_X.y, amt); ufGS *= mix(1.0, GF_GLASS.y, amt); }
    if (gFam < 0.5 && !stoneF && abs(lmWorldN.y) < 0.6) {
      float bx = (lp.x - ${f(CX)}) / ${f(FRONT.bow)};
      if (abs(bx) < 1.05 && y > ${f(POD.top)} && y < ${f(POD.upper)}) {
        ufG *= GF_X.x * mix(0.6, 1.0, smoothstep(0.0, 1.0, ${f(POD.top + 3.9)} - y));
      } else if (y < ${f(FRONT.link + 0.1)} && y > ${f(POD.soffit - 0.5)}) {
        // glazed links: grey panes in a fine grid, three storeys between slab edges
        float rf = mix(1.0, ufSky(along, y * 3.0, ray, n, 50.0), 0.7);
        const float ST = ${f((FRONT.link - POD.soffit) / 3)};
        float fy = (y - ${f(POD.soffit)}) / ST;
        vec2 lc = vec2(along / 1.2, fy * 3.0), lw = fw / vec2(1.2, ST / 3.0);
        float pr = 0.8 + 0.4 * lmH(floor(lc) + 4.0);
        float gr = max(gfJ(lc.x, 0.0, 0.035, lw.x), gfJ(lc.y, 0.0, 0.03, lw.y));
        float slab = fCov(fy, -0.04, 0.04, fw.y / ST);
        float sideK = mix(1.0, fm / 1.4, 0.6);
        vec3 gc = vec3(0.92, 1.0, 1.06) * GF_POD.z * rf * mix(1.0, pr, res) * sideK * mix(1.2, 0.75, fract(fy));
        ufG = mix(gc, vec3(1.0, 1.0, 0.98) * GF_X.w * sideK, max(slab, gr * 0.7));
        ufGM = ufW; ulG = mix(ulG, 1.0, ufW);
      }
    }

    // ---- stone
    if (stoneF && ulG < 1.0) {
      float tex = 1.0;
      if (jamb) {
        tex = lmWorldN.y < -0.5 ? 0.6 : lmWorldN.y > 0.5 ? 1.15 : 0.8 + 0.3 * sd;
        // reveals darken toward the glass
        tex *= 0.8 + 0.3 * clamp((vLmColor.a - 0.6) / 0.4, 0.0, 1.0);
        tex = mix(1.0, tex, GF_DEEP.x);
        if (pod && cell.y > 8.0) {
          float q = mod(floor(g.x + 0.0), 15.0);
          if (abs(q - 1.5) < 1.0 || abs(q - 12.5) < 1.0) tex = mix(tex, 1.6, GF_DEEP.w * 0.8);
        }
      } else if (open) {
        vec2 hw = vec2(0.03) / cell, hi = lo + fill;
        float bh = (pod ? 0.42 : 0.38) / cell.y;
        float span = 1.0 - fill.y - 2.0 * bh;
        float jr = 1.0 - smoothstep(0.2, 0.6, max(w.x, w.y));
        if (jr > 0.0) {
          // joints run on from the jambs and split each spandrel
          float jx = max(max(gfJ(g.x, lo.x, hw.x, w.x), gfJ(g.x, hi.x, hw.x, w.x)), gfJ(g.x, 0.5, hw.x, w.x));
          float jy, rows;
          jy = max(gfJ(g.y, lo.y - bh, hw.y, w.y), gfJ(g.y, hi.y + bh, hw.y, w.y));
          if (pod && cell.y > 6.0) {
            rows = 4.0;
            jy = max(jy, max(gfJ(g.y, hi.y + bh + span / 3.0, hw.y, w.y), gfJ(g.y, hi.y + bh + span * 2.0 / 3.0, hw.y, w.y)));
          } else {
            rows = 2.0;
            jy = max(jy, 0.6 * gfJ(g.y, hi.y + bh + span * 0.5, hw.y, w.y));
          }
          tex *= 1.0 - GF_GRID.x * max(jx, jy) * jr;
          vec2 pid = vec2(id.x * 4.0 + step(lo.x, f.x) + step(0.5, f.x) + step(hi.x, f.x), floor((g.y - lo.y + bh) * rows));
          tex *= 1.0 + (lmH(pid + side + 19.0) - 0.5) * 2.0 * GF_GRID.z * jr;
        }
        // spandrel panels between storeys sit a shade off the piers
        tex *= 1.0 - GF_GRID.y * gx;
        // grey courses along sill and head
        if (!upper) tex *= 1.0 - GF_GRID.w * max(fCov(g.y, lo.y - bh, lo.y, w.y), fCov(g.y, hi.y, hi.y + bh, w.y));
        // rain runs below sills
        if (gx * res > 0.0 && GF_TONE.y > 0.0) {
          float under = fract(lo.y - g.y) * cell.y;
          if (under < 9.0) {
            float wk = lmH(vec2(id.x, floor(g.y - lo.y)) + side + 41.0);
            float runs = smoothstep(0.45, 0.85, uRuns(uv * vec2(0.6, 0.8) + side)) * exp(-under / (0.6 + 1.6 * wk)) * gx * res;
            tex *= 1.0 - GF_TONE.y * runs;
          }
        }
        if (pick > 0.0) {
          vec2 fe = vec2(0.24) / cell;
          float outer = fCov(g.x, lo.x - fe.x, hi.x + fe.x, w.x) * fCov(g.y, lo.y - fe.y, hi.y + fe.y, w.y);
          tex = mix(tex, 1.0 + 0.6 * GF_DEEP.w, outer);
        }
        if (upper) {
          // the wall between pilasters lies in shade
          float bayK = fCov(g.x, 0.05, 0.95, w.x) * fIn(y, ${f(POD.top + 0.8)}, ${f(POD.upper - 0.8)}, fw.y);
          k *= 1.0 - GF_POD.y * bayK;
        }
        tex = mix(tex, 1.0 - 0.25 * GF_DEEP.x, cov);
      } else if (abs(lmWorldN.y) < 0.5 && part != ${f(PART.bow)} && part != ${f(PART.cap)}) {
        vec2 jc = vec2(1.4, 1.3), jg = vec2(along, y) / jc, jw = fw / jc;
        float jr = 1.0 - smoothstep(0.25, 0.7, max(jw.x, jw.y));
        if (jr > 0.0) {
          float j = max(gfJ(jg.x, 0.0, 0.03 / jc.x, jw.x), part == ${f(PART.trim)} ? 0.0 : gfJ(jg.y, 0.0, 0.03 / jc.y, jw.y));
          tex *= (1.0 - GF_GRID.x * j * jr) * (1.0 + (lmH(floor(jg) + 5.0) - 0.5) * 2.0 * GF_GRID.z * jr);
        }
      }
      if (part == ${f(PART.cap)}) tex *= GF_Y.y;
      if (part == ${f(PART.trim)} && lmWorldN.y < -0.5) tex *= 0.7;
      ulA *= mix(1.0, tex, amt * ufW);
    }

    // ---- form
    if (tower && gFam < 15.5 && !jamb) {
      UlF F = ulFace(lp, n, y);
      float cs;
      if (F.two < 0.5) cs = max(max(gfUnder(y, ${f(G1.base - 0.3)}, 1.1), gfUnder(y, ${f(G1.bay - 0.5)}, 2.0)), max(gfUnder(y, ${f(G1.s1 - 0.5)}, 2.0), gfUnder(y, ${f(G1.d1 - 0.5)}, 2.0)));
      else cs = max(gfUnder(y, ${f(G2.base - 0.3)}, 1.1), max(gfUnder(y, ${f(G2.oct - 0.5)}, 2.0), gfUnder(y, ${f(G2.d - 0.5)}, 2.0)));
      k *= 1.0 - 0.45 * cs * GF_DEEP.z;
      // shade thrown across an inside corner by the facet toward the key
      if (F.fold < 8.9 && GF_W.x > 0.0) {
        vec2 r = lp - F.two * vec2(${f(T2[0])}, ${f(T2[1])});
        vec2 sg = sign(r);
        bool sw = abs(r.x) < abs(r.y);
        vec2 s2 = sw ? (key * sg).yx : key * sg;
        vec2 toC = F.kind == 0.0 ? vec2(0.0, -1.0) : F.kind == 1.0 ? vec2(-0.7071, 0.7071) : vec2(-1.0, 0.0);
        vec2 nn = sw ? (n * sg).yx : n * sg;
        float tc = dot(s2, toC), tn = max(dot(s2, nn), 0.3);
        if (tc > 0.0) {
          float len = min((F.two < 0.5 && F.tier < 0.5 ? 5.0 : 4.0) * tc / tn, 10.0);
          k *= 1.0 - GF_W.x * ufDay() * (1.0 - smoothstep(len - 1.0, len + 1.0, F.fold));
        }
      }
      if (F.two < 0.5 && F.kind == 2.0 && y > ${f(G1.lobby)} && y < 16.0 && fill.y < 0.1) {
        // vents in the band over the lobby
        float t = min(abs(lp.x), abs(lp.y));
        float v = fCov(t / 2.96 + 0.5, 0.42, 0.58, fw.x / 2.96) * fIn(y, 14.4, 14.85, fw.y);
        ulA *= 1.0 - 0.65 * v * ufW;
      }
    }
    if (pod) {
      k *= GF_POD.x;
      if (part == 0.0) {
        float cs = max(gfUnder(y, ${f(POD.top - 0.45)}, 0.8), gfUnder(y, ${f(POD.upper - 0.8)}, 0.8));
        k *= 1.0 - 0.5 * cs * GF_DEEP.z;
        // shade gathered over the foot course and under the bowed bay
        if (y < ${f(POD.top)}) {
          k *= 1.0 - 0.2 * GF_DEEP.z * fIn(y, ${f(POD.soffit + 0.7)}, ${f(POD.soffit + 1.0)}, fw.y);
          float bx = abs(lp.x - ${f(CX)}) / ${f(FRONT.bow)};
          if (bx < 1.0 && open) k *= 1.0 - 0.4 * GF_DEEP.z * (1.0 - smoothstep(0.5, 1.0, bx)) * gfUnder(y, ${f(POD.top - 0.6)}, 1.6);
        }
      }
      if (part == ${f(PART.screen)}) k *= mix(0.7, 0.95, smoothstep(${f(POD.upper)}, ${f(FRONT.screen)}, y));
      if (part == ${f(PART.bow)}) {
        float bx = (lp.x - ${f(CX)}) / ${f(FRONT.bow)};
        k *= 1.0 + 0.2 * bx * sign(key.x) - 0.2 * bx * bx;
        if (lmWorldN.y < -0.3) k *= 0.65;
      }
    }
    k *= 1.0 - 0.15 * GF_Y.w * (1.0 - smoothstep(10.0, 60.0, y));
    gfK = mix(1.0, k, amt) * gfForm(n, lmWorldN.y, farK, jamb ? 0.5 : 1.0);
  }
}
`;

export const GF_REST = /* glsl */`
if (ufW > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = hgt, inP = ufUnder(lp);
  vec2 dp = vec2(min(abs(lp.x - ${f(PIERS.xw)}), abs(lp.x - ${f(PIERS.xe)})), min(abs(lp.y - ${f(PIERS.zn)}), abs(lp.y - ${f(PIERS.zs)})));
  bool pier = dp.x < ${f(PIERS.hw + 0.2)} && dp.y < ${f(PIERS.hd + 0.2)} && y < ${f(POD.soffit + 0.1)};
  float under = y < ${f(POD.soffit + 0.05)} ? smoothstep(-1.0, 5.0, inP) : 0.0;
  float mark = lmU1.x;
  if (kind > 4.5 && kind < 5.5) {
    if (!pier) ufC = gfStreet(ufC, lp, y, n, normalize(vLmWorld - cameraPosition), qw, true);
  } else if (ufR > 0.0) {
    // soffit and beams
    ufC *= 1.0 - GF_STREET.w * (mark == ${f(MARK.beam)} ? 0.7 : 1.0) * smoothstep(-1.5, 2.0, inP);
    if (mark == ${f(MARK.beam)} && lmWorldN.y > -0.5) ufC *= 1.3;
  } else if (ulMix > 0.0) {
    float k = 1.0;
    if (pier) {
      k = GF_W.w * (1.0 - 0.35 * GF_DEEP.z * gfUnder(y, ${f(POD.soffit - 0.9)}, 0.8));
    } else if (mark == ${f(MARK.column)}) {
      k = 0.9;
    } else {
      k *= 1.0 - GF_STREET.w * under;
      if (lmWorldN.y < -0.5) k *= 0.7;
      float top = lp.x > 88.5 ? ${f(G2.lobby)} : ${f(G1.lobby)};
      if (inP < -1.0 && y < top) k *= 1.0 - 0.3 * GF_DEEP.z * gfUnder(y, top, 1.5);
    }
    if (wallK > 0.5 && lmU0.z > 0.0) {
      vec2 jc = vec2(1.3, 1.3), jg = vec2(pAlong(lp, n), y - 0.6) / jc, jw = qw / jc;
      float j = max(gfJ(jg.x, 0.0, 0.03 / jc.x, jw.x), gfJ(jg.y, 0.0, 0.03 / jc.y, jw.y));
      float course = fCov((y - 0.6) / 2.6, 0.0, 0.13, qw.y / 2.6) * step(1.0, y);
      ulA *= mix(1.0, (1.0 - 0.8 * GF_GRID.x * j * (1.0 - smoothstep(0.25, 0.7, max(jw.x, jw.y)))) * (1.0 - 0.8 * GF_GRID.w * course), ufW);
    }
    gfK = k * gfForm(n, lmWorldN.y, ufFar(), 0.7);
  } else if (kind > 0.5 && kind < 1.5) {
    ufM *= mix(1.0, mix(1.0, GF_Y.z, step(y, 14.0)) * (1.0 - GF_STREET.w * under), ufW);
  } else if (kind > 3.5 && kind < 4.5) {
    ufM *= mix(1.0, 1.0 - GF_STREET.w * smoothstep(-2.0, 6.0, inP), ufW);
  }
}
`;

export const GF_LIT = /* glsl */`
if (ufW > 0.0 && ulMix > 0.0 && ufR < 1.0) {
  vec3 m = mix(vec3(1.0), mix(gfTint * gfK, vec3(mix(1.0, gfK, 0.3)), ulG), ufW);
  reflectedLight.directDiffuse *= m; reflectedLight.indirectDiffuse *= m;
}
`;

export const GF_GLASS = /* glsl */`
if (ufR > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  ufC = gfStreet(ufC, lp, vLmWorld.y - 4.0, n, normalize(vLmWorld - cameraPosition), max(fwidth(vLmUv), vec2(1e-3)), false);
}
`;
