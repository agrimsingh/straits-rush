import * as THREE from 'three';

/** Takes the trees out of a stretch's baked foliage and leaves its beds. Returns a switch: true puts them back. */
export function stripTrees(foliage: THREE.Object3D): (back: boolean) => void {
  const undo: ((back: boolean) => void)[] = [];
  foliage.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.name.startsWith('foliage-')) return;
    const g = m.geometry, buf = (g.attributes.position as THREE.InterleavedBufferAttribute).data, A = buf.array as Float32Array, n = buf.stride, I = g.index!.array;
    let keep: (i: number) => boolean;
    if (m.name === 'foliage-bark') keep = () => false;
    else if (m.name === 'foliage-leaves') keep = (i) => A[i * n + 13] > 1.5;
    else if (m.name === 'foliage-caster') {
      // Tree leaves look further up the shadow map than beds do, and only trees have bark casters.
      if ((m.material as THREE.MeshBasicMaterial).alphaTest) keep = (i) => A[i * n + 18] < 1;
      else if (A[13] === 0.5) keep = () => false;
      else return;
    } else return;
    const out: number[] = [];
    for (let i = 0; i < I.length; i += 3) if (keep(I[i])) out.push(I[i], I[i + 1], I[i + 2]);
    if (out.length === I.length) return;
    if (!out.length) { const v = m.visible; m.visible = false; undo.push((b) => { m.visible = b && v; }); return; }
    const c = new THREE.BufferGeometry();
    for (const k in g.attributes) c.setAttribute(k, g.attributes[k]);
    c.setIndex(out); c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox;
    m.geometry = c;
    undo.push((b) => { m.geometry = b ? g : c; });
  });
  return (back) => { for (const f of undo) f(back); };
}
