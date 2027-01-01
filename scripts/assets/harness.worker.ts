import { assetIO } from '../../src/core/assets-io';
assetIO.json('fixtures/tiles.pack.bin/3_2.json').then((v) => self.postMessage({ tile: v.i }), (e) => self.postMessage({ error: String(e) }));
