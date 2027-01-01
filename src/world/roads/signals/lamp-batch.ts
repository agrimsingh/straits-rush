// All live lamps in one instanced draw, driven by a state texture.
import * as THREE from 'three';
import type { LayerHost } from '../kit/layer';
import { GLYPHS, paintGlyphs } from './glyphs';
import { rich } from './stretch';
import { BEACON_HZ, FLASH_HZ, LAMP_RGB, LAMP_STRIDE, slots, writeStates } from './lamps';

const W = 256;
const v3 = (c: number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(',')})`;

const VERT_PARS = /* glsl */ `
attribute vec4 sgA; // slot, aspect, glyph, radius
attribute float sgPhase;
uniform highp sampler2D sgState;
uniform float sgTime;
varying vec3 vSgLit;
varying vec3 vSgOff;
varying vec3 vSgUv; // xy corner, z glyph
varying float vSgGrow;
`;

const VERT_MAIN = /* glsl */ `
int sgSlot = int(sgA.x + 0.5);
vec2 sgTx = texelFetch(sgState, ivec2(sgSlot % ${W}, sgSlot / ${W}), 0).rg * 255.0 + 0.5;
int sgSt = int(sgTx.x); int sgCount = int(sgTx.y); float sgGlyphI = sgA.z;
int sgAsp = int(sgA.y + 0.5);
vec3 R = ${v3(LAMP_RGB[0])}, Y = ${v3(LAMP_RGB[1])}, G = ${v3(LAMP_RGB[2])}, Wt = ${v3(LAMP_RGB[3])}, G2 = ${v3(LAMP_RGB[4])};
vec3 col = R; float on = 0.0; float lift = 0.0; float rad = sgA.w;
if (sgAsp == 0) { on = sgSt <= 1 ? 1.0 : 0.0; }
else if (sgAsp == 1) { col = Y; on = (sgSt == 3 || sgSt == 1) ? 1.0 : 0.0; }
else if (sgAsp == 2) { col = G; on = sgSt == 2 ? 1.0 : 0.0; }
else if (sgAsp == 3) { on = sgSt == 0 ? 1.0 : 0.0; }
else if (sgAsp == 4) { col = G2; on = sgSt == 4 ? 1.0 : (sgSt == 5 && fract(sgTime * ${FLASH_HZ.toFixed(2)}) < 0.55) ? 1.0 : 0.0; }
else if (sgAsp == 5) { col = Y; on = fract(sgTime * ${BEACON_HZ.toFixed(2)} + sgPhase) < 0.55 ? 1.0 : 0.0; }
else if (sgAsp == 6) { on = sgSt == 0 ? 0.25 : 0.0; }
else if (sgAsp == 7) { on = 1.0; col = sgSt == 2 ? G : sgSt == 3 ? Y : R; lift = sgSt == 2 ? -0.34 : sgSt == 3 ? 0.0 : 0.34; rad = 0.17; }
else if (sgAsp == 9) {
  col = sgSt >= 4 ? G2 : R;
  int dg = sgPhase > 0.5 ? sgCount / 10 : sgCount - (sgCount / 10) * 10;
  on = sgCount > 0 && (sgPhase < 0.5 || dg > 0) ? 1.0 : 0.0;
  sgGlyphI = 8.0 + float(dg); if (on == 0.0) rad = 0.0;
}
else if (sgAsp == 10) { on = 1.0; col = sgSt == 2 ? G : sgSt == 3 ? Y : R; }
else { col = Wt; on = 1.0; }
// The standing figure gives way to the countdown.
if (sgAsp == 3 && sgPhase > 1.5 && sgCount > 0) on = 0.0;
vSgLit = col * on; vSgOff = col; vSgUv = vec3(position.xy, sgGlyphI);
`;

// mvPosition is the quad centre when this runs.
const VERT_PROJ = (halo: boolean, fine = false) => /* glsl */ `
vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, lift, 0.0, 1.0);
float sgD = max(length(mvPosition.xyz), 0.5);
float sgPix = sgD * 2.0 / projectionMatrix[1][1] / 900.0;
vec3 sgRight = mat3(modelViewMatrix) * instanceMatrix[0].xyz;
bool sgBall = vSgUv.z > 5.5 && vSgUv.z < 6.5;
vec3 sgR = sgBall ? vec3(1.0, 0.0, 0.0) : sgRight;
vec3 sgU = sgBall ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 1.0, 0.0);
${halo ? `
vec3 sgN = cross(sgRight, vec3(0.0, 1.0, 0.0));
float facing = sgBall ? 1.0 : clamp(dot(normalize(sgN), -mvPosition.xyz / sgD) * 1.6, 0.0, 1.0);
vSgGrow = facing;
float ext = on * facing > 0.0 && sgAsp != 9 ? max(rad * ${fine ? '3.2' : '2.4'}, sgPix * 3.5) : 0.0;
vSgLit *= clamp(rad * ${fine ? '3.2' : '2.4'} / max(ext, 1e-3), 0.3, 1.0);
${fine ? `if (sgAsp == 10) {
  vSgGrow = -1.0; vSgLit = col * (1.0 - smoothstep(60.0, 110.0, sgD));
  mvPosition = modelViewMatrix * instanceMatrix * vec4(position.x * rad, 0.0, -position.y * rad * 1.3, 1.0);
} else {` : ''}
mvPosition.xyz -= mvPosition.xyz / sgD * 0.4;
mvPosition.xy += position.xy * ext;
${fine ? '}' : ''}
` : `
${fine ? 'if (sgAsp == 10) rad = 0.0;' : ''}
// keep distant lit lenses at least about 1.5 px wide
float ext = on > 0.0 && sgAsp != 6 && sgAsp != 9 ? max(rad, min(sgPix * 0.85, rad * 2.5)) : rad;
vSgGrow = ext > 0.0 ? 1.0 - rad * rad / (ext * ext) : 0.0;
mvPosition.xyz += (sgR * position.x + sgU * position.y) * ext;
mvPosition.xyz -= mvPosition.xyz / sgD * min(sgD * 0.004 + (ext - rad) * 2.0, sgD * 0.05);
if ((sgAsp == 6 || sgAsp == 9) && sgD > 60.0) mvPosition.xyz = vec3(0.0);
`}
gl_Position = projectionMatrix * mvPosition;
`;

const FRAG_PARS = /* glsl */ `
uniform sampler2D sgGlyph;
uniform float sgGain;
varying vec3 vSgLit;
varying vec3 vSgOff;
varying vec3 vSgUv;
varying float vSgGrow;
`;

const FRAG_MAIN = /* glsl */ `
vec2 sgP = vSgUv.xy;
float sgRr = length(sgP);
bool sgRound = vSgUv.z < 6.5;
if (sgRound && sgRr > 1.0) discard;
vec2 sgG = clamp(sgP * 0.5 + 0.5, 0.01, 0.99);
float sgMask = texture2D(sgGlyph, vec2((floor(vSgUv.z + 0.5) + sgG.x) / ${GLYPHS}.0, 1.0 - sgG.y)).r;
vec2 sgCell = fract(sgP * 9.0) - 0.5;
float sgNear = 1.0 - smoothstep(0.03, 0.09, fwidth(sgP.x));
float sgDots = mix(1.0, 0.55 + 0.9 * (1.0 - smoothstep(0.2, 0.5, length(sgCell))), sgNear);
bool sgGlobe = vSgUv.z > 5.5 && vSgUv.z < 6.5;
if (sgGlobe) sgDots = mix(1.0, 0.85 + 0.25 * sin(sgP.y * 30.0), sgNear);
float sgShade = sgGlobe ? 1.15 - 0.6 * sgRr * sgRr : 1.1 - 0.35 * sgRr * sgRr;
diffuseColor.rgb = sgGlobe ? vec3(0.42, 0.2, 0.02) * (1.0 - 0.5 * sgRr * sgRr) : vec3(0.004) + vSgOff * 0.0025 * sgMask;
if (vSgUv.z > 7.5) { if (sgMask < 0.3) discard; sgShade = 1.0; }
vec3 sgEmit = vSgLit * sgMask * sgDots * sgShade * sgGain * (1.0 - 0.45 * vSgGrow);
// a trace of white in the hot centre keeps the hue readable after tone mapping
sgEmit += dot(vSgLit, vec3(0.33)) * sgMask * sgGain * 0.02 * (1.0 - sgRr);
// unlit lenses stay near black under their visors, with a faint sheen of sky low on the glass
float sgSheen = sgGlobe || vSgUv.z > 7.5 ? 0.0 : smoothstep(0.1, -0.9, sgP.y) * smoothstep(1.0, 0.5, sgRr) * (1.0 - min(1.0, dot(vSgLit, vec3(1.0))));
`;
const LENS_SHADE = /* glsl */ `
if (!sgGlobe) {
  // the visor shades the lens from open sky
  reflectedLight.indirectDiffuse *= 0.5;
  reflectedLight.indirectSpecular *= 0.12 + 0.5 * sgSheen;
  reflectedLight.directSpecular *= 0.25;
}`;

const RICH_LENS = /* glsl */ `
// domed lens: smooth glass that catches reflections, with a hotter LED core
roughnessFactor = sgGlobe ? 0.35 : 0.22;
sgEmit *= 1.0 + 0.5 * (1.0 - smoothstep(0.0, 0.7, sgRr));
`;
const DOME = 'if (sgRound && !sgGlobe) normal = normalize(normal + vec3(sgP * 0.45, 0.0));';
const RICH_HALO = /* glsl */ `uniform float sgHalo; varying vec3 vSgLit; varying vec3 vSgUv; varying float vSgGrow;
void main() {
  float d = length(vSgUv.xy), r = max(1.0 - d, 0.0);
  if (vSgGrow < 0.0) { gl_FragColor = vec4(vSgLit * r * r * 0.5 * sgHalo, 1.0); return; }
  // tight core, wide soft skirt and a faint horizontal streak
  float a = r * r * r * r * 1.5 + r * r * 0.12 + exp(-abs(vSgUv.y) * 18.0) * r * r * 0.25;
  gl_FragColor = vec4(vSgLit * a * vSgGrow * sgHalo, 1.0);
}`;

export class LampBatch {
  private tex: THREE.DataTexture;
  private data: Uint8Array;
  private u: Record<string, THREE.IUniform> = {};
  private haloK = { value: 0 };
  private parts = new Map<number, Float32Array>();
  private dirty = false;
  private cap = 0;
  private meshes: THREE.InstancedMesh[] = [];
  private last = NaN;
  private lens: THREE.Material;
  private halo: THREE.Material;
  private engine: boolean;
  private id = 0;

  constructor(private host: LayerHost) {
    const n = slots(host.city).count, H = Math.max(1, Math.ceil(n / W));
    this.data = new Uint8Array(W * H * 4);
    this.tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.tex.needsUpdate = true;
    const g = new THREE.CanvasTexture(paintGlyphs());
    g.flipY = false;
    this.engine = !!host.materials;
    this.u = { sgState: { value: this.tex }, sgTime: { value: 0 }, sgGlyph: { value: g }, sgGain: { value: 5 }, sgHalo: this.haloK };

    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0 });
    m.name = 'road-signal-lamps';
    const fine = rich(host.quality);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = VERT_PARS + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_MAIN).replace('#include <project_vertex>', VERT_PROJ(false, fine));
      sh.fragmentShader = FRAG_PARS + sh.fragmentShader.replace('#include <color_fragment>', FRAG_MAIN)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sgEmit;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + LENS_SHADE)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + DOME);
      if (fine) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', RICH_LENS + '#include <metalnessmap_fragment>');
    };
    m.customProgramCacheKey = () => (fine ? 'roads-signal-lamps-rich2' : 'roads-signal-lamps-3');
    m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
    this.lens = host.shared.adopt(m, { wettable: 0.3 });

    const h = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
      vertexShader: VERT_PARS + 'void main() {' + VERT_MAIN + VERT_PROJ(true, fine) + '}',
      fragmentShader: fine ? RICH_HALO : /* glsl */ `uniform float sgHalo; varying vec3 vSgLit; varying vec3 vSgUv; varying float vSgGrow;
void main() { float r = max(1.0 - length(vSgUv.xy), 0.0); float a = r * r * r * r * 1.3; gl_FragColor = vec4(vSgLit * a * vSgGrow * sgHalo, 1.0); }`,
    });
    h.name = 'road-signal-halo';
    this.halo = h;
    // Additive blending would otherwise raise destination alpha.
    h.blending = THREE.CustomBlending; h.blendSrc = THREE.OneFactor; h.blendDst = THREE.OneFactor; h.blendSrcAlpha = THREE.ZeroFactor; h.blendDstAlpha = THREE.OneFactor;
  }

  add(lamps: Float32Array): () => void {
    const id = this.id++;
    this.parts.set(id, lamps); this.dirty = true;
    return () => { this.parts.delete(id); this.dirty = true; };
  }

  private alloc(cap: number) {
    for (const m of this.meshes) { this.host.root.remove(m); m.dispose(); }
    this.meshes[0]?.geometry.dispose();
    this.cap = cap;
    const g = new THREE.PlaneGeometry(2, 2);
    g.setAttribute('sgA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
    g.setAttribute('sgPhase', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
    const mats = this.host.quality === 'low' ? [this.lens] : [this.lens, this.halo];
    let im: THREE.InstancedBufferAttribute | null = null;
    this.meshes = mats.map((mat, i) => {
      const mesh = new THREE.InstancedMesh(g, mat, cap);
      if (im) mesh.instanceMatrix = im; else im = mesh.instanceMatrix;
      mesh.name = i ? 'roads:signals:halo' : 'roads:signals:lamps';
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      if (i) { mesh.renderOrder = 5; mesh.userData.reflection = false; mesh.userData.bake = { exclude: true }; }
      this.host.root.add(mesh);
      return mesh;
    });
  }

  private rebuild() {
    this.dirty = false;
    let n = 0;
    for (const p of this.parts.values()) n += p.length / LAMP_STRIDE;
    if (n > this.cap || !this.meshes.length) this.alloc(Math.max(1024, Math.ceil(n * 1.5)));
    const mesh = this.meshes[0], M = mesh.instanceMatrix.array as Float32Array;
    const aA = mesh.geometry.getAttribute('sgA') as THREE.InstancedBufferAttribute, aP = mesh.geometry.getAttribute('sgPhase') as THREE.InstancedBufferAttribute;
    const A = aA.array as Float32Array, P = aP.array as Float32Array;
    let k = 0;
    for (const p of this.parts.values()) for (let i = 0; i < p.length; i += LAMP_STRIDE, k++) {
      // local +X = viewer's right, +Z = outward normal
      const h = p[i + 3], c = Math.cos(h), s = Math.sin(h);
      M.set([-c, 0, s, 0, 0, 1, 0, 0, -s, 0, -c, 0, p[i], p[i + 1], p[i + 2], 1], k * 16);
      A[k * 4] = p[i + 5]; A[k * 4 + 1] = p[i + 6]; A[k * 4 + 2] = p[i + 7]; A[k * 4 + 3] = p[i + 4];
      P[k] = p[i + 8];
    }
    mesh.instanceMatrix.needsUpdate = aA.needsUpdate = aP.needsUpdate = true;
    for (const m of this.meshes) m.count = n;
  }

  update(t: number, night: number) {
    if (t !== this.last) { writeStates(slots(this.host.city), t, this.data); this.tex.needsUpdate = true; this.last = t; }
    if (this.dirty) this.rebuild();
    this.u.sgTime.value = t % 3600;
    // The game raises exposure at night; hold the apparent brightness down so hues survive tone mapping.
    this.u.sgGain.value = this.engine ? 5 - 1.8 * night : 1.7 + 0.3 * night;
    this.haloK.value = this.engine ? 0.22 * night : 0.6 * night + 0.04;
    if (this.meshes[1]) this.meshes[1].visible = this.haloK.value > 0.01;
  }
}
