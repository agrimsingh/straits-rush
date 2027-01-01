import { extendUber } from '../_kit/kit';
import { BAY_PARS, BAY_PODIUM_CODE, BAY_PODIUM_LIT } from './baylook';
import { RL_PODIUM_CODE, RL_PODIUM_PARS, rlPodiumLit, rlUniforms } from './mbs-race-light';
import { RB_CODE, RB_OUT, RB_PARS, rbLit, rbUniforms } from './mbs-race-rebuild-look';
import { NL, nf } from './nightlook';
import { PHOTO_LIT, PHOTO_PARS, photoUniforms, PODIUM_PHOTO, PODIUM_PHOTO_PARS } from './photo';
import { INTERIOR_CODE, INTERIOR_OUT } from './podium-interior';

// Pattern ids, carried in the unused `shift` field of plain surfaces. 0 keeps the kit's own shading.
export const K = { lit: 1, shop: 2, atrium: 3, portal: 4, roof: 5, truss: 6, dome: 7, crystal: 8, screen: 9, soffit: 10, clad: 11, vault: 12, board: 13, pave: 15, inside: 16, lamp: 17, pane: 18, frit: 19, artwall: 14 };

// Overall night exposure for the podium, tuned against the game renderer at 20:00.
const NIGHT_GAIN = 1.0;

