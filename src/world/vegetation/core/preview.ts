import {
  ACESFilmicToneMapping, BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, FrontSide, Group,
  Mesh, MeshDepthMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { loadAtlas, type LoadedAtlas } from './atlas';
import { host, syncVegUniforms, VEG_GLSL, vegEnv, vegUniforms } from './env';
import type { PlantGeometry, PlantModel } from './model';

export function toBufferGeometry(g: PlantGeometry): BufferGeometry {
  const b = new BufferGeometry();
  b.setAttribute('position', new BufferAttribute(g.position, 3));
  b.setAttribute('normal', new BufferAttribute(g.normal, 3));
  b.setAttribute('uv', new BufferAttribute(g.uv, 2));
  b.setAttribute('vegTint', new BufferAttribute(g.tint, 4, true));
  b.setAttribute('vegWindA', new BufferAttribute(g.wind, 4, true));
  b.setIndex(new BufferAttribute(g.index, 1));
  b.computeBoundingSphere(); b.computeBoundingBox();
  return b;
}

export type MaterialFactory = (a: LoadedAtlas) => { material: MeshStandardMaterial; depth?: MeshDepthMaterial };

/** Minimal stand-in material for isolated previews. */
export function previewMaterial(a: LoadedAtlas) {
  const leaf = a.manifest.kind === 'foliage';
  const m = new MeshStandardMaterial({ map: a.albedo, side: leaf ? DoubleSide : FrontSide, alphaTest: leaf ? 0.5 : 0, alphaToCoverage: leaf, roughness: leaf ? a.manifest.roughness : 0.9 });
  host.extend(m, {
    id: leaf ? 'vegprev-leaf' : 'vegprev-bark',
    uniforms: { ...vegUniforms, vegSurf: { value: a.surface } },
    apply: (s) => {
      s.vertexShader = 'attribute vec4 vegTint; varying vec4 vTint;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = vegTint;');
      s.fragmentShader = VEG_GLSL + 'uniform sampler2D vegSurf; varying vec4 vTint;\n' + s.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
vec4 vs = texture2D(vegSurf, vMapUv);
diffuseColor.rgb *= vTint.rgb * 2.0 * mix(0.6, 1.0, vs.b) * mix(0.7, 1.0, vTint.a);
`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${leaf ? '' : 'roughnessFactor = vs.a;'}`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
${leaf ? 'normal = normalize(vNormal);' : ''}
{ vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vMapUv), st1 = dFdy(vMapUv);
  vec3 N = ${leaf ? 'normalize(cross(q0, q1))' : 'normal'}; vec3 p1 = cross(q1, N), p0 = cross(N, q0);
  vec3 T = p1 * st0.x + p0 * st1.x, B = p1 * st0.y + p0 * st1.y; float d = max(dot(T, T), dot(B, B));
  float k = d == 0.0 ? 0.0 : inversesqrt(d); vec2 nx = vs.rg * 2.0 - 1.0;
  normal = normalize(normal + (T * nx.x + B * nx.y) * k * 0.6); }`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= vTint.a * mix(0.5, 1.0, vs.b);
reflectedLight.indirectSpecular *= vTint.a * 0.6;
${leaf ? `vec3 V = normalize(cameraPosition - (inverse(viewMatrix) * vec4(-vViewPosition, 1.0)).xyz);
float back = pow(max(dot(-V, vegLightDir), 0.0), 3.0);
vec3 L = normalize((viewMatrix * vec4(vegLightDir, 0.0)).xyz);
float thru = max(-dot(normal, L), 0.0) * 0.5 + back;
reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.05, 0.6) * vegLightCol * vegLightI * thru * vs.a * vTint.a * 0.12;` : ''}`);
    },
  });
  return { material: m, depth: undefined };
}

export async function modelToGroup(m: PlantModel, lod = 0, f: MaterialFactory = previewMaterial): Promise<Group> {
  const g = new Group();
  for (const p of m.lods[lod].parts) {
    const { material, depth } = f(await loadAtlas(p.atlas));
    const mesh = new Mesh(toBufferGeometry(p.geometry), material);
    if (depth) mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

export interface Preview { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; sun: DirectionalLight; setSun(elevDeg: number, azDeg: number, overcast?: number): void; frame(center: Vector3, dist: number, azDeg: number, elevDeg: number): void; render(): void; ground: Mesh }

/** Neutral daylight stage used for comparable species shots. azDeg: compass direction of the light/camera from the centre. */
export function createPreview(extent = 40): Preview {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  document.body.style.margin = '0'; document.body.appendChild(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 4000);
  const sun = new DirectionalLight(0xfff3e2, 3.5);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const c = sun.shadow.camera; c.left = c.bottom = -extent; c.right = c.top = extent; c.near = 1; c.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const skyU = { top: { value: new Color(0.16, 0.3, 0.6) }, hor: { value: new Color(0.62, 0.72, 0.82) }, bot: { value: new Color(0.16, 0.15, 0.12) }, sd: { value: new Vector3(0, 1, 0) } };
  const sky = new Mesh(new SphereGeometry(2000, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top,hor,bot,sd; varying vec3 d; void main(){ vec3 n=normalize(d); vec3 c = n.y>0. ? mix(hor,top,pow(n.y,0.5)) : mix(hor,bot,min(1.,-n.y*8.)); c += vec3(1.,.9,.75)*pow(max(dot(n,sd),0.),24.)*0.5; gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  }));
  const envScene = new Scene(); envScene.add(sky.clone());
  scene.add(sky);
  const pm = new PMREMGenerator(renderer);
  const ground = new Mesh(new PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: new Color(0.11, 0.12, 0.07), roughness: 0.95 }));
  ground.receiveShadow = true; scene.add(ground);
  const dir = (e: number, a: number) => { const E = e * Math.PI / 180, A = a * Math.PI / 180; return new Vector3(Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E)); };
  const setSun = (e: number, a: number, oc = 0) => {
    const d = dir(e, a);
    sun.position.copy(d).multiplyScalar(200).add(sun.target.position);
    sun.intensity = 3.5 * (1 - oc * 0.85);
    skyU.top.value.setRGB(0.16 + oc * 0.4, 0.3 + oc * 0.3, 0.6 + oc * 0.05);
    skyU.sd.value.copy(d);
    scene.environment?.dispose();
    scene.environment = pm.fromScene(envScene, 0.02, 1, 3000).texture;
    scene.environmentIntensity = 0.9 + oc * 0.6;
    vegEnv.lightDir = [d.x, d.y, d.z]; vegEnv.lightIntensity = sun.intensity; vegEnv.overcast = oc;
  };
  setSun(45, 220);
  return {
    renderer, scene, camera, sun, setSun, ground,
    frame(center, dist, az, el) { camera.position.copy(center).addScaledVector(dir(el, az), dist); camera.lookAt(center); },
    render() { syncVegUniforms(camera.position); sky.position.copy(camera.position); renderer.render(scene, camera); },
  };
}
