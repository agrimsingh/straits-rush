import { describe, expect, it } from 'vitest';
import { fill } from './body';

const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const chunks = [bytes.slice(0, 300), bytes.slice(300, 301), bytes.slice(301)];
const plain = () => new ReadableStream<Uint8Array>({ start(c) { for (const x of chunks) c.enqueue(x.slice()); c.close(); } });
const direct = () => new ReadableStream({ type: 'bytes', start(c: any) { for (const x of chunks) c.enqueue(x.slice()); c.close(); } } as any) as ReadableStream<Uint8Array>;

describe('sized body reads', () => {
  for (const [name, make] of [['plain', plain], ['byte', direct], ['response', () => new Response(bytes.slice()).body!]] as const) {
    it(`reads a ${name} stream whatever size was announced`, async () => {
      for (const total of [1000, 1200, 400]) {
        let seen = 0;
        const b = await fill(make(), total, (n) => { seen = n; });
        expect(new Uint8Array(b)).toEqual(bytes);
        expect(seen).toBe(1000);
      }
    });
  }
});
