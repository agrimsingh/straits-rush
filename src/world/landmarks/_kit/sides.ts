// three compiles a separate program for front, back and double-sided use of one shader, so glass drawn in two
// passes costs two programs. Here every kit glass material compiles one program and a uniform says which side
// is being drawn. Culling and winding stay three's own, so gl_FrontFacing reads the same as before.
import * as THREE from 'three';

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Draw = THREE.WebGLRenderer['renderBufferDirect'];
type SetMaterial = (m: THREE.Material, cw: boolean) => void;
interface Prog { getUniforms(): { setValue(gl: WebGL2RenderingContext, name: string, v: THREE.Vector2): void } }

const U = 'uLmSide';
/** x flips the vertex normal for back faces; y is 1 when normals follow the facing. */
const MODE = [new THREE.Vector2(1, 0), new THREE.Vector2(-1, 0), new THREE.Vector2(1, 1)];
const DECL = `uniform vec2 ${U};\n`;
const V = '#include <defaultnormal_vertex>', F = '#include <normal_fragment_begin>';

const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
const block = (name: string) => new RegExp(`#ifdef ${name}\\s*([\\s\\S]*?)\\s*#endif`, 'g');
let patched: { v: string; f: string } | null | undefined;

/** three's normal chunks with the side taken from the uniform. Null if this three version differs. */
export function sideChunks() {
  if (patched !== undefined) return patched;
  const v = chunks.defaultnormal_vertex!.replace(block('FLIP_SIDED'), `transformedNormal *= ${U}.x;`);
  const f = chunks.normal_fragment_begin!.replace(block('DOUBLE_SIDED'), (_, body: string) => `if (${U}.y > 0.5) { ${body} }`);
  return (patched = /FLIP_SIDED|DOUBLE_SIDED/.test(v + f) || !v.includes(U) || !f.includes(U) ? null : { v, f });
}

let on = false;
const members = new WeakSet<THREE.Material>();
/** Whether `m` draws through the shared-side program. */
export const sharesSides = (m: THREE.Material) => on && members.has(m);

/** Mark a kit glass material. Materials with maps that depend on the side are left alone. */
export function offerSides(m: THREE.MeshStandardMaterial) {
  if (!m.bumpMap && !m.normalMap && !m.flatShading) members.add(m);
}

export function patchSides(sh: Shader) {
  const c = sideChunks()!;
  sh.uniforms[U] = { value: MODE[2]! };
  sh.vertexShader = DECL + sh.vertexShader.replace(V, () => c.v);
  sh.fragmentShader = DECL + sh.fragmentShader.replace(F, () => c.f);
}

/** Install on a renderer. Returns a function that turns it off. */
export function installSides(r: THREE.WebGLRenderer | undefined): () => void {
  if (!(r as { isWebGLRenderer?: boolean } | undefined)?.isWebGLRenderer || !sideChunks()) return () => {};
  const R = r!, st = R.state as unknown as { setMaterial: SetMaterial }, gl = R.getContext() as WebGL2RenderingContext;
  const draw = R.renderBufferDirect as Draw, compile = R.compile, set = st.setMaterial;
  let live = true, cur: THREE.Material | null = null, side: THREE.Side = THREE.FrontSide;

  const myDraw: Draw = (c, s, g, m, o, grp) => {
    if (!live || !members.has(m) || !m.transparent) { draw.call(R, c, s, g, m, o, grp); return; }
    const pc = cur, ps = side;
    cur = m; side = m.side; m.side = THREE.DoubleSide;
    try { draw.call(R, c, s, g, m, o, grp); } finally { m.side = side; cur = pc; side = ps; }
  };
  const mySet: SetMaterial = (m, cw) => {
    if (m !== cur) { set.call(st, m, cw); return; }
    m.side = side;
    set.call(st, m, cw);
    m.side = THREE.DoubleSide;
    // The same material may follow itself with another side, where three would not upload again.
    (R.properties.get(m) as { currentProgram?: Prog }).currentProgram?.getUniforms().setValue(gl, U, MODE[side]!);
  };
  const held: [THREE.Material, THREE.Side, boolean][] = [];
  const hold = (m: THREE.Material) => {
    if (!members.has(m) || !m.transparent || (m.side === THREE.DoubleSide && m.forceSinglePass)) return;
    held.push([m, m.side, m.forceSinglePass]);
    m.side = THREE.DoubleSide; m.forceSinglePass = true;
  };
  const visit = (o: THREE.Object3D) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    if (Array.isArray(m)) m.forEach(hold); else hold(m);
  };
  const myCompile: typeof compile = (s, c, t) => {
    if (!live) return compile.call(R, s, c, t);
    s.traverse(visit);
    try { return compile.call(R, s, c, t); } finally {
      for (const [m, sd, one] of held) { m.side = sd; m.forceSinglePass = one; }
      held.length = 0;
    }
  };
  R.renderBufferDirect = myDraw; R.compile = myCompile; st.setMaterial = mySet;
  on = true;
  return () => {
    live = on = false;
    if (R.renderBufferDirect === myDraw) R.renderBufferDirect = draw;
    if (R.compile === myCompile) R.compile = compile;
    if (st.setMaterial === mySet) st.setMaterial = set;
  };
}
