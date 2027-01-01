import * as THREE from 'three';

/** Colours in linear HDR. The fog colour equals the sky at the horizon. */
export const HAZE = new THREE.Color(0.66, 0.6, 0.52);
export const FOG_DENSITY = 0.0006;

export function makeSunDir(trackHeading: number): THREE.Vector3 {
  // Keep the sun off to one side of the opening straight so the first view has raking light.
  const az = trackHeading + 2.1;
  const el = THREE.MathUtils.degToRad(27);
  return new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
}

const SKY = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uHaze;
uniform float uTime;
uniform sampler2D uNoise;
vec3 skyGrad(vec3 d) {
  float h = max(d.y, 0.0);
  float mu = max(dot(d, uSun), 0.0);
  vec3 zen = vec3(0.08, 0.21, 0.48);
  vec3 mid = vec3(0.28, 0.43, 0.62);
  vec3 col = mix(mid, zen, pow(h, 0.6));
  col = mix(uHaze, col, smoothstep(0.0, 0.24, h));
  float glow = pow(mu, 6.0) * 0.35 + pow(mu, 48.0) * 0.5;
  col += vec3(1.0, 0.62, 0.3) * glow * smoothstep(-0.02, 0.06, d.y);
  return col;
}
vec3 skyFull(vec3 d, float disc, float horizon) {
  vec3 col = skyGrad(d);
  float az = atan(d.z, d.x) / 6.28318;
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.08);
    vec2 dr = vec2(uTime * 0.0015, uTime * 0.0006);
    float n = texture2D(uNoise, uv * 0.07 + dr).r * 0.7 + texture2D(uNoise, uv * 0.23 + dr).g * 0.3;
    float cov = smoothstep(0.55, 0.75, n) * smoothstep(0.02, 0.2, d.y);
    float n1 = texture2D(uNoise, uv * 0.07 + dr).r;
    float n2 = texture2D(uNoise, (uv + uSun.xz * 0.2) * 0.07 + dr).r;
    float lit = clamp(0.55 + (n1 - n2) * 6.0 + (0.7 - n) * 1.5, 0.0, 1.0);
    vec3 cloud = mix(vec3(0.36, 0.38, 0.45), vec3(1.0, 0.84, 0.66), lit);
    col = mix(col, cloud, cov * 0.85);
    float mu = dot(d, uSun);
    col += vec3(1.0, 0.8, 0.55) * smoothstep(0.9993, 0.9996, mu) * 8.0 * disc * (1.0 - cov);
  }
  if (horizon > 0.0 && d.y < 0.2) {
    // Distant ranges and a far shoreline painted behind everything.
    float a = fract(az + 1.0);
    float mask = smoothstep(0.35, 0.6, textureLod(uNoise, vec2(a, 0.13), 0.0).r);
    float ridge = (0.02 + 0.09 * textureLod(uNoise, vec2(a * 2.0, 0.4), 0.0).r * (0.7 + 0.5 * textureLod(uNoise, vec2(a * 9.0, 0.7), 0.0).g)) * mask;
    float ridge2 = 0.012 + 0.035 * textureLod(uNoise, vec2(a * 3.0, 0.83), 0.0).g * smoothstep(0.3, 0.65, textureLod(uNoise, vec2(a, 0.61), 0.0).r);
    float e = 0.0012;
    float m1 = 1.0 - smoothstep(ridge - e, ridge + e, d.y);
    float m2 = 1.0 - smoothstep(ridge2 - e, ridge2 + e, d.y);
    float cityMask = smoothstep(0.62, 0.72, textureLod(uNoise, vec2(a * 2.0, 0.29), 0.0).r);
    float cell = floor(a * 900.0);
    float rnd = fract(sin(cell * 91.17) * 4375.85);
    float rnd2 = fract(sin(floor(a * 300.0) * 17.3) * 917.3);
    float bh = cityMask * (0.01 + 0.035 * rnd * rnd2 + 0.01 * rnd2);
    float m3 = 1.0 - smoothstep(bh - e, bh + e, d.y);
    m3 *= step(0.004, bh);
    vec3 far = mix(uHaze, vec3(0.42, 0.47, 0.55), 0.45 * smoothstep(0.0, 0.08, d.y));
    vec3 nearer = mix(uHaze, vec3(0.30, 0.37, 0.38), 0.15 + 0.45 * smoothstep(0.0, 0.05, d.y));
    vec3 city = mix(uHaze, vec3(0.38, 0.42, 0.48) * (0.85 + 0.3 * rnd), 0.2 + 0.35 * smoothstep(0.0, 0.05, d.y));
    col = mix(col, far, m1 * step(0.002, ridge));
    col = mix(col, city, m3);
    col = mix(col, nearer, m2);
  }
    return col;
}`;

function skyMaterial(sun: THREE.Vector3, noise: THREE.Texture, time: { value: number }, env: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: !env,
    depthFunc: THREE.LessEqualDepth,
    fog: false,
    uniforms: { uSun: { value: sun }, uHaze: { value: HAZE }, uNoise: { value: noise }, uTime: time },
    vertexShader: env
      ? `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
      : `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `${SKY}
      varying vec3 vD;
      void main(){
        vec3 d = normalize(vD);
        ${env ? `vec3 c = skyFull(d, 0.0, 0.0);
        if (d.y < 0.0) c = mix(uHaze, vec3(0.3, 0.28, 0.25), smoothstep(0.0, 0.3, -d.y));` : `vec3 c = skyFull(d, 1.0, 1.0);
        if (d.y < 0.0) c = uHaze;`}
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Pins geometry beyond the far plane onto it, so short camera ranges never cut the horizon. */
const PIN = `gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);`;

export function waterMaterial(sun: THREE.Vector3, noise: THREE.Texture, time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: sun }, uHaze: { value: HAZE }, uNoise: { value: noise }, uTime: time },
    vertexShader: `varying vec3 vW;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        ${PIN}
        #include <fog_vertex>
      }`,
    fragmentShader: `${SKY}
      varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        vec2 p = vW.xz;
        float sc = 1.0;
        vec2 a = texture2D(uNoise, p * 0.02 * sc + uTime * vec2(0.012, 0.007)).rg - 0.5;
        vec2 b = texture2D(uNoise, p.yx * 0.071 * sc - uTime * vec2(0.02, -0.013)).ga - 0.5;
        vec2 c = texture2D(uNoise, p * 0.0031 + uTime * 0.002).rg - 0.5;
        float k = mix(0.4, 0.06, smoothstep(20.0, 400.0, dist));
        vec2 g = (a + b * 0.8 + c * 0.4) * k;
        vec3 N = normalize(vec3(g.x, 1.2, g.y));
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float F = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 body = vec3(0.025, 0.07, 0.075) * (1.0 + c.x * 0.35);
        vec3 col = mix(body, skyGrad(R) * 0.85, F);
        col += vec3(1.0, 0.75, 0.5) * pow(max(dot(R, uSun), 0.0), 600.0) * mix(1.0, 0.3, smoothstep(80.0, 600.0, dist));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** Far scenery material that survives short far planes. */
export function backdropMaterial(sun: THREE.Vector3, baseY: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: { value: sun }, uHaze: { value: new THREE.Color(HAZE) }, uBase: { value: baseY } },
    vertexShader: `varying vec3 vC; varying vec3 vN; varying float vY;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vC = color; vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition; ${PIN}
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 uSun; uniform vec3 uHaze; uniform float uBase; varying vec3 vC; varying vec3 vN; varying float vY;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec3 n = normalize(vN);
        vec3 c = vC * (vec3(1.0, 0.75, 0.5) * 1.3 * max(dot(n, uSun), 0.0) + vec3(0.25, 0.3, 0.38));
        c = mix(uHaze, c, 0.6 + 0.4 * smoothstep(0.0, 40.0, vY - uBase));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export class LightRig {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private sky: THREE.Mesh;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private scene: THREE.Scene | null = null;
  private rot = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private texel: number;
  private tmp = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  readonly range = 64;

  constructor(readonly sunDir: THREE.Vector3, private noise: THREE.Texture, private time: { value: number }, focus: THREE.Vector3) {
    this.group.name = 'greybox-lighting';
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial(sunDir, noise, time, false));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
    this.sun = new THREE.DirectionalLight(0xffc890, 3.8);
    this.sun.castShadow = true;
    const size = 2048;
    const sh = this.sun.shadow;
    sh.mapSize.set(size, size);
    const cam = sh.camera;
    cam.left = cam.bottom = -this.range;
    cam.right = cam.top = this.range;
    cam.near = 1;
    cam.far = 500;
    cam.updateProjectionMatrix();
    sh.bias = -0.0004;
    sh.normalBias = 0.06;
    sh.radius = 2;
    this.texel = (2 * this.range) / size;
    this.rot.lookAt(sunDir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    this.inv.copy(this.rot).invert();
    this.group.add(this.sky, this.sun, this.sun.target);
    this.follow(focus);
  }

  install(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
    this.scene = scene;
    scene.add(this.group);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene.fog = new THREE.FogExp2(HAZE.clone(), FOG_DENSITY);
    scene.background = HAZE.clone();
    if (!this.envRT) {
      const envScene = new THREE.Scene();
      const g = new THREE.SphereGeometry(10, 32, 16);
      const m = skyMaterial(this.sunDir, this.noise, this.time, true);
      envScene.add(new THREE.Mesh(g, m));
      const pm = new THREE.PMREMGenerator(renderer);
      this.envRT = pm.fromScene(envScene, 0.02, 0.1, 100);
      pm.dispose();
      g.dispose();
      m.dispose();
    }
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 1.2;
  }

  update(camera: THREE.Camera, focus: THREE.Vector3): void {
    camera.getWorldDirection(this.fwd);
    this.fwd.y = 0;
    if (this.fwd.lengthSq() > 1e-4) this.fwd.normalize();
    // Centre the box ahead of the kart, where most of the visible shadows are. Far-off overview cameras keep it on the focus.
    const near = camera.position.distanceTo(focus) < 60;
    this.follow(this.tmp.copy(focus).addScaledVector(this.fwd, near ? this.range * 0.55 : 0));
  }

  private follow(p: THREE.Vector3): void {
    const c = this.tmp.copy(p).applyMatrix4(this.inv);
    c.x = Math.round(c.x / this.texel) * this.texel;
    c.y = Math.round(c.y / this.texel) * this.texel;
    c.applyMatrix4(this.rot);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.sunDir, 250);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
  }

  dispose(): void {
    if (this.scene) {
      this.scene.remove(this.group);
      if (this.envRT && this.scene.environment === this.envRT.texture) this.scene.environment = null;
    }
    this.envRT?.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.sun.dispose();
  }
}

