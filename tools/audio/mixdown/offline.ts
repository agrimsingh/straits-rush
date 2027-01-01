import type { Cmd, FullBank } from '../../../src/audio/mix/commands';
import { cueFiles, musicFiles, resolveEngine, resolveMusic, stingerRef } from '../../../src/audio/mix/commands';
import { Mixer } from '../../../src/audio/mix/core';
import type { Pcm } from '../../../src/audio/mix/dsp';
import type { Source } from '../../../src/audio/drive/timeline';
import { SR } from './io';

export interface RenderOpts {
  start?: number; seconds?: number; seed?: number | string; stems?: boolean; fadeIn?: number; fadeOut?: number;
  silent?: string[]; onCmd?: (t: number, c: Cmd) => void; pre?: Cmd[];
}

/** Render a command source through the shared mixer, loading samples on demand. */
export function renderSource(bank: FullBank, src: Source, load: (file: string) => Pcm | null, o: RenderOpts = {}) {
  const mx = new Mixer(SR, { bank, seed: o.seed ?? 1, stems: o.stems });
  const tried = new Set<string>(), missing: string[] = [];
  let key: string | null = null;
  const need = (f: string | undefined) => {
    if (!f || tried.has(f)) return;
    tried.add(f);
    const p = load(f);
    if (p) mx.addSample(f, p); else missing.push(f);
  };
  const apply = (t: number, c: Cmd) => {
    o.onCmd?.(t, c);
    if (c.c === 'play' || c.c === 'loop') cueFiles(bank.cues[c.cue]).forEach(need);
    else if (c.c === 'engine') { const e = resolveEngine(bank, c.eng); if (e) bank.engines[e].layers.forEach((l) => need(l.sample?.file)); }
    else if (c.c === 'music') { const m = resolveMusic(bank, c.id ?? c.key); if (m) { key = m; musicFiles(bank.music[m]).forEach(need); } }
    else if (c.c === 'stinger') need(stingerRef(bank, key, c.id)?.file);
    mx.apply(c);
  };
  for (const c of o.pre ?? []) apply(0, c);
  for (const b of o.silent ?? []) apply(0, { c: 'vol', bus: b as any, v: 0 });

  const start = Math.max(0, o.start ?? 0), secs = o.seconds ?? Math.max(0, src.duration - start);
  const STEP = 480; // 10 ms command grid
  const n = Math.round(secs * SR);
  // Preroll: replay commands so held state exists; only the last few seconds are rendered.
  const pre = Math.max(0, start - 3), warm = Math.round((start - pre) * SR);
  const bl = new Float32Array(STEP), br = new Float32Array(STEP);
  if (pre > 0) {
    let music: { t: number; c: Extract<Cmd, { c: 'music' }> } | null = null;
    let overlay = false;
    const delayed: Cmd[] = [];
    for (let t = 0; t < pre; t += 0.05) for (const c of src.until(t)) {
      if (c.c === 'play' || c.c === 'stinger' || c.c === 'duck') continue;
      if (c.c === 'overlay') { overlay = c.on; continue; }
      if (c.c === 'music') {
        const at = t + (c.delay ?? 0);
        if (at > pre) { delayed.push({ ...c, delay: at - pre }); continue; }
        if (music && c.id && resolveMusic(bank, c.id) === resolveMusic(bank, music.c.id) && (c.seg ?? 'main') === (music.c.seg ?? 'main')) music.c = { ...music.c, level: c.level };
        else music = { t: at, c };
        const m = resolveMusic(bank, c.id); if (m) key = m;
        continue;
      }
      if (c.c === 'reset') { overlay = false; if (!c.keepMusic) music = null; }
      apply(t, c);
    }
    if (music?.c.id) apply(pre, { ...music.c, delay: 0, fade: 0.05, offset: (music.c.offset ?? 0) + (pre - music.t) });
    if (overlay) apply(pre, { c: 'overlay', on: true });
    for (const c of delayed) apply(pre, c);
  }
  for (let i = 0; i < warm; i += STEP) {
    const t = pre + i / SR;
    for (const c of src.until(t)) apply(t, c);
    mx.render(bl, br, Math.min(STEP, warm - i));
  }
  const L = new Float32Array(n), R = new Float32Array(n);
  const stems = o.stems ? Mixer.STEM_NAMES.map(() => [new Float32Array(n), new Float32Array(n)]) : null;
  let mixMs = 0, peakVoices = 0, sumVoices = 0, cnt = 0;
  for (let i = 0; i < n; i += STEP) {
    const t = start + i / SR, m = Math.min(STEP, n - i);
    for (const c of src.until(t)) apply(t, c);
    const t0 = performance.now();
    mx.render(L, R, m, i);
    mixMs += performance.now() - t0;
    const v = mx.activeVoices; peakVoices = Math.max(peakVoices, v); sumVoices += v; cnt++;
    if (stems) stems.forEach((s, b) => { for (let c = 0; c < 2; c++) s[c].set(mx.stems![b][c].subarray(0, m), i); });
  }
  const fi = Math.round((o.fadeIn ?? 0) * SR), fo = Math.round((o.fadeOut ?? 0) * SR);
  for (const ch of [L, R, ...(stems?.flat() ?? [])]) {
    for (let i = 0; i < Math.min(fi, n); i++) ch[i] *= i / fi;
    for (let i = 0; i < Math.min(fo, n); i++) ch[n - 1 - i] *= i / fo;
  }
  return { L, R, stems, stemNames: Mixer.STEM_NAMES, missing, stats: { seconds: secs, mixCpuPct: +(100 * mixMs / 1000 / Math.max(secs, 1e-3)).toFixed(2), avgVoices: +(sumVoices / Math.max(1, cnt)).toFixed(1), peakVoices, stolen: mx.stolen, dropped: mx.dropped } };
}
