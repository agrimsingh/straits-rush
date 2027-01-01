import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { contextLoss } from './contextLoss';
import { isReleased, releaseAfterUpload, releaseCopy } from './releaseCopy';

const data = () => { const t = new THREE.DataTexture(new Uint8Array(64), 4, 4); t.needsUpdate = true; return t; };
const px = (t: THREE.Texture) => (t.image as { data: any }).data;

describe('releasing CPU copies', () => {
  afterEach(() => { contextLoss.canRelease = contextLoss.lost = false; });
  it('keeps copies outside live play', () => {
    const t = releaseAfterUpload(data(), 'x');
    expect(t.onUpdate).toBeNull(); expect(releaseCopy(t, 'x')).toBe(0); expect(px(t)).toBeInstanceOf(Uint8Array);
  });
  it('drops pixels after upload and keeps their size', () => {
    contextLoss.canRelease = true;
    const t = releaseAfterUpload(data(), 'x');
    expect(px(t)).toBeInstanceOf(Uint8Array);
    t.onUpdate!(t);
    expect(isReleased(px(t))).toBe(true); expect(px(t).byteLength).toBe(64);
    expect(t.source.dataReady).toBe(false); expect(t.onUpdate).toBeNull();
    expect(releaseCopy(t, 'x')).toBe(0);
  });
  it('counts shared buffers once and waits for unfinished uploads', () => {
    contextLoss.canRelease = true;
    const d = new Uint8Array(80), t = new THREE.DataTexture(d, 4, 4);
    (t as any).mipmaps = [{ data: d, width: 4, height: 4 }, { data: d.subarray(64), width: 2, height: 2 }];
    t.source.dataReady = false; expect(releaseCopy(t, 'x')).toBe(0);
    t.source.dataReady = true; expect(releaseCopy(t, 'x')).toBe(80);
    expect((t.mipmaps[1] as any).data.byteLength).toBe(16);
  });
  it('leaves copies alone after a loss', () => {
    contextLoss.canRelease = contextLoss.lost = true;
    expect(releaseCopy(data(), 'x')).toBe(0);
  });
});
