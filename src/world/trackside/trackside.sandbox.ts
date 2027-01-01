// Preview: ?sandbox=trackside&theme=garden&s=120  or  &shot=aerial&time=21
// Other params: drive=1, side=<metres>, h=<eye height>.
import * as THREE from 'three';
import { disposeObject } from '../../core/materials';
import type { CameraPose, SandboxModule, WorldContext } from '../../core/world-types';
import { compileTrack, type Track, type TrackSpec } from '../../sim/track';
import { provingSpec } from '../../sim/track/fixtures/proving';
import { buildTrackside } from './build';
import { rng } from './geo';
import { engineOptions } from './host';
import { THEMES } from './themes';
import type { ThemeId } from './types';

const NAMES: Record<ThemeId, string> = { 'night-circuit': 'Under the Lights', garden: 'Canopy Afterglow', river: 'Bumboat Bend', heritage: 'Five-Foot Dash', skyline: 'Skyline Leap' };

const spec: TrackSpec = {
  ...provingSpec,
  ramps: [...provingSpec.ramps!, { at: 200, width: 7, offset: -4, boost: true }],
  extra: { boostPads: [{ at: 400, offset: -3 }, { at: 440, offset: 3 }] },
  hazards: [...provingSpec.hazards!, { id: 'drum', kind: 'drum', at: 250, offset: 4, radius: 1.2 }, { id: 'gate', kind: 'barrier', at: 160, offset: 0, radius: 1.5, motion: { sweep: 4, period: 6 } }],
};

const inBay = (x: number, z: number) => x > 95 && x < 520 && z > 380 && z < 700;

function scenery(ctx: WorldContext) {
  const g = new THREE.Group();
  const landM = ctx.materials.get('grass', { color: 0x55574a });
  const slab = (x0: number, z0: number, x1: number, z1: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 6, z1 - z0), landM);
    m.position.set((x0 + x1) / 2, 0.98, (z0 + z1) / 2); m.receiveShadow = true; g.add(m);
  };
  slab(-3000, -3000, 3000, 380); slab(-3000, 380, 95, 3000); slab(520, 380, 3000, 3000); slab(95, 700, 520, 3000);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), ctx.materials.get('water', { color: 0x24474c, metalness: 0, roughness: 0.35 }));
  water.position.y = 1; g.add(water);
  const r = rng(11), n = 260;
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), ctx.materials.get('concrete', { color: 0xffffff }), n);
  const M = new THREE.Matrix4(), c = new THREE.Color();
  for (let k = 0; k < n;) {
    const x = (r() - 0.5) * 2600, z = (r() - 0.5) * 2600, d = Math.hypot(x, z - 100);
    if (d < 700 || inBay(x, z)) continue;
    const w = 25 + r() * 40, h = 20 + Math.pow(r(), 3) * 200;
    m.setMatrixAt(k, M.makeScale(w, h, w * (0.7 + r() * 0.6)).setPosition(x, 4, z));
    m.setColorAt(k++, c.setHSL(0.08 + r() * 0.5, 0.12, 0.35 + r() * 0.3));
  }
  g.add(m);
  return g;
}

const arr = (p: CameraPose) => [p.pos.x, p.pos.y, p.pos.z, p.target.x, p.target.y, p.target.z, p.fov ?? 60];
const chase = (t: Track, d: number, o = 0, h = 2): CameraPose => ({ pos: t.pointAt(0, d, o, h), target: t.pointAt(0, d + 25, o * 0.5, 1.2), fov: 62 });

const sb: SandboxModule = {
  id: 'trackside', name: 'Trackside kit', kind: 'other', radius: 80, ground: false,
  build(ctx, args) {
    const track = compileTrack(spec);
    const theme = (THEMES[args.get('theme') as ThemeId] ? args.get('theme') : 'night-circuit') as ThemeId;
    const t0 = performance.now();
    const kit = buildTrackside(track, { ...engineOptions(ctx, false, 4), groundHeight: (x, z) => (inBay(x, z) ? 1 : 4), site: { waterAt: (x, z) => (inBay(x, z) ? 1 : null), blocked: inBay }, theme, title: NAMES[theme] });
    const buildMs = Math.round(performance.now() - t0);
    kit.setStartLights(3);
    const root = new THREE.Group(), bg = scenery(ctx);
    root.add(bg, kit.group);
    let s = Number(args.get('s') ?? -34);
    const off = Number(args.get('side') ?? 0), eye = Number(args.get('h') ?? 2);
    const first = args.get('shot') === 'aerial' ? { pos: { x: 330, y: 260, z: 520 }, target: { x: -40, y: 0, z: 20 }, fov: 55 } : chase(track, s, off, eye);
    sb.view = first;
    const drive = args.get('drive') === '1';
    const w = window as any, speed = Number(args.get('speed') ?? 24);
    w.__trackside = { kit, track, buildMs, bg, chase: (d: number, o = 0, h = 2) => arr(chase(track, d, o, h)) };
    kit.update(0, first.pos);
    return {
      object: root,
      update(f) {
        if (drive && w.__game) {
          s += f.dt * speed;
          // The sandbox orbit controls would re-aim at the origin, so hand the pose to the debug camera.
          const c = chase(track, s, off, eye); w.__game.app.camOverride = c; ctx.camera.position.set(c.pos.x, c.pos.y, c.pos.z);
        }
        f.focus.copy(ctx.camera.position);
        kit.update(f.dt, ctx.camera, f.time);
      },
      dispose() { kit.dispose(); disposeObject(bg); delete w.__trackside; },
    };
  },
};
export default sb;
