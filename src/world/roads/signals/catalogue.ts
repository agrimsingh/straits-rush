// Regulatory and warning plates, keyed by painter symbol. Pure.
import type { Face, Plate, Shape } from './legend';

const DISC = new Set(('noEntry noLeft noRight keepLeft keepRight turnLeft turnRight either speed weight lorry noCross noWait noStop heightLimit').split(' '));
const BIG: Record<string, [number, number]> = {
  busFull: [1.2, 1.5], busPart: [1.2, 1.5], oneWay: [0.9, 0.35], erpAhead: [0.9, 1.1], lanes: [1.6, 1.2], chevron: [0.6, 0.8], marker: [0.35, 0.9],
  mrt: [0.75, 0.5], plate: [0.7, 0.35], notice: [0.9, 0.6], pass: [0.7, 0.9], restrict: [0.9, 0.7], school: [0.9, 1.2], arrowPlate: [0.6, 0.22], timing: [0.9, 1.2], yellowPlate: [0.8, 0.5],
};

export function symPlate(sym: string, v?: string, scale = 1): Plate {
  const face: Face = v === undefined ? { k: 'sym', sym } : { k: 'sym', sym, v };
  let shape: Shape = 'rect', w = 0.65, h = 0.65;
  if (sym === 'stop') shape = 'oct';
  else if (sym === 'giveWay') { shape = 'itri'; w = 0.9; h = 0.78; }
  else if (sym.startsWith('w') && sym !== 'weight') { shape = 'tri'; w = 0.9; h = 0.78; }
  else if (DISC.has(sym)) shape = 'disc';
  else if (BIG[sym]) [w, h] = BIG[sym];
  return { face, w: w * scale, h: h * scale, shape };
}

/** LTA sign codes with a fixed plate. */
const CODES: Record<string, [string, string?]> = {
  1001: ['noRight'], 1002: ['noLeft'], 1003: ['noEntry'], 1004: ['speed', '50'], 1007: ['wHeight', '4.5m'], 1008: ['noWait'], 1009: ['noStop'],
  1011: ['lorry'], 1014: ['noCross'], 1017: ['speed', '60'], 1019: ['speed', '70'],
  1065: ['noStop', 'L'], 1066: ['noStop', 'B'], 1067: ['noStop', 'R'], 1072: ['noWait', 'R'], 1073: ['noWait', 'B'], 1074: ['noWait', 'L'],
  2006: ['wRight'], 2007: ['wLeft'], 2018: ['wMerge'], 2023: ['wRound'], 2024: ['wSignal'], 2025: ['wPed'], 2031: ['wHeight', '4.5m'], 2048: ['wMerge'],
  2035: ['notice', 'REDUCE|SPEED NOW'], 2043: ['notice', 'SLOW'], 2054: ['erpAhead'], 2087: ['notice', 'FIRE ENGINE|ACCESS|KEEP CLEAR'],
  3005: ['ped'], 3008: ['uturn'], 3009: ['taxi'], 3010: ['taxi'], 3015: ['xway'], 3016: ['xwayEnd'],
  3020: ['pass', 'Overpass|L'], 3021: ['pass', 'Underpass|L'], 3078: ['pass', 'Underpass|R'],
  3026: ['restrict', 'End of|Restricted Zone'], 3041: ['restrict', 'To stay within|Restricted Zone'], 3417: ['restrict', 'To stay within|Restricted Zone'],
  3043: ['lanes', '3'], 3234: ['lanes', '5'], 3050: ['camera'], 3484: ['camera'],
  3080: ['oneWay', 'R'], 3087: ['notice', 'WATCH OUT FOR|U-TURNING|VEHICLES'], 3113: ['chevron'], 3114: ['marker'], 3115: ['marker', 'L'], 3116: ['marker', 'R'],
  3129: ['notice', 'NO U-TURN'], 3130: ['notice', 'PREPARE|TO STOP'], 3157: ['notice', 'GIVE WAY TO|BUSES EXITING'], 3158: ['notice', 'GIVE WAY TO|BUSES EXITING'],
  3233: ['busFull'], 3504: ['busFull'], 3301: ['busPart'], 3384: ['notice', 'DISMOUNT &|PUSH BICYCLE'],
  4004: ['plate', 'Except Authorised|Vehicles'], 4007: ['yellowPlate', 'Vehicles not|exceeding 2500kg|unladen weight'], 4018: ['plate', 'Except Buses &|Authorised Vehicles'],
  4069: ['plate', 'On CTE'], 4083: ['plate', 'Mon - Fri'], 4103: ['plate', 'Mon - Sat'], 4145: ['plate', 'No trailers|with containers'], 4146: ['plate', 'Mon-Fri 7.30am-8pm|Except PH'],
  1006: ['weight', '2.5t'], 4006: ['arrowPlate', 'B'], 3073: ['timing'],
  5001: ['stop'], 5002: ['giveWay'], 5005: ['turnLeft'], 5006: ['turnRight'], 5007: ['keepLeft'], 5008: ['keepRight'], 5011: ['either'],
};

export function codePlate(props: Record<string, unknown> | undefined): Plate | null {
  if (!props) return null;
  const code = String(props.code ?? ''), m = String(props.meaning ?? props.traffic_sign ?? '');
  const sp = Number(props.speedLimit) || Number(m.match(/speed(?:\s*limit)?\D*(\d0)/i)?.[1] ?? m.match(/maxspeed\D*(\d0)/i)?.[1]);
  if (sp) return symPlate('speed', String(sp));
  const c = CODES[code];
  if (c) return symPlate(c[0], c[1]);
  if (/^MRT Station/i.test(m) && !/XX/.test(m)) {
    const d = m.match(/(\d+)m/)?.[1];
    return d ? symPlate('mrt', `${d}m|${/left/i.test(m) ? 'L' : /right/i.test(m) ? 'R' : 'U'}`) : null;
  }
  const mrt = m.match(/^MRT Station XXm (to the )?(Left|Right|Ahead)/i);
  if (mrt) return symPlate('mrt', `|${mrt[2][0] === 'A' ? 'U' : mrt[2][0].toUpperCase()}`);
  if (/^stop$/i.test(m)) return symPlate('stop');
  if (/^give_?way$/i.test(m)) return symPlate('giveWay');
  return null;
}