export const uber = extendUber({
  id: 'mbs-podium',
  uniforms: { ...photoUniforms, ...rlUniforms, ...rbUniforms },
  pars: /* glsl */`
// Filtered periodic line of half width hw around integers of x; keeps its energy when subpixel.
float pdRep(float x, float hw, float w) {
  w = max(w, 1e-4);
  return mix(lmBand(fract(x + 0.5), 0.5, hw, w), hw * 2.0, smoothstep(0.2, 0.6, w));
}
float pdBox(vec2 p, vec2 c, vec2 h, vec2 w) { return lmBand(p.x, c.x, h.x, w.x) * lmBand(p.y, c.y, h.y, w.y); }
// Parallax room. Returns hit coords in 0..1 and face: 0 back, 1 ceiling, 2 floor, 3 side.
vec4 pdRoom(vec2 p, vec3 r, vec3 size) {
  vec3 o = vec3(clamp(p, 0.0, 1.0) * size.xy, 0.0);
  vec3 d = vec3(abs(r.x) < 1e-4 ? 1e-4 : r.x, abs(r.y) < 1e-4 ? 1e-4 : r.y, max(r.z, 0.05));
  vec3 e = vec3(d.x > 0.0 ? size.x : 0.0, d.y > 0.0 ? size.y : 0.0, size.z);
  vec3 t = (e - o) / d;
  float tm = min(t.x, min(t.y, t.z));
  float f = tm == t.z ? 0.0 : (tm == t.y ? (d.y > 0.0 ? 1.0 : 2.0) : 3.0);
  return vec4((o + d * tm) / size, f);
}
// Warm to neutral lamp colours.
vec3 pdTemp(float t) {
  vec3 c = mix(mix(vec3(1.0, 0.46, 0.18), vec3(1.0, 0.55, 0.24), uLmNight), mix(vec3(1.0, 0.64, 0.34), vec3(1.0, 0.7, 0.42), uLmNight), smoothstep(0.0, 0.6, t));
  return mix(c, vec3(0.85, 0.82, 0.78), smoothstep(0.6, 1.0, t));
}
// Soft shoulder that keeps highlights from clipping to white.
vec3 pdTone(vec3 c) { float m = max(c.r, max(c.g, c.b)); return c / (1.0 + m * 0.6); }
vec3 pdPost = vec3(1.0), pdFill = vec3(1.0);
${BAY_PARS}${PHOTO_PARS}${PODIUM_PHOTO_PARS}${RL_PODIUM_PARS}${RB_PARS}vec3 pdShow(vec3 c) { return mix(c, uLmShow.rgb * max(c.r, max(c.g, c.b)), uLmShow.a); }
// Soft blob grid used for downlights.
float pdDots(vec2 p, vec2 pitch, float r, float w) {
  vec2 q = (fract(p / pitch) - 0.5) * pitch;
  float avg = min(1.0, 3.14 * r * r / (pitch.x * pitch.y));
  return mix(1.0 - smoothstep(r - w, r + w, length(q)), avg, smoothstep(0.15, 0.6, w / min(pitch.x, pitch.y)));
}
`,
  code: /* glsl */`
  int kind = int(t5.x + 0.5);
  // Pull the flat dusk ambient down so authored light carries the form.
  float dusk = smoothstep(0.2, 0.8, uLmNight) * 0.5;
  #ifdef SR_LIT
  srSkyVis *= 1.0 - dusk;
  #else
  diffuseColor.rgb *= kind == 0 ? 1.0 - dusk : 1.0;
  #endif
  if (kind == 0) {
  } else {
  vec2 uv = vLmUv;
  vec2 fw = max(vec2(length(vec2(dFdx(uv.x), dFdy(uv.x))), length(vec2(dFdx(uv.y), dFdy(uv.y)))), vec2(1e-4));
  float px = max(fw.x, fw.y);
  float night = uLmNight * uLmGlow * ${NIGHT_GAIN.toFixed(2)};
  float gain = vLmInfo.y;
  float yW = vLmWorld.y - 4.0;
  vec3 V = normalize(vViewPosition);
  float ndv = clamp(dot(V, lmN0), 0.0, 1.0);
  vec3 rv = vec3(dot(-V, lmTg), dot(-V, lmBt), max(ndv, 0.14));
  vec2 slope = rv.xy / rv.z;
  float fres = pow(1.0 - ndv, 3.0);
  vec3 col = vLmColor.rgb;
  vec3 emit = vec3(0.0), inside = vec3(0.0);
  float rough = t0.x, metal = t0.y, glassK = 0.0, occ = 1.0;
  vec2 bump = vec2(0.0);
  float probe = 0.0;
  #if defined(SR_BAKE_API) && defined(SR_LIT)
  probe = srProbeCover(vLmWorld);
  #endif
  vec3 dimGlass = vec3(0.008, 0.012, 0.022) * (1.0 - 0.7 * probe);
  float fine = 1.0 - smoothstep(0.03, 0.2, px);
  float mid = 1.0 - smoothstep(0.15, 0.9, px);

  if (kind == 1 || kind == 11) {
    // Opaque cladding. cell = panel size (0 = none). glow: fixture light from v = base fading over reach.
    // fill.x = fixture spacing along u (0 = continuous), fill.y = grime at the foot.
    float macro = lmN(vLmWorld.xz * 0.09 + vLmWorld.y * 0.05) * 0.6 + lmN(uv * 0.7) * 0.4;
    col *= 0.93 + 0.12 * macro;
    rough += (macro - 0.5) * 0.18;
    if (t1.x > 0.01) {
      vec2 g = uv / t1.xy;
      float seam = max(pdRep(g.x, 0.012 / t1.x, fw.x / t1.x), pdRep(g.y, 0.012 / t1.y, fw.y / t1.y));
      float r = lmH(floor(g) + 3.0);
      col *= (1.0 - 0.4 * seam) * (1.0 + (r - 0.5) * (t0.y > 0.15 ? 0.3 : 0.08) * mid);
      rough += (r - 0.5) * 0.1;
    }
    // rain streaks hanging below each horizontal joint
    float streak = lmN(vec2(uv.x * 3.1, uv.y * 0.18));
    float below = t1.x > 0.01 ? mix(0.4, 1.0, fract(uv.y / t1.y)) : 1.0;
    col *= 1.0 - t4.z * 0.4 * smoothstep(0.5, 0.95, streak) * lmVert * below;
    rough += (lmN(uv * 6.0) - 0.5) * 0.12 * fine;
    #if LM_TIER >= 2
    if (t1.x > 0.01) {
      vec2 e = (fract(uv / t1.xy) - 0.5) * t1.xy, d2e = t1.xy * 0.5 - abs(e);
      float bev = (1.0 - smoothstep(0.0, 0.03, min(d2e.x, d2e.y))) * fine;
      bump = (d2e.x < d2e.y ? vec2(sign(e.x), 0.0) : vec2(0.0, sign(e.y))) * bev * 0.4;
    }
    #endif
    col *= mix(1.0 - 0.3 * t1.w, 1.0, smoothstep(0.2, 1.8, yW));
    float slot = 0.0;
    if (kind == 11) {
      // Staggered slot windows in the expo cladding.
      vec2 cs = vec2(9.0, 4.2), g = uv / cs;
      g.x += lmH(vec2(floor(g.y), 5.0)) * 3.0;
      vec2 id = floor(g), f = fract(g) * cs;
      float r = lmH(id + 1.7);
      slot = pdBox(f, vec2(4.5, 2.2), vec2(1.6 + 2.2 * fract(r * 7.0), 0.75), fw) * step(0.55, r) * step(7.0, uv.y);
      vec3 sl = pdTemp(0.55 + 0.4 * fract(r * 3.0)) * step(0.4, fract(r * 13.0)) * (0.25 + 0.5 * fract(r * 29.0));
      sl *= 0.5 + 0.7 * smoothstep(1.4, 3.0, f.y);
      emit += (sl * (1.0 - pdRep(uv.x / 1.5, 0.04, fw.x / 1.5)) + dimGlass) * slot;
    }
    float lv = abs((t4.w > 0.5 ? yW : uv.y) - t5.y); // relief > 0.5: light distance in world height
    float d = lv / max(t5.z, 0.1);
    float fall = t8.x + exp(-d * 1.6);
    if (t1.z > 0.01) {
      // scalloped pools around each fixture
      float q = (fract(uv.x / t1.z) - 0.5) * t1.z;
      float spread = 0.8 + lv * 0.45;
      fall = t8.x + exp(-d * 1.6) * (0.25 + 1.1 * exp(-q * q / (spread * spread)));
    }
    emit += t3.rgb * col * fall * (1.0 - slot) * gain;
    col = mix(col, t2.rgb, slot) * (1.0 - lmU0.x * uLmNight);
    metal = mix(metal, 0.6, slot); rough = mix(rough, 0.1, slot);
  } else if (kind == 2) {
    // Shopfronts. uv.x in metres along the front, uv.y 0..cell.y. One tenancy spans 1-3 bays of cell.x.
    float H = t1.y, bay = t1.x;
    float bx = uv.x / bay;
    // pair bays irregularly into tenancies
    float grp = floor(bx / 3.0);
    float gsel = lmH(vec2(grp, t4.y));
    float inG = bx - grp * 3.0;
    float split = gsel < 0.35 ? 3.0 : gsel < 0.7 ? 2.0 : 1.0;
    float sub = inG < split ? 0.0 : 1.0;
    float x0 = sub > 0.5 ? split : 0.0, wid = (sub > 0.5 ? 3.0 - split : split) * bay;
    vec2 id = vec2(grp * 2.0 + sub, t4.y + floor(vLmInfo.z + 0.5));
    float r = lmH(id), r2 = lmH(id + 17.3), r3 = lmH(id + 41.1);
    vec2 m = vec2((inG - x0) * bay, uv.y);
    float zone = lmN(vec2(uv.x / 45.0, t4.y));
    float on = step(r, t4.x * (0.7 + 0.6 * zone));
    float br = mix(0.04, 0.25 + 1.3 * r3 * r3, on);
    vec3 lamp = pdTemp(r2 < 0.85 ? r2 * 0.6 : 0.8 + (r2 - 0.85));
    int style = int(floor(fract(r2 * 7.31 + r * 3.7) * 4.0)); // 0 dining, 1 boutique, 2 bar, 3 lounge
    float aa = 1.0 - smoothstep(0.5, 1.6, px);
    float dep = 7.0 + 5.0 * r3;
    vec3 I = lamp * 0.42;
    if (aa > 0.0) {
      vec4 h = pdRoom(m / vec2(wid, H), rv, vec3(wid, H, dep));
      vec3 hm = h.xyz * vec3(wid, H, dep);
      float u = h.w == 3.0 ? hm.z : hm.x;
      float fade = 1.0 - 0.5 * h.z;
      vec3 c;
      if (h.w == 1.0) {
        float dots = style == 1 ? pdRep(hm.x / 2.4, 0.06, 0.03) : pdDots(hm.xz, vec2(1.6), 0.13, 0.05 + px);
        c = lamp * ((style == 2 ? 0.12 : 0.4) * fade + dots * 2.2 * fade);
      } else if (h.w == 2.0) {
        c = lamp * vec3(0.9, 0.8, 0.7) * (0.22 + 0.2 * lmN(hm.xz * 0.8)) * fade;
      } else {
        float wallL = (h.w == 0.0 ? 0.75 : 0.5) * (0.45 + 0.75 * smoothstep(0.0, H, hm.y)) * (h.w == 0.0 ? 0.8 : fade);
        float bayU = u / 2.2, cb = lmH(vec2(floor(bayU), id.x));
        float fu = fract(bayU);
        if (style == 0) { // dining: timber slats, warm niches
          c = lamp * vec3(1.0, 0.82, 0.62) * wallL * (0.8 + 0.3 * pdRep(u / 0.3, 0.2, 0.1));
          c += lamp * 0.9 * lmBand(fu, 0.5, 0.3, 0.03) * lmBand(hm.y, 2.0, 0.7, 0.05) * step(0.5, cb);
        } else if (style == 1) { // boutique: pale walls, lit shelving
          c = lamp * wallL * 1.15;
          float sh = lmBand(fu, 0.5, 0.38, 0.03) * lmBand(hm.y, 1.6, 1.1, 0.05);
          vec3 goods = mix(vec3(0.25), mix(vec3(0.9, 0.6, 0.4), vec3(0.5, 0.6, 0.8), cb), lmH(floor(vec2(u * 3.0, hm.y * 2.0))));
          c = mix(c, lamp * goods * (0.6 + 0.8 * fract(hm.y * 2.0)), sh * step(0.25, cb));
        } else if (style == 2) { // bar: dark room, glowing back bar
          c = lamp * wallL * 0.3;
          float bb = lmBand(hm.y, 1.9, 0.8, 0.05) * (h.w == 0.0 ? 1.0 : 0.2);
          c += mix(lamp, vec3(1.0, 0.35, 0.2), 0.5 * r) * bb * (0.5 + 1.2 * lmH(floor(vec2(u * 5.0, hm.y * 2.5))));
        } else { // lounge: panelled with artwork blocks
          c = lamp * wallL * 0.8 * (0.85 + 0.25 * step(0.5, fu));
          c = mix(c, lamp * mix(vec3(0.3, 0.35, 0.4), vec3(1.1, 0.7, 0.4), cb), lmBand(fu, 0.5, 0.25, 0.03) * lmBand(hm.y, 2.1, 0.6, 0.05) * step(0.6, cb));
        }
      }
      // furniture layer 1.6 m behind the glass
      vec2 q = m + slope * 1.6;
      float fc = floor(q.x / 1.8), fr = lmH(vec2(fc, id.x + 3.0));
      float fh = style == 1 ? 0.9 + fr * 0.9 : 0.75 + fr * 0.5;
      float furn = (1.0 - smoothstep(fh - 0.05, fh + 0.05, q.y)) * lmBand(fract(q.x / 1.8), 0.5, 0.2 + 0.25 * fr, 0.05) * step(0.35, fr);
      c = mix(c, lamp * (0.08 + 0.25 * fr), furn * 0.9);
      if (style == 0 || style == 2) { // pendants
        vec2 pq = m + slope * 2.5;
        float pc = floor(pq.x / 2.2);
        vec2 pp = vec2((fract(pq.x / 2.2) - 0.5) * 2.2, pq.y - (2.7 + 0.5 * lmH(vec2(pc, id.x))));
        c += lamp * 2.0 * exp(-dot(pp, pp) * 30.0) + lamp * 0.25 * exp(-dot(pp, pp) * 2.0);
      }
      I = mix(I, c, aa);
    }
    I *= br * t3.r;
    // front: fascia with lettering, piers between tenancies, mullions
    float pier = 1.0 - lmBand(m.x, wid * 0.5, wid * 0.5 - (0.25 + 0.5 * step(0.6, r3)), fw.x);
    float fascia = smoothstep(H - 0.95 - fw.y, H - 0.95 + fw.y, m.y);
    float nP = max(2.0, floor(wid / 2.4 + 0.5));
    float mun = max(pdRep(m.x / wid * nP, 0.045 * nP / wid, fw.x * nP / wid), lmBand(m.y, 3.0, 0.04, fw.y) * step(0.4, r));
    float blind = step(0.8, fract(r3 * 5.3)) * step(H - 1.0 - 1.6 * r2, m.y) * aa;
    I = mix(I, lamp * 0.35 * br * t3.r, blind);
    glassK = (1.0 - max(pier, fascia)) * (1.0 - mun);
    float txtW = min(wid * 0.3, 2.5 + 2.0 * r);
    float glyph = mix(0.45, step(0.4, lmH(vec2(floor(m.x * 3.2), id.x))), fine);
    float txt = pdBox(m, vec2(wid * 0.5, H - 0.48), vec2(txtW, 0.16), fw) * glyph * step(0.4, r3);
    vec3 frame = style == 1 ? vec3(0.30, 0.27, 0.22) : style == 0 ? vec3(0.16, 0.10, 0.06) : t2.rgb;
    vec3 signC = vec3(1.0, 0.88, 0.72);
    emit = (signC * txt * 0.9 * mix(0.1, 1.0, on) + frame * lamp * 0.12 * br) * (1.0 - glassK) * gain;
    inside = I;
    col = mix(frame, col, glassK);
    rough = mix(0.5, 0.1, glassK);
  } else if (kind == 3) {
    // Curved upper glazing of The Shoppes. uv.x along, uv.y = height above the eave. cell.y = full height.
    float H = t1.y;
    vec2 pane = vec2(2.5, 1.5625);
    vec2 g = uv / pane, w = fw / pane;
    float mun = max(pdRep(g.x, 0.022, w.x), pdRep(g.y, 0.03, w.y));
    float rib = pdRep(uv.x / 7.5, 0.025, fw.x / 7.5);
    // interior: a long gallery 16 m deep with one mezzanine
    float dep = 16.0;
    vec3 r3v = vec3(rv.x, rv.y, rv.z);
    float tC = r3v.y > 0.001 ? (H + 1.0 - uv.y) / r3v.y : 1e3;
    float tF = r3v.y < -0.001 ? -uv.y / r3v.y : 1e3;
    float tB = dep / r3v.z;
    float tm = min(tB, min(tC, tF));
    vec3 hp = vec3(uv, 0.0) + r3v * tm;
    float zone = lmN(vec2(hp.x / 38.0, 3.0 + t4.y));
    float lev = 0.08 + 1.2 * smoothstep(0.35, 0.8, zone);
    vec3 lamp = pdTemp(0.3 + 0.3 * lmN(vec2(hp.x / 60.0, 9.0)));
    float aa = 1.0 - smoothstep(0.6, 2.0, px);
    vec3 I;
    if (tm == tC) {
      float beam = pdRep(hp.x / 7.5, 0.05, 0.03);
      float purlin = pdRep(hp.z / 2.5, 0.06, 0.05);
      I = lamp * (0.12 + 0.5 * pow(0.5 + 0.5 * sin(hp.x * 0.42), 3.0)) * (1.0 - 0.6 * beam) * (1.0 - 0.3 * purlin) * (1.0 - hp.z / 30.0);
    } else if (tm == tF) {
      I = lamp * vec3(0.8, 0.75, 0.7) * 0.3;
    } else {
      // back wall: two storeys of shopfronts
      float st = floor(hp.y / 6.0), fy = fract(hp.y / 6.0);
      float sx = hp.x / 9.0, sr = lmH(vec2(floor(sx), st + t4.y));
      float shopL = (0.15 + 1.1 * sr * sr) * lmBand(fract(sx), 0.5, 0.42, 0.03) * lmBand(fy, 0.42, 0.3, 0.03);
      I = pdTemp(fract(sr * 7.0) * 0.8) * shopL * (0.6 + 0.6 * fy) + lamp * 0.12;
      I += lamp * 0.5 * lmBand(fy, 0.93, 0.03, 0.03);
    }
    // mezzanine edge 6 m in
    vec2 mq = uv + slope * 6.0;
    float mezz = lmBand(mq.y, 5.6, 0.45, 0.1 + px);
    float rail = lmBand(mq.y, 6.6, 0.55, 0.1 + px) * 0.25;
    I = mix(I, lamp * 0.1, max(mezz, rail));
    I += lamp * 0.6 * lmBand(mq.y, 5.1, 0.06, 0.05 + px);
    I = mix(lamp * 0.36, I, aa) * lev * t3.r;
    // light spilling through the glass lifts the darker bays
    I = mix(I, lamp * (0.12 + 0.3 * lev) * t3.r * (1.15 - 0.4 * uv.y / H), 0.4);
    // roller blinds on some bays
    float bid = floor(uv.x / 7.5), brr = lmH(vec2(bid, t4.y + 2.0));
    float blind = step(0.78, brr) * step(H * (0.35 + fract(brr * 9.0) * 0.4), uv.y);
    I = mix(I, lamp * 0.22 * lev * t3.r, blind * 0.85);
    glassK = 1.0 - max(mun, rib);
    inside = I;
    emit = t2.rgb * lamp * 0.05 * lev * (1.0 - glassK);
    col = mix(t2.rgb, col * (1.0 + 0.5 * blind), glassK);
    rough = mix(0.5, 0.1, glassK);
    bump = (vec2(lmH(floor(g)), lmH(floor(g) + 4.0)) - 0.5) * 0.012 * mid * (1.0 - 0.6 * probe);
  } else if (kind == 4) {
    // Tall glazed portal. uv.x from the centre, uv.y up. cell = (half width, springing height), relief = depth.
    float hw = t1.x, hs = t1.y, dep = t4.w;
    vec2 pane = t1.zw;
    vec2 g = uv / pane, w = fw / pane;
    float mun = max(pdRep(g.x, 0.05 / pane.x, w.x), pdRep(g.y, 0.07 / pane.y, w.y));
    vec3 o = vec3(uv, 0.0), d = vec3(abs(rv.x) < 1e-3 ? 1e-3 : rv.x, abs(rv.y) < 1e-3 ? 1e-3 : rv.y, rv.z);
    float tx = ((d.x > 0.0 ? hw : -hw) - o.x) / d.x;
    float ty = ((d.y > 0.0 ? hs + 3.0 : 0.0) - o.y) / d.y;
    float tz = dep / d.z;
    float tm = max(0.0, min(tx, min(ty, tz)));
    vec3 hp = o + d * tm;
    float fade = mix(1.0, 0.55, hp.z / dep);
    vec3 lamp = t3.rgb;
    vec3 I;
    if (tm == ty && d.y > 0.0) {
      float arch = pdRep(hp.z / 6.0, 0.07, 0.03), lon = pdRep(hp.x / 3.0, 0.05, 0.04);
      I = lamp * (0.12 + 0.8 * max(arch, lon * 0.6)) * fade;
    } else if (tm == ty) {
      I = lamp * (0.3 + 0.25 * lmN(hp.xz * vec2(0.6, 0.15))) * fade;
    } else {
      float u = tm == tz ? hp.x : hp.z;
      float st = floor(hp.y / 6.5), fy = fract(hp.y / 6.5);
      float sx = u / 8.0, sr = lmH(vec2(floor(sx), st + sign(d.x) * 7.0 + t4.y));
      float shopL = (0.2 + 1.0 * sr) * lmBand(fract(sx), 0.5, 0.4, 0.03) * lmBand(fy, 0.4, 0.3, 0.03) * step(st, 1.5);
      float upper = 0.1 + 0.25 * smoothstep(0.2, 1.0, fy) + 0.5 * lmBand(fy, 0.95, 0.03, 0.03);
      I = (lamp * upper * (1.0 - 0.6 * step(st, 1.5)) + pdTemp(fract(sr * 5.0)) * shopL * max(lamp.r, 0.3)) * fade;
      I *= 1.0 - 0.6 * pdRep(u / 12.0, 0.06, 0.02);
    }
    inside = mix(lamp * 0.4, I, 1.0 - smoothstep(0.8, 2.5, px));
    glassK = 1.0 - mun;
    col = mix(t2.rgb, col, glassK);
    rough = mix(0.5, 0.1, glassK);
    emit = t2.rgb * lamp * 0.06 * mun;
  } else if (kind == 5) {
    // Standing-seam roof under a graded wash. uv.y = metres from the light line, uv.x along it.
    float rib = pdRep(uv.x / 0.9, 0.05, fw.x / 0.9);
    float lap = pdRep(uv.y / 6.0, 0.006, fw.y / 6.0);
    float r = lmH(floor(uv / vec2(3.6, 6.0)));
    col *= (1.0 - 0.18 * rib - 0.2 * lap) * (0.92 + 0.14 * lmMacro) * (0.97 + 0.06 * r);
    // Broad weathering and alternate sheet tones break up the expanse by day.
    float sheet = lmH(vec2(floor(uv.x / 7.2), floor(uv.y / 12.0) + 4.0));
    float weather = lmN(uv * vec2(0.05, 0.12) + 3.0);
    col *= (0.9 + 0.16 * sheet * mid + 0.08 * (1.0 - mid)) * (0.86 + 0.24 * weather);
    rough += (sheet - 0.5) * 0.2;
    float d = max(uv.y, 0.0) / t5.z;
    // A hot band at the fixtures and a long dim tail.
    float wash = t8.x + (1.0 - t8.x) * (0.9 * exp(-d * 4.0) + 0.35 * exp(-d * 1.5));
    float sp = t1.z;
    float q = (fract(uv.x / sp) - 0.5) * sp;
    float spread = sp * (0.16 + 0.45 * min(d, 1.0));
    float fan = 0.4 + 1.1 * exp(-q * q / (spread * spread));
    fan = mix(fan, 0.85, smoothstep(0.3, 1.0, px / sp));
    // Fixtures run in groups with dark gaps between them.
    float grp = lmH(vec2(floor(uv.x / (sp * 2.0)), t4.y + floor(vLmWorld.x / 400.0)));
    float runs = smoothstep(0.3, 0.55, lmN(vec2(uv.x / 26.0, 5.0 + t4.y)));
    fan *= mix(0.25, 1.3, runs) * (0.6 + 0.8 * grp);
    float seams = 1.0 - 0.45 * pdRep(uv.x / 3.6, 0.04, fw.x / 3.6);
    emit = pdShow(t3.rgb) * col * wash * fan * seams * (1.0 - 0.3 * rib) * gain;
    // Keep the neutral night ambient from greying the blue.
    col *= mix(1.0, 0.45, uLmNight);
  } else if (kind == 6) {
    // Backlit clerestory with a Warren truss in front. uv.x along, uv.y 0..1 up; cell = (panel width m, height m).
    vec2 m = vec2(uv.x, uv.y * t1.y);
    vec2 w = vec2(fw.x, fw.y * t1.y);
    float g = m.x / t1.x, f = fract(g);
    float zig = abs(f * 2.0 - 1.0);
    float sl = length(vec2(t1.x * 0.5, t1.y));
    float dd = abs(uv.y - zig) * t1.y * (t1.x * 0.5) / sl;
    float aa = 1.0 - smoothstep(0.15, 0.5, fw.y);
    float diag = mix(0.16, 1.0 - smoothstep(0.22, 0.22 + px * 1.5 + 0.05, dd), aa);
    float chord = max(1.0 - lmBand(uv.y, 0.5, 0.42, fw.y), pdRep(g, 0.2 / t1.x, fw.x / t1.x));
    float frame = max(diag, chord);
    float mun = pdRep(g * 4.0, 0.05, fw.x / t1.x * 4.0);
    vec3 L = pdShow(t3.rgb);
    float pool = 0.2 + 1.2 * exp(-pow((f - 0.5) * 4.0, 2.0));
    pool *= mix(0.35, 1.2, smoothstep(0.3, 0.6, lmN(vec2(uv.x / 22.0, 8.0))));
    float grad = t8.x + (1.0 - t8.x) * exp(-uv.y * 2.0);
    float vary = 0.45 + 0.9 * lmN(vec2(uv.x / 24.0, 1.0));
    emit = L * (grad * pool * vary * (1.0 - frame) * (1.0 - 0.5 * mun) + frame * 0.22 * (0.6 + grad)) * gain;
    col = mix(col, t2.rgb, frame);
    metal = mix(0.6, 0.1, frame); rough = mix(0.15, 0.5, frame);
  } else if (kind == 7) {
    // Sphere store: rings of light baffles behind a glass shell. uv = (metres around, height above the centre).
    vec3 nW = lmWorldN;
    vec3 vW = normalize(vLmWorld - cameraPosition);
    // parallax onto an inner shell so the rings sit behind the glass
    vec3 ip = nW * 14.5 + vW * (1.6 / max(ndv, 0.35));
    float yy = ip.y;
    float pitch = 1.15;
    float ring = yy / pitch, f = fract(ring), w = max(fwidth(ring), 1e-3);
    float aa = 1.0 - smoothstep(0.35, 0.9, w);
    float baf = mix(0.42, lmBand(f, 0.5, 0.21, w), aa);
    float low = smoothstep(4.6, 5.2, yy);
    float cap = 1.0 - smoothstep(12.5, 13.8, uv.y);
    baf *= low * cap;
    float seam = pdRep(uv.x / 9.1, 0.035, fw.x / 9.1);
    float minor = pdRep(uv.x / 4.55, 0.03, fw.x / 4.55) * 0.7;
    float fr = max(seam, minor);
    vec3 warm = vec3(1.0, 0.72, 0.46);
    float grad = mix(0.9, 0.55 + 0.8 * smoothstep(0.25, 0.8, f), aa);
    // ground storey: tables and pendants
    float ang = atan(ip.z, ip.x) * 13.0;
    float store = (0.008 + 0.25 * pdDots(vec2(ang, yy - 0.6), vec2(2.2, 4.0), 0.2, 0.1 + px) + 0.04 * smoothstep(0.5, 0.9, lmN(vec2(ang * 0.5, yy * 0.7)))) * (1.0 - low);
    float inner = 0.02 * low + store;
    float edge = 1.0 - 0.65 * pow(1.0 - ndv, 2.0);
    float seg = 0.7 + 0.4 * lmH(vec2(floor(uv.x / 9.1), 2.0));
    emit = (warm * (baf * grad * 0.2 * seg * mix(1.1, 0.6, smoothstep(5.0, 13.0, yy)) + inner) * edge * (1.0 - fr) + dimGlass * (0.6 + fres)) * gain;
    inside = vec3(0.0);
    col = mix(col, vec3(0.36, 0.31, 0.26), baf * 0.45) * (1.0 - fr * 0.6) * mix(1.0, 0.25, uLmNight);
    metal = mix(0.75, 0.45, baf); rough = mix(0.06, 0.2, baf);
  } else if (kind == 8) {
    // Glazing with a simple deep interior: crystal facets, foyers, the bridge. cell = room, fill = pane, relief = depth.
    vec2 size = t1.xy;
    vec2 g = uv / size, id = floor(g), f = fract(g), w = fw / size;
    float r = lmH(id + t4.y), r2 = lmH(id + t4.y + 9.0);
    vec2 pg = uv / t1.zw, pw = fw / t1.zw;
    float mun = max(pdRep(pg.x, 0.05 / t1.z, pw.x), pdRep(pg.y, 0.05 / t1.w, pw.y));
    float slab = t7.x > 0.0 ? pdRep(g.y, t7.x / size.y, w.y) : 0.0;
    float on = t4.x >= 1.0 ? 1.0 : step(r, t4.x);
    float br = mix(0.03, mix(0.25, 1.2, r2 * r2), on);
    if (t4.x >= 1.0) br = 0.75 + 0.4 * r2;
    vec3 lamp = mix(t3.rgb, t6.rgb, r * t7.z);
    float aa = 1.0 - smoothstep(0.2, 0.6, max(w.x, w.y));
    float l = 0.45;
    if (aa > 0.0) {
      vec4 h = pdRoom(f, rv, vec3(size, t4.w));
      vec3 hm = h.xyz * vec3(size, t4.w);
      float n;
      if (h.w == 1.0) n = (0.3 + 1.4 * pdDots(hm.xz, vec2(2.0, 2.5), 0.16, 0.06 + px)) * (1.0 - 0.4 * h.z);
      else if (h.w == 2.0) n = 0.3 * (1.0 - 0.4 * h.z);
      else {
        float u = h.w == 0.0 ? hm.x : hm.z;
        float cu = floor(u / 3.0), cr = lmH(vec2(cu, id.x + id.y * 3.0));
        float scal = exp(-pow((fract(u / 3.0) - 0.5) * 3.0, 2.0));
        n = (h.w == 0.0 ? 0.5 : 0.32) * (0.3 + 0.9 * h.y * h.y) * (0.6 + 0.7 * scal) * (1.0 - 0.4 * h.z);
        n *= 0.5 + 0.9 * cr;
        n += 0.6 * step(0.7, cr) * lmBand(fract(u / 3.0), 0.5, 0.3, 0.04) * lmBand(hm.y, 1.8, 0.8, 0.06);
        vec2 fq = f * size + slope * 2.5;
        float fc = lmH(vec2(floor(fq.x / 1.5), id.x + id.y));
        n *= mix(1.0, 0.3, (1.0 - smoothstep(0.7 + fc * 0.8, 0.8 + fc * 0.8, fq.y)) * step(0.4, fc));
      }
      l = mix(l, n, aa);
    }
    inside = mix(t3.rgb * 0.45 * t4.x * 0.85 * (0.6 + 0.8 * lmN(g * 0.7)), lamp * l * br, aa);
    glassK = 1.0 - max(mun, slab);
    emit = t2.rgb * lamp * 0.05 * (1.0 - glassK) * gain;
    col = mix(t2.rgb, col, glassK);
    rough = mix(0.5, 0.1, glassK);
    bump = (vec2(lmH(floor(pg)), lmH(floor(pg) + 2.0)) - 0.5) * 0.012 * mid;
  } else if (kind == 19) {
    // Double skin of the Crystal Pavilion: an outer frame over a lit lining. cell = pane, fill.x = frame half width,
    // fill.y = variation. lmU0.x = lining depth; phase 1 opens a clear bay.
    vec2 g = uv / t1.xy, w = fw / t1.xy;
    float fr = max(pdRep(g.x, t1.z / t1.x, w.x), pdRep(g.y, t1.z / t1.y, w.y));
    float r = lmH(floor(g) + t4.y);
    float vary = 1.0 + (lmN(uv / 18.0 + t4.y) - 0.5) * t1.w + (r - 0.5) * 0.2 * mid;
    vec2 lu = uv + slope * lmU0.x, lg = lu / t1.xy, lf = fract(lg);
    float clear = step(0.5, vLmInfo.z);
    // lit lining panels with soft, narrow gaps between them
    vec2 le = 0.5 - abs(lf - 0.5);
    float panel = smoothstep(0.0, 0.16 + w.x, le.x) * smoothstep(0.0, 0.2 + w.y, le.y);
    float pr = lmH(floor(lg) + 9.0);
    float lres = 1.0 - smoothstep(0.15, 0.6, max(w.x, w.y));
    vec3 lining = t3.rgb * mix(0.5, (0.3 + 0.45 * panel * (0.7 + 0.5 * lf.y) * (0.8 + 0.4 * pr)), lres);
    // clear bays show warm storeys
    vec2 rs = vec2(t1.x * 6.0, t1.y * 4.0);
    vec4 h = pdRoom(fract(uv / rs), rv, vec3(rs, 8.0));
    float rr = lmH(floor(uv / rs) + 3.0);
    float rl = h.w == 0.0 ? 0.5 + 0.5 * h.y : h.w == 1.0 ? 1.1 : h.w == 2.0 ? 0.45 : 0.55;
    rl *= 0.6 + 0.6 * lmN(h.xy * vec2(8.0, 3.0) + rr * 9.0);
    vec3 room = vec3(1.0, 0.66, 0.36) * t3.r * rl * (0.6 + 0.9 * rr) * (1.0 - 0.8 * pdRep(uv.y / rs.y, 0.05, fw.y / rs.y));
    vec3 light = mix(lining, room, clear) * vary;
    glassK = 1.0 - fr;
    inside = light;
    col = mix(t2.rgb, col * (0.92 + 0.16 * r * mid), glassK);
    rough = mix(0.5, t0.x + (r - 0.5) * 0.06, glassK);
    emit = t2.rgb * t3.rgb * 0.05 * fr * gain;
    bump = (vec2(r, lmH(floor(g) + 4.0)) - 0.5) * 0.012 * mid * (1.0 - 0.6 * probe);
  } else if (kind == 14) {
    // Casino Artwall. lmU0.x: 0 light boxes, 1 reflective backing, 2 glass fin, 3 steel fin.
    // lmU0.y = share of the light seen by day. t3 = blue, t6 = cool white.
    int part = int(lmU0.x + 0.5);
    vec3 blue = t3.rgb, white = t6.rgb;
    float view = clamp(rv.x / rv.z, -3.0, 3.0);
    vec3 L = vec3(0.0);
    if (part == 0) {
      // Tall boxes lit from a concealed strip on the left. The white-to-blue blend slides with the view angle.
      vec2 cs = t1.xy;
      float g = uv.x / cs.x, f = fract(g), w = fw.x / cs.x, hy = clamp(uv.y / cs.y, 0.0, 1.0);
      float res = 1.0 - smoothstep(0.2, 0.7, w);
      float r = lmH(vec2(floor(g), 4.0));
      float drift = 0.5 + 0.5 * sin(uv.x * 0.11 + view * 1.7);
      float line = clamp(0.16 + 0.14 * view + 0.1 * (drift - 0.5) + (r - 0.5) * 0.05, 0.06, 0.5);
      float wh = (1.0 - smoothstep(line - 0.14, line + 0.2, f)) * (0.6 + 0.4 * drift);
      float body = (1.15 - 0.6 * f) * mix(1.0, (0.55 + 0.7 * exp(-hy * (0.8 + 1.6 * fract(r * 7.0)))) * (0.75 + 0.4 * fract(r * 13.0)), uLmNight);
      float ends = 0.7 + 0.3 * smoothstep(0.0, 0.25, min(hy, 1.0 - hy));
      float gap = pdRep(g, 0.05, w);
      vec3 nearL = mix(blue * body, white * 0.7, wh);
      L = mix(mix(blue * 0.85, white * 0.7, 0.18), nearL, res) * ends * (1.0 - 0.9 * gap) * (0.94 + 0.12 * r * res);
      col = mix(col * mix(1.0, 1.2 - 0.45 * f, res) + vec3(0.02, 0.025, 0.05) * wh * res, vec3(0.03, 0.035, 0.05), gap);
      rough = 0.45; metal = 0.0;
    } else if (part == 1) {
      // Reflective metal panels, with a light box set into every few columns.
      vec2 cs = t1.xy, g = uv / cs, w = fw / cs, id = floor(g), f = fract(g);
      float r = lmH(id + 2.0), c = lmH(vec2(id.x, 6.0));
      float seam = max(pdRep(g.x, 0.02 / cs.x, w.x), pdRep(g.y, 0.02 / cs.y, w.y));
      float box = step(0.7, c) * step(0.4, r) * (1.0 - seam);
      float hy = clamp(uv.y / 10.6, 0.0, 1.0);
      col *= (0.82 + 0.36 * r * mid + 0.18 * (1.0 - mid)) * (1.0 - 0.5 * seam);
      col = mix(col, vec3(0.12, 0.16, 0.28), box * 0.7);
      rough = mix(t0.x + (r - 0.5) * 0.12, 0.3, box); metal = mix(t0.y, 0.1, box);
      bump = (vec2(r, fract(r * 7.0)) - 0.5) * 0.03 * mid;
      // front lighting from the foot of the register
      float wash = 0.06 + 0.9 * exp(-hy * 3.4) * (0.6 + 0.8 * lmN(vec2(uv.x / 5.0, 1.0)));
      float wh = 1.0 - smoothstep(0.1, 0.45, f.x - view * 0.12);
      L = mix(mix(blue, white, 0.25) * col * wash * (1.0 - seam), mix(blue, white, wh * 0.6) * (1.0 - 0.5 * f.x) * (0.35 + 0.5 * r), box);
    } else {
      // Fins. uv.x = seed + 0..1 from root to tip, uv.y = height.
      float seed = floor(uv.x / 2.0 + 0.01), k = clamp(uv.x - seed * 2.0, 0.0, 1.0);
      float r = lmH(vec2(seed, floor(uv.y / 5.0)));
      float hy = clamp((uv.y - 6.6) / 10.6, 0.0, 1.0);
      float wash = 0.08 + 0.9 * exp(-hy * 3.2);
      if (part == 2) {
        // glass: pale face-on, deep blue at grazing angles and along the edge
        float deep = clamp((1.0 - smoothstep(0.25, 0.75, ndv)) * 0.75 + smoothstep(0.8, 1.0, k) * 0.5 + (r - 0.5) * 0.3, 0.0, 1.0);
        col = mix(col, vec3(0.02, 0.035, 0.14), deep);
        L = mix(blue, white, 0.25 * (1.0 - k)) * wash * (0.35 + 0.9 * smoothstep(0.7, 1.0, k)) * (0.5 + r);
      } else {
        col *= 0.85 + 0.3 * r;
        L = mix(blue, white, 0.6) * col * wash * (0.5 + 0.8 * r);
      }
    }
    inside = mix(L, vec3(dot(L, vec3(0.3, 0.4, 0.3))), 0.12 * uLmNight) * gain * mix(1.0, ${nf(NL.art)}, uLmNight);
    glassK = 3.0;
  } else if (kind == 9) {
    // Perforated mesh screen over a frame. cell = frame bay, fill.x = hole pitch. t2 = behind. glow through the holes.
    float pitch = t1.z;
    vec2 hp = uv / pitch;
    hp.x += 0.5 * mod(floor(hp.y), 2.0);
    float hw = px / pitch;
    // At a distance the fine perforation survives as a faint woven tone.
    float weave = 0.4 + 0.06 * (lmN(uv * vec2(1.3, 4.0)) - 0.5);
    float hole = mix(1.0 - smoothstep(0.36 - hw, 0.36 + hw, length(fract(hp) - 0.5)), weave, smoothstep(0.12, 0.4, hw));
    // parallax: the frame behind shifts with the view
    vec2 bu = uv + slope * 0.8;
    vec2 g = uv / t1.xy;
    float rail = max(pdRep(g.y, 0.05 / t1.y, fw.y / t1.y), pdRep(g.x, 0.22 / t1.x, fw.x / t1.x));
    vec2 bg = bu / t1.xy, m = fract(bg) * t1.xy;
    if (mod(floor(bg.x) + floor(bg.y), 2.0) > 0.5) m.x = t1.x - m.x;
    float diag = abs(m.y - m.x * t1.y / t1.x) * t1.x / length(t1.xy);
    float brace = (1.0 - smoothstep(0.12, 0.12 + px + 0.03, diag)) * step(0.6, lmH(floor(bg) + 2.0)) * mid;
    float member = max(pdRep(bg.x, 0.25 / t1.x, fw.x / t1.x), pdRep(bg.y, 0.08 / t1.y, fw.y / t1.y));
    float bayR = lmH(floor(g) + 7.0);
    vec3 behind = mix(t2.rgb * (0.6 + 0.8 * lmN(bu * 0.25)) * (0.8 + 0.4 * bayR), col * 0.5, max(brace, member));
    vec3 front = mix(col * 0.85, col * 1.15, rail) * (0.92 + 0.14 * lmMacro) * (0.95 + 0.1 * bayR);
    float cover = max(1.0 - hole, rail);
    col = mix(behind, front, cover);
    occ = mix(0.6, 1.0, cover);
    float d = max(uv.y - t5.y, 0.0) / t5.z;
    float fall = t8.x + exp(-d * 1.8);
    float pools = 0.6 + 0.6 * lmN(vec2(uv.x / 6.0, uv.y / 10.0));
    emit = t3.rgb * ((1.0 - cover) * (1.0 - brace * 0.7) * pools * (0.25 + 1.2 * lmH(floor(g) + 3.0)) + cover * 0.12) * fall * gain;
    metal = mix(0.1, t0.y, cover); rough = mix(0.7, t0.x, cover);
  } else if (kind == 10) {
    // Soffit. uv in metres. cell = downlight pitch, fill.x = slat pitch (0 = flat panels). Light pools around each lamp.
    vec2 pitch = t1.xy;
    vec2 q = (fract(uv / pitch) - 0.5) * pitch;
    float lampD = pdDots(uv, pitch, 0.14, px);
    float halo = mix(exp(-dot(q, q) / (0.1 * pitch.x * pitch.y)), 0.3, smoothstep(0.3, 1.0, px / min(pitch.x, pitch.y)));
    float slat = t1.z > 0.0 ? pdRep(uv.y / t1.z, 0.16, fw.y / t1.z) : pdRep(uv.x / 1.5, 0.01, fw.x / 1.5) * 0.6;
    col *= (1.0 - 0.6 * slat) * (0.94 + 0.1 * lmMacro);
    float vary = (0.7 + 0.5 * lmN(uv / 25.0)) * (0.85 + 0.3 * lmH(floor(uv / pitch)));
    emit = t3.rgb * (col * (t8.x + 0.9 * halo) * vary + lampD * 3.0 * (t1.w)) * gain;
  } else if (kind == 12) {
    // Glazed vault. uv in metres; cell = pane. fill.x = 1 for the underside.
    vec2 g = uv / t1.xy, w = fw / t1.xy;
    float fr = max(pdRep(g.x, 0.12 / t1.x, w.x), pdRep(g.y, 0.08 / t1.y, w.y));
    float major = pdRep(uv.x / (t1.x * 3.0), 0.3 / (t1.x * 3.0), fw.x / (t1.x * 3.0));
    fr = max(fr, major);
    float vary = 0.6 + 0.7 * lmN(uv / 14.0);
    if (t1.z > 0.5) {
      col = mix(col, t2.rgb, fr);
      emit = t3.rgb * (mix(0.15, 0.8, fr) * vary) * gain;
      metal = 0.1; rough = 0.5;
    } else {
      glassK = 1.0 - fr;
      col = mix(t2.rgb, col, glassK);
      rough = mix(0.45, 0.1, glassK);
      inside = t3.rgb * (0.1 + 0.4 * smoothstep(0.7, 1.25, vary)) * (0.6 + 0.6 * pdRep(g.x / 3.0, 0.2, w.x / 3.0));
      emit = t3.rgb * fr * 0.12 * gain;
    }
  } else if (kind == 13) {
    // Abstract lit poster. uv 0..1, phase picks the palette.
    float s = floor(vLmInfo.z + 0.5);
    vec3 a = mix(vec3(0.12, 0.18, 0.30), vec3(0.42, 0.18, 0.14), lmH(vec2(s, 1.0)));
    vec3 c = mix(vec3(0.75, 0.62, 0.42), vec3(0.4, 0.55, 0.6), lmH(vec2(s, 2.0)));
    float n = lmN(uv * vec2(3.0, 2.0) + s * 7.0);
    float disc = 1.0 - smoothstep(0.22, 0.26, length((uv - vec2(0.35 + 0.3 * lmH(vec2(s, 3.0)), 0.58)) * vec2(1.6, 1.0)));
    vec3 art = mix(a * (0.6 + 0.8 * uv.y), c, disc * 0.8 + 0.25 * n);
    float lines = lmBand(uv.y, 0.16, 0.035, fw.y) * lmBand(uv.x, 0.5, 0.32, fw.x) * mix(0.5, step(0.4, lmH(vec2(floor(uv.x * 40.0), s))), 1.0 - smoothstep(0.005, 0.02, fw.x));
    art = mix(art, vec3(0.9), lines);
    float border = 1.0 - pdBox(uv, vec2(0.5), vec2(0.48, 0.47), fw);
    col = mix(art * 0.6, vec3(0.05), border);
    emit = art * 0.55 * (1.0 - border) * gain;
    rough = 0.35; metal = 0.0;
${INTERIOR_CODE}${RB_CODE}  } else {
    // Paving or decking lit by spill. uv.y = metres from the lit edge when fill.x > 0. cell = slab.
    vec2 g = uv / t1.xy;
    g.x += lmH(vec2(floor(g.y), 2.0)) * t1.w;
    float seam = max(pdRep(g.x, 0.01 / t1.x, fw.x / t1.x), pdRep(g.y, 0.01 / t1.y, fw.y / t1.y));
    float r = lmH(floor(g));
    // lmU0.x = matte granite without wear; lmU0.y = distance at which its light has died away.
    float matte = lmU0.x, fadeOut = matte > 0.0 ? 1.0 - smoothstep(lmU0.y * 0.4, lmU0.y, uv.y) : 1.0;
    col *= (1.0 + (r - 0.5) * t0.w * mid) * (1.0 - mix(0.45, 0.3, matte) * seam) * (0.9 + 0.18 * lmMacro);
    rough += ((r - 0.5) * 0.2 + (lmMacro - 0.5) * 0.2) * mix(1.0, 0.4, matte);
    // faint wear along the walking line
    if (t1.z > 0.0 && matte == 0.0) { float wq = (uv.y - 6.0) / 2.5, wear = exp(-wq * wq); col *= 1.0 + 0.05 * wear; rough -= 0.08 * wear; }
    float spill = t1.z > 0.0 ? exp(-max(uv.y, 0.0) / t5.z) * (0.4 + 1.1 * lmN(vec2(uv.x / 14.0, 4.0))) : 0.0;
    emit = t3.rgb * col * (t8.x + spill) * gain * fadeOut;
    // The pale stone takes less of the night ambient, easing off toward the outer edge.
    col *= 1.0 - 0.5 * matte * uLmNight * (0.5 + 0.5 * fadeOut);
  }

  if (uLmNight > 0.0 && !rbDone) {
    if (kind == 1 || kind == 10 || kind == 11) {
      // Hold back flat street light and gather warm light around fittings low on the walls and under the soffits.
      vec2 wp = vLmWorld.xz;
      float along = dot(wp, vec2(0.62, -0.78));
      float hgt = max(yW, 0.0);
      float k;
      if (kind == 10 || lmWorldN.y < -0.5) {
        vec2 q = (fract(wp / 7.0) - 0.5) * 7.0;
        k = 0.3 + 1.8 * exp(-dot(q, q) / 6.0);
      } else {
        float fx = (fract(along / 9.0) - 0.5) * 9.0, sp = 1.5 + hgt * 0.5;
        float vary = 0.6 + 0.8 * lmH(vec2(floor(along / 9.0), 2.0));
        k = 0.25 + 2.2 * vary * exp(-hgt / 6.0) * (0.35 + 0.9 * exp(-fx * fx / (sp * sp)));
      }
      pdFill = ${nf(NL.fill * 0.6)} + vec3(1.1, 0.96, 0.78) * k * ${nf(0.3 + 0.5 * NL.fix)};
      pdPost = pdFill;
    } else if (kind != 14 && kind != 5 && kind != 6 && kind != 15) {
      pdPost = vec3(${nf(NL.podium)});
    }
    // The gains are tuned for the Bayfront frontage and fade out with distance.
    float nearK = uLmNight * (1.0 - smoothstep(250.0, 500.0, distance(vLmWorld, cameraPosition)));
    pdPost = mix(vec3(1.0), pdPost, nearK); pdFill = mix(vec3(1.0), pdFill, nearK);
  }
  if (!rbDone) {${PODIUM_PHOTO}}
${BAY_PODIUM_CODE}  if (!rbDone) {${RL_PODIUM_CODE}}
${RB_OUT} if (glassK > 2.5) {
    totalEmissiveRadiance = inside * (night + lmU0.y * (1.0 - uLmNight));
    col *= mix(1.0, 0.4, uLmNight);
    glassK = 0.0;
  } else
${INTERIOR_OUT} if (glassK > 0.0 || kind == 2 || kind == 3 || kind == 4 || kind == 8 || kind == 18 || kind == 19) {
    float refl = clamp(t2.w + 0.45 * fres, 0.0, 1.0);
    metal = mix(0.25, refl, glassK);
    // interiors read faintly by day and fully at night
    vec3 through = inside * glassK * (1.0 - 0.55 * fres);
    emit += (through + dimGlass * glassK) * gain;
    totalEmissiveRadiance = pdTone(emit) * night + through * t5.w * (1.0 - uLmNight);
  } else {
    totalEmissiveRadiance = emit * night;
  }
  diffuseColor.rgb = col;
  #ifndef SR_LIT
  diffuseColor.rgb *= 1.0 - dusk;
  #endif
  roughnessFactor = clamp(rough, 0.04, 1.0);
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; roughnessFactor = max(roughnessFactor, 0.3);
  #endif
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * occ, 0.0, 1.0);
  #ifdef SR_LIT
  srPorosity = (1.0 - metalnessFactor) * smoothstep(0.2, 0.9, rough);
  #endif
  }
  `,
  lit: /* glsl */`
  totalEmissiveRadiance *= pdPost;
  reflectedLight.directDiffuse *= pdFill;
  reflectedLight.indirectDiffuse *= pdFill;
${PHOTO_LIT}${rbLit(BAY_PODIUM_LIT)} {${rlPodiumLit(BAY_PODIUM_LIT)}}
  `,
});
