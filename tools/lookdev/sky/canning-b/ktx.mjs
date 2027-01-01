// Compresses the baked maps in a pack folder to KTX2.
// KTX_ENCODER=<folder holding node_modules/ktx2-encoder> node ktx.mjs DIR
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePng } from '../../../../scripts/assets/image.mjs';

const dir = process.argv[2];
const home = process.env.KTX_ENCODER;
const { encodeToKTX2 } = await import(home ? pathToFileURL(path.join(home, 'node_modules/ktx2-encoder/dist/node/index.js')).href : 'ktx2-encoder');
const imageDecoder = async (b) => { const i = decodePng(Buffer.from(b)); return { width: i.width, height: i.height, data: new Uint8Array(i.data) }; };
const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
let bytes = 0;
for (const [k, f] of Object.entries(site.baked.maps)) {
  const color = k === 'albedo', uastc = k === 'surface';
  const out = await encodeToKTX2(new Uint8Array(fs.readFileSync(path.join(dir, f))), {
    imageDecoder, generateMipmap: true, isYFlip: false, isUASTC: uastc, isPerceptual: color, isSetKTX2SRGBTransferFunc: color,
    qualityLevel: 200, compressionLevel: 1, needSupercompression: true, enableRDO: uastc, rdoQualityLevel: 2, uastcLDRQualityLevel: 1,
  });
  fs.writeFileSync(path.join(dir, `${k}.ktx2`), out); fs.rmSync(path.join(dir, f));
  site.baked.maps[k] = `${k}.ktx2`; bytes += out.length;
  console.log(k, (out.length / 1e3).toFixed(0), 'kB');
}
site.baked.bytes = bytes;
fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
