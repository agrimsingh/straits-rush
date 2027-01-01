// Daylight on the service wall along Upper Hokien Street. On river-run that wall is drawn by the street's
// dressing (lookdev/stretches/hokien/fronts.ts); this reworks how its cladding, openings and loading bay take
// the morning light, inside the dressing's own shader. After dark the dressing's own look returns unchanged.
import * as THREE from 'three';
import { extendMaterial } from '../../../render/lighting/shared';
import { DECK, ORIGIN, REAR_SLOTS, REAR_X, ROT, SITE, UNDER } from './plan';

const f = (v: number) => v.toFixed(3);

/** Mean albedo of the cladding and the spread of its panel tones, low and high on the wall. */
const ALBEDO = 0.39, CONTRAST = 1.3, UPPER_CONTRAST = 1.3;
/** Share of the shared shade cut kept on the wall, rise of fill up the wall, and gain of the upper wall. */
const SHADE_KEPT = 0.6, RISE = 0.35, UPPER_GAIN = 0.9, SHADE_TINT = 0.5;
/** Width of a group of panels, and strengths of joints, grain, edge relief and reflections. */
const CELL = 2.0, JOINTS = 0.85, GRAIN = 0.5, RELIEF = 0.7, SPECULAR = 0.7;
/** Tone of the shutter, gain of the loading bay's lamps, muting of its colours, and depth of the slot glazing. */
const SHUTTER = 0.55, BAY_LAMP = 0.3, BAY_MUTE = 0.4, SLOT_Z = 0.1;
/** Lamp level at which the dressing's own look takes over. */
const DUSK = 0.5;

/** Heights of the panel courses from the ground up, read off street photographs. */
const COURSES = [1.3, 1.5, 1.6, 1.5, 1.7, 1.5, 1.6, 1.5, 1.6, 1.2, 1.5, 1.5, 1.6, 1.3, 1.3, 1.4, 1.45, 1.45];
const CB = COURSES.reduce((b, c) => [...b, b[b.length - 1] + c], [0]);
CB[CB.length - 1] = Math.max(CB[CB.length - 1], DECK) + 1;
const CI = Array.from({ length: 56 }, (_, i) => { let k = 0; while (k < COURSES.length - 1 && CB[k + 1] <= i * 0.5) k++; return k; });

const C = Math.cos(ROT), S = Math.sin(ROT);
const O = [ORIGIN[0] + S * SITE.z1, ORIGIN[1], ORIGIN[2] + C * SITE.z1];
const FRAME = /* glsl */`
const vec3 rwO = vec3(${O.map(f).join(', ')});
const vec2 rwX = vec2(${C.toFixed(5)}, ${(-S).toFixed(5)});
const vec2 rwZ = vec2(${S.toFixed(5)}, ${C.toFixed(5)});
vec3 rwAt(vec3 p) { vec3 d = p - rwO; return vec3(dot(d.xz, rwX), d.y, dot(d.xz, rwZ)); }
bool rwIn(vec2 p, vec4 r) { return p.x > r.x && p.x < r.y && p.y > r.z && p.y < r.w; }
`;
const SLOTS = REAR_SLOTS.filter(([a, b]) => b - a >= 2);

