import * as THREE from 'three';
import type { Look } from './presets';
import { SKY_GLSL, type SkyUniforms } from './sky';
import { lum } from './tone';

const FRAG = /* glsl */ `
${SKY_GLSL}
uniform vec3 uAmb, uGnd, uKey, uKeyDir;
uniform float uCity;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 up = normalize(vec3(d.x, max(d.y, 0.02), d.z));
  vec3 sky = mix(skyGradient(up), skyPhoto(up), uSkyP.y);
  // Hold the fill to the ambient level and take some colour out of it.
  float l = max(dot(sky, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  vec3 hue = mix(vec3(1.0), sky / l, 0.5);
  vec3 c = uAmb * hue * (0.8 + 0.4 * exp(-up.y * 3.0));
  float az = atan(d.x, -d.z) * 0.15915494 + 0.5;
  float cell = floor(az * 48.0);
  float r = fract(sin(cell * 91.7) * 4375.85), r2 = fract(sin(cell * 17.3) * 2463.63);
  float h = 0.06 + 0.4 * r * r * uCity;
  float wall = step(d.y, h) * step(-0.02, d.y);
  vec3 facade = mix(uGnd, uAmb, 0.35 + 0.5 * r2) * (1.0 - 0.6 * uNight);
  vec2 win = fract(vec2(az * 240.0, d.y * 40.0));
  float on = step(0.6, fract(sin(dot(floor(vec2(az * 240.0, d.y * 40.0)), vec2(12.9, 78.2))) * 437.5));
  facade += uLamps * on * step(0.3, win.x) * step(0.4, win.y) * 0.8 * uNight;
  c = mix(c, facade, wall);
  c = mix(c, uGnd, smoothstep(0.0, 0.08, -d.y));
  // Overhead lamps after dark give paint its highlights.
  float lamp = smoothstep(0.93, 0.97, fract(az * 8.0)) * smoothstep(0.22, 0.26, d.y) * (1.0 - smoothstep(0.3, 0.34, d.y));
  c += uLamps * lamp * 6.0 * uNight;
  float k = max(dot(d, uKeyDir), 0.0);
  c += uKey * smoothstep(0.96, 0.995, k);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Share of the ambient light that stock materials take from the environment map. */
export const ENV_SHARE = 0.6;

export class EnvCapture {
  private target: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private u;
  private mesh: THREE.Mesh;

  constructor(private renderer: THREE.WebGLRenderer, sky: SkyUniforms) {
    this.u = { ...sky, uAmb: { value: new THREE.Vector3() }, uGnd: { value: new THREE.Vector3() }, uKey: { value: new THREE.Vector3() }, uKeyDir: { value: new THREE.Vector3() }, uCity: { value: 1 } };
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 2), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG,
    }));
    this.scene.add(this.mesh);
  }

  get texture(): THREE.Texture | null { return this.target?.texture ?? null; }

  capture(L: Look): THREE.Texture {
    const k = ENV_SHARE * L.env;
    // The skyline and lamps add to or take from the mean; even that out roughly.
    const comp = 1.15 + 0.25 * L.night;
    this.u.uAmb.value.set(...L.sky).multiplyScalar(k * comp);
    this.u.uGnd.value.set(...L.ground).multiplyScalar(k);
    this.u.uKey.value.set(...L.sun).multiplyScalar(lum(L.sun) > 0 ? 4 : 0);
    this.u.uKeyDir.value.set(...L.lightDir);
    const old = this.target;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.target = pm.fromScene(this.scene, 0, 0.1, 100);
    pm.dispose();
    old?.dispose();
    return this.target.texture;
  }

  release() { this.target?.dispose(); this.target = null; }
  dispose() { this.release(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
