/**
 * Maxwell Road on chinatown-sprint, s 1270–1405 (corridor survey cs-09), fitted by hand from street photos.
 * The light on the crowns evens out the shade the traced bake holds for the trees that stood here before.
 */
import type { CrownLight } from '../../lookdev/photo/chinatown/field.dusk';
import type { Plan } from '../sm-night/types';

export const TRACK = 'chinatown-sprint';

export const PLAN: Plan & { light?: CrownLight } = {
  span: [1260, 1410],
  clear: [[1270, 1405, 1, -1, 12], [1286, 1360, -1, -1, 20]],
  // Left: eight trees in the place of the recorded yellow flames before the MND Complex, open at the entrance porch.
  // Right: five angsana before Maxwell Chambers Suites, their crowns over the right lanes.
  trees: [
    { s: 1286, side: 1, e: 3.8, sp: 'yellow-flame', v: 1, h: 15, c: 12.5, lean: 70, grown: true },
    { s: 1300, side: 1, e: 3.0, sp: 'trumpet-tree', v: 0, h: 14.5, c: 11, lean: 80, grown: true },
    { s: 1316, side: 1, e: 4.0, sp: 'yellow-flame', v: 0, h: 14.5, c: 12, lean: 60, grown: true },
    { s: 1340, side: 1, e: 4.0, sp: 'yellow-flame', v: 1, h: 15, c: 12.5, lean: 80, grown: true },
    { s: 1354, side: 1, e: 4.2, sp: 'trumpet-tree', v: 1, h: 14.5, c: 11, lean: 70, grown: true },
    { s: 1368, side: 1, e: 4.2, sp: 'yellow-flame', v: 0, h: 14.5, c: 12, lean: 80, grown: true },
    { s: 1387, side: 1, e: 4.4, sp: 'yellow-flame', v: 1, h: 15, c: 12.5, lean: 70, grown: true },
    { s: 1402, side: 1, e: 7, sp: 'trumpet-tree', v: 0, h: 15, c: 11.5, lean: 60, grown: true },
    { s: 1290, side: -1, e: 6.0, sp: 'angsana', v: 1, h: 18.5, c: 16, lean: 90, grown: true },
    { s: 1304, side: -1, e: 6.2, sp: 'angsana', v: 0, h: 19.5, c: 17, lean: 80, grown: true },
    { s: 1318, side: -1, e: 6.8, sp: 'angsana', v: 2, h: 19, c: 16.5, lean: 100, grown: true },
    { s: 1333, side: -1, e: 7.4, sp: 'angsana', v: 1, h: 19.5, c: 17, lean: 90, grown: true },
    { s: 1348, side: -1, e: 8.2, sp: 'angsana', v: 0, h: 19, c: 17, lean: 80, grown: true },
  ],
  fans: [[1302.8, 1, 1.6], [1314.6, 1, 2.1], [1319.6, 1, 3.2], [1335, -1, 2.9], [1358.6, 1, 2.4], [1363.7, 1, 2.1], [1384.3, 1, 2.2], [1287.6, -1, 2.2], [1316.5, 1, 1.7], [1320.5, -1, 2.6], [1337.8, 1, 1.7], [1348.5, -1, 5.0], [1364.5, 1, 2.7], [1301.2, -1, 2.5], [1304.3, -1, 2.2], [1317.3, -1, 2.2], [1336.4, 1, 2.4], [1339.9, 1, 2.2], [1349.6, -1, 5.3], [1355.5, 1, 1.6], [1356.5, 1, 1.5], [1369.1, 1, 2.1], [1371.6, 1, 3.0], [1387.3, 1, 1.2], [1288.8, -1, 2.1], [1292.6, -1, 2.2], [1301.7, 1, 1.6], [1318.6, -1, 2.2], [1335.3, 1, 3.0], [1337.4, 1, 3.0], [1340.4, 1, 1.1], [1357.1, 1, 2.4], [1285.0, 1, 2.1], [1300.6, 1, 4.1], [1304.7, 1, 1.6], [1315.2, 1, 2.2], [1351.2, 1, 2.1], [1353.7, 1, 1.2], [1367.2, 1, 1.2], [1386.1, 1, 2.2], [1303.8, 1, 1.6], [1317.5, 1, 1.7], [1331.1, -1, 2.9], [1342.3, 1, 2.4], [1366.0, 1, 2.2], [1303.6, 1, 4.1], [1312.8, 1, 4.2], [1318.3, 1, 1.7], [1368.5, 1, 1.1], [1292.0, -1, 2.2], [1336.9, 1, 1.5], [1338.6, 1, 1.5], [1354.7, 1, 1.9], [1357.6, 1, 1.7], [1383.4, 1, 2.1], [1317.8, -1, 2.6], [1344.7, -1, 5.0], [1351.3, -1, 5.8], [1402.6, 1, 2.1], [1312.2, 1, 4.5], [1317.8, 1, 2.5], [1370.4, 1, 2.2], [1289.5, -1, 2.1], [1295.3, 1, 4.5], [1363.4, 1, 3.0], [1365.7, 1, 2.8], [1367.9, 1, 2.2], [1371.0, 1, 2.1], [1389.9, 1, 1.4], [1290.8, -1, 2.1], [1288.7, 1, 2.1], [1303.0, 1, 3.7], [1316.7, -1, 2.2], [1319.5, -1, 2.7], [1336.1, 1, 1.5], [1338.1, 1, 2.4], [1347.5, -1, 5.3], [1400.7, 1, 2.9]],
  light: { from: 60, to: 205, even: 0.85, level: 0.88, left: 0.95, right: 1.1, lamp: 0.7, top: 0.18, sat: 1.05, glow: 0.0 },
};
