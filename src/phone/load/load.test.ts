import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fits, plan, rewrite, rewriteEntry, usesSecondArg } from '../../../tools/phone/load/build.mjs';
import { EventBus } from '../../core/events';
import { createRace, tracks } from '../../sim/registry';
import { loadWorld, world } from '../../sim/world';
import { phoneSkippedWorld } from '../mode';
import { wantsPhoneBuild } from './choose';
import { attachable, PhoneLoader } from './loader';
import { RACE_SKIPS } from './skip';
import { HideGuard } from './visibility';
import { drawEverything, within } from './warm';
import { loadSkippedWorld } from './world';

const page = () => ({ doc: Object.assign(new EventTarget(), { hidden: false }), win: new EventTarget() });

describe('phone loading', () => {
  it('pauses and stops frames while hidden', () => {
    const log: string[] = [], { doc, win } = page();
    const g = new HideGuard({ pausable: () => true, pause: () => { log.push('pause'); return true; }, resume: () => log.push('resume'), stopFrames: () => log.push('stop'), startFrames: () => log.push('start') }, doc, win);
    doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); win.dispatchEvent(new Event('pagehide'));
    expect(g.hidden).toBe(true);
    doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
    expect(log).toEqual(['pause', 'stop', 'resume', 'start']);
    g.dispose();
  });

  it('draws hidden and off-screen objects once and restores them', () => {
    const scene = new THREE.Scene(), geo = new THREE.BoxGeometry();
    const a = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()), b = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    const lit = new THREE.Group(); lit.add(new THREE.PointLight()); lit.visible = false;
    b.visible = false; scene.add(a, b, lit);
    let seen: boolean[] = [];
    expect(drawEverything(scene, () => { seen = [b.visible, a.frustumCulled, lit.visible]; })).toBe(2);
    expect(seen).toEqual([true, false, false]);
    expect([b.visible, a.frustumCulled, b.frustumCulled]).toEqual([false, true, true]);
  });

  it('leaves large hidden content off the GPU', () => {
    const scene = new THREE.Scene(), group = new THREE.Group();
    const big = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 128), new THREE.MeshBasicMaterial());
    const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1); (tex.image as any).width = (tex.image as any).height = 1024;
    const heavy = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: tex }));
    const small = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    group.add(big, heavy, small); group.visible = false; scene.add(group);
    let seen: boolean[] = [];
    drawEverything(scene, () => { seen = [group.visible, big.visible, heavy.visible, small.visible]; });
    expect(seen).toEqual([true, false, false, true]);
    expect([group.visible, big.visible, heavy.visible]).toEqual([false, true, true]);
  });

  it('stops waiting for a job that never ends', async () => {
    await within(new Promise(() => {}), 5);
    await within(Promise.reject(new Error('x')), 1000);
  });

  it('attaches to the engine and warms before the first draw', async () => {
    const src = readFileSync('src/app/app.ts', 'utf8');
    for (const k of ['tick', 'stepFrame', 'startNow', 'settleNow', 'tracked', 'settling', 'held', 'lastNow', 'starting']) expect(src, k).toMatch(new RegExp(`private (async )?${k}\\b`));
    const log: string[] = [], svc = new Map<string, any>(), { doc, win } = page();
    const renderer = { info: { reset() {}, programs: [] }, extensions: { has: () => false }, getRenderTarget: () => null, compile: () => log.push('compile'), renderLists: { dispose() {} } };
    const ctx: any = { renderer, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), views: [], race: null, params: { hud: true }, events: new EventBus(), services: { provide: (k: string, v: any) => svc.set(k, v), get: (k: string) => svc.get(k) } };
    svc.set('pipeline', { render: () => log.push('draw') });
    const app: any = {
      tracks: [], paused: false, manual: false, frame: { time: 0 }, loop: { acc: 0 }, tracked: new Set(), settling: { begin() {} }, held: false, lastNow: 0, starting: false,
      streamer: { stats: () => ({ layers: [] }) }, tick: () => log.push('tick'),
      stepFrame(_d: number, _l: boolean, draw = true) { if (draw) log.push('draw'); },
      async startNow() { ctx.race = { sim: { status: { phase: 'racing' } } }; this.stepFrame(0.016, false); return ctx.race; },
      async settleNow() { log.push('desktop'); },
      pause(p: boolean) { this.paused = p; },
    };
    expect(attachable(app)).toBe(true);
    const l = new PhoneLoader(app, ctx, doc, win);
    await app.startNow({});
    expect(log).toEqual(['compile', 'draw', 'draw']);
    await app.settleNow(100, true);
    expect(log).not.toContain('desktop');
    log.length = 0;
    doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
    app.tick(1); app.stepFrame(0, false);
    expect([app.paused, l.stats.hidden, log]).toEqual([true, true, []]);
    (globalThis as any).requestAnimationFrame = (f: any) => { f(2); return 1; };
    doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
    expect([app.paused, log]).toEqual([false, ['tick']]);
  });

  it('keeps race collision when world data is skipped, and loads it later for free roam', async () => {
    for (const id of Object.keys(RACE_SKIPS)) phoneSkippedWorld.add(id);
    await loadWorld();
    const ids = world.entries.map((e) => e.id);
    for (const id of Object.keys(RACE_SKIPS)) expect(ids).toContain(id);
    expect(world.services.has('landmarks')).toBe(false);
    const probe = () => [...tracks.values()].filter((t) => !t.stub).map((t) => {
      const sim = createRace({ track: t.id, config: { seed: 1, kartCount: 2, skipCountdown: true } });
      sim.stepSeconds(1);
      const k = sim.karts[0];
      return [k.pos.x, k.pos.y, k.pos.z, sim.track.groundAt(k.pos, 3)?.y];
    });
    const before = probe();
    await loadSkippedWorld(['landmarks', 'interiors']);
    await loadSkippedWorld(['landmarks', 'interiors']);
    expect(world.services.has('landmarks')).toBe(true);
    expect([...world.colliders].filter((c) => c.id === 'interiors:maxwell')).toHaveLength(1);
    expect(probe()).toEqual(before);
    phoneSkippedWorld.clear();
  });
});