const PARS = /* glsl */`
${FRAME}
const float rwCB[${CB.length}] = float[${CB.length}](${CB.map(f).join(', ')});
const int rwCI[56] = int[56](${CI.join(', ')});
const vec4 rwSlot[${SLOTS.length}] = vec4[${SLOTS.length}](${SLOTS.map((s) => `vec4(${s.map(f).join(', ')})`).join(', ')});
// 1 cladding, 2 fittings in the wall, 3 inside recesses, 4 loading bay.
float rwK = 0.0, rwSheen = 0.0, rwDay = 0.0, rwForm = 1.0, rwShade = 0.0, rwCut = 0.0;
vec3 rwP = vec3(0.0);
float rwH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rwL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Share of a pixel of width fw covered by a joint of half width w at distance d.
float rwJoint(float d, float w, float fw) {
  float a = max(d - w, -fw * 0.5), b = min(d + w, fw * 0.5);
  return clamp((b - a) / fw, 0.0, 1.0);
}
// Panel at x along course r: [offset inside the panel, panel width, id].
vec3 rwPanel(float x, float r) {
  float W = ${f(CELL)};
  x += rwH(vec2(r, 7.0)) * W;
  float c = floor(x / W), u = x / W - c;
  float h = rwH(vec2(c, r)), h2 = rwH(vec2(c + 31.0, r + 5.0));
  float s1 = 1.0, s2 = 1.0, s3 = 1.0;
  if (h < 0.1) { /* one full panel */ }
  else if (h < 0.36) s1 = h2 < 0.5 ? 0.5 : 0.6;
  else if (h < 0.54) s1 = h2 < 0.5 ? 0.22 : 0.78;
  else if (h < 0.76) { s1 = h2 < 0.5 ? 0.4 : 0.22; s2 = h2 < 0.5 ? 0.6 : 0.7; }
  else if (h < 0.86) { s1 = 0.25; s2 = 0.5; s3 = 0.75; }
  else { s1 = h2 < 0.5 ? 0.5 : 0.2; s2 = h2 < 0.5 ? 0.8 : 0.7; }
  float a = 0.0, b = s1, i = 0.0;
  if (u >= s1) { a = s1; b = s2; i = 1.0; }
  if (u >= s2) { a = s2; b = s3; i = 2.0; }
  if (u >= s3) { a = s3; b = 1.0; i = 3.0; }
  return vec3((u - a) * W, (b - a) * W, c * 4.0 + i);
}
// Greys of the real cladding, relative to its mean: mostly mid grey with a few pale strips.
float rwTone(float h, float w) {
  if (w < 0.6) h = mix(h, 1.0, 0.3);
  return h < 0.08 ? 0.74 : h < 0.3 ? 0.87 : h < 0.62 ? 0.98 : h < 0.84 ? 1.12 : 1.42;
}
const vec3 rwHue = vec3(0.94, 0.995, 1.1);
`;

const PRE = /* glsl */`
rwP = rwAt(vDW);
rwDay = 1.0 - smoothstep(0.0, ${f(DUSK)}, on);
`;

