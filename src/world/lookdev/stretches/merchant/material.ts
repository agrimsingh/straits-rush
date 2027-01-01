import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import type { Rect } from '../../stretch/dress/geo';
import { GAME_TITLE } from '../../../../core/brand';
import { COMMON, lightFor } from './road';

/** Surfaces of the modelled structures, carried in the dress vertex layout. */
export const K = { concrete: 0, plaster: 1, metal: 2, timber: 3, tile: 4, glass: 5, sign: 6, panel: 7, facet: 8, flat: 9, lamp: 10, cut: 11, lattice: 12, coat: 13, teal: 14, lime: 15, gilt: 16, jointed: 17, roof: 18 } as const;
const SCANS = ['CONCRETE', 'PLASTER', 'PAINTED_METAL', 'TIMBER', 'CLAY_TILE'];

const BODY = /* glsl */ `
{
  int k = int(vK.x + 0.5);
  vec2 p = vU, gx = dFdx(p), gy = dFdy(p);
  float aa = max(length(gx), length(gy)) * 0.6 + 0.002;
  vec3 alb = vC.rgb; float rgh = 0.85, met = 0.0, ao = vC.a, glow = 0.0;
  vec2 bmp = vec2(0.0);
  float night = 0.0;
#ifdef SR_LIT
  night = srNight;
#endif
  if (k <= 4) {
    PbrSample s = pbrSample(M_SCAN[k], p, gx, gy);
    alb *= mix(vec3(1.0), vec3(stLum(s.rel)), k == 2 ? 0.4 : 0.8);
    rgh = k == 2 ? 0.55 : 0.88; bmp = s.normal * 0.6; ao *= s.ao;
    if (abs(vN.y) < 0.5 && k <= 1) alb *= mix(vec3(1.0), vec3(0.72, 0.7, 0.66), pbrWear(p, gx, gy, -1.0) * 0.9);
  } else if (k == 5) {
    // Glazing: mullions on a 1.5 x 1.8 m grid, a dim interior and a few lit rooms after dark.
    vec2 q = p / vec2(1.5, 1.8), c = floor(q), e = (0.5 - abs(fract(q) - 0.5)) * vec2(1.5, 1.8);
    float bar = stBand(min(e.x, e.y), 0.03, aa);
    float h = pbrHash(floor(p / vec2(4.5, 3.6)));
    vec3 inner = vec3(0.03, 0.035, 0.035) * (0.6 + 0.8 * h);
    glow = step(0.55, h) * 0.5 * night * (1.0 - bar);
    // Tinted coated glass keeps some body colour, with a spandrel band at each floor.
    float span = step(fract(p.y / 3.6), 0.22);
    vec3 tint = alb * (0.8 + 0.3 * pbrHash(c)) * mix(1.0, 0.7, span);
    alb = mix(mix(inner, tint, 0.85), vec3(0.12), bar);
    met = mix(0.55, 0.0, bar); rgh = mix(0.12 + 0.06 * pbrHash(c), 0.5, bar);
  } else if (k == 6 || k == 11) {
    vec4 t = textureGrad(mSigns, p, gx, gy);
    if (k == 11 && t.a < 0.5) discard;
    alb = t.rgb * 0.85; rgh = 0.5; glow = vK.y * night;
  } else if (k == 7) {
    vec2 e = (0.5 - abs(fract(p / vec2(1.2, 1.5)) - 0.5)) * vec2(1.2, 1.5);
    alb *= (1.0 - 0.35 * stBand(min(e.x, e.y), 0.012, aa)) * (0.97 + 0.06 * pbrHash(floor(p / vec2(1.2, 1.5))));
    rgh = 0.6;
  } else if (k == 8) {
    // Faceted cladding: each cell is a shallow pyramid.
    vec2 q = fract(p / 0.9) - 0.5;
    float f = 1.0 - smoothstep(0.08, 0.3, aa);
    vec2 dir = abs(q.x) > abs(q.y) ? vec2(sign(q.x), 0.0) : vec2(0.0, sign(q.y));
    bmp = dir * 0.55 * f; alb *= 1.0 + (dir.y * 0.12 - dir.x * 0.06) * f;
    rgh = 0.6;
  } else if (k == 12) {
    // Pale diamond lattice over blue-grey glazing.
    const vec2 C = vec2(3.2, 8.0);
    vec2 q = p / C, r = vec2(q.x + q.y, q.x - q.y);
    vec2 e = abs(fract(r) - 0.5);
    float bar = stBand((0.5 - max(e.x, e.y)) * 2.97, 0.24, aa);
    float h = pbrHash(floor(r));
    vec3 pane = vec3(0.09, 0.12, 0.16) * (0.8 + 0.4 * h) * mix(1.0, 0.7, step(fract(p.y / 4.0), 0.15));
    alb = mix(pane, alb, bar); met = mix(0.45, 0.0, bar); rgh = mix(0.18, 0.7, bar);
    glow = (1.0 - bar) * 0.3 * night;
  } else if (k == 13) {
    // Coated metal cladding, par = roughness.
    alb *= 0.96 + 0.08 * pbrNoise(p * 0.35); rgh = vK.z; met = 0.1;
  } else if (k == 14) {
    // One teal pane, par = its seed: a soft reflection gradient over a dim room.
    float t = fract(vK.z * 7.31);
    alb *= mix(0.6, 1.25, smoothstep(0.25, 0.85, pbrNoise(vec2(p.x * 0.4 + t * 9.0, p.y * 0.7)))) * mix(0.8, 1.15, t);
    met = 0.35; rgh = 0.14 + 0.1 * t; glow = step(0.6, t) * 0.4 * night;
  } else if (k == 15) {
    // Painted plaster: fine grain, faint vertical rain streaks and light grime near the ground. par = shade.
    PbrSample s = pbrSample(M_SCAN[1], p * 0.8, gx * 0.8, gy * 0.8);
    float fine = 1.0 - smoothstep(0.01, 0.05, aa), mid = 1.0 - smoothstep(0.03, 0.12, aa);
    float grain = (pbrNoise(p * 38.0) - 0.5) * fine + (pbrNoise(p * 11.0 + 5.0) - 0.5) * mid;
    float col = pbrNoise(vec2(p.x * 5.0, p.y * 0.22)) * 0.6 + pbrNoise(vec2(p.x * 13.0 + 3.0, p.y * 0.5)) * 0.4;
    float streak = smoothstep(0.5, 0.78, col) * (0.55 + 0.45 * pbrNoise(p * vec2(0.5, 0.3) + 9.0));
    float n = pbrNoise(p * 0.6) * 0.6 + pbrNoise(p * 2.3 + 3.0) * 0.4;
    alb *= mix(1.0, stLum(s.rel), 0.6) * (0.94 + 0.1 * (n - 0.5) + 0.07 * grain);
    alb *= mix(vec3(1.0), vec3(0.86, 0.85, 0.82), streak);
    alb *= mix(vec3(0.8, 0.78, 0.74), vec3(1.0), smoothstep(0.0, 1.6 + n, p.y));
    alb *= vK.z;
    rgh = 0.92; bmp = s.normal * 0.3 + (vec2(pbrNoise(p * 14.0), pbrNoise(p * 14.0 + 17.0)) - 0.5) * 0.08 * mid;
  } else if (k == 18) {
    // Matte grey roof tiles in courses; u runs along the eave, v up the slope. par = strength of the courses.
    vec2 q = p / vec2(0.32, 0.36), c = floor(q), t = fract(q);
    float f = vK.z * (1.0 - smoothstep(0.06, 0.25, aa));
    float roll = 0.5 + 0.5 * cos(t.x * 6.2832), lip = smoothstep(0.0, 0.25, t.y);
    alb *= mix(0.85, (0.62 + 0.5 * roll) * (0.75 + 0.25 * lip) * (0.9 + 0.2 * pbrHash(c)), f);
    alb *= 0.9 + 0.2 * pbrNoise(p * 0.4);
    rgh = 1.0; bmp = vec2(sin(t.x * 6.2832) * 0.5, 0.0) * f;
  } else if (k == 17) {
    // Jointed cladding seen from across the junction: filtered joints that stay readable at distance.
    const vec2 C = vec2(1.4, 1.8);
    vec2 q = p / C, e = (0.5 - abs(fract(q) - 0.5)) * C, fw = max((abs(gx) + abs(gy)) * 0.5, vec2(0.002));
    vec2 hw = clamp(fw * 0.7, vec2(0.02), vec2(0.25));
    float jx = stBand(e.x, hw.x, fw.x), jy = stBand(e.y, hw.y, fw.y);
    float h = pbrHash(floor(q));
    alb *= (0.95 + 0.09 * h) * (0.97 + 0.06 * pbrNoise(p * 0.3)) * (1.0 - 0.6 * max(jx, jy));
    rgh = 0.5 + 0.2 * h; met = 0.1;
  } else if (k == 16) { rgh = vK.z; met = mix(0.25, 0.5, night); glow = 0.12 * night;
  } else if (k == 10) { glow = vK.y * max(night, 0.05); rgh = 0.4; }
  else rgh = vK.z;
  diffuseColor.rgb = alb * mix(0.75, 1.0, ao);
  roughnessFactor = rgh; metalnessFactor = met;
  totalEmissiveRadiance += (k == 5 || k == 14 ? vec3(1.0, 0.8, 0.55) : alb) * glow * mGlow;
  mBmp = bmp;
#ifdef SR_LIT
  srAO = ao; srPuddleMask = 0.0;
#endif
}
`;

