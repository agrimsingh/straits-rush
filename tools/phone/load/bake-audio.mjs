#!/usr/bin/env node
/**
 * Bakes the phone sound set from the desktop banks.
 *   node tools/phone/load/bake-audio.mjs
 * Effects and engine loops become mono sprite files; music becomes one file of short pieces per track.
 * Writes public/__cursor/assets/phone/load/audio/* and src/phone/audio/bank.json.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SRC = 'public/__cursor/assets/audio';
const OUT = 'public/__cursor/assets/phone/load/audio';
const BANK = 'src/phone/audio/bank.json';
const SR = 22050;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-audio-'));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const read = (n) => JSON.parse(fs.readFileSync(`src/audio/banks/${n}.json`, 'utf8'));
const veh = read('vehicle'), items = read('items'), mus = read('music');
const cues = { ...veh.cues, ...items.cues };

const ff = (args, input) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
const decode = (file, sr = SR, ch = 1) => {
  const b = ff(['-i', path.join(SRC, file), '-ac', String(ch), '-ar', String(sr), '-f', 'f32le', '-']);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const encode = (pcm, name, { sr = SR, ch = 1, kbps = 48 } = {}) => {
  const raw = path.join(tmp, 'x.raw');
  fs.writeFileSync(raw, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  ff(['-f', 'f32le', '-ar', String(sr), '-ac', String(ch), '-i', raw, '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-map_metadata', '-1', path.join(OUT, name)]);
};
const r4 = (x) => Math.round(x * 10000) / 10000;

// ---------------------------------------------------------------- sprites

/** A short click this far into every sprite lets the player measure decoder delay. */
const MARK = 0.05;
class Sprite {
  constructor(name, kbps = 48) {
    this.name = name; this.kbps = kbps; this.parts = []; this.n = 0; this.seen = new Map();
    const head = new Float32Array(Math.round(SR * 0.2));
    const m = Math.round(SR * MARK);
    for (let i = 0; i < 40; i++) head[m + i] = (i % 8 < 4 ? 0.9 : -0.9);
    this.push(head);
  }
  push(a) { this.parts.push(a); this.n += a.length; }
  add(ref, maxLen = 99) {
    if (this.seen.has(ref.file)) return this.seen.get(ref.file);
    const pcm = decode(ref.file);
    let out;
    if (ref.loopEnd !== undefined) {
      const a = Math.round(ref.loopStart * SR), len = Math.round((ref.loopEnd - ref.loopStart) * SR);
      let body = pcm.slice(a, a + len);
      if (len > maxLen * SR) {
        // Shorten long noise loops with an equal-power crossfade over the seam.
        const keep = Math.round(maxLen * SR), x = Math.round(0.25 * SR), cut = body.slice(0, keep);
        for (let i = 0; i < x; i++) { const t = i / x; cut[i] = body[i] * Math.sqrt(t) + body[keep + i] * Math.sqrt(1 - t); }
        body = cut;
      }
      const L = body.length, pad = Math.round(0.1 * SR), seg = new Float32Array(L + 2 * pad);
      for (let i = 0; i < seg.length; i++) seg[i] = body[(((i - pad) % L) + L) % L];
      const at = (this.n + pad) / SR;
      this.push(seg);
      out = { file: this.name, at: r4(at), dur: r4(L / SR), loopStart: r4(at), loopEnd: r4(at + L / SR) };
    } else {
      let body = pcm.slice(0, Math.min(pcm.length, Math.round(Math.min(maxLen, ref.dur + 0.02) * SR)));
      if (ref.dur > maxLen) { const f = Math.round(Math.min(0.6, maxLen / 4) * SR); for (let i = 0; i < f; i++) body[body.length - 1 - i] *= i / f; }
      const at = this.n / SR;
      this.push(body);
      out = { file: this.name, at: r4(at), dur: r4(body.length / SR) };
    }
    this.push(new Float32Array(Math.round(0.08 * SR)));
    this.seen.set(ref.file, out);
    return out;
  }
  write() {
    const all = new Float32Array(this.n);
    let o = 0;
    for (const p of this.parts) { all.set(p, o); o += p.length; }
    encode(all, this.name, { kbps: this.kbps });
    console.log(this.name.padEnd(28), (this.n / SR).toFixed(1).padStart(6), 's', String(Math.round(fs.statSync(path.join(OUT, this.name)).size / 1024)).padStart(5), 'KB');
  }
}