const PANEL = /* glsl */`
} else if (id == 77 && rwDay > 0.0) {
  vec2 w = rwP.xy, wx = hWallD(px), wy = hWallD(py);
  float fx = abs(wx.x) + abs(wy.x) + 1e-4, fy = abs(wx.y) + abs(wy.y) + 1e-4;
  float y = max(w.y, 0.0);
  int ci = rwCI[clamp(int(y * 2.0), 0, 55)];
  if (y >= rwCB[ci + 1] && ci < ${COURSES.length - 1}) ci++;
  float r = float(ci), y0 = rwCB[ci], y1 = rwCB[ci + 1];
  vec3 pn = rwPanel(w.x, r);
  float lx = pn.x, pw = pn.y, ly = (y - y0), ph = (y1 - y0);
  vec2 pid = vec2(pn.z, r * 3.1);
  float h1 = rwH(pid + 11.0), h2 = rwH(pid + 57.3), h3 = rwH(pid + 91.7);
  float up = smoothstep(6.0, 14.0, w.y);
  // Distant panels settle toward the mean.
  float aa = 1.0 - smoothstep(0.4, 1.3, fx / max(pw, 0.7));
  float tone = mix(1.0, rwTone(h1, pw), ${f(CONTRAST)} * aa * mix(1.0, ${f(UPPER_CONTRAST)}, up));
  vec3 hue = rwHue * mix(vec3(1.012, 1.0, 0.985), vec3(0.985, 1.0, 1.02), h2);
  vec3 col = hue * ${f(ALBEDO)} * tone;
  // Faint mottling and brushed grain of each sheet.
  vec2 mq = w + vec2(h2, h3) * 20.0;
  vec4 m1 = textureGrad(dNoise, mq / 4.0, wx / 4.0, wy / 4.0);
  vec4 m2 = textureGrad(dNoise, mq / 1.1, wx / 1.1, wy / 1.1);
  col *= 1.0 + (m1.b - 0.5) * 0.1 + (m2.a - 0.5) * 0.06;
  vec2 gq = vec2(fract(h1 * 3.7) * 0.6 + lx / 8.0, clamp(ly / 3.2 + h2 * 0.3, 0.02, 0.98));
  float grain = hWear(gq, wx / vec2(8.0, 3.2), wy / vec2(8.0, 3.2)).b - 0.214;
  col *= 1.0 + grain * ${f(1.6 * GRAIN)};
  // Soft staining on a few lower panels, splash along the foot and faint runs under openings.
  float low = 1.0 - smoothstep(2.0, 7.0, w.y);
  vec4 m3 = textureGrad(dNoise, mq / 7.0, wx / 7.0, wy / 7.0);
  float stain = step(0.9, h3) * smoothstep(0.35, 0.8, m3.r * 0.6 + m1.g * 0.4) * low;
  vec4 broad = textureGrad(dNoise, w / 29.0, wx / 29.0, wy / 29.0);
  float reach = 1.0 + 1.4 * broad.g + 0.4 * h3;
  float foot = 0.0;
  if (w.y < reach) foot = 1.0 - hWear(vec2(hMirrorU(w.x / 9.0), clamp(w.y / reach, 0.02, 0.98)), wx / vec2(9.0, reach), wy / vec2(9.0, reach)).g;
  vec2 run = hRunoff(w);
  float shed = 0.0;
  if (run.x > 0.0) {
    vec2 soft = vec2(0.03, 0.05), sv = vec2(3.0, 9.0);
    float streak = 1.0 - hWear(vec2(hMirrorU(w.x / 7.0 + 0.3), clamp(0.9 - run.y * 0.9, 0.02, 0.98)), soft, soft.yx).r;
    float blot = smoothstep(0.35, 0.75, textureGrad(dNoise, w / sv, wx / sv, wy / sv).g);
    shed = run.x * smoothstep(0.0, 0.15, run.y) * (1.0 - smoothstep(0.3, 1.0, run.y)) * (0.25 + 0.4 * streak) * (0.4 + 0.9 * blot);
  }
  float dirt = clamp(max(max(stain * 0.6, foot * 0.5), shed), 0.0, 1.0);
  col *= mix(vec3(1.0), vec3(0.72, 0.69, 0.65), dirt);
  // Fine open joints.
  float ex = min(lx, pw - lx), ey = min(ly, ph - ly);
  float joint = max(rwJoint(ex, 0.008, max(fx, 0.004)), rwJoint(ey, 0.008, max(fy, 0.004)));
  col *= 1.0 - ${f(0.6 * JOINTS)} * joint;
  // Each sheet sits in a shallow reveal: its top edge is shaded, its lower lip catches light.
  float topE = 1.0 - smoothstep(0.0, 0.08 + fy, ph - ly);
  float botE = 1.0 - smoothstep(0.0, 0.06 + fy, ly);
  rwForm = 1.0 + ${f(RELIEF)} * (0.08 * botE - 0.14 * topE + 0.06 * (ly / ph - 0.5));
  alb = col;
  rough = mix(mix(0.36, 0.66, h2), 0.85, max(dirt, joint)); metal = 0.0;
  bn = (vec2(h2, h3) - 0.5) * 0.03 * aa;
  dAO = mix(1.0, dAO, 0.5);
  rwK = 1.0; rwSheen = (h3 - 0.5) * aa;
  em = 0.0;
`;

