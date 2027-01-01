// Bake suit-body racers into single-file packs.
//   npm run headless -- tools/vehicles/human/bake.ts [id ...|all] [--dump=dir]
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { racerModels } from '../../../src/vehicles/core/vehicle';
import type { HumanModel } from '../../../src/vehicles/racers/_human';
import { generate } from '../../../src/vehicles/racers/_human/gen';
import { assetPath, encodePack, quantize, specHash } from '../../../src/vehicles/racers/_human/pack';

export default function (args: string[]) {
  const dump = args.find((a) => a.startsWith('--dump='))?.slice(7);
  const ids = args.filter((a) => !a.startsWith('--'));
  const models = [...racerModels.values()].filter((m): m is HumanModel => 'human' in m && (!ids.length || ids.includes('all') || ids.includes(m.id)));
  if (!models.length) throw new Error('no matching human racer');
  for (const m of models) {
    const t0 = performance.now();
    const g = generate(m.human);
    const A = g.atlas();
    const tmp = mkdtempSync(join(tmpdir(), 'human-'));
    const enc = (name: string, rgb: Uint8Array, opts: string[], ext = 'jpg') => {
      const raw = join(tmp, name + '.ppm'), out = join(tmp, `${name}.${ext}`);
      writeFileSync(raw, Buffer.concat([Buffer.from(`P6 ${A.size} ${A.size} 255\n`), rgb]));
      const r = spawnSync(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, ...opts, out], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error('ffmpeg failed to encode ' + name);
      if (dump) { mkdirSync(dump, { recursive: true }); copyFileSync(out, join(dump, `${m.id}-${name}.${ext}`)); }
      return new Uint8Array(readFileSync(out));
    };
    const jpg = (q: number) => ['-q:v', String(q), '-pix_fmt', 'yuvj444p'];
    const imgs = [enc('albedo', A.albedo, jpg(2)), enc('normal', A.normal, jpg(2)), enc('orm', A.orm, jpg(2))];
    rmSync(tmp, { recursive: true, force: true });
    const pack = encodePack(specHash(m.human), g.bones, g.boneOpts, g.lods.map(quantize), imgs);
    const file = resolve('public/__cursor/assets', assetPath(m.id));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, pack);
    console.log(`${m.id}: tris ${g.lods.map((l) => l.idx.length / 3).join('/')}, ${(pack.byteLength / 1e6).toFixed(2)} MB (textures ${imgs.map((i) => Math.round(i.byteLength / 1000)).join('/')} kB), ${Math.round(performance.now() - t0)} ms -> ${file}`);
  }
}
