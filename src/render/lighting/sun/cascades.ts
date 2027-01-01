import { OPEN_SUN_GLSL } from './shadeFill';
import { Matrix4, OrthographicCamera, ShaderChunk, Vector3, Vector4 } from 'three';
import type { Camera, Frustum, Light, PerspectiveCamera } from 'three';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { SUN_MASK_GLSL } from './mask';
import { CascadeFrustum } from './shadowPass';

/** Always four cascades in a 2x2 atlas, so changing tier never recompiles materials. */
export const CASCADES = 4;
const INSET = 8; // texels between tiles

interface Internals {
  _cameras: OrthographicCamera[];
  _matrices: Matrix4[];
  _frustums: Frustum[];
  _cascadeData: Vector4[];
  _viewports: Vector4[];
  _viewportCount: number;
  _frameExtents: { set(x: number, y: number): void };
  _updateMatrix(cam: Camera, m: Matrix4, f: Frustum, vp: Vector4): void;
}

const orient = new Matrix4(), inv = new Matrix4();
const zero = new Vector3(), neg = new Vector3(), up = new Vector3(0, 0, -1);
const force = [true, true, true, true];
const center = new Vector3(), fwd = new Vector3(), eye = new Vector3();

/**
 * Extends three's two-cascade SunLightShadow with four texel-snapped cascades.
 * Far cascades refresh on a staggered schedule and skip small casters.
 */
export class CascadedSunShadow extends SunLightShadow {
  /** Far view depth of each cascade in metres. */
  splits: number[] = [14, 50, 160, 520];
  /** How far toward the light casters are included. */
  casterRange = 450;
  /** Camera the cascades follow, whichever camera renders first. */
  view: PerspectiveCamera | null = null;
  /** Frames between refreshes of each cascade. */
  intervals: number[] = [1, 2, 4, 8];
  /** Minimum caster radius per cascade in metres. */
  cullRadius: number[] = [0, 0.4, 1.5, 4];
  /** Redraw every cascade each pass (deterministic capture). */
  fullRefresh = false;
  readonly dirty: number[] = [];
  readonly stats = { passes: 0, refreshes: [0, 0, 0, 0], culled: 0 };

  private age = [Infinity, Infinity, Infinity, Infinity];
  private lastEye = Array.from({ length: CASCADES }, () => new Vector3());
  private lastFwd = Array.from({ length: CASCADES }, () => new Vector3());
  private lastLight = Array.from({ length: CASCADES }, () => new Vector3());
  private radii = [1, 1, 1, 1];
  private inPass = false;
  private held: number | null = null;
  private placed = false;
  private fr = (): CascadeFrustum[] => (this as unknown as Internals)._frustums as CascadeFrustum[];

  constructor() {
    super();
    const s = this as unknown as Internals;
    while (s._cameras.length < CASCADES) {
      s._cameras.push(new OrthographicCamera());
      s._matrices.push(new Matrix4());
      s._cascadeData.push(new Vector4());
      s._viewports.push(new Vector4(0, 0, 1, 1));
    }
    s._frustums = Array.from({ length: CASCADES }, (_, i) => Object.assign(new CascadeFrustum(), { index: i }));
    s._viewportCount = CASCADES;
    s._frameExtents.set(2, 2);
  }

  /** Force every cascade to redraw on the next pass. */
  invalidate(): void { this.age.fill(Infinity); }

  /** Set the shadow strength. After `wake()` it stays at 0 until every cascade has been redrawn. */
  setStrength(v: number): void {
    if (this.held === null) this.intensity = v;
    else { this.held = v; this.intensity = 0; }
  }

  /** Redraw everything on the next pass, hiding the stale maps from passes drawn before it. */
  wake(): void { this.invalidate(); this.held = 0; this.intensity = 0; }

  allDirty(): boolean { return this.dirty.length === CASCADES; }

  // While our pass runs three sees only the cascades being redrawn.
  override getViewportCount(): number { return this.inPass ? this.dirty.length : CASCADES; }
  override getCamera(i = 0): OrthographicCamera { return (this as unknown as Internals)._cameras[this.slot(i)]!; }
  override getViewport(i: number): Vector4 { return (this as unknown as Internals)._viewports[this.slot(i)]!; }
  override getFrustum(i = 0): Frustum { return (this as unknown as Internals)._frustums[this.slot(i)]!; }
  private slot(i: number) { return this.inPass ? this.dirty[i]! : i; }

