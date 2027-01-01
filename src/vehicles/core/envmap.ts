import * as THREE from 'three';

/**
 * A simple outdoor reflection environment (sky gradient, sun, and a broken skyline so paint
 * and chrome have something to reflect). Used by the studio and while no lighting system exists.
 */
export function outdoorEnvScene(night = 0): THREE.Scene {
  const sc = new THREE.Scene();
  const day = (a: number[], b: number[]) => new THREE.Color().setRGB(a[0] + (b[0] - a[0]) * night, a[1] + (b[1] - a[1]) * night, a[2] + (b[2] - a[2]) * night, THREE.LinearSRGBColorSpace);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: day([0.16, 0.34, 0.75], [0.01, 0.015, 0.04]) }, hor: { value: day([0.75, 0.85, 1.0], [0.08, 0.07, 0.08]) }, gnd: { value: day([0.16, 0.15, 0.14], [0.02, 0.02, 0.02]) } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, hor, gnd; varying vec3 v;
      void main(){ float y = normalize(v).y; vec3 c = y > 0.0 ? mix(hor, top, pow(y, 0.45)) : gnd; gl_FragColor = vec4(c, 1.0); }`,
  }));
  sc.add(sky);
  let r = 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2, h = 2 + rnd() * 12, w = 3 + rnd() * 5, k = 0.12 + rnd() * 0.3;
    const col = i % 3 === 0 ? day([0.08, 0.14, 0.06], [0.01, 0.012, 0.01]) : day([k, k * 1.02, k * 1.08], rnd() > 0.6 ? [0.5, 0.32, 0.15] : [0.02, 0.025, 0.04]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(Math.cos(a) * 40, h / 2 - 0.5, Math.sin(a) * 40);
    m.lookAt(0, m.position.y, 0);
    sc.add(m);
    if (night > 0.5) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.2, 2.6) }));
      l.position.set(Math.cos(a) * 30, 7, Math.sin(a) * 30); sc.add(l);
    }
  }
  return sc;
}

export function makeEnvMap(renderer: THREE.WebGLRenderer, night = 0): THREE.Texture {
  const pm = new THREE.PMREMGenerator(renderer);
  const sc = outdoorEnvScene(night);
  const rt = pm.fromScene(sc, 0.02, 0.1, 100);
  pm.dispose();
  sc.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); });
  return rt.texture;
}
