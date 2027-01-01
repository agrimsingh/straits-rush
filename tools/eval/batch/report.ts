import type { ItemSummary, TrackSummary } from './aggregate';
import type { Comparison } from './gates';
import type { Summary } from './output';
import type { Dist, Hotspot } from './stats';

type Cell = string | number | null | undefined;
const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined ? '–' : v.toFixed(d));
const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? '–' : (v * 100).toFixed(d) + '%');
const sg = (v: number | null | undefined, d = 2) => (v === null || v === undefined ? '–' : (v > 0 ? '+' : '') + v.toFixed(d));
const table = (head: string[], rows: Cell[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map((c) => (c ?? '–')).join(' | ')} |`), ''];
const distRow = (name: string, d: Dist | null): Cell[] => (d ? [name, d.n, f(d.mean), f(d.sd), f(d.min), f(d.p10), f(d.p50), f(d.p90), f(d.max)] : [name, 0, ...Array(7).fill('–')]);
const DIST_HEAD = ['', 'n', 'mean', 'sd', 'min', 'p10', 'median', 'p90', 'max'];
const hot = (l: Hotspot[]) => table(['#', 'count', 'share', 'races', 'x', 'z', 's', 'section'], l.map((h) => [h.rank, h.count, pct(h.share, 0), h.races, f(h.x, 0), f(h.z, 0), f(h.s, 0), h.section]));
const LABEL: Record<string, string> = { stuck: 'Stuck', fall: 'Falls', respawn: 'Respawns', wallHit: 'Wall hits', hit: 'Hits taken', bump: 'Kart bumps', hazard: 'Hazards', backslide: 'Lost progress' };

function findings(t: TrackSummary): string[] {
  const o: string[] = [];
  if (t.crashes) o.push(`**${pl(t.crashes, 'race')} crashed.** First: seed ${t.errors[0].seed}: \`${t.errors[0].error.split('\n')[0]}\``);
  if (!t.completed) return o;
  if (t.dnfRate > 0.02) o.push(`${pct(t.dnfRate)} of karts did not finish (${Object.entries(t.ends).map(([k, v]) => `${v} ${k}`).join(', ')}).`);
  for (const k of ['stuck', 'fall', 'respawn', 'backslide']) {
    const i = t.incidents[k], h = i.hotspots[0];
    if (i.perRace >= 0.1 && h) o.push(`${LABEL[k]}: ${f(i.perRace)} per race; worst at s=${f(h.s, 0)} (${h.section}, x=${f(h.x, 0)}, z=${f(h.z, 0)}) with ${pct(h.share, 0)}.`);
  }
  const s = t.slowSpots[0];
  if (s && s.lostPerPass > 1) o.push(`Slowest stretch s=${f(s.s0, 0)}–${f(s.s1, 0)} (${s.section}) costs ${f(s.lostPerPass, 1)} s per pass against median pace.`);
  for (const c of t.shortcuts) {
    if (c.passes && !c.taken) o.push(`Shortcut \`${c.id}\` was never taken in ${c.passes} passes.`);
    else if (c.payoff !== null && c.payoff <= 0) o.push(`Shortcut \`${c.id}\` does not pay off (${sg(c.payoff, 1)} s).`);
  }
  const rho = t.spread.startFinishCorrelation;
  if (rho !== null && rho > 0.7 && t.completed >= 5) o.push(`Grid position largely decides the finish (rho ${f(rho)}).`);
  const secs = [...t.sections].sort((a, b) => a.overtakesPer100m - b.overtakesPer100m);
  if (secs.length > 2 && t.overtakes.count > 20) {
    const a = secs[0], b = secs[secs.length - 1];
    o.push(`Most overtakes in ${b.name} (${f(b.overtakesPer100m)}/100 m), fewest in ${a.name} (${f(a.overtakesPer100m)}/100 m).`);
  }
  return o;
}

