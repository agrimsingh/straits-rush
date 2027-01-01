import { defineBuild, SignAtlas, type SignSpec } from '../_kit/kit';
import bake from './bake';
import { hotel, podium } from './base';
import { canopy, NORTH_FRONTS, SOUTH_FRONTS } from './cityroom';
import { extraDetail } from './detail';
import { ANNEX, CAFE, COURT, HOTEL, LOBBY, PODIUM, SLATS } from './plan';
import { ANNEX_BAYS, BAYS } from './site';
import { tower } from './tower';

const N = 0, S = Math.PI, E = -Math.PI / 2, W = Math.PI / 2;

export default defineBuild({
  bake,
  build(b, lod) {
    tower(b);
    podium(b);
    hotel(b);
    canopy(b);
    extraDetail(b);
    if (lod === 2) return;
    const specs: SignSpec[] = [];
    const spots: [number, number, number, number, number, number][] = [];
    const sign = (s: SignSpec) => specs.push(s) - 1;
    const put = (i: number, x: number, y: number, z: number, h: number, w: number) => spots.push([i, x, y, z, h, w]);
    const dark = sign({ text: 'GUOCO TOWER', color: '#3a3c3e', glowColor: '#fff0d8', heightM: 0.8, weight: 500, spacing: 0.12, glow: 1 });
    const hotelTop = sign({ text: 'SOFITEL', color: '#b9ad90', glowColor: '#ffe8c0', heightM: 5, font: '"Didot", "Times New Roman", serif', weight: 400, spacing: 0.3, glow: 1.2 });
    const pale = sign({ text: 'GUOCO TOWER', color: '#e0ded8', glowColor: '#fff0d8', heightM: 0.6, weight: 500, spacing: 0.12, glow: 1.2 });
    const hotelLow = sign({ text: 'SOFITEL', color: '#2a2420', glowColor: '#ffe0b0', heightM: 1.3, weight: 600, spacing: 0.2, glow: 1 });
    const inS = sign({ text: 'IN', color: '#40d070', heightM: 0.45, weight: 700, glow: 1.5 });
    const outS = sign({ text: 'OUT', color: '#ff4030', heightM: 0.45, weight: 700, glow: 1.5 });
    const label = (text: string, heightM = 0.5) => sign({ text, color: '#f0ece4', glowColor: '#fff0d8', heightM, weight: 600, spacing: 0.08, glow: 1.3 });

    put(dark, PODIUM.x1 + 7.65, 0.75, -20, E, 7);
    put(hotelTop, (HOTEL.x0 + HOTEL.x1) / 2, HOTEL.top - 4, HOTEL.z1 + 0.35, S, 24);
    put(hotelLow, PODIUM.x0 - 0.2, 11, -15.5, W, 7.5);
    // low on the wall beside the drive-through
    put(pale, SLATS.x0 - 1.2, 2.2, PODIUM.z0 - 0.45, N, 7);
    for (let i = 0; i < 3; i++) put(dark, PODIUM.x1 - 1.02, 3.7, LOBBY.z0 + (i + 0.5) * ((LOBBY.z1 - LOBBY.z0) / 3), E, 4.3);
    for (const bay of BAYS) {
      if (!bay.sign) continue;
      const m = (bay.a + bay.c) / 2, w = Math.abs(bay.c - bay.a);
      if (bay.f === 'n') {
        put(label(bay.sign, 0.6), m, bay.h - 0.6, PODIUM.z0 - 0.24, N, w * 0.45);
        put(inS, m + w * 0.32, bay.h - 0.7, PODIUM.z0 - 0.24, N, 1);
        put(outS, m - w * 0.32, bay.h - 0.7, PODIUM.z0 - 0.24, N, 1.2);
      } else put(label(bay.sign), m, bay.h - 0.45, PODIUM.z1 + 0.24, S, w - 2);
    }
    for (const [a, c, t] of ANNEX_BAYS) put(label(t), (a + c) / 2, 4.3, ANNEX.z1 + 0.1, S, c - a - 1);
    put(sign({ text: 'JAPAN RAIL CAFE', color: '#1f5a3a', glowColor: '#e8fff0', heightM: 0.55, weight: 700, spacing: 0.1, glow: 1.3 }), (CAFE.x0 + CAFE.x1) / 2, CAFE.h + 0.35, CAFE.z1 + 0.64, S, 9);
    for (const [a, c, t] of SOUTH_FRONTS) put(label(t), (a + c) / 2, 4.1, COURT.z1 - 0.05, N, c - a - 1);
    for (const [a, c, t] of NORTH_FRONTS) put(label(t), (a + c) / 2, 4.1, COURT.z0 + 0.05, S, c - a - 0.6);

    const atlas = SignAtlas.create(specs);
    if (!atlas) return;
    for (const s of spots) atlas.place(...s);
    b.add(atlas.mesh());
  },
});