  beginPass(light: Light, camera?: Camera): void {
    const cam = (this.view ?? camera) as PerspectiveCamera | undefined;
    this.prepare(light, cam, true);
    this.inPass = true;
    this.placed = true;
  }

  endPass(): void {
    this.inPass = false; this.placed = false;
    if (this.held !== null && this.allDirty()) { this.intensity = this.held; this.held = null; }
    for (const f of this.fr()) { this.stats.culled += f.culled; f.culled = 0; }
  }

  override updateMatrices(light: Light, viewCamera?: Camera): void {
    if (this.placed) { this.placed = false; return; }
    this.prepare(light, (this.view ?? viewCamera) as PerspectiveCamera | undefined, false);
  }

  private prepare(light: Light, cam: PerspectiveCamera | undefined, stagger: boolean): void {
    if (!cam) return;
    const s = this as unknown as Internals;
    neg.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    orient.lookAt(zero, neg, up); // the sun path runs east-west, so north is a stable up
    inv.copy(orient).transpose();
    cam.updateMatrixWorld();
    eye.setFromMatrixPosition(cam.matrixWorld);
    fwd.setFromMatrixColumn(cam.matrixWorld, 2).negate().normalize();

    // Quantised half-extent per metre of depth keeps the texel size fixed under small fov changes.
    const ty = Math.tan((cam.fov * Math.PI) / 360);
    const k2 = Math.ceil(ty * ty * (1 + cam.aspect * cam.aspect) * 8) / 8;
    const inset = INSET / this.mapSize.x;
    const res = this.mapSize.x - 2 * INSET;
    const reversed = (this.camera as OrthographicCamera & { _reversedDepth?: boolean })._reversedDepth;
    const depthRange = 3000;
    const all = !stagger || this.fullRefresh;
    this.dirty.length = 0;
    this.stats.passes++;
    // Pick the single most overdue far cascade, so steady state redraws at most two.
    let pick = -1, worst = 1;
    force.fill(all);
    if (!all) for (let i = 0; i < CASCADES; i++) {
      const interval = this.intervals[i] ?? 1;
      const age = ++this.age[i]!;
      const r0 = this.radii[i]!;
      const drift = eye.distanceTo(this.lastEye[i]!) + fwd.distanceTo(this.lastFwd[i]!) * this.splits[i]! * 0.5;
      force[i] = interval <= 1 || age === Infinity || drift > r0 * 0.3 || neg.distanceTo(this.lastLight[i]!) * 300 > r0 * 0.08;
      if (!force[i] && age / interval >= worst) { worst = age / interval + 1e-3; pick = i; }
    }
    if (pick >= 0) force[pick] = true;

    for (let i = 0; i < CASCADES; i++) {
      if (!force[i]) continue;
      const interval = this.intervals[i] ?? 1;
      this.dirty.push(i);
      this.age[i] = 0;
      this.stats.refreshes[i]!++;
      this.lastEye[i]!.copy(eye); this.lastFwd[i]!.copy(fwd); this.lastLight[i]!.copy(neg);

      const far = this.splits[i]!;
      const near = i === 0 ? 0 : this.splits[i - 1]! * 0.75;
      // minimal bounding sphere of the frustum slice
      let c = 0.5 * (far + near) * (1 + k2);
      let r: number;
      if (c >= far) { c = far; r = far * Math.sqrt(k2); } else r = Math.sqrt((far - c) ** 2 + far * far * k2);
      // Staggered cascades carry extra margin so they outlive some camera motion.
      r = Math.ceil(r * (interval > 1 ? 1.2 : 1.12) * 2) / 2;
      this.radii[i] = r;
      const texel = (2 * r) / res;

      center.copy(eye).addScaledVector(fwd, c).applyMatrix4(inv);
      center.x = Math.round(center.x / texel) * texel;
      center.y = Math.round(center.y / texel) * texel;
      const zc = Math.round(center.z / 64) * 64;
      center.z = zc + depthRange * 0.5;
      const sc = s._cameras[i]! as OrthographicCamera & { _reversedDepth?: boolean };
      sc.position.copy(center).applyMatrix4(orient);
      sc.quaternion.setFromRotationMatrix(orient);
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
      sc.near = 1; sc.far = depthRange + 1;
      sc.coordinateSystem = this.camera.coordinateSystem;
      sc._reversedDepth = reversed;
      sc.updateProjectionMatrix();
      sc.updateMatrixWorld();
      const vp = s._viewports[i]!.set((i % 2) + inset, (i >> 1) + inset, 1 - 2 * inset, 1 - 2 * inset);
      const f = s._frustums[i] as CascadeFrustum;
      s._updateMatrix(sc, s._matrices[i]!, f, vp);
      f.minRadius = this.cullRadius[i] ?? 0;
      f.minInstanceRadius = f.minRadius * 0.6;

      // Cull casters to a tighter slab than the (fixed) depth range.
      const toward = this.casterRange + r;
      // planes: 4 far, 5 near in three's Frustum ordering
      const pFar = f.planes[4]!, pNear = f.planes[5]!;
      if (!reversed) { pFar.constant -= depthRange * 0.5 - (r + 70); pNear.constant -= depthRange * 0.5 - toward; }

      // w carries the world size of one texel for per-cascade bias
      s._cascadeData[i]!.set(i === 0 ? -1e10 : near, far, far * 0.85, texel);
    }
  }
}

