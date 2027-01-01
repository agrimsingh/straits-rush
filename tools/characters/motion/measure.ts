// node tools/eval/lib/node.mjs tools/characters/motion/measure.ts [out.json] [trace]
import { writeFileSync } from 'node:fs';
import { gaitRows, sampleBone } from '../../../src/world/crowds/people/anim';
import { AW, bakeAnim } from '../../../src/world/crowds/people/clips';
import { cycleLength, GAITS, type GaitName } from '../../../src/world/crowds/people/gait';
import { add, B, BALL_F, BIND, dot, HEEL_B, norm, qrot, sub, type Q4, type V3 } from '../../../src/world/crowds/people/rig';

const deg = (r: number) => (r * 180) / Math.PI;
const r1 = (x: number) => Math.round(x * 10) / 10;
const range = (a: number[]) => Math.max(...a) - Math.min(...a);

export default function main(args: string[]) {
  const t0 = performance.now();
  const bank = bakeAnim();
  const bakeMs = Math.round(performance.now() - t0);
  const s = new Float32Array(3);
  const q = (b: number) => { const v = sampleBone(bank, s, b, bank.quats), l = Math.hypot(...v); return v.map((x) => x / l) as Q4; };
  const pt = (b: number, p: V3 = BIND[b]!): V3 => { const t = sampleBone(bank, s, b); return add(qrot(q(b), p), [t[0]!, t[1]!, t[2]!]); };
  const ang = (b: number) => { const f = qrot(q(b), [0, 0, -1]), x = qrot(q(b), [1, 0, 0]), u = qrot(q(b), [0, 1, 0]); return { yaw: deg(Math.atan2(-f[0], -f[2])), roll: deg(Math.asin(x[1])), pitch: deg(Math.atan2(-u[2], u[1])) }; };

  const gaits: Record<string, unknown> = {};
  for (const k of Object.keys(GAITS) as GaitName[]) {
    const g = GAITS[k];
    // Worst contact drift over interpolated strides, both feet.
    let worst = 0, sum = 0, cnt = 0;
    for (let j = 0; j < 23; j++) {
      const L = g.minL + ((g.maxL - g.minL) * (j + 0.37)) / 23;
      for (let side = 0; side < 2; side++) {
        const b = side ? B.footR : B.footL;
        for (const heel of [true, false]) {
          const a0 = heel ? 0 : g.flat0, a1 = heel ? g.flat0 : 0.95;
          const pts: V3[] = [];
          for (let i = 0; i <= 40; i++) {
            const ph = (a0 + ((a1 - a0) * i) / 40) * g.duty;
            gaitRows(bank, k, (ph - side * 0.5 + 1) % 1, L, s, 0);
            const p = pt(b, [BIND[b]![0], 0, heel ? HEEL_B : -BALL_F]);
            pts.push([p[0], p[1], p[2] - ph * L]);
          }
          const d = Math.max(...pts.map((p) => Math.hypot(p[0] - pts[0]![0], p[2] - pts[0]![2]))) * 1000;
          worst = Math.max(worst, d); sum += d; cnt++;
        }
      }
    }
    const v = k === 'run' ? 2.9 : k.startsWith('stairs') ? 0.6 : k === 'stiff' ? 1.0 : 1.3;
    const L = cycleLength(k, v, 1, 1);
    const col: Record<string, number[]> = {};
    const rec = (n: string, x: number) => (col[n] ??= []).push(x);
    for (let i = 0; i < 40; i++) {
      gaitRows(bank, k, i / 40, L, s, 0);
      const H = pt(B.thighL), K = pt(B.shinL), A = pt(B.footL), Sh = pt(B.armL), E = pt(B.foreL), Wr = pt(B.handL), hd = pt(B.head), pv = pt(0);
      const th = norm(sub(K, H)), sn = norm(sub(A, K)), ua = norm(sub(E, Sh)), fa = norm(sub(Wr, E));
      rec('knee', deg(Math.acos(Math.min(1, dot(th, sn))))); rec('hip', deg(Math.atan2(-th[2], -th[1])));
      rec('elbow', deg(Math.acos(Math.min(1, dot(ua, fa))))); rec('arm', deg(Math.atan2(-ua[2], -ua[1])));
      rec('py', pv[1] * 100); rec('px', pv[0] * 100); rec('hx', hd[0] * 100); rec('hy', hd[1] * 100);
      const P = ang(0), C = ang(2), D = ang(4);
      rec('pyaw', P.yaw); rec('proll', P.roll); rec('cyaw', C.yaw); rec('croll', C.roll); rec('cpitch', C.pitch); rec('hyaw', D.yaw); rec('hroll', D.roll);
      rec('wx', (Wr[0] - Sh[0]) * 100); rec('wz', (Sh[2] - Wr[2]) * 100); rec('kx', -(K[0] - (H[0] + A[0]) / 2) * 100);
      const ff = qrot(q(B.footL), [0, 0, -1]); rec('foot', deg(Math.asin(ff[1])));
      rec('toe', pt(B.toeL, [BIND[B.toeL]![0], 0, -BALL_F - 0.06])[1] * 100);
    }
    if (args[1] === k) for (const [n, a] of Object.entries(col)) console.log(n.padEnd(7), a.filter((_, i) => i % 2 === 0).map((x) => x.toFixed(0).padStart(4)).join(''));
    const c = (n: string) => col[n]!;
    gaits[k] = {
      slideMeanMm: +((sum / cnt).toFixed(2)), slideMaxMm: +worst.toFixed(2), cycleM: +L.toFixed(2), stepsPerMin: r1((120 * v) / L),
      kneeStanceMax: r1(Math.max(...c('knee').slice(0, 12))), kneeMin: r1(Math.min(...c('knee'))), kneeSwingMax: r1(Math.max(...c('knee'))),
      hip: [r1(Math.min(...c('hip'))), r1(Math.max(...c('hip')))], arm: [r1(Math.min(...c('arm'))), r1(Math.max(...c('arm')))], elbow: [r1(Math.min(...c('elbow'))), r1(Math.max(...c('elbow')))],
      bobCm: r1(range(c('py'))), swayCm: r1(range(c('px'))), headSwayCm: r1(range(c('hx'))),
      pelvisYaw: r1(range(c('pyaw'))), pelvisRoll: r1(range(c('proll'))), chestYaw: r1(range(c('cyaw'))), chestRoll: r1(range(c('croll'))),
      chestLean: r1(c('cpitch').reduce((a, b) => a + b) / 40), headYaw: r1(range(c('hyaw'))), headRoll: r1(range(c('hroll'))), headBobCm: r1(range(c('hy'))),
      handSideCm: r1(range(c('wx'))), handForeCm: r1(range(c('wz'))), kneeOutCm: r1(Math.max(...c('kx'))), footPitch: [r1(Math.min(...c('foot'))), r1(Math.max(...c('foot')))],
    };
  }
  // Standing clips: largest drift of a foot that stays down, and largest jump between frames.
  let idleSlide = 0, idleWho = '', jump = 0, jumpWho = '';
  for (const c of Object.values(bank.clips)) {
    if (c.once || c.frames < 4) continue;
    for (let l = 0; l < c.levels; l++) {
      const first: (V3 | null)[] = [null, null]; let prev: V3[] | null = null;
      for (let f = 0; f <= c.frames; f++) {
        s.set([f, c.start + l, c.levels]);
        const now = [B.handL, B.handR, B.head, B.foreL, B.foreR].map((b) => pt(b));
        if (prev) now.forEach((p, i) => { const d = Math.hypot(...sub(p, prev![i]!)) * (c.frames / c.dur); if (d > jump) { jump = d; jumpWho = c.name; } });
        prev = now;
        if (c.seat || c.name === 'kneel') continue;
        [B.footL, B.footR].forEach((b, i) => {
          const p = pt(b, [BIND[b]![0], 0, -BALL_F]);
          if (p[1] > 0.004) { first[i] = null; return; }
          const o = (first[i] ??= p), d = Math.hypot(p[0] - o[0], p[2] - o[2]) * 1000;
          if (d > idleSlide) { idleSlide = d; idleWho = c.name; }
        });
      }
    }
  }
  const res = { bakeMs, atlasRows: bank.rows, atlasMB: +((bank.rows * AW * 16) / 1048576).toFixed(2), clips: Object.keys(bank.clips).length, standingSlideMaxMm: +idleSlide.toFixed(2), standingSlideClip: idleWho, peakHandSpeed: +jump.toFixed(1), peakHandClip: jumpWho, gaits };
  if (args[0] && args[0] !== '-') writeFileSync(args[0], JSON.stringify(res, null, 1));
  const { gaits: G, ...rest } = res; console.log(JSON.stringify(rest));
  for (const [k, v] of Object.entries(G)) console.log(k, JSON.stringify(v));
}