describe('phone build', () => {
  it('rewrites the tables it expects', () => {
    expect(fits('.')).toBe(true);
    const p = plan('.');
    expect(p.world).toEqual(RACE_SKIPS);
    expect(p.kept).toContain('ui/ui.system.ts');
    const reg = rewrite('src/core/registry.ts', readFileSync('src/core/registry.ts', 'utf8'), { ...p, landmarks: false })!;
    expect(reg).toContain('const landmarkMods = {};');
    expect(reg).toContain('"../ui/ui.system.ts"');
    expect(reg).not.toContain('*.system.ts');
    expect(rewrite('src/sim/world.ts', readFileSync('src/sim/world.ts', 'utf8'), p)).toContain('!../world/buildings/buildings.world.ts');
    expect(rewriteEntry("import('./main').catch(f)", '/a.js')).toContain(`__choose(() => import('./main'), "/a.js", []).catch(f)`);
  });
  it('notices when the track view calls the desktop one', () => {
    const sig = 'export default async function v(_id: string, d: () => Promise<TrackView | null>): Promise<TrackView | null>';
    expect(usesSecondArg(`${sig} { return null; }`)).toBe(false);
    expect(usesSecondArg(`${sig} { return d(); }`)).toBe(true);
  });
  it('leaves tool routes on the full build', () => {
    expect(wantsPhoneBuild('?track=a', '/')).toBe(true);
    expect(wantsPhoneBuild('?mobile=1&sandbox=x', '/')).toBe(false);
    expect(wantsPhoneBuild('', '/', { getItem: () => '1' })).toBe(false);
  });
});