function itemsMd(it: ItemSummary, karts: number): string[] {
  if (!it.items.length) return ['No item events recorded.', ''];
  const o = [`${it.gets} items received, ${it.uses} used, ${it.hits} hits. Gain is places gained in the ${it.window} s after use; time gained compares progress over that stretch with the average pace of all karts there, their own items included. Items dealt to the back of the field have more places available to gain.`, ''];
  o.push(...table(['item', 'got', 'mean place', 'uses', 'uses/race', 'hits caused', 'hits/use', 'self', 'blocked', 'places gained', 'time gained s'],
    it.items.map((i) => [`\`${i.id}\``, i.got, f(i.meanGetPlace, 1), i.uses, f(i.usesPerRace), i.hitsCaused, f(i.hitsPerUse), i.selfHits, i.blocked, sg(i.gain), sg(i.timeGained)])));
  const idx = Array.from({ length: karts }, (_, i) => i);
  o.push('Share of items received at each place (%):', '');
  o.push(...table(['item', ...idx.map((i) => `P${i + 1}`)], it.items.filter((i) => i.got).map((i) => [`\`${i.id}\``, ...idx.map((p) => (i.gotByPlace[p] ? ((100 * i.gotByPlace[p]) / it.getsAtPlace[p]).toFixed(0) : '·'))])));
  const other = Object.entries(it.otherHits);
  if (other.length) o.push(`Other hit sources: ${other.map(([k, v]) => `\`${k}\` ${v}`).join(', ')}.`, '');
  return o;
}

function trackMd(t: TrackSummary, img: Record<string, string> = {}): string[] {
  const pic = (...names: string[]) => names.filter((n) => img[n]).flatMap((n) => [`![${n}](${img[n]})`, '']);
  const o = [`## ${t.name} (\`${t.id}\`)`, ''];
  if (t.completed) o.push(`${t.length.toFixed(0)} m ${t.layout}, ${pl(t.laps, 'lap')}, ${t.karts} karts, class \`${t.speedClass}\`, items ${t.itemsOn ? 'on' : 'off'}. ${t.completed}/${t.races} races ran; **${pct(t.finishRate)} of karts finished** (DNF ${pct(t.dnfRate)}). Ending: ${Object.entries(t.ends).map(([k, v]) => `${k} ${v}`).join(', ')}.`, '');
  const notes = findings(t);
  if (notes.length) o.push(...notes.map((n) => `- ${n}`), '');
  if (t.errors.length) o.push('### Crashed races', '', ...t.errors.flatMap((e) => [`Seed \`${e.seed}\`:`, '```', e.error, '```', '']));
  if (!t.completed) return o;

  o.push('### Times (s)', '', ...table(DIST_HEAD, [distRow('Lap', t.times.lap), distRow('Winner', t.times.winner), distRow('All finishers', t.times.race)]));
  if (t.times.lapMedianByLap.length > 1) o.push(`Median by lap: ${t.times.lapMedianByLap.map((v, i) => `L${i + 1} ${f(v)}`).join(', ')}.`, '');
  o.push(...pic('lap-times'));

  o.push('### Incidents', '', ...table(['kind', 'total', 'per race', 'per kart', 'races affected', 'source'], Object.entries(t.incidents).map(([k, i]) => [LABEL[k], i.count, f(i.perRace), f(i.perKart, 3), pct(i.racesAffected, 0), i.source])));
  const blocks: [string, Hotspot[], string | undefined][] = [['Stuck', t.incidents.stuck.hotspots, 'stuck'], ['Falls', t.incidents.fall.hotspots, 'falls'], ['Crashes (wall hits and respawns)', t.crashHotspots, 'crashes'], ['Hits taken', t.incidents.hit.hotspots.slice(0, 5), undefined], ['Lost progress', t.incidents.backslide.hotspots.slice(0, 5), undefined], ['Hazards', t.incidents.hazard.hotspots.slice(0, 5), undefined]];
  for (const [name, l, im] of blocks) if (l.length) o.push(`#### ${name} hotspots`, '', ...hot(l), ...(im ? pic(im) : []));

  o.push('### Slow spots', '', `Median pace ${f(t.medianPace * 3.6, 0)} km/h. Stretches under 75% of that, excluding the launch.`, '');
  if (t.slowSpots.length) o.push(...table(['#', 's range', 'section', 'x', 'z', 'km/h', 'of median', 'lost s/pass', 'moving back'], t.slowSpots.map((s) => [s.rank, `${f(s.s0, 0)}–${f(s.s1, 0)}`, s.section, f(s.x, 0), f(s.z, 0), f(s.pace * 3.6, 0), pct(s.relative, 0), f(s.lostPerPass), pct(s.backward, 0)])));
  else o.push('None.', '');
  o.push(...pic('speed', 'lines'));

  const O = t.overtakes;
  o.push('### Overtakes and sections', '', `${O.count} overtakes, **${f(O.perRace, 1)} per race** (${f(O.perLap, 1)} per lap), ${O.source === 'events' ? `from overtake events (derived count would be ${f(O.derivedPerRace, 1)})` : 'derived from rank changes with hysteresis'}.` + (O.perRaceByLap.length > 1 ? ` By lap: ${O.perRaceByLap.map((v) => f(v, 1)).join(' / ')}.` : ''), '');
  o.push(...table(['section', 's range', 'overtakes/race', 'per 100 m', 'km/h', 'incidents/race'], t.sections.map((s) => [s.name, `${f(s.s0, 0)}–${f(s.s1, 0)}`, f(s.overtakesPerRace), f(s.overtakesPer100m), s.pace === null ? '–' : f(s.pace * 3.6, 0), f(s.incidentsPerRace)])));
  o.push('Incidents here are stuck, falls, wall hits and lost progress.', '');
  if (O.hotspots.length) o.push(...hot(O.hotspots.slice(0, 5)), ...pic('overtakes'));
  o.push(...pic('profile'));

  o.push('### Shortcuts', '');
  if (!t.shortcuts.length) o.push('No shortcuts on this track.', '');
  else {
    o.push('Payoff is the median main-route time minus the median shortcut time through the same s range; positive saves time. "Clean" drops passes with an incident. Partial passes, with 10–30% of the middle half on the shortcut, count in neither column.', '');
    o.push(...table(['shortcut', 's range', 'needs', 'usage', 'passes', 'partial', 'shortcut s', 'main s', 'payoff s', 'mean', 'clean', 'incidents (cut / main)'],
      t.shortcuts.map((c) => [`\`${c.id}\``, c.s0 === null ? '–' : `${f(c.s0, 0)}–${f(c.s1, 0)}`, c.requires ?? '–', pct(c.usage), `${c.taken}/${c.passes}`, c.partial, f(c.shortcutTime?.p50), f(c.mainTime?.p50), sg(c.payoff), sg(c.meanPayoff), sg(c.cleanPayoff), `${pct(c.incidentRate, 0)} / ${pct(c.mainIncidentRate, 0)}`])));
  }

  o.push('### Items', '', ...itemsMd(t.items, t.karts), ...pic('items'));

  o.push('### Field spread', '', ...table(DIST_HEAD, [distRow('Finish gap, 1st to last (s)', t.spread.gap), distRow('Start/finish rho', t.spread.correlationDist)]));
  const ser = t.spread.gapSeries.filter((g, i) => g.spread !== null && (i === 0 || i % 4 === 3));
  if (ser.length) o.push(...table(['progress', 'leader s', 'mean gap s', 'spread median s', 'spread p90 s', 'races'], ser.map((g) => [pct(g.progress, 0), f(g.time, 0), f(g.meanGap), f(g.spread), f(g.spreadP90), g.races])));
  o.push(...pic('spread'));

  o.push('### Simulation', '', `Hooks: ${t.hooks.map((h) => `\`${h}\``).join(', ') || 'none'}. ${t.speed.msPerRace} ms per race on one worker (${f(t.speed.realtimeFactor, 0)}x realtime).`, '', '<details><summary>Event counts</summary>', '', Object.entries(t.events).map(([k, v]) => `\`${k}\` ${v}`).join(', ') || 'none', '', '</details>', '');
  return o;
}

