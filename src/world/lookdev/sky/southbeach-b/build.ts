// The two South Beach towers as one baked mesh: three LODs over one atlas and one material.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';

export const BUNDLE = 'lookdev/sky/southbeach-b/towers-nf2.bin';
export const REPLACED = ['w427064883', 'w427064886'];

type Span = [number, number];
interface Head { origin: [number, number, number]; emax: number; size: [number, number]; lods: { nv: number; ni: number; at: Span }[]; maps: Record<string, Span>; fits?: Record<string, { map: string; glow: number; glass: number; far?: number; dim?: number }> }

/** glass reflectance, window gain, city glow on the facade at night, daylight fill. */
export const LOOKS: Record<string, [number, number, number, number]> = {
  base: [0.5, 2.0, 0.12, 0.5],
  bright: [0.75, 2.8, 0.2, 0.7],
};

const PARS = /* glsl */ `
uniform sampler2D sbSurf; uniform sampler2D sbLight; uniform vec4 sbLook; uniform float sbEmax; uniform vec3 sbFit;
float sbGlass; float sbAo; vec3 sbN; vec3 sbAlb;
`;
const MAIN = /* glsl */ `
{
  vec3 s = texture2D(sbSurf, vMapUv).xyz;
  vec3 l = texture2D(sbLight, vMapUv).xyz;
  sbGlass = l.z; sbAo = s.z; sbAlb = diffuseColor.rgb;
  vec2 t = s.xy * 2.0 - 1.0;
  // Tangent frame from screen derivatives; v runs down the atlas.
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
  vec3 c2 = cross(dp2, normal), c1 = cross(normal, dp1);
  vec3 T = c2 * du1.x + c1 * du2.x, B = c2 * du1.y + c1 * du2.y;
  float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  normal = normalize(normal + (T * t.x - B * t.y) * inv);
  sbN = normalize(transpose(mat3(viewMatrix)) * normal);
  roughnessFactor = mix(0.5, 0.15, sbGlass);
  metalnessFactor = 0.0;
#ifdef SR_LIT
  float on = smoothstep(0.15, 0.6, srNight);
  vec3 tint = mix(vec3(0.86, 0.95, 1.08), vec3(1.14, 0.9, 0.64), l.y);
  // City glow on the facade keeps louvres, frames and shingles readable at night.
  vec3 body = mix(vec3(dot(sbAlb, vec3(0.333))), sbAlb, 0.5) * vec3(0.92, 0.97, 1.06) * (sbLook.z * sbAo * (1.0 - (1.0 - sbFit.x) * sbGlass));
  // Mips average the sqrt-encoded light, which dims sparse windows from afar; give some of it back.
  vec2 sbT = vMapUv * vec2(textureSize(sbLight, 0));
  vec2 sbDx = dFdx(sbT), sbDy = dFdy(sbT);
  float sbFar = smoothstep(1.0, 3.5, 0.5 * log2(max(max(dot(sbDx, sbDx), dot(sbDy, sbDy)), 1e-4))) * sbFit.y;
  float sbE = mix(l.x * l.x, max(l.x * l.x, l.x * 0.7 * smoothstep(0.08, 0.25, l.x)), sbFar);
  totalEmissiveRadiance = (tint * (sbE * sbEmax) * sbLook.y + body) * on / max(srExposure, 1.0);
  srAO = sbAo; srWetMask = 0.3; srPuddleMask = 0.0; srOwnFixtures = 1.0;
#endif
}
`;
const PHYS = /* glsl */ `
material.diffuseContribution *= 1.0 - 0.6 * sbGlass;
`;
const POST = /* glsl */ `
reflectedLight.directDiffuse *= mix(0.6, 1.0, sbAo);
reflectedLight.directSpecular *= sbAo;
reflectedLight.directSpecular /= 1.0 + sbGlass * max(reflectedLight.directSpecular.g, 0.0);
#ifdef SR_LIT
{
  vec3 P = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec3 V = normalize(P - cameraPosition);
  vec3 R = reflect(V, sbN);
  float day = 1.0 - srNight;
  // Coated glass: panes tilted up mirror the sky, panes tilted down the darker city.
  float up = smoothstep(-0.2, 0.25, R.y);
  vec3 sky = mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.6, R.y));
  vec3 env = mix(srHorizonColor * vec3(0.32, 0.34, 0.36), sky * 1.3, up);
  float fr = mix(0.55, 1.0, pow(1.0 - clamp(dot(-V, sbN), 0.0, 1.0), 3.0));
  float coat = clamp(dot(sbAlb, vec3(0.333)) * 5.0, 0.35, 1.6);
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, env * vec3(0.85, 0.95, 1.1) * (sbLook.x * fr * coat * sbAo), sbGlass * day);
  // Daylight thrown back by the surrounding city.
  reflectedLight.indirectDiffuse += sbAlb * (srSkyColor + srHorizonColor) * (0.5 * sbLook.w * sbAo * day) * (1.0 - 0.5 * sbGlass);
  // After dusk the glass reads dark, so lit rooms stand out.
  float sbDim = 1.0 - sbFit.z * sbGlass * smoothstep(0.15, 0.6, srNight);
  reflectedLight.directDiffuse *= sbDim; reflectedLight.indirectDiffuse *= sbDim;
  reflectedLight.directSpecular *= sbDim; reflectedLight.indirectSpecular *= sbDim;
}
#endif
`;

