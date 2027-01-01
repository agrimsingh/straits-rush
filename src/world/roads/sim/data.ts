import { AssetError, assetIO, isNotFound } from '../../../core/assets-io';
import { expectAsset, isHtmlBody, outage } from '../../../core/guardedAsset';
import { loadGuard, retryLoad } from '../../../core/loadGuard';
import { City } from '../kit/city';
import { fitFullerton } from '../kit/fullerton';
import { groundWalks } from '../kit/grounded-walks';
import { fitParking, fitRows } from '../kit/parking';
import { fitSurvey } from '../kit/survey-fit';
import type { RoadData } from '../kit/types';
import { decodeBinaryRoadData, encodeRoadData, gunzip, isBinaryRoadData, isGzip } from './codec';
import { FOOT_FILE, FootData } from './footdata';

/** Legacy JSON file, still accepted. */
export const ROAD_DATA_FILE = 'roads.json';
/** Compact gzipped binary file written by the baker; preferred when present. */
export const ROAD_BIN_FILE = 'roads.bin';
export { encodeRoadData };

/** Decode uncompressed road data (binary or JSON). Use `decodeRoadDataAsync` for shipped files. */
export function decodeRoadData(bytes: ArrayBuffer | string): RoadData {
  if (typeof bytes !== 'string') {
    if (isBinaryRoadData(bytes)) return decodeBinaryRoadData(bytes);
    if (isGzip(bytes)) throw new Error('road data is gzipped: use decodeRoadDataAsync');
  }
  return JSON.parse(typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes)) as RoadData;
}

/** Decode any road data file, inflating gzip when needed. */
export async function decodeRoadDataAsync(bytes: ArrayBuffer | string): Promise<RoadData> {
  return decodeRoadData(typeof bytes !== 'string' && isGzip(bytes) ? await gunzip(bytes) : bytes);
}

let lastError: unknown = null;
/** Why the last guarded load failed, or null when it worked or the road assets were never installed. */
export const roadDataFailure = () => lastError;

async function readGuarded(): Promise<RoadData> {
  const bin = 'roads/' + ROAD_BIN_FILE, json = 'roads/' + ROAD_DATA_FILE;
  let expected = false;
  const attempt = async () => {
    let why: unknown;
    try {
      const b = await assetIO.read(bin);
      if (isGzip(b) || isBinaryRoadData(b)) return await decodeRoadDataAsync(b);
      why = new AssetError(`asset not found: ${bin} (${isHtmlBody(b) ? 'got a web page' : 'unreadable'})`, 404);
    } catch (err) { why = err; }
    await assetIO.index();
    const wanted = expectAsset(bin, why);
    try {
      const j = await assetIO.read(json);
      if (isHtmlBody(j)) throw new AssetError(`asset not found: ${json} (got a web page)`, 404);
      return await decodeRoadDataAsync(j);
    } catch (err) {
      expected = wanted || expectAsset(json, err);
      throw wanted || isNotFound(err) ? why : err;
    }
  };
  const spent = !!lastError && Date.now() < outage.until;
  lastError = null;
  try { return await retryLoad('road data', attempt, () => expected && !spent); } catch (err) {
    if (expected) { lastError = err; if (!spent) outage.until = Date.now() + outage.holdMs; }
    throw err;
  }
}

/** Read and decode the shipped file. */
export async function readRoadData(): Promise<RoadData> {
  if (loadGuard.on) return readGuarded();
  let b: ArrayBuffer | null = null;
  try { b = await assetIO.read('roads/' + ROAD_BIN_FILE); } catch { /* fall back to JSON */ }
  if (b && (isGzip(b) || isBinaryRoadData(b))) return decodeRoadDataAsync(b);
  return decodeRoadDataAsync(await assetIO.read('roads/' + ROAD_DATA_FILE));
}

let shared: Promise<City> | null = null;
/** Load and index the road data once. Works in the browser, workers and `npm run headless`. */
export function loadCity(): Promise<City> {
  if (!shared) {
    const p = (shared = readRoadData().then((d) => new City(groundWalks(fitParking(fitSurvey(fitFullerton(d), fitRows()))))));
    // A passing outage must not stick: tile workers and live play try again on the next call.
    const worker = typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== 'undefined';
    if (worker || loadGuard.on) p.catch(() => { if (shared === p && (worker || lastError)) shared = null; });
  }
  return shared;
}

/** Read the optional precomputed footway file; null when absent or unreadable. */
export async function readFootData(): Promise<FootData | null> {
  try {
    const b = await assetIO.read('roads/' + FOOT_FILE);
    return new FootData(isGzip(b) ? await gunzip(b) : b);
  } catch { return null; }
}
