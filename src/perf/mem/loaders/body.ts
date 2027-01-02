import { saveOnPage } from './idle';

const on = saveOnPage();
/** Larger announced sizes are not trusted up front. */
const LIMIT = 256 << 20;

/**
 * Read a response body straight into one buffer of the announced size, so the bytes are neither held
 * twice nor copied at the end. Returns null, having read nothing, when the size is unknown.
 */
export function readSized(r: Response, total: number, moved: (n: number) => void): Promise<ArrayBuffer> | null {
  if (!on || !(total > 0) || total > LIMIT || !r.body) return null;
  const enc = r.headers.get('content-encoding');
  if (enc && enc !== 'identity') return null;
  return fill(r.body, total, moved);
}

export async function fill(body: ReadableStream<Uint8Array>, total: number, moved: (n: number) => void): Promise<ArrayBuffer> {
  let out = new ArrayBuffer(total), n = 0;
  let direct: ReadableStreamBYOBReader | null = null;
  try { direct = body.getReader({ mode: 'byob' }); } catch { /* not a byte stream */ }
  if (direct) {
    while (n < total) {
      const { done, value } = await direct.read(new Uint8Array(out, n, total - n));
      if (value) { out = value.buffer as ArrayBuffer; n += value.byteLength; }
      else if (out.byteLength !== total) throw new TypeError('body lost while reading');
      if (done) return n === total ? out : out.slice(0, n);
      moved(n);
    }
    // The announced size is in. Anything more means the header was wrong.
    const { done, value } = await direct.read(new Uint8Array(65536));
    if (done) return out;
    const parts: Uint8Array[] = [new Uint8Array(out), value];
    n += value.byteLength; moved(n);
    for (;;) {
      const x = await direct.read(new Uint8Array(65536));
      if (x.done) break;
      parts.push(x.value); n += x.value.byteLength; moved(n);
    }
    return join(parts, n);
  }
  const rd = body.getReader(), view = new Uint8Array(out);
  let parts: Uint8Array[] | null = null;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    if (!parts && n + value.byteLength <= total) view.set(value, n);
    else (parts ??= [view.subarray(0, n)]).push(value);
    n += value.byteLength; moved(n);
  }
  return parts ? join(parts, n) : n === total ? out : out.slice(0, n);
}

function join(parts: Uint8Array[], n: number) {
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out.buffer;
}