/** Animated canal water, lit and shadowed. aA = (distance to quay, distance to end, flow x, flow z). */
export function canalMaterial(noise: THREE.Texture, time: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'gb-canal';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noise };
    sh.uniforms.uTime = time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aA; varying vec4 vW; varying vec2 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = aA; vP = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; uniform float uTime; varying vec4 vW; varying vec2 vP;')
      .replace('#include <color_fragment>', `
        vec2 fl = vW.zw * uTime * 2.2;
        float dist = length(vViewPosition);
        float fade = 1.0 - smoothstep(40.0, 220.0, dist);
        vec2 p1 = (vP - fl) * 0.09, p2 = (vP.yx - fl.yx * 1.4) * 0.21 + vec2(uTime * 0.03, 0.0);
        vec4 t1 = texture2D(uNoise, p1), t2 = texture2D(uNoise, p2);
        vec2 g1 = t1.rg - 0.5, g2 = t2.rg - 0.5;
        float edge = vW.x;
        float deep = smoothstep(0.0, 8.0, min(vW.x, vW.y * 0.6));
        vec3 wcol = mix(vec3(0.05, 0.2, 0.19), vec3(0.015, 0.09, 0.1), deep) * (0.9 + 0.2 * t1.r);
        // Caustic threads seen through the shallower water.
        float ca = (1.0 - smoothstep(0.0, 0.02, abs(t1.g - t2.g))) * (1.0 - deep * 0.8) * fade;
        wcol += vec3(0.02, 0.04, 0.035) * ca;
        float foam = (1.0 - smoothstep(0.05, 0.4 + t2.g * 0.8, edge)) * smoothstep(0.3, 0.7, t2.g);
        diffuseColor.rgb = mix(wcol, vec3(0.55), foam * 0.6);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.28, 0.2, fade), 0.6, foam);')
      .replace('#include <normal_fragment_maps>', `
        vec2 along = vec2(-fl.y, fl.x);
        vec2 g3 = texture2D(uNoise, (vP - along) * 0.5).rg - 0.5;
        vec2 gg = (g1 * 0.5 + g2.yx + g3 * 0.6) * mix(0.05, 0.16, fade);
        normal = normalize((viewMatrix * vec4(normalize(vec3(gg.x, 1.0, gg.y)), 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += wcol * 0.35;');
  };
  return m;
}
