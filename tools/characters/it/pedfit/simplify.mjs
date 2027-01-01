// Reduces a triangle mesh with meshoptimizer. node simplify.mjs <in.bin> <out.bin> <vertices> <indices> <target indices> [error]
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';

const [src, dst, nv, ni, target, err = '0.02'] = process.argv.slice(2);
const b = readFileSync(src), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const pos = new Float32Array(ab, 0, +nv * 3), idx = new Uint32Array(ab, +nv * 12, +ni);
await MeshoptSimplifier.ready;
const [out] = MeshoptSimplifier.simplify(idx, pos, 3, +target, +err);
writeFileSync(dst, Buffer.from(out.buffer, out.byteOffset, out.byteLength));
