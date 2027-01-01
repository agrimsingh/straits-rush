/**
 * Reusable streaming tools for teams that manage their own content under ctx.cityRoot.
 * Services: ctx.services.get('streaming'), ctx.services.get('farField') and ctx.services.get('streamBudget').
 */
export { yieldNow, realTimeout } from './clock';
export { StreamBudget, type BudgetLease, type BudgetJoinOpts, type PressureLevel } from './budget';
export { FrameScheduler, WAIT } from './scheduler';
export { WorkerPool, type WorkerLike, type PoolOpts } from './pool';
export { selectLod, loadScore, distTo, LruCache, MotionTracker, type Focus } from './policy';
export { Culler, OcclusionBuffer, type Occluder, type CullGroup } from './cull';
export { createFader, FadeMaterials, type Fader } from './fade';
export { FarField, type AttachOpts, type FarHandle } from './farfield';
export { bakeImpostor, bakeImpostorSteps, type FarProxy, type BakeEnv } from './impostor';
export { bakeProxyMesh, flatten, simplifyProxy, type ProxyGeometry } from './proxy';
export { computeBounds, computeNormals, mergeMeshData, prepareOutput } from './prep';
export { GpuPrep, SceneProbe } from './gpu';
export { SwapGate } from './swapGate';
