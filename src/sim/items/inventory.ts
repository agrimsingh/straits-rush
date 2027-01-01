import { itemDef } from './catalog';
import { emit, type Ctx, type RS } from './ctx';
import type { ItemId, ItemSlot } from './types';

export function fillSlot(s: ItemSlot, id: ItemId | null, roll = 0): void {
  s.id = id;
  s.charges = id ? itemDef(id).charges : 0;
  s.roll = s.rollTotal = id ? roll : 0;
}

/** Index of the slot a new item goes into, -1 when full. */
export function freeSlot(s: RS): number {
  const [a, b] = s.pub.slots;
  return b.id ? -1 : a.id ? 1 : 0;
}

export function syncHeld(s: RS): void {
  const f = s.pub.slots[0];
  const d = f.id && f.roll <= 0 ? itemDef(f.id) : null;
  const on = !!d && d.guards && !s.r.finished && !s.r.out;
  s.pub.held = on ? d!.family : null;
  s.pub.heldCount = on ? f.charges : 0;
}

function moveUp(c: Ctx, s: RS): void {
  const [a, b] = s.pub.slots;
  a.id = b.id; a.charges = b.charges; a.roll = b.roll; a.rollTotal = b.rollTotal;
  fillSlot(b, null);
  s.moveWait = 0;
  if (a.id) emit(c, 'slotMoved', s.id, a.id, s.r.kart.pos);
}

/** Remove `n` charges from the front slot. */
export function consume(c: Ctx, s: RS, n = 1): void {
  const f = s.pub.slots[0];
  if (!f.id) return;
  f.charges -= n;
  if (f.charges <= 0) {
    fillSlot(f, null);
    s.moveWait = s.pub.slots[1].id ? c.T.pickup.moveDelay : 0;
    if (s.pub.slots[1].id && s.moveWait <= 0) moveUp(c, s);
  }
  syncHeld(s);
}

export function stripTrail(c: Ctx, s: RS, by = -1): void {
  const f = s.pub.slots[0];
  if (!f.id || !s.pub.held) return;
  emit(c, 'lost', s.id, f.id, s.r.kart.pos, f.charges, by);
  c.onSpent(f.id);
  consume(c, s, f.charges);
}

export function stepSlots(c: Ctx, s: RS, dt: number): void {
  const sl = s.pub.slots;
  for (let i = 0; i < 2; i++) {
    const q = sl[i];
    if (q.roll > 0) {
      q.roll -= dt;
      if (q.roll <= 1e-9) { q.roll = 0; emit(c, 'granted', s.id, q.id, s.r.kart.pos, i); }
    }
  }
  if (!sl[0].id && sl[1].id && (s.moveWait -= dt) <= 1e-9) moveUp(c, s);
  syncHeld(s);
}
