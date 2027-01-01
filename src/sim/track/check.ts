// Reports unknown keys and values in a TrackSpec. Nothing is changed or rejected.
import type { TrackSpec } from './def';
import type { TrackIssue } from './types';

const KEYS: Record<string, Set<string>> = Object.fromEntries(Object.entries({
  PathAttrs: 'width bank shoulder walls edge surface shoulderSurface kind headroom style',
  ControlPointDef: 'width bank shoulder walls edge surface shoulderSurface kind headroom style x z y lift id radius pin',
  AtDef: 'id path at offset',
  RangeDef: 'id path from to width bank shoulder walls edge surface shoulderSurface kind headroom style blend',
  SmoothDef: 'mode radius minRadius maxDeviation autoBank verticalSmooth',
  PathDef: 'points defaults smooth ranges',
  BranchAiDef: 'timeGain risk needsBoost boostAt failCost minSpeed capacity aiExclude classes traversal',
  BranchDef: 'defaults smooth ranges id kind name from to parent toPath points fromOffset toOffset dropMerge funnel ai hidden classBalance openFromLap',
  RampDef: 'id path at offset width length height launch bevel glide boost',
  GapDef: 'id path from to ramp',
  CrestDef: 'id path at offset height length trick',
  BoostPadDef: 'id path at offset width length duration mult',
  BoostStripDef: 'id path from to offset width mult duration guide',
  CoinLineDef: 'id path at offset count spacing height line offsets',
  ItemRowDef: 'id path at offset count spacing double group height',
  RailDef: 'id path from to offset offsetEnd height heightEnd points',
  WallRideDef: 'id path from to side height starter minSpeed',
  UpdraftDef: 'id path at offset radius lift top',
  GlideRingDef: 'id path at offset dy radius duration',
  GlideDef: 'id path from to pad halfWidth above below ratio landing updrafts rings fork',
  GlideForkDef: 'from to fromOffset toOffset commit divided assist aiFree routes',
  GlideRouteDef: 'id name color line halfWidth share speed rings updrafts',
  GlideRouteKeyDef: 'along offset dy',
  WaterDef: 'id path from to y marker',
  TransferDef: 'id path from to kind duration arc via exitSpeed exitBoost exit',
  HazardDef: 'id path at offset kind radius motion stun',
  SectionDef: 'id path from to name tag',
  CornerDef: 'id path from to name dir apex driftAllowed driftLevel noOvertake trapZone',
  LineOverrideDef: 'id path from to pin shift squeeze speedScale line',
  RespawnDef: 'id path at offset',
  GridDef: 'slots columns rowGap colGap setback poses',
  ShotDef: 'id label pos at path offset height target lookAt fov duration',
  ClearanceIntentsDef: 'clearProps flattenEdges cutGround suppressBuildings raceOnly replaceIds extraTargets',
  ClearanceOverrideDef: 'id action ids polygon circle yMin yMax layers reason',
  ClearanceDef: 'barrierMargin dressingMargin headroom overrides intents',
  SpectatorDef: 'id path from to side gap rows pose',
  MarkerDef: 'id kind label pos path at offset radius data',
  AutoDef: 'itemRows coins boostPads itemInterval checkpointSpacing respawnSpacing',
  TrackSpec: 'id identityId name area tagline description order preview hidden version closed laps inCity music cup sectors timeOfDay weather accent difficulty shots start finish baseY waterY rebase defaults smooth main branches ranges sections ramps gaps crests boostPads boostStrips coins itemRows rails wallRides glides water transfers hazards corners checkpoints respawns grid lineOverrides extra auto clearance entry spectators markers meta',
  Motion: 'sweep travel period phase',
  Extra: 'boostPads coins itemRows corners',
}).map(([k, v]) => [k, new Set(v.split(' '))]));

const KINDS = ['road', 'deck', 'bridge', 'water', 'glide', 'interior', 'gap', 'rail', 'scripted'];
const SURFACES = ['road', 'kerb', 'grass', 'dirt', 'sand', 'water', 'boostPad', 'glidePad'];
const EDGES = ['wall', 'verge', 'drop'];
const LISTS: Record<string, string> = {
  ranges: 'RangeDef', sections: 'SectionDef', ramps: 'RampDef', gaps: 'GapDef', crests: 'CrestDef', boostPads: 'BoostPadDef', boostStrips: 'BoostStripDef',
  coins: 'CoinLineDef', itemRows: 'ItemRowDef', rails: 'RailDef', wallRides: 'WallRideDef', glides: 'GlideDef', water: 'WaterDef', transfers: 'TransferDef',
  hazards: 'HazardDef', corners: 'CornerDef', lineOverrides: 'LineOverrideDef', shots: 'ShotDef', spectators: 'SpectatorDef', markers: 'MarkerDef', branches: 'BranchDef',
};

