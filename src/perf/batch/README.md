# Batching and culling helpers

```ts
import { mergeStatic, instanceRepeated, optimizeStatic, InstancePool, LodField, DistanceCuller, JobQueue, audit, checkBudget } from '../../perf/batch';
```
Demo: `?sandbox=perf-batch` and `?sandbox=perf-batch&nobatch=1`.

```ts
// Static props: instance heavy repeats, merge the rest, split into 128 m chunks.
const { before, after, restore } = optimizeStatic(group, { chunkSize: 128, bakeColors: true });
// Animated parts: node.userData.noMerge = true.

// Moving instances without one Object3D each.
const pool = new InstancePool(geometry, material, { colors: true });
root.add(pool.object);
const h = pool.add(matrix, color); pool.setMatrix(h, matrix); pool.commit(); // once per frame

// Thousands of fixed instances with LOD.
const field = new LodField({ matrices, distanceScale: ctx.quality.distanceScale, frustumCull: true,
  levels: [{ geometry: hi, material, until: 60 }, { geometry: lo, material, until: 300 }] });
root.add(field.object); // each frame: field.update(ctx.camera)

// Hide small props and drop their shadows with distance.
const culler = new DistanceCuller(); culler.addChildren(group); culler.update(ctx.camera.position);

// Spread work: at most 2 ms per frame.
const jobs = new JobQueue(2); jobs.add((function* () { for (const t of tiles) { build(t); yield; } })()); jobs.run();

console.log(audit(root), checkBudget(root, 'tracks', ctx.quality.tier, 0.5));
```

`simplifyGeometry(g, 0.25)` makes an LOD sharing `g`'s vertices; `simplifyIndices` works in workers after `await simplifierReady()`.

Merging preserves custom attributes but bakes transforms, so shaders using object-space coordinates change. Skinned, transparent and multi-material meshes are left alone. `restore()` undoes a merge.