const FRAG = /* glsl */ `
		// Fixed kernel: stable without temporal AA. Each tap is hardware 2x2 PCF.
		float srSunPcf(sampler2DShadow sm, vec3 p, vec2 ts, float rad) {
			vec2 o = ts * rad;
			float s = texture(sm, p) * 2.0;
			s += texture(sm, vec3(p.xy + vec2( o.x,  0.4 * o.y), p.z));
			s += texture(sm, vec3(p.xy + vec2(-o.x, -0.4 * o.y), p.z));
			s += texture(sm, vec3(p.xy + vec2(-0.4 * o.x,  o.y), p.z));
			s += texture(sm, vec3(p.xy + vec2( 0.4 * o.x, -o.y), p.z));
			return s / 6.0;
		}
#ifdef SR_HAS_POOLS
${SUN_MASK_GLSL}#else
float srSunMask(vec3 p) { return 1.0; }
#endif
		float getSunShadow(sampler2DShadow sm, SunLightShadow L, int shadowIndex) {
			if (L.shadowIntensity <= 0.0) return 1.0;
			int o = shadowIndex * SUN_LIGHT_CASCADES;
			vec3 wp = vSunShadowWorldPosition.xyz;
			vec3 wn = normalize(vSunShadowWorldNormal + vec3(0.0, 1e-6, 0.0));
			vec2 ts = 1.0 / L.shadowMapSize;
			float acc = 0.0, left = 1.0;
			for (int i = 0; i < SUN_LIGHT_CASCADES; i++) {
				vec4 C = sunShadowCascade[o + i];
				mat4 M = sunShadowMatrix[o + i];
				vec3 p = (M * vec4(wp + wn * (C.w * L.shadowNormalBias), 1.0)).xyz;
				#ifdef USE_REVERSED_DEPTH_BUFFER
				p.z += C.w * L.shadowBias;
				#else
				p.z -= C.w * L.shadowBias;
				#endif
				vec2 tile = vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25;
				vec2 q = abs(p.xy - tile) / 0.25;
				float edge = max(q.x, q.y);
				if (edge < 0.96 && p.z > 0.0 && p.z < 1.0) {
					float w = 1.0 - smoothstep(i == SUN_LIGHT_CASCADES - 1 ? 0.75 : 0.85, 0.96, edge);
					acc += left * w * srSunPcf(sm, p, ts, L.shadowRadius);
					left *= 1.0 - w;
					if (left <= 0.001) break;
				}
			}
			return mix(1.0, (acc + left) * srSunMask(wp), L.shadowIntensity);
		}
` + OPEN_SUN_GLSL;

let patched = false;
export function patchSunShadowChunk(): void {
  if (patched) return;
  patched = true;
  const c = ShaderChunk as unknown as Record<string, string>;
  let src = c.shadowmap_pars_fragment!.replace('#define SUN_LIGHT_CASCADES 2', `#define SUN_LIGHT_CASCADES ${CASCADES}`);
  const a = src.indexOf('float getSunShadow(');
  const b = src.indexOf('#endif', src.indexOf('return shadow;', a));
  if (a > 0 && b > a) {
    const orig = src.slice(a, b);
    src = src.slice(0, a) + `#if defined( SHADOWMAP_TYPE_PCF )\n${FRAG}\n#else\n${orig}\n#endif\n` + src.slice(b);
  }
  c.shadowmap_pars_fragment = src;
}
