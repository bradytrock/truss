import { deflateSync, crc32 } from "node:zlib";
import { fromArrayBuffer } from "geotiff";
import {
  metersPerPixel,
  usableGeoBounds,
  type GeoBounds,
  type LatLng,
  type RasterGrid,
} from "./solar-roof.ts";

const MAX_EDGE = 420;

export function encodePng(width: number, height: number, rgb: Uint8Array) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (stride + 1);
    raw[row] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(raw, row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])) >>> 0, 0);
  return Buffer.concat([length, name, data, crc]);
}

type GeoImage = {
  width: number;
  height: number;
  bounds: GeoBounds;
  bands: ArrayLike<number>[];
  /** Pixel scale in the file's own units (meters or degrees). */
  resolutionX: number;
};

async function readGeoImage(bytes: ArrayBuffer): Promise<GeoImage | null> {
  try {
    const tiff = await fromArrayBuffer(bytes);
    const image = await tiff.getImage();
    const width = image.getWidth();
    const height = image.getHeight();
    const box = image.getBoundingBox();
    if (width < 2 || height < 2 || box.length < 4) return null;
    let resolutionX = 0;
    try {
      resolutionX = Math.abs(image.getResolution()[0] ?? 0);
    } catch {
      resolutionX = 0;
    }
    const rasters = (await image.readRasters()) as unknown as ArrayLike<ArrayLike<number>>;
    const samples = Math.max(1, image.getSamplesPerPixel());
    const bands: ArrayLike<number>[] = [];
    for (let i = 0; i < samples; i += 1) {
      const band = rasters[i];
      if (!band) return null;
      bands.push(band);
    }
    return {
      width,
      height,
      bounds: {
        west: Number(box[0]),
        south: Number(box[1]),
        east: Number(box[2]),
        north: Number(box[3]),
        width,
        height,
      },
      bands,
      resolutionX: Number.isFinite(resolutionX) ? resolutionX : 0,
    };
  } catch {
    return null;
  }
}

/** GeoTIFF pixel scale is either meters or degrees. Anything else falls back to the 0.25m request. */
export function sourceMetersPerPixel(resolutionX: number, lat: number) {
  const scale = Math.abs(resolutionX);
  if (scale >= 0.05 && scale <= 2) return scale;
  if (scale >= 1e-7 && scale <= 5e-4) {
    return scale * 111_320 * Math.cos((lat * Math.PI) / 180);
  }
  return 0.25;
}

function sampleStep(width: number, height: number) {
  return Math.max(1, Math.ceil(Math.max(width, height) / MAX_EDGE));
}

/** RGB, building mask, and DSM from Solar dataLayers, aligned to one image. */
export async function gridFromSolarLayers(input: {
  rgb: ArrayBuffer;
  mask: ArrayBuffer;
  dsm: ArrayBuffer;
  center?: LatLng | null;
}) {
  const rgb = await readGeoImage(input.rgb);
  const mask = await readGeoImage(input.mask);
  const dsm = await readGeoImage(input.dsm);
  if (!rgb || !mask || !dsm) return null;
  if (rgb.bands.length < 3 || !mask.bands[0] || !dsm.bands[0]) return null;
  if (rgb.width !== mask.width || rgb.width !== dsm.width || rgb.height !== mask.height || rgb.height !== dsm.height) {
    return null;
  }
  const step = sampleStep(rgb.width, rgb.height);
  const width = Math.floor(rgb.width / step);
  const height = Math.floor(rgb.height / step);
  const out = new Uint8Array(width * height * 3);
  const maskOut = new Uint8Array(width * height);
  const dsmOut = new Float32Array(width * height);
  const red = rgb.bands[0];
  const green = rgb.bands[1];
  const blue = rgb.bands[2];
  const maskBand = mask.bands[0];
  const dsmBand = dsm.bands[0];
  if (!red || !green || !blue) return null;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const src = y * step * rgb.width + x * step;
      const dst = y * width + x;
      out[dst * 3] = Number(red[src] ?? 0);
      out[dst * 3 + 1] = Number(green[src] ?? 0);
      out[dst * 3 + 2] = Number(blue[src] ?? 0);
      maskOut[dst] = Number(maskBand[src] ?? 0) > 0 ? 1 : 0;
      const heightMeters = Number(dsmBand[src]);
      dsmOut[dst] = Number.isFinite(heightMeters) && heightMeters > -50 && heightMeters < 9000 ? heightMeters : Number.NaN;
    }
  }
  const rawBounds: GeoBounds = { ...rgb.bounds, width, height };
  const center = input.center ?? null;
  const sampledMpp = sourceMetersPerPixel(rgb.resolutionX, center?.lat ?? 0) * step;
  const bounds = usableGeoBounds(rawBounds, center, sampledMpp);
  const grid: RasterGrid = {
    width,
    height,
    metersPerPixel: metersPerPixel(bounds),
    mask: maskOut,
    dsm: dsmOut,
  };
  return { grid, rgb: out, bounds, png: encodePng(width, height, out) };
}
