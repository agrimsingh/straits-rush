import { afterEach, describe, expect, it } from 'vitest';
import type { FacadeSpec } from '../core/facade';
import { K_PANE, K_PLAIN, Sink } from '../core/sink';
import type { Frame, MeshData } from '../core/sink';
import type { Part } from '../core/types';
import { ROOMS } from './catalog';
import { tradeOfRoom } from './fittings';
import { fitsCatalog, PIN_SET, roomsMode } from './load';
import { DEPTH_LAYOUT, FIRST_LIBRARY, isBakKwa, packPin, FIT_SCANS, FIT_TAG, markBay, roomSpans, setRoomsLive, standIn } from './pin';
import { STAGE, stageRooms } from './stage';
import { TONES } from './tones';

const F: Frame = { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 12 };
const spec: FacadeSpec = {
  pattern: 'grid', mat: 'concrete', bay: 3, floor: 3.5, win: [0.6, 0.55], sill: 0.25, recess: 0.2, split: [1, 1], group: 1,
  wall: '#a0a0a0', trim: '#c0c0c0', frame: '#404040', glass: '#405060', wear: 0.3, lit: 1, warm: 0.5, glow: '#ffffff', glowMode: 'none',
  interior: 'shop', groundY: 0, height: 20, seed: 3,
};
const parts = [{ poly: [[0, 0], [12, 0], [12, -10], [0, -10]], holes: [] }] as unknown as Part[];
afterEach(() => setRoomsLive(false));

function build(fn: (g: Sink, slot: number) => void, live = true): MeshData {
  setRoomsLive(live);
  const g = new Sink(); g.closeOn = true;
  const slot = g.addFacade(spec);
  fn(g, slot);
  stageRooms(g, 0, g.indexCount, parts);
  return g.build();
}