export function checkSpec(def: TrackSpec): TrackIssue[] {
  const out: TrackIssue[] = [], seen = new Set<string>();
  const say = (code: string, message: string) => { if (out.length < 25 && !seen.has(message)) { seen.add(message); out.push({ level: 'warn', code, message }); } };
  const oneOf = (v: unknown, ok: string[], what: string) => {
    if (v === undefined) return;
    for (const x of Array.isArray(v) ? v : [v]) if (!ok.includes(x as string)) say('unknown-value', `${what} "${String(x)}" is not one of ${ok.join(', ')}`);
  };
  const obj = (o: any, type: string): boolean => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    const keys = KEYS[type];
    for (const k of Object.keys(o)) if (!keys.has(k) && !/^[$_]|^comment|^note/.test(k)) say('unknown-key', `unknown key "${k}" in ${type}`);
    if (keys.has('kind') && keys.has('width')) oneOf(o.kind, KINDS, 'kind');
    if (keys.has('surface')) { oneOf(o.surface, SURFACES, 'surface'); oneOf(o.shoulderSurface, SURFACES, 'shoulderSurface'); oneOf(o.edge, EDGES, 'edge'); }
    return true;
  };
  const list = (l: any, type: string, each?: (o: any) => void) => { if (Array.isArray(l)) for (const o of l) if (obj(o, type)) each?.(o); };
  const smooth = (o: any) => { if (obj(o, 'SmoothDef')) oneOf(o.mode, ['fillet', 'spline', 'follow'], 'smooth mode'); };
  const path = (p: any) => {
    obj(p.defaults, 'PathAttrs'); smooth(p.smooth);
    list(p.points, 'ControlPointDef'); list(p.ranges, 'RangeDef');
  };
  const d: any = def;
  if (!obj(d, 'TrackSpec')) return out;
  path({ points: Array.isArray(d.main) ? d.main : [], defaults: d.defaults, smooth: d.smooth });
  if (obj(d.main, 'PathDef')) path(d.main);
  for (const [k, type] of Object.entries(LISTS)) list(d[k], type, (o) => {
    if (k === 'branches') { path(o); obj(o.ai, 'BranchAiDef'); oneOf(o.kind ?? '(none)', ['split', 'skill', 'boost', 'secret'], 'branch kind');
      if (o.funnel !== undefined && !(typeof o.funnel === 'number' && o.funnel >= 0 && o.funnel <= 8)) say('funnel-range', `branch ${o.id}: funnel ${String(o.funnel)} is outside 0..8; it is extra metres of half-width on each side (default 2.5)`); }
    else if (k === 'gaps') obj(o.ramp, 'RampDef');
    else if (k === 'glides') { obj(o.pad, 'RampDef'); list(o.updrafts, 'UpdraftDef'); list(o.rings, 'GlideRingDef');
      if (obj(o.fork, 'GlideForkDef')) list(o.fork.routes, 'GlideRouteDef', (r) => { list(r.line, 'GlideRouteKeyDef'); list(r.rings, 'GlideRingDef'); list(r.updrafts, 'UpdraftDef'); }); }
    else if (k === 'hazards') obj(o.motion, 'Motion');
    else if (k === 'wallRides') oneOf(o.side ?? '(none)', ['left', 'right'], 'side');
    else if (k === 'spectators') oneOf(o.side ?? '(none)', ['left', 'right', 'both'], 'side');
    else if (k === 'transfers') oneOf(o.exit, ['ground', 'air'], 'exit');
  });
  if (Array.isArray(d.respawns)) for (const r of d.respawns) if (r && typeof r === 'object' && 'path' in r) obj(r, 'RespawnDef');
  obj(d.grid, 'GridDef'); obj(d.auto, 'AutoDef'); obj(d.entry, 'MarkerDef');
  if (obj(d.extra, 'Extra')) for (const k of Object.keys(d.extra)) if (LISTS[k]) list(d.extra[k], LISTS[k]);
  if (obj(d.clearance, 'ClearanceDef')) {
    list(d.clearance.overrides, 'ClearanceOverrideDef', (o) => oneOf(o.action ?? '(none)', ['keep', 'suppress'], 'clearance action'));
    for (const [k, v] of Object.entries(d.clearance.intents ?? {})) { oneOf(k, KINDS, 'kind'); obj(v, 'ClearanceIntentsDef'); }
  }
  return out;
}
