import { generate } from './generate';

const g = generate();
const tr: Transferable[] = [g.anim.atlas.buffer as ArrayBuffer, g.detail.buffer as ArrayBuffer, g.anim.feet.buffer as ArrayBuffer, g.anim.footRow.buffer as ArrayBuffer];
for (const m of g.meshes) tr.push(m.data.buffer as ArrayBuffer, m.index.buffer as ArrayBuffer);
(self as unknown as Worker).postMessage(g, tr);
