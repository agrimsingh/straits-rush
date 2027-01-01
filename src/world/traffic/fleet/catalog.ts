import { doubleDecker, singleDecker } from './buses';
import { carModels } from './cars';
import { Mesh } from './kit';
import { lorry } from './lorry';
import { lampCentres } from './recess';
import { scooter } from './rider';
import type { ModelDef } from './spec';
import { ambulance, van } from './vans';

export type ModelId = 'sedan' | 'liftback' | 'crossover' | 'mpv' | 'exec' | 'hatch' | 'suvbox' | 'van' | 'ambulance' | 'busdd' | 'bussd' | 'scooter' | 'lorry';
const factories: (() => ModelDef)[] = [...carModels, van, ambulance, doubleDecker, singleDecker, scooter, lorry];

export function buildModels() {
  return factories.map((make) => ({ def: () => { const d = make(); d.lampAt ??= lampCentres(d); return d; }, mesh(d: ModelDef, lod: number) { const m = new Mesh(); d.build(m, lod); return m; } }));
}
