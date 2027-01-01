// Rules for scripts/livecheck.mjs.

/** Exit code of livecheck.mjs when the race itself failed. Other non-zero codes mean the check could not run. */
export const LIVE_FAILED = 3;

const GPU_ERROR = /CONTEXT_LOST|context (has been )?lost|lost (the )?(webgl )?context|command buffer|checkCommandBufferError|GPU process (exited|crash)/i;

/** The console line when it reports a lost context or a failed GPU command buffer. */
export function gpuError(text) {
  const t = String(text ?? '');
  if (!GPU_ERROR.test(t)) return null;
  const line = t.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' | ');
  // Drop ANGLE's source location, which buries the message.
  return line.replace(/^\[\.WebGL-\w+\]\s*/, '').replace(/Error: 0x\w+, in \S+, \w+:\d+\. /, '').slice(0, 300);
}

/** Reasons a live run failed; empty when it passed. */
export function liveVerdict(r) {
  const out = [];
  if (r.lost) out.push('WebGL context lost');
  if (r.gpuErrors?.length) out.push(`GPU error: ${r.gpuErrors[0]}`);
  if (r.error) out.push(r.error);
  if (!r.lost && !r.error) {
    if (!r.frames) out.push('no frames after ready');
    else if (!r.drawCalls || r.emptyMs >= 2000) out.push('0 draw calls');
  }
  return out;
}

const RENDERS = /^(src\/(app|core|render|perf|world|tracks|vehicles|characters|generated)\/|src\/[^/]+\.ts$|vite\.config\.|package-lock\.json$|index\.html$)/;
const INERT = /(\.test\.ts$|\.md$|\.d\.m?ts$|\/(tests|tools|bench|preview|dev)\/)/;

/** Whether a change to this file can affect what the live race draws. */
export const affectsRendering = (f) => RENDERS.test(f) && !INERT.test(f);

/** Whether a change warrants the live check. */
export function wantsLive({ smoke = false, skip = false, mac = false, files = [] }) {
  if (skip) return false;
  return smoke || (mac && files.some(affectsRendering));
}

/** `base` plus each `|`-separated extra in `extra`. An extra param replaces the base one; an empty extra keeps `base`. */
export function liveQueries(base, extra = '') {
  return String(extra).split('|').map((e) => {
    const add = e.trim().replace(/^[?&]+/, '');
    if (!add) return { extra: '', query: base };
    const keys = new Set(new URLSearchParams(add).keys());
    const kept = base.split('&').filter((p) => !keys.has(decodeURIComponent(p.split('=')[0])));
    return { extra: add, query: [...kept, add].join('&') };
  });
}
