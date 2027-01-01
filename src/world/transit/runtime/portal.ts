/**
 * Lets an underground mouth show through street surfaces that are not cut open. When the quad over the mouth is
 * drawn, the content behind it is rendered off screen and looked up per pixel, so ordinary depth testing still
 * lets anything in front occlude it.
 */
import * as THREE from 'three';
import { setSecondaryPass } from '../../../render/lighting/shared';
import type { Rect } from '../walk';

// Each portal draws and is sampled at once, so one target serves them all.
let target: THREE.WebGLRenderTarget | null = null, users = 0;

export class MouthPortal {
  readonly mesh: THREE.Mesh;
  private rt = (users++, (target ??= new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 })));
  private gone = false;
  private size = new THREE.Vector2(); private cc = new THREE.Color();

  constructor(r: Rect, y: number, private content: THREE.Object3D, private main: THREE.Camera) {
    const g = new THREE.PlaneGeometry(r[2] - r[0], r[3] - r[1]).rotateX(-Math.PI / 2).translate((r[0] + r[2]) / 2, y, (r[1] + r[3]) / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.rt.texture }, dim: { value: this.size } },
      vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D map; uniform vec2 dim; void main(){ gl_FragColor = vec4(texture2D(map, gl_FragCoord.xy / dim).rgb, 1.0); }',
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.onBeforeRender = (r, _s, cam) => this.draw(r, cam);
  }

  private draw(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    const prev = r.getRenderTarget();
    const w = prev ? prev.width : r.domElement.width, h = prev ? prev.height : r.domElement.height;
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.size.set(w, h);
    if (cam !== this.main) return;
    const c = this.content, sm = r.shadowMap, sa = sm.autoUpdate, sn = sm.needsUpdate, ac = r.autoClear, ca = r.getClearAlpha();
    r.getClearColor(this.cc);
    c.visible = true; sm.autoUpdate = sm.needsUpdate = false; r.autoClear = true; setSecondaryPass(true);
    r.setClearColor(0x050505, 1); r.setRenderTarget(this.rt); r.render(c, cam); r.setRenderTarget(prev);
    r.setClearColor(this.cc, ca); r.autoClear = ac; sm.autoUpdate = sa; sm.needsUpdate = sn; setSecondaryPass(false);
    c.visible = false;
  }
  dispose() { if (this.gone) return; this.gone = true; if (--users === 0) { this.rt.dispose(); target = null; } this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