const bank = { mark: MARK, cues: {}, engines: {}, music: {}, stingers: {} };
const take = (sp, id, o = {}) => {
  const c = cues[id];
  if (!c) throw new Error('no cue ' + id);
  const d = { bus: c.bus, gain: c.gain, pri: c.pri, samples: c.samples.slice(0, o.n ?? 1).map((s) => sp.add(s, o.max)) };
  for (const k of ['pitchVar', 'gainVar', 'cooldown', 'range', 'duck', 'keyRoot']) if (c[k] !== undefined) d[k] = c[k];
  d.maxVoices = Math.min(c.maxVoices ?? 2, 2);
  if (!d.pitchVar && c.samples.length > 1 && c.keyRoot === undefined) d.pitchVar = 0.8;
  bank.cues[id] = d;
};
/** Another cue id that plays an existing clip. */
const alias = (id, from, gain) => {
  const c = cues[id], f = bank.cues[from];
  bank.cues[id] = { ...f, gain: gain ?? f.gain, pri: c?.pri ?? f.pri, ...(c?.cooldown ? { cooldown: c.cooldown } : {}) };
};

const ui = new Sprite('ui.mp3');
for (const id of ['move', 'select', 'back', 'tab', 'toggle', 'slider', 'error', 'start', 'pause', 'resume', 'unlock', 'count', 'points']) take(ui, 'ui.' + id, { max: 2.4 });
ui.write();

const drive = new Sprite('drive.mp3');
const L = { max: 1.6 };
for (const id of ['race.count', 'race.go', 'race.lap', 'race.final', 'race.wrongway', 'race.overtake', 'race.overtaken',
  'drive.hop', 'drive.hopland', 'drive.land', 'drive.takeoff', 'drive.trick', 'drift.start', 'drift.tier.1', 'drift.tier.2', 'drift.tier.3',
  'boost.drift.1', 'boost.drift.2', 'boost.drift.3', 'boost.pad', 'boost.item', 'boost.trick', 'boost.launch', 'boost.small', 'boost.end', 'launch.stall',
  'hit.wall.light', 'hit.wall.heavy', 'hit.bump.light', 'hit.bump.heavy', 'hit.knock', 'guli.get', 'guli.full', 'guli.lost',
  'water.enter', 'glide.open', 'glide.close', 'rail.on', 'wallride.on', 'rescue.horn', 'rescue.release']) take(drive, id, { max: 2.2 });
for (const id of ['drift.loop', 'drift.charge.1', 'drift.charge.2', 'boost.loop', 'drive.grass', 'drive.kerb', 'hit.scrape', 'hit.spin', 'water.wake', 'glide.loop', 'rail.loop']) take(drive, id, L);
alias('drift.charge.3', 'drift.charge.2', -10);
alias('drive.dirt', 'drive.grass'); alias('drive.sand', 'drive.grass');
alias('drive.skid', 'drift.loop', -10);
alias('wallride.loop', 'rail.loop', -8);
alias('water.land', 'water.enter', -4.5);
alias('water.skid', 'water.wake', -8);
drive.write();