async function inflate(b: Uint8Array) {
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

async function texture(b: Uint8Array, srgb: boolean, aniso: number) {
  const bmp = await createImageBitmap(new Blob([b as BlobPart]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

export interface Towers { root: THREE.Group; look: THREE.Vector4; update(cam: THREE.Vector3): void; dispose(): void }

/** Distances at which LOD1 and LOD2 take over. */
const RANGE = [350, 700];

export async function buildTowers(renderer: THREE.WebGLRenderer, look: string, low: boolean): Promise<Towers> {
  const buf = new Uint8Array(await assetIO.read(BUNDLE));
  const n = new DataView(buf.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n))) as Head;
  const part = ([o, l]: Span) => buf.subarray(4 + n + o, 4 + n + o + l);
  // Night light refitted to photos of each tower.
  const fit = head.fits?.fit;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [alb, surf, light] = await Promise.all([texture(part(head.maps.albedo!), true, aniso), texture(part(head.maps.surface!), false, aniso), texture(part(head.maps[fit?.map ?? 'light']!), false, aniso)]);
  const u = { value: new THREE.Vector4(...(LOOKS[look] ?? LOOKS.base!)) };
  if (fit) u.value.z = fit.glow;
  const mat = new THREE.MeshStandardMaterial({ map: alb, roughness: 0.6 });
  mat.name = 'sky-southbeach-b'; mat.userData.pbr = 'own';
  extendMaterial(mat, {
    id: 'sky-southbeach-b', order: -10,
    uniforms: { sbSurf: { value: surf }, sbLight: { value: light }, sbLook: u, sbEmax: { value: head.emax }, sbFit: { value: new THREE.Vector3(fit?.glass ?? 0.6, fit?.far ?? 0, fit?.dim ?? 0) } },
    apply(s) {
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', PARS, 'before');
      f = inject(inject(inject(f, 'emissivemap_fragment', MAIN), 'lights_physical_fragment', PHYS), 'aomap_fragment', POST);
      s.fragmentShader = f;
    },
  });
  const geos = await Promise.all(head.lods.map(async ({ nv, ni, at }) => {
    const raw = await inflate(part(at));
    const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2);
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let i = 0; i < nv; i++) {
      const o = i * 20;
      for (let a = 0; a < 3; a++) { pos[i * 3 + a] = dv.getFloat32(o + a * 4, true); nrm[i * 4 + a] = dv.getInt8(o + 12 + a); }
      uv[i * 2] = dv.getUint16(o + 16, true); uv[i * 2 + 1] = dv.getUint16(o + 18, true);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(raw.slice(nv * 20, nv * 20 + ni * 4).buffer), 1));
    g.computeBoundingSphere();
    return g;
  }));
  const root = new THREE.Group(); root.name = 'lookdev-sky-southbeach-b';
  root.position.fromArray(head.origin);
  const mesh = new THREE.Mesh(geos[2]!, mat);
  mesh.name = 'southbeach-towers'; mesh.castShadow = false; mesh.receiveShadow = true;
  root.add(mesh); root.updateMatrixWorld(true);
  root.userData.stats = { tris: head.lods.map((l) => l.ni / 3), draws: 1, texMB: +((head.size[0] * head.size[1] * 4 * 3 * 1.33) / 1e6).toFixed(1), lod: 2 };
  const c = geos[0]!.boundingSphere!.center.clone().add(root.position);
  let cur = 2;
  return {
    root, look: u.value,
    update(cam) {
      const d = Math.hypot(cam.x - c.x, cam.z - c.z);
      const l = Math.max(low ? 1 : 0, d < RANGE[0]! ? 0 : d < RANGE[1]! ? 1 : 2);
      if (l !== cur) { cur = l; mesh.geometry = geos[l]!; root.userData.stats.lod = l; }
    },
    dispose() { root.removeFromParent(); geos.forEach((g) => g.dispose()); mat.dispose(); for (const t of [alb, surf, light]) t.dispose(); },
  };
}
