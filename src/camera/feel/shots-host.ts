// Feeds the shot director from an engine race session.
import { tuning } from '../../sim/kart/tuning';
import type { KartState, Vec3 } from '../../sim/kart/types';
import type { RaceSession } from '../../core/world-types';
import type { CameraPose, ChaseCameraOptions } from '../types';
import { ShotDirector, type ShotScene } from './shots';

export class ShotHost {
  readonly director: ShotDirector;
  private readonly others: Vec3[] = [];
  private readonly scene: ShotScene = { phase: '', toGo: 0, mode: '', finished: false, own: false, calm: false, others: this.others, roomLeft: 99, roomRight: 99 };
  private wasFinished = false;

  constructor(opts: ChaseCameraOptions) {
    this.director = new ShotDirector(opts);
  }

  preview(chase: CameraPose, k: KartState, u: number): CameraPose { return this.director.preview(chase, k, this.scene, u); }

  update(chase: CameraPose, k: KartState, r: RaceSession, dt: number, lookBack: boolean, settings?: { reducedMotion?: boolean }, hold = false): CameraPose {
    const sim = r.sim;
    const me = sim.karts[r.focus];
    if (!me) return chase;
    const s = this.scene;
    s.phase = sim.status.phase;
    s.toGo = sim.status.countdown;
    s.mode = sim.config.mode ?? 'race';
    s.finished = !!me.progress.finished;
    s.hold = hold;
    s.own = (me.kind === 'player' || !!me.ext.autoplay) && s.mode !== 'freeroam' && !me.ext.race?.out;
    s.calm = !!tuning.camera.reducedMotion || !!settings?.reducedMotion;
    // Surroundings only matter on the frame a shot may start.
    if (s.phase === 'intro' || s.phase === 'countdown' || (s.finished && !this.wasFinished)) {
      this.others.length = 0;
      for (const o of sim.karts) if (o !== me) this.others.push(o.pos);
      const at = r.track.sampleAt(me.s);
      const half = at && Number.isFinite(at.halfWidth) && at.halfWidth > 0 ? at.halfWidth : 99;
      const lat = Number.isFinite(me.lateral) ? me.lateral : 0;
      s.roomLeft = half - lat;
      s.roomRight = half + lat;
    }
    this.wasFinished = s.finished;
    return this.director.update(chase, k, s, dt, lookBack);
  }
}
