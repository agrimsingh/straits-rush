/**
 * Compress vegetation atlases into KTX2 (Basis ETC1S) with the runtime's coverage-preserving mips.
 *
 *   npm run headless -- src/world/vegetation/runtime/tools/ktx2.ts \
 *     [--src=public/__cursor/assets/vegetation] [--out=<src>] [--only=canopy,palms/leaves] \
 *     [--family] [--size=4096] [--surface=<half size>] [--bark=1024] [--q=200] [--sq=128]
 *
 * --family writes runtime/ktx2/<family>/index.json for hero families instead of the shared index.
 *
 * Reads <src>/atlas/**.json + .webp and writes <out>/runtime/ktx2/. Publish that folder as vegetation/runtime/ktx2;
 * rerun after an atlas changes (stale entries are ignored at runtime). Needs `basisu` 2.x and `dwebp` or `ffmpeg` on PATH.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { AtlasManifest } from '../../core/model';
import { fingerprint, KTX_INDEX, ktxFamilyIndex, ktxPath, type KtxIndex } from '../compressed';
import { buildMips, resample, type Img } from '../mips';

const BIG = { maxBuffer: 1 << 28 };

function decode(file: string, tmp: string): Img {
  let w: number, h: number, raw: Uint8Array;
  try {
    const out = join(tmp, 'in.pam');
    execFileSync('dwebp', ['-quiet', '-pam', file, '-o', out]);
    const b = readFileSync(out), end = b.indexOf('ENDHDR\n') + 7, head = b.subarray(0, end).toString();
    const num = (k: string) => Number(new RegExp(`${k} (\\d+)`).exec(head)![1]);
    w = num('WIDTH'); h = num('HEIGHT');
    const px = b.subarray(end);
    if (num('DEPTH') === 4) raw = px;
    else {
      raw = new Uint8Array(w * h * 4).fill(255);
      for (let i = 0; i < w * h; i++) raw.set(px.subarray(i * 3, i * 3 + 3), i * 4);
    }
  } catch {
    const info = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number);
    [w, h] = info;
    raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], BIG);
  }
  // Same bottom-up order as decodeImage.
  const data = new Uint8Array(w * h * 4), row = w * 4;
  for (let y = 0; y < h; y++) data.set(raw.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return { w, h, data };
}

/** Uncompressed RGBA DDS carrying every mip; basisu keeps them. */
function dds(chain: Img[]): Buffer {
  const h = Buffer.alloc(128), { w, h: H } = chain[0];
  h.write('DDS ');
  [124, 0x2100f, H, w, w * 4, 0, chain.length].forEach((v, i) => h.writeUInt32LE(v, 4 + i * 4));
  [32, 0x41, 0, 32, 0xff, 0xff00, 0xff0000, 0xff000000].forEach((v, i) => h.writeUInt32LE(v, 76 + i * 4));
  h.writeUInt32LE(0x401008, 108);
  return Buffer.concat([h, ...chain.map((m) => m.data)]);
}

const pow2 = (n: number, cap: number) => { let a = 256; while (a < n && a < cap) a *= 2; return a; };

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.json') ? [join(dir, e.name)] : []));
}

export default async function (args: string[]) {
  const opt = (k: string, d: string) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
  const src = resolve(opt('src', 'public/__cursor/assets/vegetation')), out = resolve(opt('out', src));
  const only = opt('only', '').split(',').filter(Boolean);
  const size = +opt('size', '4096'), surf = +opt('surface', '0'), bark = +opt('bark', '1024');
  const indexFile = join(out, args.includes('--family') ? ktxFamilyIndex(only[0].split('/')[0]) : KTX_INDEX);
  const index: KtxIndex = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { version: 1, atlases: {} };
  const tmp = mkdtempSync(join(tmpdir(), 'vegktx-'));
  let total = 0;
  try {
    for (const file of walk(join(src, 'atlas')).sort()) {
      const id = relative(join(src, 'atlas'), file).replace(/\.json$/, '').split('\\').join('/');
      if (only.length && !only.some((o) => id === o || id.startsWith(o + '/'))) continue;
      const base = file.slice(0, -5);
      if (!existsSync(base + '.albedo.webp') || !existsSync(base + '.surface.webp')) continue;
      const bytes = readFileSync(file), man = JSON.parse(bytes.toString()) as AtlasManifest, leaf = man.kind === 'foliage';
      // One small atlas would cap every atlas in its group, so hero atlases are encoded at the usual size.
      const floor = args.includes('--family') ? (leaf ? 2048 : 1024) : 0;
      const a = pow2(Math.max(floor, ...man.size), leaf ? size : bark), s = Math.min(a, leaf ? surf || Math.max(1024, a / 2) : bark / 2);
      const encode = (map: 'albedo' | 'surface', n: number, flags: string[]) => {
        const img = { w: n, h: n, data: resample(decode(`${base}.${map}.webp`, tmp), n, n) };
        const chain = buildMips(img, map === 'surface' ? 'plain' : leaf ? 'coverage' : 'opaque', n / 4);
        const input = join(tmp, `${basename(id)}.dds`), dest = join(out, ktxPath(id, map));
        writeFileSync(input, dds(chain));
        mkdirSync(dirname(dest), { recursive: true });
        execFileSync('basisu', ['-ktx2', '-no_stats', '-comp_level', '2', ...flags, '-file', input, '-output_file', dest], BIG);
        if (new DataView(new Uint8Array(readFileSync(dest)).buffer).getUint32(40, true) !== chain.length) throw new Error('basisu dropped the custom mips; version 2 is required');
        const len = statSync(dest).size;
        total += len;
        return len;
      };
      const la = encode('albedo', a, ['-q', opt('q', '200'), ...(leaf ? ['-force_alpha'] : ['-no_alpha'])]);
      const ls = encode('surface', s, ['-linear', '-force_alpha', '-q', opt('sq', '128')]);
      index.atlases[id] = { src: fingerprint(new Uint8Array(bytes)), albedo: a, surface: s };
      console.log(`${id}: albedo ${a} ${(la / 1e6).toFixed(2)} MB, surface ${s} ${(ls / 1e6).toFixed(2)} MB`);
    }
    mkdirSync(dirname(indexFile), { recursive: true });
    writeFileSync(indexFile, JSON.stringify(index, null, 1));
    console.log(`total ${(total / 1e6).toFixed(2)} MB -> ${indexFile}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
