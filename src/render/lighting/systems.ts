import type { RenderContext, RenderSystem } from './shared';
import type { PostPipeline } from './pipeline';

type Mod = Record<string, unknown>;

// Discovered by glob so subsystems can land independently.
const found = import.meta.glob<Mod>([
  '../weather/index.ts', '../sky/index.ts', './sun/index.ts', './city/index.ts', './gi/index.ts', './probes/index.ts',
  '../materials/index.ts', '../water/index.ts', '../post/index.ts',
], { eager: true });

const ORDER: [string, string][] = [
  ['../weather/index.ts', 'createWeatherSystem'],
  ['../sky/index.ts', 'createSkySystem'],
  ['./sun/index.ts', 'createSunSystem'],
  ['./city/index.ts', 'createCityLightSystem'],
  ['./gi/index.ts', 'createGiSystem'],
  ['./probes/index.ts', 'createProbeSystem'],
  ['../materials/index.ts', 'createMaterialsSystem'],
  ['../water/index.ts', 'createWaterSystem'],
];

export function findModule(path: string): Mod | undefined {
  return found[path];
}

export function createSystems(skip: string[] = []): { systems: RenderSystem[]; have: Set<string> } {
  const systems: RenderSystem[] = [];
  const have = new Set<string>();
  for (const [path, fn] of ORDER) {
    const make = found[path]?.[fn] as (() => RenderSystem) | undefined;
    if (!make || skip.includes(fn)) continue;
    systems.push(make());
    have.add(fn);
  }
  return { systems, have };
}

export function postFactory(): ((ctx: RenderContext) => PostPipeline) | undefined {
  return found['../post/index.ts']?.['createPostPipeline'] as ((ctx: RenderContext) => PostPipeline) | undefined;
}

export function available(): Set<string> {
  return new Set(ORDER.filter(([path, fn]) => typeof found[path]?.[fn] === 'function').map(([, fn]) => fn));
}
