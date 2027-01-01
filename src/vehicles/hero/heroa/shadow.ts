import * as THREE from 'three';
import { capLights, injectChunk, patchMaterial } from '../../core/renderBridge';

/** `wheels` is (half track, half wheelbase) of the contact patches. */
export interface ContactMap { map: THREE.Texture; half: [number, number]; wheels?: [number, number] }

const REACH = 1.6;

/**
 * Ground shadow for karts with a baked occlusion footprint. The decal is lit like the road, so
 * its cast shadow matches the scene's other shadows and fades in shade.
 */
export class FootprintShadows {
  readonly mesh: THREE.InstancedMesh;
  private c = new THREE.Color();
  constructor(n: number, { map, half, wheels = [0.62, 0.625] }: ContactMap) {
    const g = new THREE.PlaneGeometry((half[0] + REACH) * 2, (half[1] + REACH) * 2).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    mat.defines = { STANDARD: '', SR_NO_SURFACE: '', SR_NO_OUTPUT: '' };
    mat.userData.pbr = 'own';
    patchMaterial(mat, {
      id: 'heroa-footprint', order: 200,
      uniforms: { uFoot: { value: map }, uHalf: { value: new THREE.Vector2(...half) }, uWheel: { value: new THREE.Vector2(...wheels) } },
      apply(sh) {
        sh.vertexShader = injectChunk(injectChunk(injectChunk(sh.vertexShader, 'common', 'varying vec2 vFoot; varying vec3 vFootK; varying vec3 vAx; varying vec3 vAz;'), 'begin_vertex', `
vFoot = position.xz; vFootK = vec3(1.0, 0.0, 0.0); vAx = vec3(1.0, 0.0, 0.0); vAz = vec3(0.0, 0.0, 1.0);
#ifdef USE_INSTANCING_COLOR
vFootK = instanceColor;
#endif
#ifdef USE_INSTANCING
vAx = normalize(mat3(modelMatrix) * instanceMatrix[0].xyz); vAz = normalize(mat3(modelMatrix) * instanceMatrix[2].xyz);
#endif`), 'project_vertex', `
// Test depth a little toward the camera so the decal survives uneven road.
{
  float len = length(mvPosition.xyz);
  float lift = min(0.6, 0.06 / max(dot(-mvPosition.xyz / len, mat3(viewMatrix) * normalize(cross(vAz, vAx))), 0.1));
  gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(lift, len * 0.5) / len), 1.0);
}`);
        let f = injectChunk(sh.fragmentShader, 'common', `uniform sampler2D uFoot; uniform vec2 uHalf; uniform vec2 uWheel; varying vec2 vFoot; varying vec3 vFootK; varying vec3 vAx; varying vec3 vAz;
vec2 foot(vec2 p, float b) { vec2 q = p / uHalf * 0.5 + 0.5; vec2 e = smoothstep(0.0, 0.12, q) * smoothstep(1.0, 0.88, q); return (1.0 - texture2D(uFoot, q, b).rg) * e.x * e.y; }`);
        // Nothing reaches past this radius, so skip lighting there.
        f = injectChunk(f, 'color_fragment', 'diffuseColor = vec4(1.0);\nif (length(vFoot) > 2.9) discard;');
        f = injectChunk(f, 'opaque_fragment', `
{
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float D = dot(reflectedLight.directDiffuse, W), I = max(dot(reflectedLight.indirectDiffuse, W), 1e-5);
  float sp = vFootK.y;
  vec2 o = foot(vFoot, 1.0 + sp * 3.0);
  // Broad, gentle occlusion from the body and a tight core at the contact patches.
  float occ = clamp(o.y * 1.05, 0.0, 1.0);
  float core = smoothstep(0.7, 1.0, o.x) * (1.0 - sp);
  float patchD = length(max(abs(abs(vFoot) - uWheel) - vec2(0.1, 0.13), 0.0));
  float touch = (1.0 - smoothstep(0.0, 0.26, patchD)) * (1.0 - sp);
  float thrown = 0.0, sunShare = 0.0;
  #if defined(SR_LIT) || NUM_DIR_LIGHTS > 0
  #ifdef SR_LIT
  vec3 L = normalize(srLightDir);
  float S = min(D, dot(srLightColor, W) * srLightIntensity * max(L.y, 0.0) * RECIPROCAL_PI * (1.0 - srNight));
  #else
  vec3 L = directionalLights[0].direction * mat3(viewMatrix);
  float S = D;
  #endif
  // Share of the light here that is direct sun; zero in the shade of buildings.
  sunShare = S / (D + I);
  if (sunShare > 0.01) {
    // Soft sun shadow: the body footprint swept along the light, blurring with height, plus the driver.
    vec2 s = vec2(dot(L, vAx), dot(L, vAz)) / max(L.y, 0.35);
    s *= min(1.0, 1.5 / max(length(s), 1e-3));
    for (int i = 0; i < 6; i++) {
      float h = 0.06 + float(i) * 0.1;
      thrown = max(thrown, smoothstep(0.28, 0.62, foot(vFoot + s * h, 1.2 + float(i) * 0.25).x));
    }
    vec2 c = vFoot - vec2(0.0, 0.15), d = -s * 0.5, b = c + s * 0.55;
    float t = clamp(dot(b, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
    thrown = max(thrown, 1.0 - smoothstep(0.1, 0.26, length(b - d * t) + t * 0.08));
    thrown *= 1.0 - sp;
  }
  #endif
  // Blocked sunlight leaves about the light of other shadows here; the body then dims that fill.
  float lit = smoothstep(0.05, 0.5, sunShare);
  occ = 1.0 - (1.0 - occ * mix(0.8, 0.4, lit)) * (1.0 - core * 0.35);
  float a = 1.0 - (1.0 - sunShare * thrown * 0.95) * (1.0 - occ) * (1.0 - touch * 0.88);
  outgoingLight = vec3(0.0);
  diffuseColor.a = clamp(a * vFootK.x, 0.0, 0.97);
}`, 'before');
        sh.fragmentShader = f;
      },
    });
    capLights(mat, 1);
    this.mesh = new THREE.InstancedMesh(g, mat, n);
    for (let i = 0; i < n; i++) { this.mesh.setMatrixAt(i, ZERO); this.mesh.setColorAt(i, this.c.setRGB(0, 0, 0)); }
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'contactshadow-footprint';
    this.mesh.userData.perfLayer = 'vehicles';
    this.mesh.userData.noReflection = true;
  }
  set(i: number, m: THREE.Matrix4, air: number, on: boolean) {
    const k = on ? 1 - THREE.MathUtils.smoothstep(air, 0.05, 1.2) : 0;
    this.mesh.setMatrixAt(i, k > 0.005 ? m : ZERO);
    this.mesh.setColorAt(i, this.c.setRGB(k, Math.min(1, air / 0.6), 0));
  }
  flush() { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** In game the footprint draws the sun shadow on the ground; the shadow map takes over in the air. */
export function castOnlyAloft(root: THREE.Object3D, on: boolean) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (on) { if (m.userData.casts) { m.castShadow = true; m.userData.casts = false; } }
    else if (m.castShadow) { m.userData.casts = true; m.castShadow = false; }
  });
}
