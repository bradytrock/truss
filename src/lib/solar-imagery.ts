import { deflateSync, crc32 } from "node:zlib";
import { fromArrayBuffer } from "geotiff";
import {
  frameBounds,
  metersPerPixel,
  usableGeoBounds,
  type GeoBounds,
  type LatLng,
  type RasterGrid,
} from "./solar-roof.ts";

/** Keep enough of a 0.1 m Solar layer that short hips and valleys stay measurable. */
const MAX_EDGE = 960;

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
  /** EPSG code of the projected system (Solar layers are WGS 84 / UTM), when the file says. */
  projectedEpsg: number | null;
};

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const UTM_K0 = 0.9996;

/** WGS 84 / UTM zone from an EPSG code: 326xx north, 327xx south. */
export function utmZoneFromEpsg(epsg: number | null | undefined) {
  if (!epsg || !Number.isInteger(epsg)) return null;
  if (epsg > 32600 && epsg <= 32660) return { zone: epsg - 32600, south: false };
  if (epsg > 32700 && epsg <= 32760) return { zone: epsg - 32700, south: true };
  return null;
}

/** Inverse transverse Mercator (Snyder) — UTM easting/northing to latitude/longitude. */
export function utmToLatLng(easting: number, northing: number, zone: number, south: boolean): LatLng {
  const e2 = WGS84_F * (2 - WGS84_F);
  const ep2 = e2 / (1 - e2);
  const x = easting - 500000;
  const y = south ? northing - 10000000 : northing;
  const m = y / UTM_K0;
  const mu = m / (WGS84_A * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const n1 = WGS84_A / Math.sqrt(1 - e2 * sin1 ** 2);
  const t1 = tan1 ** 2;
  const c1 = ep2 * cos1 ** 2;
  const r1 = (WGS84_A * (1 - e2)) / (1 - e2 * sin1 ** 2) ** 1.5;
  const d = x / (n1 * UTM_K0);
  const lat =
    phi1 -
    ((n1 * tan1) / r1) *
      (d ** 2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6) / 720);
  const lng =
    (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5) / 120) /
    cos1;
  const centralMeridian = (zone - 1) * 6 - 180 + 3;
  return { lat: (lat * 180) / Math.PI, lng: centralMeridian + (lng * 180) / Math.PI };
}

/**
 * Solar data layers come in UTM meters, not degrees. Turn the file's box into a
 * north-up longitude/latitude box so roof planes land on the right pixels.
 */
export function geographicBoundsFromUtm(bounds: GeoBounds, epsg: number | null): GeoBounds | null {
  const utm = utmZoneFromEpsg(epsg);
  if (!utm) return null;
  const corners = [
    utmToLatLng(bounds.west, bounds.south, utm.zone, utm.south),
    utmToLatLng(bounds.east, bounds.south, utm.zone, utm.south),
    utmToLatLng(bounds.east, bounds.north, utm.zone, utm.south),
    utmToLatLng(bounds.west, bounds.north, utm.zone, utm.south),
  ];
  if (!corners.every((corner) => Number.isFinite(corner.lat) && Number.isFinite(corner.lng))) return null;
  const center = utmToLatLng((bounds.west + bounds.east) / 2, (bounds.south + bounds.north) / 2, utm.zone, utm.south);
  // UTM grid north is a degree or two off true north. Keep the true center and
  // the meter scale; the small rotation moves a 20 m roof edge by centimeters.
  const mpp = Math.abs(bounds.east - bounds.west) / Math.max(1, bounds.width);
  return frameBounds(center, bounds.width, bounds.height, mpp);
}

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
      projectedEpsg: projectedEpsg(image.getGeoKeys()),
    };
  } catch {
    return null;
  }
}

function projectedEpsg(keys: Record<string, unknown> | null) {
  const value = Number(keys?.ProjectedCSTypeGeoKey);
  return Number.isInteger(value) && value > 0 ? value : null;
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
  /**
   * The location the layers were requested around (the pin). Only used when the
   * file's own box cannot be placed on the map.
   */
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
  const bounds = geographicBoundsFromUtm(rawBounds, rgb.projectedEpsg) ?? usableGeoBounds(rawBounds, center, sampledMpp);
  const grid: RasterGrid = {
    width,
    height,
    metersPerPixel: metersPerPixel(bounds),
    mask: maskOut,
    dsm: dsmOut,
  };
  return { grid, rgb: out, bounds, png: encodePng(width, height, out) };
}
