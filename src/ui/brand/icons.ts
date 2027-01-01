/** 24×24 icon set. Each entry is stroke path data, optionally followed by filled path data. */

const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const CLOUD = 'M7 18h10.5a4 4 0 0 0 .6-7.95A5.8 5.8 0 0 0 7 8.6 4.8 4.8 0 0 0 7 18z';
const SPEAKER = 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z';

const SET: Record<string, string | [string, string]> = {
  // transport and actions
  play: ['M8 5.5v13l10-6.5z', 'M8 5.5v13l10-6.5z'],
  pause: ['M8 5.5h1.5v13H8zM14.5 5.5H16v13h-1.5z', 'M8 5.5h1.5v13H8zM14.5 5.5H16v13h-1.5z'],
  stop: ['M7 7h10v10H7z', 'M7 7h10v10H7z'],
  restart: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5L4.5 9M4.5 4.5V9H9',
  back: 'M19 12H5.5M11 6l-6 6 6 6',
  next: 'M5 12h13.5M13 6l6 6-6 6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  settings: ring(12, 12, 3) + 'M12 2.8l1.6 2.3 2.7-.6.4 2.8 2.7 1-1.2 2.5 1.8 1.2-1.8 1.2 1.2 2.5-2.7 1-.4 2.8-2.7-.6L12 21.2l-1.6-2.3-2.7.6-.4-2.8-2.7-1 1.2-2.5L4 12l1.8-1.2-1.2-2.5 2.7-1 .4-2.8 2.7.6z',
  controls: ring(8.5, 7, 2.2) + ring(15.5, 17, 2.2) + 'M3.5 7h2.8M10.7 7h9.8M3.5 17h9.8M17.7 17h2.8',
  plus: 'M12 5.5v13M5.5 12h13',
  minus: 'M5.5 12h13',
  left: 'M14.5 6l-6 6 6 6',
  right: 'M9.5 6l6 6-6 6',
  up: 'M6 14.5l6-6 6 6',
  down: 'M6 9.5l6 6 6-6',
  'arrow-up': 'M12 19V5.5M6.5 11L12 5.5l5.5 5.5',
  'arrow-down': 'M12 5v13.5M6.5 13l5.5 5.5 5.5-5.5',
  expand: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15',
  external: 'M13.5 4.5h6v6M19.5 4.5L11 13M17 14v5.5H4.5V7H10',
  menu: 'M4.5 7h15M4.5 12h15M4.5 17h15',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5',
  search: ring(10.5, 10.5, 6) + 'M15 15l5 5',
  random: 'M3.5 7h3c5.5 0 5.5 10 11 10h3M17.5 14l3 3-3 3M3.5 17h3c1.6 0 2.7-.8 3.6-2M14 9c1-1.2 2-2 3.5-2h3M17.5 4l3 3-3 3',
  dice: ['M5 5h14v14H5z', ring(8.8, 8.8, 0.7) + ring(15.2, 15.2, 0.7) + ring(12, 12, 0.7) + ring(15.2, 8.8, 0.7) + ring(8.8, 15.2, 0.7)],
  list: ['M9 6.5h11M9 12h11M9 17.5h11', ring(4.6, 6.5, 0.6) + ring(4.6, 12, 0.6) + ring(4.6, 17.5, 0.6)],
  grid: 'M4.5 4.5H10V10H4.5zM14 4.5h5.5V10H14zM4.5 14H10v5.5H4.5zM14 14h5.5v5.5H14z',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5',
  filter: 'M4 4.5h16l-6 7.5v6l-4 2v-8z',
  credits: 'M6 3.5h9l4 4v13H6zM9.5 11h6M9.5 15h6',
  swap: 'M4.5 8.5h15M16 5l3.5 3.5L16 12M19.5 15.5h-15M8 12l-3.5 3.5L8 19',
  save: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
  // sound and devices
  sound: [SPEAKER + 'M15.5 9a4.5 4.5 0 0 1 0 6', SPEAKER],
  volume: [SPEAKER + 'M15.2 9.2a4.2 4.2 0 0 1 0 5.6M18 6.5a8 8 0 0 1 0 11', SPEAKER],
  mute: [SPEAKER + 'M15.5 9.5l5 5M20.5 9.5l-5 5', SPEAKER],
  music: ring(7, 17.5, 2.5) + ring(17, 15.5, 2.5) + 'M9.5 17.5V6.5l10-2v11M9.5 10l10-2',
  gamepad: ['M7.5 7h9a4.5 4.5 0 0 1 4.4 3.6l.8 4.6a2.6 2.6 0 0 1-4.4 2.3L15.3 15.5H8.7l-2 2a2.6 2.6 0 0 1-4.4-2.3l.8-4.6A4.5 4.5 0 0 1 7.5 7zM8 9.6v3.6M6.2 11.4h3.6', ring(15.3, 10.4, 0.5) + ring(17.3, 12.6, 0.5)],
  keyboard: 'M3 6.5h18v11H3zM6.5 10h.5M10.3 10h.5M14 10h.5M17 10h.5M8 14h8',
  mouse: 'M12 3.5a5.5 5.5 0 0 1 5.5 5.5v6a5.5 5.5 0 0 1-11 0V9A5.5 5.5 0 0 1 12 3.5zM12 7v3',
  touch: 'M9 12V5.5a1.5 1.5 0 0 1 3 0V11l5.5 1a2 2 0 0 1 1.6 2.3l-.8 5.7h-7.5l-4.3-5.3a1.5 1.5 0 0 1 2-2.2z',
  display: 'M3.5 5h17v11h-17zM9 20h6M12 16v4',
  assist: ring(12, 12, 8.5) + ring(12, 12, 2) + 'M3.8 10.5c3-.6 5-.3 6.3.8M20.2 10.5c-3-.6-5-.3-6.3.8M11 13.8L10 20.2M13 13.8l1 6.4',
  accessibility: [ring(12, 12, 9.5) + 'M7.5 9.5l4.5 1 4.5-1M12 10.5V14l-2.3 4M12 14l2.3 4', ring(12, 7, 0.8)],
  contrast: [ring(12, 12, 8.5), 'M12 3.5a8.5 8.5 0 0 1 0 17z'],
  vibrate: 'M8.5 5h7v14h-7zM5 9v6M19 9v6M2.5 10.5v3M21.5 10.5v3',
  debug: 'M9 10a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM4.5 13H9M15 13h4.5M6 7.5l3.2 2.3M18 7.5l-3.2 2.3M6.5 19.5l3-2.5M17.5 19.5l-3-2.5',
  chart: 'M4 20h16M7 16.5v-5M12 16.5V5M17 16.5V9',
  // status
  eye: 'M2.8 12S6 6 12 6s9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6z' + ring(12, 12, 2.8),
  'eye-off': 'M10 6.3A9 9 0 0 1 12 6c6 0 9.2 6 9.2 6a15 15 0 0 1-2.5 3.2M6 7.7A15 15 0 0 0 2.8 12S6 18 12 18a10 10 0 0 0 4.5-1.1M4 4l16 16M10.2 10.2a2.8 2.8 0 0 0 3.8 3.8',
  lock: 'M5.5 11h13v9.5h-13zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2',
  unlock: 'M5.5 11h13v9.5h-13zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2M12 15v2',
  warn: ['M12 3.8L21 19.5H3zM12 10v4', ring(12, 16.8, 0.4)],
  info: [ring(12, 12, 9) + 'M12 11.5v5', ring(12, 8, 0.5)],
  help: [ring(12, 12, 9) + 'M9.5 9.5a2.6 2.6 0 1 1 3.8 2.3c-.9.5-1.3 1-1.3 2', ring(12, 16.8, 0.5)],
  dot: [ring(12, 12, 3.6), ring(12, 12, 3.6)],
  // racing
  clock: ring(12, 13.5, 7.5) + 'M12 13.5V9.5M10 2.8h4M12 2.8V6M18.5 6.5L20 5',
  lap: 'M8 6.5a5.5 5.5 0 0 0 0 11h8a5.5 5.5 0 0 0 0-11h-5.5M14.2 3.5l-3.2 3 3.2 3',
  flag: 'M5.5 21V4M5.5 4.5c4-1.8 7 1.8 13 0v9c-6 1.8-9-1.8-13 0',
  'flag-finish': ['M5.5 21V4M5.5 4.5h13v10h-13', 'M5.5 4.5h4.3v5H5.5zM14.2 4.5h4.3v5h-4.3zM9.8 9.5h4.4v5H9.8z'],
  trophy: 'M7.5 4h9v6a4.5 4.5 0 0 1-9 0zM7.5 6H4v1.5A3.5 3.5 0 0 0 7.6 11M16.5 6H20v1.5a3.5 3.5 0 0 1-3.6 3.5M12 14.5V19M8 20h8',
  medal: ring(12, 15, 5.5) + 'M8.5 10.8L6 3.5h4l2 5 2-5h4l-2.5 7.3M10 16c1.2 0 1.5-2.2 3-2.6',
  rating: 'M2.5 16.5c4.5 0 5.5-10 11.5-10 3.6 0 5.5 2.6 5 5-1.4-1.8-5-1.6-5 1.3 0 2.4 2.5 3.7 7.5 3.7zM4 20.5h16',
  podium: 'M3 20v-7h6v7M9 20V8h6v12M15 20v-5h6v5M2.5 20h19',
  speed: ['M4.6 18A8.8 8.8 0 1 1 19.4 18M12 14l4.5-5', ring(12, 14, 1.3)],
  bolt: 'M13.5 2.8L5 13.5h6L10 21.2l9-11h-6.3z',
  shield: 'M12 3l7.5 3v5.5c0 4.6-3.2 7.8-7.5 9.5-4.3-1.7-7.5-4.9-7.5-9.5V6z',
  weight: 'M7 9h10l3 11H4zM9.5 9V7.5a2.5 2.5 0 0 1 5 0V9',
  drift: 'M20 5c-8 0-6 9-15 10M3.5 9.5c3.5-.5 5-2 6.5-4.5M11 20c5-1 7.5-4 9-9',
  target: ring(12, 12, 8) + ring(12, 12, 4) + 'M12 11.6v.8',
  echo: ring(14.5, 8, 3.5) + 'M9.5 20c0-3.5 2-5.5 5-5.5s5 2 5 5.5M7.5 5a3.5 3.5 0 0 0 0 6M4 20c0-2.5 1-4.3 3-5',
  user: ring(12, 8, 3.8) + 'M5 20.5c0-4 3-6.5 7-6.5s7 2.5 7 6.5',
  users: ring(9, 8.5, 3.3) + 'M2.8 20c0-3.6 2.6-5.8 6.2-5.8s6.2 2.2 6.2 5.8M15.5 5.4a3.3 3.3 0 0 1 0 6.3M17.5 14.5c2.3.6 3.7 2.6 3.7 5.5',
  helmet: 'M4.5 17v-5a7.8 7.8 0 0 1 15.5-1l.3 6.5-3 1.5H6zM20 10.5h-7.5a2 2 0 0 0-.3 4l8 .5',
  item: 'M7 10h10v10H7zM7 15h10M5 10.5V20M19 10.5V20M5 10.5C5 2 19 2 19 10.5',
  // city and travel
  map: 'M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13',
  pin: 'M12 21s6.5-6.3 6.5-11.3a6.5 6.5 0 0 0-13 0C5.5 14.7 12 21 12 21z' + ring(12, 9.8, 2.3),
  compass: [ring(12, 12, 9) + 'M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4z', 'M15.8 8.2l-2.2 5.4-3.2-3.2z'],
  route: ring(6, 18, 2.3) + ring(18, 6, 2.3) + 'M8.3 18h8.2a3 3 0 0 0 0-6h-9a3 3 0 0 1 0-6h8.2',
  waypoint: ['M12 2.8l4.8 4.8L12 12.4 7.2 7.6zM12 12.4v5.6M6 17c-1.6.5-2.5 1.2-2.5 2 0 1.4 3.8 2.5 8.5 2.5s8.5-1.1 8.5-2.5c0-.8-.9-1.5-2.5-2', 'M12 6l1.6 1.6L12 9.2l-1.6-1.6z'],
  travel: ['M20.5 3.5L13.3 20.5 11 13 3.5 10.7z', 'M20.5 3.5L13.3 20.5 11 13z'],
  locate: [ring(12, 12, 6.5) + 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3', ring(12, 12, 1.8)],
  train: ['M8 3.5h8a2.5 2.5 0 0 1 2.5 2.5v9.5A2.5 2.5 0 0 1 16 18H8a2.5 2.5 0 0 1-2.5-2.5V6A2.5 2.5 0 0 1 8 3.5zM5.5 11h13M12 6.5V11M8.5 18L6 21.5M15.5 18l2.5 3.5', ring(9, 14.6, 0.5) + ring(15, 14.6, 0.5)],
  bus: ['M5 4.5h14V18H5zM5 12h14M7 7.5h10M7 18v2.5M17 18v2.5M5 9H3v3M19 9h2v3', ring(8.2, 15, 0.5) + ring(15.8, 15, 0.5)],
  boat: 'M3 13.5h18l-2.5 4.5H5.5zM6 13.5V9.5h11v4M4.5 9.5l3-3h9l3 3zM12 6.5V4M3 21.3c1.5 0 1.5-.8 3-.8s1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8',
  walk: [ring(13, 4.6, 1.6) + 'M12.5 8.5L11 14l3.5 3 1 4.5M11 14l-1.5 4L7.5 21M7 13l1.5-3.2 4-1.3 2.5 3.5 3 .8', ring(13, 4.6, 1.6)],
  kart: [ring(6.5, 16.5, 2.6) + ring(17.5, 16.5, 2.6) + 'M9.2 17h5.6M3.8 15.5V12h4.5l1.8 1.5h3.2l1-3.5 2.2.8M14.8 13.5l3.2.6M7 12L6 9H4', ring(10.5, 7.5, 1.6)],
  car: ['M4 17v-5l2.5-5.5h11L20 12v5zM4 12h16M6.5 17v2.5M17.5 17v2.5', ring(7.5, 14.6, 0.4) + ring(16.5, 14.6, 0.4)],
  camera: 'M3.5 8h4l1.8-3h5.4l1.8 3h4v11.5h-17z' + ring(12, 13.5, 3.5),
  aerial: ring(5.5, 5.5, 2.5) + ring(18.5, 5.5, 2.5) + ring(5.5, 18.5, 2.5) + ring(18.5, 18.5, 2.5) + 'M9.5 9.5h5v5h-5zM7.3 7.3l2.2 2.2M16.7 7.3l-2.2 2.2M7.3 16.7l2.2-2.2M16.7 16.7l-2.2-2.2',
  building: 'M3 20.5h18M5 20.5V4h9v16.5M14 9.5h5v11M8.3 8h2.4M8.3 12h2.4M8.3 16h2.4',
  tree: 'M12 21v-8M12 15.5l-2.5-2M12 14l2.5-2M8 15.5a3.5 3.5 0 0 1-2-6.3A5.5 5.5 0 0 1 12 3a5.5 5.5 0 0 1 6 6.2 3.5 3.5 0 0 1-2 6.3z',
  landmark: 'M4 20.5h16M5.5 8L12 3.5 18.5 8zM7 11v6.5M12 11v6.5M17 11v6.5',
  door: 'M5 20.5h14M7.5 20.5V4l9 1.8v14.7M13.5 12.5v.8',
  food: 'M3.5 12h17a8.5 7 0 0 1-17 0zM9 19.5l-.5 1.5h7l-.5-1.5M9 12l9-8.5M13.5 12l8-5.5M6.5 9c-1-1.2 1-2 0-3.5',
  coffee: 'M5 9h11v5.5A4.5 4.5 0 0 1 11.5 19h-2A4.5 4.5 0 0 1 5 14.5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5V6M12.5 3.5V6',
  globe: ring(12, 12, 9) + 'M3 12h18M12 3c-3 2.6-4 5.6-4 9s1 6.4 4 9c3-2.6 4-5.6 4-9s-1-6.4-4-9z',
  wave: 'M3 9c3-3 6 3 9 0s6-3 9 0M3 15c3-3 6 3 9 0s6-3 9 0',
  anchor: ring(12, 5, 2) + 'M12 7v14M8 10h8M4.5 13a7.8 8 0 0 0 15 0',
  postcard: 'M3 6h18v12.5H3zM6.5 10h5M6.5 13.5h5M15.5 9.5h2.5V12h-2.5z',
  ticket: 'M3.5 6.5h17v3.5a2 2 0 0 0 0 4v3.5h-17V14a2 2 0 0 0 0-4zM14.5 9v1M14.5 14v1',
  bridge: 'M2.5 15.5h19M6.5 5v14.5M17.5 5v14.5M2.5 12c2-1 3.2-3 4-6 2.5 6 8.5 6 11 0 .8 3 2 5 4 6M12 11.5v4',
  diagram: ring(6, 17, 2.3) + ring(12, 11, 2.3) + ring(18.5, 6, 2.3) + 'M7.6 15.4l2.8-2.8M14.3 11h1.7l2.5-2.5',
  stairs: 'M3.5 19.5H8V15h4.5v-4.5H17V6h3.5',
  ruler: 'M3 16L16 3l5 5L8 21zM7.5 11.5l2 2M10.5 8.5l3 3M13.5 5.5l2 2',
  // weather
  sun: ring(12, 12, 4) + 'M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4',
  moon: 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z',
  cloud: CLOUD,
  rain: 'M6.5 15a4 4 0 0 1-.2-8A5.3 5.3 0 0 1 16.5 8.2 3.5 3.5 0 0 1 17.5 15M9 14.5l-1.3 3M13 14.5l-1.3 3M17 17.5l-1.3 3M11.5 19l-.8 2',
  storm: 'M8 16H6.5a4 4 0 0 1-.2-8A5.3 5.3 0 0 1 16.5 9.2 3.5 3.5 0 0 1 17.5 16H16.5M13 11.5L10 16.5h4l-3 5',
  dusk: 'M3 16h18M7 16a5 5 0 0 1 10 0M12 5v2.5M4.8 9.2l1.8 1.6M19.2 9.2l-1.8 1.6M7 20h10',
  wind: 'M3 9h10.5a2.7 2.7 0 1 0-2.6-3.5M3 13h15a2.7 2.7 0 1 1-2.6 3.5M3 17h6.5',
  haze: 'M8 11a4 4 0 0 1 8 0M12 2.8v1.5M5.6 5.6l1 1M18.4 5.6l-1 1M3.5 14h17M6 17.5h14M4 21h12',
};

const ALIAS: Record<string, string> = {
  track: 'flag-finish', course: 'flag-finish', tower: 'building', custom: 'pin', go: 'travel', fit: 'expand', ride: 'train', goal: 'target',
  escalator: 'stairs', lift: 'stairs', elevator: 'up', distance: 'ruler', length: 'ruler', more: 'menu', hand: 'touch', interact: 'touch', talk: 'user',
  cafe: 'coffee', shopfront: 'building', mall: 'building', museum: 'landmark', nature: 'tree', leaf: 'tree', beach: 'wave', river: 'wave', swim: 'wave',
  glide: 'wind', glider: 'wind', plane: 'aerial', trick: 'up', nitro: 'bolt', turbo: 'bolt', slipstream: 'wind', health: 'shield', prize: 'trophy', reward: 'medal',
  objective: 'target', mission: 'ticket', job: 'ticket', key: 'unlock', collision: 'grid', wireframe: 'layers', picture: 'camera', image: 'camera', power: 'bolt',
  open_heat: 'flag', island_series: 'trophy', gp: 'trophy', clock_run: 'clock', lepak_cruise: 'compass', freeroam: 'compass', last_train: 'train', knockout: 'train',
  retry: 'restart', refresh: 'restart', reset: 'restart', reload: 'restart', undo: 'restart', recover: 'restart',
  x: 'close', cancel: 'close', ok: 'check', done: 'check', confirm: 'check', tick: 'check',
  gear: 'settings', cog: 'settings', options: 'settings', sliders: 'controls', tune: 'controls',
  audio: 'volume', speaker: 'sound', 'volume-off': 'mute', 'sound-off': 'mute', muted: 'mute', 'volume-x': 'mute',
  controller: 'gamepad', pad: 'gamepad', steering: 'assist', wheel: 'assist', monitor: 'display', graphics: 'display', screen: 'display',
  timer: 'clock', stopwatch: 'clock', time: 'clock', timetrial: 'clock', laps: 'lap', repeat: 'lap',
  finish: 'flag-finish', cup: 'trophy', records: 'medal',
  crest: 'rating', crests: 'rating', warning: 'warn', alert: 'warn', danger: 'warn', question: 'help',
  'chevron-left': 'left', 'chevron-right': 'right', 'chevron-up': 'up', 'chevron-down': 'down', 'arrow-left': 'back', 'arrow-right': 'next', forward: 'next',
  add: 'plus', remove: 'minus', delete: 'trash', bin: 'trash', shuffle: 'random',
  marker: 'pin', location: 'pin', 'map-pin': 'pin', navigate: 'travel', navigation: 'travel', 'fast-travel': 'travel', fasttravel: 'travel', teleport: 'travel',
  mrt: 'train', transit: 'train', metro: 'train', station: 'train', bumboat: 'boat', ferry: 'boat', ship: 'boat',
  foot: 'walk', onfoot: 'walk', person: 'user', pedestrian: 'walk', drive: 'kart', race: 'flag', vehicle: 'kart', racers: 'users', driver: 'helmet', racer: 'helmet',
  photo: 'camera', drone: 'aerial', fly: 'aerial', freecam: 'aerial', 'free-camera': 'aerial', city: 'building', interior: 'door', enter: 'door', park: 'tree',
  errand: 'ticket', challenge: 'ticket', collectible: 'postcard', ghost: 'echo', pacer: 'echo', boost: 'bolt', lightning: 'bolt', energy: 'bolt',
  gauge: 'speed', speedometer: 'speed', acceleration: 'bolt', handling: 'assist', driftCharge: 'drift', defense: 'shield',
  day: 'sun', clear: 'sun', night: 'moon', cloudy: 'cloud', overcast: 'cloud', sunset: 'dusk', dawn: 'dusk', fog: 'haze', water: 'wave',
  hidden: 'eye-off', 'zoom-in': 'plus', 'zoom-out': 'minus', fullscreen: 'expand', crosshair: 'locate', world: 'globe', bug: 'debug', stats: 'chart', perf: 'chart',
  download: 'save', exit: 'back', quit: 'home', continue: 'play', shop: 'building', restaurant: 'food', hawker: 'food', noodle: 'food',
};

export const ICON_NAMES: readonly string[] = Object.keys(SET);
export const hasIcon = (name: string) => Object.hasOwn(SET, name) || Object.hasOwn(ALIAS, name);

function find(name: string) {
  const k = String(name ?? '');
  for (const key of [k, k.toLowerCase().replace(/[_ ]/g, '-')]) {
    if (Object.hasOwn(SET, key)) return SET[key];
    if (Object.hasOwn(ALIAS, key)) return SET[ALIAS[key]];
  }
  return SET.dot;
}
export function iconBody(name: string): string {
  const e = find(name);
  const [s, f] = typeof e === 'string' ? [e, ''] : e;
  return `<path d="${s}"/>` + (f ? `<path d="${f}" fill="currentColor"/>` : '');
}

/** Stroke path data on the 24 grid, for canvas drawing with Path2D. */
export function iconPath(name: string): string {
  const e = find(name);
  return typeof e === 'string' ? e : e[0] + e[1];
}
