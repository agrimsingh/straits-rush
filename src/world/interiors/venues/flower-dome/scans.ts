import * as THREE from 'three';
import { BAKED } from '../../../../render/materials/baked';
import { textureSet } from '../../../../render/materials/textures';
import { SCANS } from './shaders';

export const scansReady = () => Promise.all(SCANS.map((n) => textureSet(n).ready));

/** Packs shared scans into one texture array: normalised luminance, normal xy, occlusion. */
export function packScans(r: THREE.WebGLRenderer, size: number) {
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(size, size, SCANS.length, { depthBuffer: false }); t.texture.wrapS = t.texture.wrapT = THREE.RepeatWrapping; t.texture.generateMipmaps = true; t.texture.minFilter = THREE.LinearMipmapLinearFilter; t.texture.magFilter = THREE.LinearFilter; t.texture.anisotropy = 4; return t; };
  const A = mk();
  const g = new THREE.PlaneGeometry(2, 2), cam = new THREE.Camera();
  const m = new THREE.ShaderMaterial({
    depthTest: false, uniforms: { a: { value: null }, n: { value: null }, d: { value: null }, k: { value: 1 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D a, n, d; uniform float k; varying vec2 v;
void main(){ vec3 D = texture2D(d, v).rgb;
  float l = dot(texture2D(a, v).rgb, vec3(0.3, 0.6, 0.1)) * k * 0.5; gl_FragColor = vec4(l, texture2D(n, v).xy, D.r); }`,
  });
  const q = new THREE.Mesh(g, m); q.frustumCulled = false;
  const prev = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
  SCANS.forEach((name, i) => {
    const s = textureSet(name).uniforms, b = BAKED[name].albedo;
    m.uniforms.a.value = s.srmAlbedo.value; m.uniforms.n.value = s.srmNormal.value; m.uniforms.d.value = s.srmData.value;
    m.uniforms.k.value = 1 / (b[0] * 0.3 + b[1] * 0.6 + b[2] * 0.1);
    A.texture.mipmapsAutoUpdate = i === SCANS.length - 1; r.setRenderTarget(A, i); r.render(q, cam);
  });
  r.setRenderTarget(prev); r.autoClear = ac; g.dispose(); m.dispose();
  return { a: A.texture as THREE.Texture, dispose() { A.dispose(); } };
}