// After every surface has been set up.
const POST = /* glsl */`
if (rwDay > 0.0 && rwK == 0.0 && rwP.x > ${f(SITE.x0 - 0.2)} && rwP.x < ${f(REAR_X + 0.2)} && rwP.z < 0.45 && rwP.z > -12.5 && rwP.y < ${f(DECK + 0.2)} && rwP.y > -0.5) {
  vec2 w = rwP.xy;
  bool bay = rwIn(w, vec4(-9.2, -1.6, -1.0, 4.9));
  vec3 alb0 = alb; float ao0 = dAO;
  if (bay && rwP.z < 0.2) {
    rwK = 4.0;
    float bx = rwP.x + 5.4, bz = -rwP.z;
    if (id == 71) {
      // Slimmer, dimmer tubes.
      float thin = abs(bx) > 3.0 ? 1.0 - smoothstep(0.03, 0.06, abs(rwP.y - 3.05)) : (abs(N.y) > 0.5 ? 1.0 : 1.0 - smoothstep(0.02, 0.04, abs(rwP.y - 3.775)));
      dEmit = mix(dEmit, dEmit * ${f(BAY_LAMP)} * thin * vec3(1.0, 0.9, 0.74), rwDay);
      alb = mix(alb, vec3(0.12, 0.11, 0.1), 1.0 - thin);
    } else {
      float l = rwL(alb);
      float sat = max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b));
      vec2 bq = vec2(bz + bx * 0.5, rwP.y);
      float grime = textureLod(dNoise, bq / 6.0, 1.0).r;
      alb = mix(alb, vec3(l), ${f(BAY_MUTE)} * smoothstep(0.03, 0.15, sat)) * (0.85 + 0.3 * grime);
    }
  } else if (rwP.z > -3.3 && id != 71) {
    if (enc > 0.3) {
      rwK = 3.0;
      if (id == 73 && rwIn(w, vec4(27.5, 29.1, -1.0, 3.1))) alb *= 0.75;
    } else if (id == 73 || id == 72 || id == 74) {
      rwK = 2.0;
      float l = rwL(alb);
      bool shutter = rwIn(w, vec4(44.3, 50.7, -1.0, 4.4));
      bool vent = rwIn(w, vec4(44.3, 50.7, 4.4, 6.0)) || rwIn(w, vec4(37.5, 40.5, 4.5, 6.4)) || rwIn(w, vec4(8.5, 10.9, 4.5, 6.4)) || rwIn(w, vec4(-19.7, -17.3, 4.5, 6.4));
      bool louvre = rwIn(w, vec4(52.7, 55.9, 1.1, 4.3));
      bool blocks = rwIn(w, vec4(52.7, 55.9, 4.9, 6.8));
      vec3 silver = rwHue * ${f(ALBEDO)};
      if (shutter && id == 73) {
        // Galvanised shutter: mid silver, darker under its head.
        float head = mix(1.0, 0.6, smoothstep(3.6, 4.4, w.y));
        alb = silver * ${f(SHUTTER)} * clamp(l / 0.14, 0.45, 1.5) * head;
        dAO = mix(dAO, 1.0, 0.5);
      } else if (vent && id == 73) {
        alb = silver * 0.75 * clamp(0.35 + l / 0.12, 0.35, 1.5);
        dAO = mix(dAO, 1.0, 0.5);
      } else if (vent && id == 72) {
        alb = mix(alb, silver * 0.8, 0.8);
      } else if (louvre && id == 73) {
        alb = silver * clamp(0.1 + l * 5.0, 0.1, 0.4);
      } else if (louvre && id == 72) {
        alb = l > 0.3 ? silver * 0.6 : silver * 0.25;
      } else if (blocks && id == 73) {
        alb = mix(alb, silver * clamp(0.3 + l * 1.3, 0.3, 1.0), 0.8);
      } else if (id == 74 && rwP.y < ${f(DECK - 0.2)}) {
        alb = mix(alb, silver * 0.75 * clamp(l / 0.15, 0.7, 1.2), 0.7);
      }
    }
  }
  alb = mix(alb0, alb, rwDay); dAO = mix(ao0, dAO, rwDay);
}
`;