export function structureMaterial(signs: THREE.Texture, rich: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  m.name = 'merchant-structures';
  m.userData.pbr = 'own';
  const glow = { value: 1 };
  extendMaterial(m, {
    id: `merchant-structures-${rich ? 1 : 0}`, uniforms: { ...pbrUniforms, mSigns: { value: signs }, mGlow: glow },
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 dUv; attribute vec4 dCol; attribute vec4 dSurf; varying vec2 vU; varying vec4 vC; varying vec3 vK; varying vec3 vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = dUv; vC = dCol; vK = dSurf.xyz; vN = normal;');
      s.fragmentShader = lightFor(s.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec2 vU; varying vec4 vC; varying vec3 vK; varying vec3 vN; uniform sampler2D mSigns; uniform float mGlow; vec2 mBmp = vec2(0.0);
const int M_SCAN[5] = int[5](${SCANS.map((n) => `PBR_${n}`).join(', ')});`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${BODY}`)
        // Unglazed tiles keep their dark body at grazing angles.
        .replace('#include <aomap_fragment>', 'if (int(vK.x + 0.5) == 18) { reflectedLight.directSpecular *= 0.1; reflectedLight.indirectSpecular *= 0.15; reflectedLight.directDiffuse *= 0.7; }\n#include <aomap_fragment>')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), dFdx(vU), dFdy(vU), mBmp);'), rich);
    },
  });
  return { material: m, glow };
}

