import * as THREE from 'three';

export type Tod = 'day' | 'dusk' | 'dawn' | 'night';

interface Preset { sunEl: number; sunAz: number; sun: [number, number, number]; zenith: number[]; horizon: number[]; ground: number[]; night: number; exposure: number; glow: number[]; clouds: number }
export const PRESETS: Record<Tod, Preset> = {
  day: { sunEl: 50, sunAz: 215, sun: [3.4, 3.15, 2.8], zenith: [0.07, 0.2, 0.55], horizon: [0.5, 0.62, 0.78], ground: [0.16, 0.155, 0.14], night: 0, exposure: 1.0, glow: [0.8, 0.7, 0.55], clouds: 0.36 },
  dusk: { sunEl: 7, sunAz: 265, sun: [3.0, 1.5, 0.7], zenith: [0.07, 0.1, 0.24], horizon: [0.75, 0.42, 0.3], ground: [0.08, 0.07, 0.07], night: 0.75, exposure: 1.1, glow: [2.0, 0.9, 0.4], clouds: 0.5 },
  dawn: { sunEl: 10, sunAz: 95, sun: [3.0, 1.9, 1.2], zenith: [0.12, 0.2, 0.42], horizon: [0.9, 0.65, 0.55], ground: [0.1, 0.1, 0.1], night: 0.35, exposure: 1.0, glow: [1.6, 1.0, 0.6], clouds: 0.45 },
  night: { sunEl: 50, sunAz: 140, sun: [0.06, 0.08, 0.13], zenith: [0.006, 0.01, 0.024], horizon: [0.035, 0.035, 0.05], ground: [0.04, 0.035, 0.03], night: 1, exposure: 1.2, glow: [0, 0, 0], clouds: 0.3 },
};

const vert = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`;
const frag = `
uniform vec3 uSun, uZen, uHor, uGnd, uGlow; uniform float uClouds, uNight, uEnv;
varying vec3 vD;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.)*f; return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5;} return s; }
void main(){
  vec3 d = normalize(vD);
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uZen, pow(y, 0.45));
  float sd = max(dot(d, uSun), 0.0);
  c += uGlow * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.6) ;
  c += uGlow * (1.0 - uEnv) * smoothstep(0.9995, 0.9998, sd) * 30.0;
  vec2 cp = d.xz / (y + 0.08) * 0.9;
  float cl = smoothstep(1.0 - uClouds - 0.05, 1.0 - uClouds + 0.3, fbm(cp + 3.0)) * smoothstep(0.0, 0.12, d.y);
  vec3 cc = mix(uHor * 1.3 + uGlow * 0.9, uHor * 0.7 + uZen * 0.4, smoothstep(0.5, 0.9, fbm(cp * 1.3 + 3.2)));
  if (uNight > 0.9) cc = uHor * 0.8;
  c = mix(c, cc, cl * 0.85);
  float az = atan(d.z, d.x);
  // distant skyline, so reflections and the horizon are not empty
  float col = floor(az * 60.0);
  float sky = (0.01 + 0.07 * pow(h(vec2(col, 1.0)), 3.0)) * step(0.35, n(vec2(az * 4.0, 0.0)));
  float bld = step(d.y, sky) * step(-0.2, d.y) * (uEnv > 0.5 ? 1.0 : 0.0);
  vec3 bc = mix(uGnd * (0.6 + h(vec2(col, 2.0))), uHor, 0.35);
  vec2 wg = vec2(az * 400.0, d.y * 500.0);
  if (uNight > 0.5) bc += vec3(0.9, 0.7, 0.45) * step(0.75, h(floor(wg))) * 0.35 * uNight;
  c = mix(c, bc, bld);
  vec3 g = uGnd;
  c = d.y < 0.0 ? mix(mix(uHor, g, 0.6), g, smoothstep(0.0, 0.15, -d.y)) : c;
  gl_FragColor = vec4(c, 1.0);
}`;

export function makeSky(p: Preset, sun: THREE.Vector3, env: boolean) {
  const v = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  const m = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: sun }, uZen: { value: v(p.zenith) }, uHor: { value: v(p.horizon) }, uGnd: { value: v(p.ground) }, uGlow: { value: v(p.glow) }, uClouds: { value: p.clouds }, uNight: { value: p.night }, uEnv: { value: env ? 1 : 0 } },
  }));
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}