const LIT = /* glsl */`
if (rwDay > 0.0 && rwK > 0.0) {
  vec3 dd = reflectedLight.directDiffuse, idf = reflectedLight.indirectDiffuse;
  vec3 nd = dd, ni = idf;
  if (rwK < 2.5) {
    // A tall pale wall beside an open road keeps more fill in shade than a small object does.
    float back = (1.0 - rwCut * ${f(SHADE_KEPT)} * rwShade) / max(1.0 - rwCut * rwShade, 0.1);
    // Sky reaches the upper wall more freely than its foot.
    float rise = mix(${f(1 - RISE / 2)}, ${f(1 + RISE / 2)}, smoothstep(0.0, 10.0, rwP.y)) * mix(1.0, ${f(UPPER_GAIN)}, smoothstep(8.0, 16.0, rwP.y));
    vec3 tint = mix(vec3(1.0), vec3(0.95, 1.0, 1.08), ${f(SHADE_TINT)} * rwShade);
    ni = idf * back * rise * tint * rwForm * (1.0 + rwSheen * 0.12);
    nd = dd * rwForm;
    reflectedLight.indirectSpecular *= mix(1.0, ${f(SPECULAR)} * back * (1.0 + rwSheen * 1.2), rwDay);
    reflectedLight.directSpecular *= mix(1.0, ${f(SPECULAR)}, rwDay);
  } else if (rwK < 3.5) {
    ni = mix(idf, vec3(rwL(idf)), 0.5);
  } else {
    // Warm lamps inside, daylight falling off from the mouth.
    vec3 warm = vec3(1.18, 1.05, 0.78);
    float deep = mix(1.1, 0.75, smoothstep(0.0, 10.0, -rwP.z));
    float pool = 0.5 + 0.5 * cos((rwP.z + 0.2) * 3.3);
    float high = mix(0.8, 1.1, smoothstep(0.3, 3.0, rwP.y)) * (1.0 - 0.3 * smoothstep(3.4, 4.4, rwP.y)) * (0.9 + 0.2 * pool);
    ni = idf * warm * deep * high;
    reflectedLight.indirectSpecular *= mix(1.0, 0.6, rwDay);
  }
  reflectedLight.directDiffuse = mix(dd, nd, rwDay);
  reflectedLight.indirectDiffuse = mix(idf, ni, rwDay);
}
`;

// Car park slots high on the wall are glazed strips with slim mullions.
const GLASS = /* glsl */`
  if (rwDay > 0.0 && id == 75 && rwP.y > 9.0 && rwP.z < 0.4 && rwP.z > -1.0 && rwP.x > -80.0 && rwP.x < 73.0) {
    vec4 sl = vec4(-7.6, -3.6, 9.6, 10.8);
    for (int i = 0; i < ${SLOTS.length}; i++) if (rwIn(rwP.xy, rwSlot[i] + vec4(-0.05, 0.05, -0.05, 0.05))) sl = rwSlot[i];
    vec2 sz = sl.yw - sl.xz, q = rwP.xy - sl.xz;
    float n = max(2.0, floor(sz.x / 1.5 + 0.5)), pw = sz.x / n;
    float gx = q.x / pw, cell = min(floor(gx), n - 1.0);
    float pane = rwH(vec2(cell + sl.x, sl.z));
    float t = clamp(q.y / sz.y, 0.0, 1.0);
    float gfw = clamp(fw, 0.004, 0.2);
    float bar = dLine(abs(fract(gx + 0.5) - 0.5) * pw, 0.035, gfw);
    vec2 e = min(q, sz - q);
    float rim = dLine(min(e.x, e.y), 0.06, gfw);
    // Each pane mirrors a different share of sky and of the trees opposite.
    vec4 leaf = textureLod(dNoise, vec2(rwP.x / 9.0 + pane, t * 0.3 + pane * 3.0), 1.5);
    float skyK = smoothstep(0.45, 0.75, t * 0.8 + (pane - 0.5) * 0.7 + (leaf.r - 0.5) * 0.8);
    vec3 mir2 = mix(vec3(0.06, 0.08, 0.08), vec3(0.6, 0.68, 0.78), skyK);
    vec3 g2 = mix(room * 1.5, mir2, 0.75) * hK.w * inv;
    g2 *= mix(0.6, 1.0, smoothstep(0.0, 0.25, sz.y - q.y));
    g2 = mix(g2, vec3(0.08, 0.085, 0.09) * inv, max(bar, rim) * 0.9);
    dEmit = mix(dEmit, g2, rwDay);
  }
`;

