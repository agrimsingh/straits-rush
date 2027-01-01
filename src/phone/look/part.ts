import type { PhonePart } from '../core/part';
import { MAX_RATIO } from './resolution';
import { LookService } from './service';

export default {
  quality(q, p) {
    q.pixelRatio = MAX_RATIO;
    // Multisampling is cheap on tiled phone GPUs and keeps thin rails and edges steady.
    q.antialias = p.raw.get('aa') !== '0';
    q.shadows = false;
    q.postProcessing = false;
    q.reflections = false;
  },
  setup(ctx) {
    ctx.services.provide('phoneLook', new LookService(ctx));
  },
} satisfies PhonePart;