const RACE = ['brand', 'kopi', 'squall', 'tide', 'bande', 'palm', 'chevL', 'chevR', 'd50', 'flagA', 'flagB', 'banner'] as const;
export type SignId = 'central' | 'hump' | 'street' | 'seafood' | 'hotel' | 'plaque' | 'bird' | 'keep' | (typeof RACE)[number];

/** Lettering and road signs seen on this stretch, drawn into one small atlas. */
export function signAtlas(): { tex: THREE.CanvasTexture; rects: Record<SignId, Rect> } {
  const W = 1024, H = 1024, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const rect = (x: number, y: number, w: number, h: number): Rect => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
  const text = (t: string, x: number, y: number, px: number, col: string, max: number, weight = 'bold') => {
    g.font = `${weight} ${px}px Arial, Helvetica, sans-serif`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, max);
  };
  g.fillStyle = '#1a1614'; g.fillRect(512, 880, 512, 128);
  text('同濟醫院', 768, 946, 96, '#c8a048', 470, 'bold');
  // Gilt bird with raised wings.
  g.save(); g.translate(64, 832); g.fillStyle = '#c49a3c';
  const wing = (pts: number[]) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]); g.fill(); };
  wing([-6, 10, -50, -6, -40, -54, -34, -50, -30, -44, -28, -52, -24, -50, -22, -44, -18, -38, -16, -44, -12, -42, -10, -14, 8, -4]);
  wing([4, 0, 20, -30, 50, -30, 44, -24, 40, -22, 48, -20, 46, -16, 38, -14, 34, -12, 40, -8, 36, -4, 22, 4, 8, 14]);
  wing([-14, 6, 0, -14, 18, -6, 30, -10, 34, 0, 40, 2, 42, 8, 36, 6, 30, 8, 24, 26, 6, 28, -6, 40, -20, 50, -24, 44, -26, 40, -34, 44, -36, 38, -20, 28, -14, 6]);
  g.strokeStyle = '#8a6824'; g.lineWidth = 2.5; g.beginPath();
  for (let i = 0; i < 4; i++) { g.moveTo(-10 + i * 3, 4); g.quadraticCurveTo(-30 + i * 5, -10, -34 + i * 6, -40 + i * 3); }
  g.moveTo(-8, 12); g.quadraticCurveTo(6, 22, 22, 10); g.moveTo(-8, 26); g.lineTo(-24, 40); g.stroke(); g.restore();
  text('clarke', 130, 78, 62, '#e08a1e', 220); text('quay', 150, 132, 62, '#e08a1e', 200); text('central', 620, 96, 190, '#e8961e', 740);
  // Hump warning with its distance plate.
  g.fillStyle = '#eeeeea'; g.fillRect(0, 200, 256, 300);
  g.beginPath(); g.moveTo(128, 214); g.lineTo(240, 410); g.lineTo(16, 410); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 22; g.strokeStyle = '#c0282c'; g.stroke();
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(70, 385); g.quadraticCurveTo(128, 320, 186, 385); g.fill();
  text('100 m', 128, 458, 62, '#111', 230);
  g.fillStyle = '#1d6b4a'; g.fillRect(256, 200, 512, 110); text('Merchant Rd', 512, 257, 72, '#f2f2ee', 470);
  g.fillStyle = '#1f8fa8'; g.fillRect(256, 310, 512, 110); text('TUNG LOK', 512, 348, 54, '#f4f4f0', 400); text('SEAFOOD', 512, 396, 34, '#f4f4f0', 300);
  text('FOREVER', 512, 467, 72, '#3a3c3c', 500);
  g.fillStyle = '#1c4fa0'; g.beginPath(); g.arc(896, 328, 124, 0, 7); g.fill();
  g.save(); g.translate(896, 328); g.rotate(-Math.PI / 4); g.fillStyle = '#f4f4f0'; g.fillRect(-14, -20, 28, 100);
  g.beginPath(); g.moveTo(0, -90); g.lineTo(55, -15); g.lineTo(-55, -15); g.fill(); g.restore();
  // Race hoardings, chevrons, braking boards and flags.
  const race = {} as Record<(typeof RACE)[number], Rect>;
  const cell = (id: (typeof RACE)[number], x: number, y: number, w: number, h: number, bg: string) => { g.fillStyle = bg; g.fillRect(x, y, w, h); race[id] = rect(x + 2, y + 2, w - 4, h - 4); };
  const boards: [(typeof RACE)[number], string, string, string][] = [
    ['brand', GAME_TITLE.toUpperCase(), '#b8432a', '#fbf3e6'], ['kopi', 'KOPI CORNER', '#5a2c1c', '#f6e7c8'], ['squall', 'SQUALL TYRES', '#1b1d22', '#e0c060'],
    ['tide', 'TIDEWELL', '#2c4474', '#ffffff'], ['bande', 'BANDEKO', '#ece8de', '#a33a30'], ['palm', 'PALMWRIGHT', '#22543a', '#f1ead2'],
  ];
  boards.forEach(([id, name, bg, fg], i) => {
    const x = (i % 4) * 256, y = 512 + Math.floor(i / 4) * 128;
    cell(id, x, y, 256, 128, bg);
    g.fillStyle = fg; g.fillRect(x + 14, y + 96, 228, 6);
    text(name, x + 128, y + 58, 52, fg, 226, 'italic 900');
  });
  for (const [id, x, dir] of [['chevL', 512, -1], ['chevR', 768, 1]] as const) {
    cell(id, x, 640, 256, 128, '#16181c');
    g.fillStyle = '#f4f2ea';
    for (let i = 0; i < 3; i++) {
      const c = x + 52 + i * 76, y = 704;
      g.beginPath(); g.moveTo(c - 26 * dir, y - 46); g.lineTo(c - 2 * dir, y - 46); g.lineTo(c + 30 * dir, y); g.lineTo(c - 2 * dir, y + 46); g.lineTo(c - 26 * dir, y + 46); g.lineTo(c + 6 * dir, y); g.fill();
    }
  }
  for (const [id, x, n] of [['d50', 128, '50']] as const) {
    cell(id, x, 768, 128, 128, '#f2f2ee'); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(x + 8, 776, 112, 112); text(n, x + 64, 834, 64, '#111', 96, '900');
  }
  for (const [id, x, bg, fg] of [['flagA', 256, '#b8432a', '#fbf3e6'], ['flagB', 384, '#1f4f7a', '#ffffff']] as const) {
    cell(id, x, 768, 128, 256, bg);
    g.fillStyle = fg; g.fillRect(x, 990, 128, 10); g.fillRect(x, 790, 128, 10);
    g.save(); g.translate(x + 64, 896); g.rotate(-Math.PI / 2); text(id === 'flagA' ? GAME_TITLE.toUpperCase() : 'RIVER RUN', 0, 0, 44, fg, 180, 'italic 900'); g.restore();
  }
  cell('banner', 512, 768, 512, 96, '#b8432a');
  g.fillStyle = '#fbf3e6';
  for (let i = 0; i < 6; i++) for (const x of [520, 984]) g.fillRect(x + (i % 2) * 14, 774 + i * 14, 14, 14);
  text(`${GAME_TITLE.toUpperCase()}  ·  RIVER RUN`, 768, 818, 46, '#fbf3e6', 410, 'italic 900');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, rects: { ...race, central: rect(0, 0, 1024, 200), hump: rect(0, 200, 256, 300), street: rect(256, 200, 512, 110), seafood: rect(256, 310, 512, 110), hotel: rect(256, 420, 512, 90), plaque: rect(512, 880, 512, 128), bird: rect(4, 772, 120, 120), keep: rect(768, 200, 256, 256) } };
}