// The cladding's quads sit a few millimetres apart in depth; on one plane no cracks open between them.
// Slot glazing comes forward so that it shows from the road.
const VERT = /* glsl */`
if (dEnv.x < ${f(DUSK)}) {
  vec3 q = rwAt(transformed);
  if (abs(dSurf.x - 77.0) < 0.5) transformed.xz += rwZ * (0.3 - q.z);
  else if (abs(dSurf.x - 75.0) < 0.5 && q.y > ${f(UNDER)} && q.y < ${f(DECK)} && abs(q.z + 0.7) < 0.02 && q.x > -60.0 && q.x < 70.0) transformed.xz += rwZ * (${f(SLOT_Z)} - q.z);
}
`;

// Doors and hatches share their reveals with the landmark's own; draw them in front of those.
const FOLD = /* glsl */`
if (dEnv.x < ${f(DUSK)} && hFold < 0.5 && dSurf.w > 0.3) {
  vec3 q = rwAt(vDW);
  if (q.z < 0.31 && q.z > -0.8 && (rwIn(q.xy, vec4(26.3, 29.1, 0.1, 7.5)) || rwIn(q.xy, vec4(67.7, 69.3, 0.1, 3.1)))) hFold = 1.0;
}
`;

const before = (src: string, at: string, add: string) => src.replace(at, () => add + at);

/** Reworks the daylight on the hotel's rear wall in the street dressing's material. */
export function relightRear(m: THREE.Material) {
  extendMaterial(m, {
    id: 'parkroyal-light-rear', order: 40,
    apply(s) {
      let g = s.fragmentShader;
      // Leave the material alone if the dressing's shader no longer has the places this hooks into.
      if (!g.includes('// Mirrored repeat inside one atlas cell.') || !g.includes('if (id == 70) {')) return;
      let v = s.vertexShader.replace('#include <common>', () => '#include <common>\n' + FRAME);
      v = v.replace('#include <begin_vertex>', () => '#include <begin_vertex>' + VERT);
      s.vertexShader = before(v, 'if (hFold > 0.5) {', FOLD);
      g = before(g, '// Mirrored repeat inside one atlas cell.', PARS);
      g = before(g, 'if (id == 70) {', PRE);
      g = before(g, '} else if (id == 77) {', PANEL);
      g = before(g, 'alb = vec3(0.012) + cover * 0.03;', GLASS);
      g = before(g, 'diffuseColor.rgb = alb * mix(0.7, 1.0, dAO);', POST);
      // Remember how much fill the shared shade response took away here.
      const end = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_end ?? '';
      const cut = 'vec3 isD = isT * (1.0 - isK.x * isS);';
      if (end.includes(cut)) g = g.replace('#include <lights_fragment_end>', () => end.replace(cut, cut + ' rwShade = isS; rwCut = isK.x;'));
      s.fragmentShader = before(g, '#include <aomap_fragment>', LIT);
    },
  });
}