const it = new Sprite('items.mp3');
for (const id of Object.keys(items.cues)) {
  if (bank.cues[id] || /^(ui|race|guli)\./.test(id)) continue;
  if (/\.loop$/.test(id)) { if (/^(pickup|showtime|sky_toll|homing_kite)\./.test(id)) take(it, id, { max: id === 'showtime.loop' ? 4 : 1.6 }); continue; }
  if (/^(homing_kite|showtime|ice_kacang)\.warn$/.test(id) || /^(kopi_boost|tow_line)\.end$/.test(id) || id === 'hit.light' || id === 'hit.severe' || id === 'pickup.double') continue;
  take(it, id, { max: 1.8 });
}
alias('hit.light', 'hit.medium', -10); alias('hit.severe', 'hit.heavy', -5.5);
it.write();

for (const [id, e] of Object.entries(veh.engines)) {
  const sp = new Sprite(`eng-${id}.mp3`);
  let on = e.layers.filter((l) => l.load === 'on');
  if (on.length > 4) on = [on[0], on[1], on[3], on[4]];
  bank.engines[id] = { gain: e.gain, crossfade: 0.5, layers: on.map((l) => ({ rpm: l.rpm, load: 'on', hz: l.hz, gain: l.gain ?? 0, sample: sp.add(l.sample) })) };
  sp.write();
}

// ---------------------------------------------------------------- music

// Music is cut into short mono pieces with a little of the neighbours on each side, packed into one file.
// The player keeps the packed bytes and decodes only the pieces around the play head.
const MSR = 32000, PIECE = 8, PAD = 0.12;
const pieces = (ref, name) => {
  const pcm = decode(ref.file, MSR, 1);
  const a = Math.round(ref.loopStart * MSR), len = Math.round((ref.loopEnd - ref.loopStart) * MSR);
  const body = pcm.slice(a, a + len);
  const count = Math.max(1, Math.round(len / MSR / PIECE)), pad = Math.round(PAD * MSR);
  const parts = [], cuts = [];
  let off = 0;
  for (let i = 0; i < count; i++) {
    const s0 = Math.round((i * len) / count), s1 = Math.round(((i + 1) * len) / count), n = s1 - s0;
    const seg = new Float32Array(n + 2 * pad);
    for (let k = 0; k < seg.length; k++) seg[k] = body[(((s0 - pad + k) % len) + len) % len];
    encode(seg, 'piece.mp3', { sr: MSR, kbps: 64 });
    const b = fs.readFileSync(path.join(OUT, 'piece.mp3'));
    parts.push(b); cuts.push([off, b.length, s0 / MSR, n / MSR]); off += b.length;
  }
  fs.rmSync(path.join(OUT, 'piece.mp3'));
  fs.writeFileSync(path.join(OUT, name), Buffer.concat(parts));
  return { file: name, dur: len / MSR, pad: pad / MSR, cuts };
};
const sting = (ref, name, max = 99) => {
  let pcm = decode(ref.file);
  if (pcm.length > max * SR) { pcm = pcm.slice(0, Math.round(max * SR)); const f = Math.round(1.2 * SR); for (let i = 0; i < f; i++) pcm[pcm.length - 1 - i] *= i / f; }
  encode(pcm, name, { kbps: 48 });
  return { file: name, at: 0, dur: r4(pcm.length / SR) };
};
for (const [id, m] of Object.entries(mus.music)) {
  if (id === 'greybox') continue;
  const d = { main: pieces(m.main, `m-${id}.bin`), bpm: m.bpm, beatsPerBar: m.beatsPerBar, key: m.key, scale: m.scale, gain: m.gain };
  if (m.mood) d.mood = m.mood;
  if (m.stingers) d.stingers = Object.fromEntries(Object.entries(m.stingers).map(([k, r]) => [k, sting(r, `s-${id}-${k}.mp3`)]));
  bank.music[id] = d;
}
for (const [k, r] of Object.entries(mus.stingers)) bank.stingers[k] = sting(r, `s-${k}.mp3`, k === 'cupWin' ? 6 : 5);

fs.writeFileSync(BANK, JSON.stringify(bank) + '\n');
const total = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log('total', (total / 1048576).toFixed(2), 'MB');
fs.rmSync(tmp, { recursive: true, force: true });
