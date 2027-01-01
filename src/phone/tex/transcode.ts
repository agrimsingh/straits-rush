/** Basis KTX2 to GPU blocks. Runs in the transcoder worker, or inline where workers are missing. */
import { BASIS_TARGET, mipsToSkip, pickFormat, type FormatChoice, type GpuFormat } from './formats';

export interface Mip { data: Uint8Array; width: number; height: number }
export interface TranscodeJob extends FormatChoice { buf: ArrayBuffer; max: number; format?: GpuFormat }
export interface Transcoded { codec: 'etc1s' | 'uastc'; format: GpuFormat; width: number; height: number; srgb: boolean; alpha: boolean; premultiplied: boolean; layers: number; faces: Mip[][] }

export type BasisFactory = (o: { wasmBinary: ArrayBuffer }) => Promise<any>;

/** The transcoder glue is a classic script that declares `BASIS`. */
export async function startBasis(js: string, wasmBinary: ArrayBuffer): Promise<any> {
  const make = new Function(`${js}\n;return BASIS;`)() as BasisFactory;
  const m = await make({ wasmBinary });
  m.initializeBasis();
  return m;
}

export function transcode(basis: any, job: TranscodeJob): Transcoded {
  const f = new basis.KTX2File(new Uint8Array(job.buf));
  try {
    if (!f.isValid()) throw new Error('invalid or unsupported KTX2');
    const codec = f.isUASTC() ? 'uastc' : f.isETC1S() ? 'etc1s' : null;
    if (!codec) throw new Error('unsupported Basis encoding');
    const layers = f.getLayers() || 1;
    const w = f.getWidth(), h = f.getHeight(), levels = f.getLevels(), nFaces = f.getFaces();
    const alpha = !!f.getHasAlpha();
    const format = job.format ?? pickFormat(job, codec, alpha), target = BASIS_TARGET[format];
    if (!f.startTranscoding()) throw new Error('KTX2 transcoding failed to start');
    const skip = mipsToSkip(w, h, levels, job.max);
    const faces: Mip[][] = [];
    for (let face = 0; face < nFaces; face++) {
      const mips: Mip[] = [];
      for (let l = skip; l < levels; l++) {
        const info = f.getImageLevelInfo(l, 0, face);
        const n = f.getImageTranscodedSizeInBytes(l, 0, face, target), data = new Uint8Array(n * layers);
        for (let k = 0; k < layers; k++) {
          const dst = layers > 1 ? data.subarray(k * n, (k + 1) * n) : data;
          if (!f.transcodeImage(dst, l, k, face, target, 0, -1, -1)) throw new Error(`KTX2 transcoding to ${format} failed`);
        }
        mips.push({ data, width: info.origWidth, height: info.origHeight });
      }
      faces.push(mips);
    }
    return { codec, format, width: faces[0][0].width, height: faces[0][0].height, srgb: f.getDFDTransferFunc() === 2, alpha, premultiplied: !!(f.getDFDFlags() & 1), layers, faces };
  } finally { f.close(); f.delete(); }
}
