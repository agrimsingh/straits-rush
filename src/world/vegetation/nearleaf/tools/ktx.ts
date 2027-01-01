/**
 * Compresses the near-leaf atlas to KTX2 (UASTC), keeping the runtime's coverage-preserving mips.
 *   KTX_ENCODER=<folder holding node_modules/ktx2-encoder> npm run headless -- src/world/vegetation/nearleaf/tools/ktx.ts DIR
 * Replaces DIR/albedo.webp and DIR/surface.webp with .ktx2 files. Needs `dwebp` on PATH.
 */
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildMips, type Img } from '../../runtime/mips';

interface Level { levelData: Uint8Array; uncompressedByteLength: number }
interface Container { levels: Level[]; levelCount: number }
type Encode = (b: Uint8Array, o: Record<string, unknown>) => Promise<Uint8Array>;

function decode(file: string): Img {
  const b = execFileSync('dwebp', ['-quiet', '-pam', file, '-o', '-'], { maxBuffer: 1 << 28 });
  const end = b.indexOf('ENDHDR\n') + 7, head = b.subarray(0, end).toString();
  const num = (k: string) => Number(new RegExp(`${k} (\\d+)`).exec(head)![1]);
  const w = num('WIDTH'), h = num('HEIGHT'), row = w * 4, data = new Uint8Array(w * h * 4);
  if (num('DEPTH') !== 4) throw new Error(`${file} has no alpha`);
  // Same bottom-up order as the runtime's decoder.
  for (let y = 0; y < h; y++) data.set(b.subarray(end + (h - 1 - y) * row, end + (h - y) * row), y * row);
  return { w, h, data };
}

/** Area-averaged resize to a square of `n`, weighting colour by alpha. */
function shrink(src: Img, n: number): Uint8Array {
  const pass = (s: ArrayLike<number>, w: number, h: number, m: number) => {
    // Along x, writing the result transposed.
    const o = new Float32Array(m * h * 4), k = w / m;
    for (let y = 0; y < h; y++) for (let x = 0; x < m; x++) {
      const a = x * k, b = a + k;
      for (let i = Math.floor(a); i < Math.min(w, Math.ceil(b)); i++) {
        const f = (Math.min(b, i + 1) - Math.max(a, i)) / k;
        for (let c = 0; c < 4; c++) o[(x * h + y) * 4 + c] += s[(y * w + i) * 4 + c] * f;
      }
    }
    return o;
  };
  const p = new Float32Array(src.data.length);
  for (let i = 0; i < p.length; i += 4) { const a = src.data[i + 3] + 4; for (let c = 0; c < 3; c++) p[i + c] = src.data[i + c] * a; p[i + 3] = src.data[i + 3]; }
  const q = pass(pass(p, src.w, src.h, n), src.h, n, n), out = new Uint8Array(q.length);
  for (let i = 0; i < q.length; i += 4) { for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, Math.round(q[i + c] / (q[i + 3] + 4))); out[i + 3] = Math.round(q[i + 3]); }
  return out;
}

export default async function (args: string[]) {
  const dir = resolve(args[0]), home = resolve(process.env.KTX_ENCODER ?? '.', 'node_modules');
  const load = (p: string) => import(/* @vite-ignore */ pathToFileURL(join(home, p)).href);
  const { encodeToKTX2 } = (await load('ktx2-encoder/dist/node/index.js')) as { encodeToKTX2: Encode };
  const { read, write } = (await load('ktx-parse/dist/ktx-parse.modern.js')) as { read(b: Uint8Array): Container; write(c: Container, o: object): Uint8Array };

  // 4.4 MB with mips, which keeps vegetation inside its texture limit at medium.
  for (const [map, size] of [['albedo', 1792], ['surface', 512]] as const) {
    const color = map === 'albedo', file = join(dir, `${map}.webp`);
    const chain = buildMips({ w: size, h: size, data: shrink(decode(file), size) }, color ? 'coverage' : 'plain', color ? size / 4 : 0);
    // The encoder takes one image, so each level is encoded alone and the levels are joined afterwards.
    const parts: Container[] = [];
    for (const m of chain) {
      const out = await encodeToKTX2(m.data, {
        imageDecoder: async () => ({ width: m.w, height: m.h, data: m.data }), generateMipmap: false, isYFlip: false, isUASTC: true,
        isPerceptual: color, isSetKTX2SRGBTransferFunc: color, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1, uastcLDRQualityLevel: 1,
      });
      parts.push(read(out));
    }
    const whole = parts[0];
    whole.levels = parts.map((p) => p.levels[0]);
    whole.levelCount = whole.levels.length;
    const bytes = write(whole, { keepWriter: true });
    if (read(bytes).levels.length !== chain.length) throw new Error(`${map}: mip levels were dropped`);
    writeFileSync(join(dir, `${map}.ktx2`), bytes);
    rmSync(file);
    console.log(`${map} ${size}: ${(bytes.length / 1e6).toFixed(2)} MB`);
  }
}
