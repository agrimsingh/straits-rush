/** Which samples to fetch when. */
import type { CueDef } from '../bank';
import { itemFamily } from '../drive/frame';
import type { FullBank } from '../mix/commands';
import type { Urgency } from './loader';

export interface Need { id: string; def: CueDef; u: Urgency; /** How many variations. */ n: number }

const DRIVE = /^(drive\.(tyre|skid|wind|hop|hopland|takeoff|land|trick|shift|overrun|boostwind)|drift\.|boost\.|launch\.|draft\.|hit\.(wall|bump)|guli\.)/;
const RACE_NOW = /^(race\.count|race\.go)$/;
const RACE_LATER = /^(race\.|hit\.(knock|scrape|spin)|rescue\.)/;
const ITEMS_LATER = /^(pickup\.|threat\.|hit\.(light|medium|heavy|severe)|item\.)/;
const MORE = /^(water\.|glide\.|rail\.|wallride\.|drive\.|hit\.|rescue\.|draft\.)/;
const UI_NOW = /^ui\.(move|select|back|tab|toggle|slider|start)$/;
const UI_RACE = /^ui\.(pause|resume|move|select|back|toggle)$/;

/** Files for a scene, first variation only: essentials now, the rest of the driving and UI set in the background. */
export function sceneNeeds(bank: FullBank, kind: 'menu' | 'race' | 'free', items: boolean, frugal: boolean): Need[] {
  const out: Need[] = [];
  for (const id of Object.keys(bank.cues)) {
    const def = bank.cues[id];
    if (!def?.samples?.length || def.bus === 'ambience' || def.bus === 'music') continue;
    let u: Urgency;
    if (kind === 'menu') { if (UI_NOW.test(id)) u = 1; else if (def.bus === 'ui' || id.startsWith('ui.')) u = 2; else continue; }
    else if (DRIVE.test(id)) u = 1;
    else if (kind === 'race' && RACE_NOW.test(id)) u = 0;
    else if ((kind === 'race' && RACE_LATER.test(id)) || (items && ITEMS_LATER.test(id)) || UI_RACE.test(id)) u = 2;
    else if (MORE.test(id) || id.startsWith('ui.') || (kind === 'free' && id.startsWith('step.'))) u = 2;
    else continue;
    if (frugal && u === 2 && def.samples[0]?.loopEnd !== undefined) continue;
    // Item cues wait for a slot to hold the item; everything else queues its first variation.
    out.push({ id, def, u, n: 1 });
  }
  return out.sort((a, b) => a.u - b.u || (b.def.pri ?? 0) - (a.def.pri ?? 0));
}

/** Cue ids belonging to an item family. */
export function itemCues(bank: FullBank, item: string): string[] {
  const f = itemFamily(item);
  if (!f) return [];
  return Object.keys(bank.cues).filter((c) => c.startsWith(f + '.') || (c.startsWith(item + '.') && c.endsWith('.use')));
}
