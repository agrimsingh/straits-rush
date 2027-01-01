import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { SR_GLSL, bindSharedUniforms } from '../shared';
import type { LightStore } from './grid';

const MAX_HALOS = 16384;

/** One draw call of soft glints that keep distant lamps visible below a pixel. */
export class Halos {
  readonly points: Points;
  private readonly pos = new Float32Array(MAX_HALOS * 3);
  private readonly col = new Float32Array(MAX_HALOS * 4);

  constructor(slot: number) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aCol', new BufferAttribute(this.col, 4));
    g.setDrawRange(0, 0);
    const m = new ShaderMaterial({
      uniforms: bindSharedUniforms({}),
      vertexShader: /* glsl */ `
attribute vec4 aCol;
varying vec3 vCol;
${SR_GLSL}
void main() {
  vec3 toCam = cameraPosition - position;
  float d = length(toCam);
  // Pull toward the eye so the fitting's own housing does not clip the sprite.
  vec3 wp = position + toCam / max(d, 1e-3) * min(d * 0.5, 0.6 + d * 0.004);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  float pxPerM = projectionMatrix[1][1] * 0.5 * srViewport.y / max(d, 1.0);
  float haze = 1.0 + srRain * 0.8 + clamp(srHaze - 1.0, 0.0, 2.0) * 0.4;
  float want = (1.2 + aCol.w * 1.0) * haze * pxPerM;
  float size = clamp(want, 3.0 * max(1.0, srViewport.y / 900.0), 32.0);
  gl_PointSize = size;
  float energy = clamp(want * want / (size * size), 0.3, 1.0);
  float nearFade = (0.3 + 0.7 * smoothstep(20.0, 120.0, d)) * smoothstep(2.0, 12.0, d);
  float farFade = exp(-d * 0.00035 * max(srHaze, 0.5)) * (1.0 - smoothstep(3500.0, 5000.0, d));
  vec4 misc = srEnv[${slot}];
  vCol = aCol.rgb * (aCol.w * energy * nearFade * farFade * misc.w * haze);
}`,
      fragmentShader: /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 6.0) * 0.1 + exp(-r2 * 36.0) * 1.4;
  gl_FragColor = vec4(vCol * a * (1.0 - r2), 1.0);
}`,
      blending: AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.points = new Points(g, m);
    this.points.name = 'city-light-halos';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.castShadow = false;
    this.points.raycast = () => {};
  }

  build(store: LightStore): void {
    let n = 0;
    for (const e of store.all()) {
      const l = e.light;
      if (l.halo <= 0 || l.always) continue;
      if (n >= MAX_HALOS) break;
      this.pos[n * 3] = l.x; this.pos[n * 3 + 1] = l.y; this.pos[n * 3 + 2] = l.z;
      this.col[n * 4] = l.r; this.col[n * 4 + 1] = l.g; this.col[n * 4 + 2] = l.b;
      this.col[n * 4 + 3] = l.halo * Math.min(1.6, Math.sqrt(l.power / 80) * 0.8 + 0.4);
      n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position!.needsUpdate = true;
    g.attributes.aCol!.needsUpdate = true;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as ShaderMaterial).dispose();
  }
}