export function renderReport(s: Summary): string {
  const st = s.settings, p = s.perf;
  const o = ['# Race batch report', '',
    `${pl(s.overall.races, 'race')} on ${pl(s.tracks.length, 'track')}, seed \`${st.seed}\`${Object.keys(st.config).length ? `, config \`${JSON.stringify(st.config)}\`` : ''}${s.commit ? `, commit \`${s.commit}\`` : ''}.`, '',
    `Finish rate **${pct(s.overall.finishRate)}**, crashes: ${s.overall.crashes}. Ran on ${pl(p.workers, 'worker')} in ${f(p.wallSeconds, 1)} s: **${f(p.racesPerMinute, 0)} races/min**, ${f(p.realtimeFactor, 0)}x realtime.`, ''];
  if (s.gates.results.length) o.push(`**Gates: ${s.gates.pass ? 'PASS' : 'FAIL'}**`, '', ...table(['track', 'gate', 'actual', 'result'], s.gates.results.map((g) => [g.track, `\`${g.gate}\``, g.actual ?? 'n/a', g.pass ? 'pass' : '**FAIL**'])));
  if (s.tracks.length > 1) {
    o.push(...table(['track', 'races', 'finish', 'crashes', 'lap med', 'stuck', 'falls', 'wall hits', 'overtakes', 'gap s', 'rho'], s.tracks.map((t) => [`\`${t.id}\``, t.races, pct(t.finishRate), t.crashes, f(t.metrics.lap), f(t.metrics.stuck), f(t.metrics.falls), f(t.metrics['wall-hits']), f(t.metrics.overtakes, 1), f(t.metrics.spread, 1), f(t.metrics.correlation)])), 'Counts are per race.', '');
    if (s.items.items.length) o.push('## Items across all tracks', '', ...itemsMd(s.items, s.items.getsAtPlace.length));
  }
  for (const t of s.tracks) o.push(...trackMd(t, s.images?.[t.id]));
  return o.join('\n');
}

export function compareMd(c: Comparison, a: string, b: string, all = false): string {
  const o = ['# Batch comparison', '', `A (baseline): \`${a}\`  `, `B (candidate): \`${b}\``, '', `**${pl(c.regressions, 'regression')}**, ${pl(c.improvements, 'improvement')}.`, ''];
  if (c.warnings.length) o.push(...c.warnings.map((w) => `- Warning: ${w}`), '');
  const rows = c.changes.filter((x) => all || x.verdict !== 'same');
  const order = { regression: 0, improvement: 1, changed: 2, same: 3 };
  rows.sort((x, y) => (x.verdict === 'regression' ? 0 : 1) - (y.verdict === 'regression' ? 0 : 1) || (x.track < y.track ? -1 : x.track > y.track ? 1 : order[x.verdict] - order[y.verdict]));
  if (rows.length) o.push(...table(['track', 'metric', 'A', 'B', 'delta', 'rel', 'verdict'], rows.map((x) => [x.track, x.metric, x.a ?? '–', x.b ?? '–', x.delta === null ? '–' : sg(x.delta, 3).replace(/0+$/, '').replace(/\.$/, ''), x.rel === null ? '–' : sg(x.rel * 100, 1) + '%', x.verdict === 'regression' ? '**REGRESSION**' : x.verdict])));
  else o.push('No meaningful changes.', '');
  return o.join('\n');
}
