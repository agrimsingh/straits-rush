// Encode the atlases from pack-kit.py as linear KTX2. Needs the ktx2-encoder package.
// usage: node encode-kit.mjs <rawDir> <outDir>
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeToKTX2 } from 'ktx2-encoder';

const [src, out] = process.argv.slice(2);
for (const n of ['kit-detail', 'kit-normal']) {
  const k = await encodeToKTX2(new Uint8Array(readFileSync(`${src}/${n}.raw`)), {
    isUASTC: true, needSupercompression: true, generateMipmap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false,
    imageDecoder: async (b) => ({ data: b, width: 1024, height: 1024 }),
  });
  writeFileSync(`${out}/${n}.ktx2`, k);
}