describe('room depth', () => {
  it('knows every room', () => {
    for (const r of ROOMS) { expect(TONES[r.id][0], r.id).toMatch(/^([0-9a-f]{6} ){4}[0-9a-f]{6}$/); expect(tradeOfRoom(r.id)).toBeTruthy(); }
    expect(tradeOfRoom('hotel-lobby-boutique')).toBe('lobby');
    expect(tradeOfRoom('vacant-unit')).toBe('none');
  });

  it('keeps the first library usable', () => {
    const ids = ROOMS.map((r) => r.id as string);
    expect(ids[FIRST_LIBRARY - 1]).toBe('dessert-cafe');
    expect(fitsCatalog(ids.slice(0, FIRST_LIBRARY))).toBe(true);
    expect(fitsCatalog(ids.slice(1))).toBe(false);
    setRoomsLive(FIRST_LIBRARY);
    expect(isBakKwa('Kwong Guan Bak Kwa')).toBe(false);
    expect(packPin({ pin: 'bak-kwa' }, 1)[0]).toBeLessThanOrEqual(FIRST_LIBRARY);
    setRoomsLive(true);
    expect(isBakKwa('Kwong Guan Bak Kwa')).toBe(true);
  });

  it('reports depth layers only when present', () => {
    expect(roomsMode([])).toBe(1);
    expect(roomsMode([{ name: PIN_SET }])).toBe(2);
    expect(roomsMode([{ name: PIN_SET, depth: DEPTH_LAYOUT }])).toBe(3);
  });

  it('sets a pinned room back behind modelled fittings', () => {
    const d = build((g, s) => { g.beginInfill('b#0', 'door'); g.pane(F, s, 2, 0, 7, 3.2, 0, { pin: 'trattoria', seed: 4 }); g.endInfill(); });
    const c = d.close!.chunks[0], v = d.close!.idx[c.start];
    expect(c.hide).toEqual([0, 6]);
    expect(c.frontage).toBe('b#0');
    expect(d.kind[v * 4]).toBe(K_PANE);
    expect(d.tint[v * 4 + 1]).toBe(d.tint[1]);
    expect(d.pos[v * 3 + 2]).toBeCloseTo(-STAGE.depth, 3);
    const idx = Array.from(d.close!.idx.slice(c.start, c.start + c.count));
    expect(d.kind[idx[idx.length - 1] * 4 + 3]).toBeGreaterThan(2);
    const w = idx.find((i) => d.kind[i * 4] === K_PLAIN && d.nrm[i * 4 + 3] >= FIT_TAG)!;
    expect(d.nrm[w * 4 + 3]).toBeGreaterThanOrEqual(FIT_TAG);
    expect(d.nrm[w * 4 + 3]).toBeLessThan(FIT_TAG + FIT_SCANS.length);
    expect(c.count / 3).toBeLessThan(3000);
  });

  it('winds every lined face toward the inside of the bay', () => {
    const d = build((g, s) => g.pane(F, s, 2, 0, 7, 3.2, 0, { pin: 'bar', seed: 4 })), I = d.close!.idx;
    const P = (i: number) => [d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]];
    const faces = new Set<number>();
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]; if (d.kind[a * 4] !== K_PANE) continue;
      faces.add(d.kind[a * 4 + 3]);
      const [p, q, r] = [P(a), P(I[i + 1]), P(I[i + 2])], u = q.map((x, k) => x - p[k]), v = r.map((x, k) => x - p[k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      expect(n[0] * d.nrm[a * 4] + n[1] * d.nrm[a * 4 + 1] + n[2] * d.nrm[a * 4 + 2]).toBeGreaterThan(0);
    }
    expect(faces.size).toBe(5);
  });

  it('joins panes that share a room', () => {
    const o = { pin: 'condo-lobby' as const, seed: 9, room: [1, 0, 9, 4] as [number, number, number, number] };
    const d = build((g, s) => { g.pane(F, s, 1, 0, 5, 4, 0, o); g.pane(F, s, 5, 0, 9, 4, 0, o); });
    expect(d.close!.chunks.length).toBe(1);
    expect(d.close!.chunks[0].hide).toEqual([0, 6, 6, 6]);
  });

  it('keeps one bay to a front', () => {
    const pane = (g: Sink, s: number, a: number) => g.pane(F, s, a, 0, a + 4, 3.2, 0, { pin: 'bar', seed: a });
    const d = build((g, s) => {
      g.beginInfill('b#0', 'door'); pane(g, s, 0); markBay(g.raw().nrm, 0, 4); g.endInfill();
      g.beginInfill('b#0', 'glass'); pane(g, s, 4); g.endInfill();
      g.beginInfill('b#1', 'glass'); pane(g, s, 8); g.endInfill();
    });
    expect(d.close!.chunks.map((c) => c.frontage)).toEqual(['b#1']);
    expect(d.close!.chunks[0].shadow).toBe('none');
  });

  it('replaces pieces stood against the glazing', () => {
    const d = build((g, s) => {
      g.beginInfill('b#0', 'glass'); g.pane(F, s, 2, 0, 7, 3.2, 0, { pin: 'bar', seed: 4 });
      standIn(g, 'b#0', () => { g.surf('concrete', '#888888'); g.rect(F, 3, 0, 4, 1, 0.2); });
      g.endInfill();
    });
    expect(d.close!.chunks[0].hide).toEqual([0, 6, 6, 6]);
    expect(roomSpans('trattoria', 5, 3)).toBe(1);
    expect(roomSpans('trattoria', 24, 3)).toBeGreaterThan(2);
  });

  it('respects what stands behind and stays off without the library', () => {
    const pane = (g: Sink, s: number) => g.pane(F, s, 2, 0, 7, 3.2, 0, { pin: 'bar', seed: 4 });
    expect(build((g, s) => { pane(g, s); g.surf('concrete', '#888888'); g.rect(F, 0, 0, 12, 5, -0.3); }).close).toBeUndefined();
    const d = build((g, s) => { pane(g, s); g.surf('concrete', '#888888'); g.rect(F, 0, 0, 12, 5, -1.05); });
    expect(d.pos[d.close!.idx[0] * 3 + 2]).toBeCloseTo(-1, 3);
    expect(build(pane, false).close).toBeUndefined();
    expect(build((g, s) => g.pane(F, s, 2, 0, 7, 3.2, 0, { pin: 'bar', closed: true })).close).toBeUndefined();
  });
});
