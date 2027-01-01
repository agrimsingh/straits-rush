/** Review staging: &many=12 pads the course list, &locked=1 locks Last Train, &roam=1 marks a result as started from the city, &pacer=1 adds a pacer win, &photos=1 lends captured previews to padded courses, &saved=1 stages a cup in progress, &goals=0 hides the sample Clock Run targets, &tier=gold|silver|bronze|none picks the earned one. */
import { coursePhotos, loadCourses } from '../brand/courseArt';
import { Catalog, trackInfo } from '../core/catalog';
import { sampleResult, type Fixture } from '../core/fixtures';
import { asTier, goalTier, type ClockGoals } from '../core/records';
import { Series } from '../core/series';

const EXTRA: [string, string, string, number][] = [
  ['canning_climb', 'Canning Climb', 'Fort Canning', 9], ['kampong_corners', 'Kampong Corners', 'Bugis and Kampong Glam', 14], ['tekka_turns', 'Tekka Turns', 'Little India', 19.4],
  ['orchard_mile', 'Orchard Mile', 'Orchard Road', 21], ['deco_drift', 'Deco Drift', 'Tiong Bahru', 7], ['kallang_basin', 'Kallang Crossing', 'Kallang', 16],
  ['southern_shores', 'Southern Shores', 'Sentosa', 12], ['heartland_loop', 'Heartland Loop', 'Toa Payoh', 18.4], ['loop-x', 'Mystery Loop', 'Civic District', 11], ['loop-y', 'Outer Loop', 'East Coast', 17], ['loop-z', 'Inner Loop', 'Outram', 10], ['loop-w', 'West Loop', 'Alexandra', 20],
];

const stage: Fixture = async (ui, p) => {
  const c = ui.catalog, n = Number(p.many);
  if (n > 0 && c.tracks[0]) {
    const defs = c.tracks.slice(0, n).map((t) => t.def);
    for (let i = 0; defs.length < n && i < EXTRA.length; i++) {
      const [id, name, area, tod] = EXTRA[i];
      if (defs.some((d) => d.id === id)) continue;
      defs.push({ ...defs[0], id, name, cup: undefined, description: undefined, layout: i % 4 === 3 ? 'sprint' : 'circuit', laps: 3, inCity: true, env: { timeOfDay: tod, weather: i === 5 ? 'rain' : 'clear' }, params: { area, sample: true, order: 100 + i },
        main: { id: 'main', points: Array.from({ length: 60 }, (_, j) => { const a = (j / 60) * 6.283, r = 300 + 90 * Math.sin(a * (2 + (i % 3)) + i) + 40 * Math.cos(a * 5); return { x: Math.cos(a) * r * 1.3, y: 4, z: Math.sin(a) * r, width: 18 }; }) } });
    }
    const k = new Catalog(defs);
    // A tagged cup would leave the padded courses out, so regroup them all.
    if (k.cups.reduce((a, x) => a + x.trackIds.length, 0) < defs.length) k.cups = new Catalog(defs.map((d) => ({ ...d, cup: undefined }))).cups;
    c.allTracks = [...k.allTracks, ...c.allTracks.filter((t) => !k.track(t.id))]; c.tracks = defs.map((d) => k.track(d.id) ?? trackInfo(d)); c.cups = k.cups;
    if (p.photos) {
      await loadCourses(ui);
      const have = c.tracks.map((t) => coursePhotos(t, true)[0]?.src).filter(Boolean) as string[];
      c.tracks.forEach((t, i) => { if (have.length && !coursePhotos(t, false).length) t.preview = have[i % have.length]; });
    }
    if (!c.cup(ui.flow.sel.cupId)) ui.flow.setSel({ cupId: c.cups[0].id });
  }
  if (typeof p.preview === 'string' && c.tracks[0]) c.tracks[0].preview = p.preview;
  if (p.saved && ui.flow.series) Object.defineProperty(ui.flow.series, 'kept', { value: true });
  else if (p.saved && c.cups[0]) {
    const f = ui.flow as any, s = new Series(c.cups[0], f.sel.speedClass, f.field(12, 7), 7);
    const r = sampleResult(ui, 2, 0, 'gp');
    const me = s.grid.findIndex((g) => g.isPlayer);
    r.rows.forEach((x, i) => { x.index = (me + i - 1 + s.grid.length) % s.grid.length; const g = s.grid[x.index]; Object.assign(x, { racerId: g.racerId, kartId: g.kartId, name: c.racer(g.racerId).name }); });
    s.apply(r);
    f.savedCup = () => s; f.resumeCup = async () => {};
  }
  if (p.kind === 'knockout' && p.outcome) {
    const o = p.outcome, cuts = [9, 6, 3];
    o.result.mode = 'knockout';
    o.knockout = { cuts, awards: o.result.rows.map((x: any) => {
      const g = cuts.findIndex((n) => x.place > n), passed = g < 0 ? cuts.length : g;
      x.out = g >= 0; x.estimated = false;
      return { racer: x.index, place: x.place, trophy: ['gold', 'silver', 'bronze'][x.place - 1] ?? null, crests: x.place === 1 ? 3 : 0, arrivals: Array.from({ length: passed }, (_, i) => Math.max(1, Math.min(cuts[i], x.place === 1 ? 1 + (i % 2) : x.place + ((x.place + i) % 3) - 1))), outAt: g };
    }) };
  }
  if (p.goals !== '0') {
    const sample = (id: string, cls: string): ClockGoals | null => {
      const n = c.tracks.findIndex((t) => t.id === id);
      if (n < 0) return null;
      const e = (133.4 + n * 9 + (n % 2) * -4) * (cls === 'expert' ? 0.9 : 1);
      return { expert: e, gold: e * 1.02, silver: e * 1.08, bronze: e * 1.18, laps: [] };
    };
    ui.records.goals = (id, cls = 'standard') => sample(id, cls);
    const tr = p.outcome?.trial;
    if (tr) { tr.goals = sample(p.outcome.result.trackId, 'standard'); tr.tier = p.tier ? asTier(p.tier) : tr.goals && goalTier(tr.goals, p.outcome.result.player.time); }
  } else ui.records.goals = () => null;
  if (p.locked) for (const m of c.modes) if (m.mode === 'knockout') Object.assign(m, { available: false, unavailableReason: 'Coming soon' });
  if (p.roam && p.outcome) p.outcome.fromRoam = true;
  if (p.pacer && p.outcome?.trial) Object.assign(p.outcome.trial, { firstPacerWin: true, lapDeltas: [0.42, -1.318, -0.905] });
  // The sample finale only has one cup; offer a second so the podium shows its usual actions.
  if (p.kind === 'final' && c.cups.length === 1) c.cups = [...c.cups, { ...c.cups[0], id: 'monsoon', name: 'Monsoon Cup', color: '#3F7FD9' }];
  for (const k of ['colorSafe', 'highContrast', 'reducedMotion']) if (p[k]) ui.settings.set(k, true);
};

export default Object.fromEntries(['title', 'home', 'driver', 'kart', 'event', 'loading', 'results', 'standings', 'records'].map((id) => [id, stage])) as Record<string, Fixture>;
