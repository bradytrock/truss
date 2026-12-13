/**
 * Synthetic Google Solar inputs for roofs whose true measurements are known.
 *
 * Each fixture builds what the Solar API would hand us for a simple house:
 * roof segment stats (pitch, azimuth, sloped area, center, bbox, plane height)
 * plus a building mask and a DSM height raster on a north-up grid. Tests run
 * the real measurement code on these and compare against hand-computed
 * ridge / hip / valley / eave / rake / step-flashing lengths.
 */
import {
  frameBounds,
  fromEnu,
  type GeoBounds,
  type LatLng,
  type RasterGrid,
  type SolarSegment,
} from "./solar-roof.ts";

export const FIXTURE_ORIGIN: LatLng = { lat: 39.75, lng: -105.0 };
const GROUND_ELEVATION = 1600;

/** One sloped plane: height = base + tan(pitch) * distance upslope from `edge`. */
type PlaneSpec = {
  id: string;
  /** Downslope compass azimuth: 0 = slopes down to the north. */
  azimuth: 0 | 90 | 180 | 270;
  /** The eave line coordinate along the downslope axis (n for 0/180, e for 90/270). */
  eave: number;
};

/** A rectangular block of roof. Every plane in it shares one pitch and eave height. */
export type RoofBlock = {
  /** Footprint in local meters east / north of the origin. */
  e0: number;
  e1: number;
  n0: number;
  n1: number;
  eaveHeight: number;
  /** Rise in inches per 12 inches of run. */
  rise: number;
  shape: "gable-ew" | "gable-ns" | "hip-ew" | "hip-ns" | "shed-n" | "shed-s" | "shed-e" | "shed-w";
};

function blockPlanes(block: RoofBlock, prefix: string): PlaneSpec[] {
  const { e0, e1, n0, n1 } = block;
  const north: PlaneSpec = { id: `${prefix}n`, azimuth: 0, eave: n1 };
  const south: PlaneSpec = { id: `${prefix}s`, azimuth: 180, eave: n0 };
  const east: PlaneSpec = { id: `${prefix}e`, azimuth: 90, eave: e1 };
  const west: PlaneSpec = { id: `${prefix}w`, azimuth: 270, eave: e0 };
  switch (block.shape) {
    case "gable-ew":
      return [north, south];
    case "gable-ns":
      return [east, west];
    case "hip-ew":
    case "hip-ns":
      return [north, south, east, west];
    case "shed-n":
      return [north];
    case "shed-s":
      return [south];
    case "shed-e":
      return [east];
    case "shed-w":
      return [west];
  }
}

function planeHeight(spec: PlaneSpec, block: RoofBlock, e: number, n: number) {
  const slope = block.rise / 12;
  let run = 0;
  if (spec.azimuth === 0) run = spec.eave - n;
  else if (spec.azimuth === 180) run = n - spec.eave;
  else if (spec.azimuth === 90) run = spec.eave - e;
  else run = e - spec.eave;
  return block.eaveHeight + slope * run;
}

export type RoofFixture = {
  segments: SolarSegment[];
  grid: RasterGrid;
  bounds: GeoBounds;
  center: LatLng;
};

/**
 * Rasterize blocks onto a 0.25 m grid. Where blocks overlap, the higher surface
 * wins (what a DSM sees). Within one block, a hip/gable surface is the lowest of
 * its planes, which puts the ridge and hips exactly where the planes meet.
 */
export function buildRoofFixture(blocks: RoofBlock[], options: { mpp?: number; size?: number } = {}): RoofFixture {
  const mpp = options.mpp ?? 0.25;
  const size = options.size ?? 200;
  const center = FIXTURE_ORIGIN;
  const bounds = frameBounds(center, size, size, mpp);
  const mask = new Uint8Array(size * size);
  const dsm = new Float32Array(size * size).fill(GROUND_ELEVATION);
  const labels = new Int32Array(size * size).fill(-1);
  const planes: Array<{ spec: PlaneSpec; block: RoofBlock }> = [];
  blocks.forEach((block, index) => {
    for (const spec of blockPlanes(block, `b${index}`)) planes.push({ spec, block });
  });

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const e = (col + 0.5 - size / 2) * mpp;
      const n = (size / 2 - (row + 0.5)) * mpp;
      let topHeight = -Infinity;
      let topPlane = -1;
      blocks.forEach((block, blockIndex) => {
        if (e < block.e0 || e > block.e1 || n < block.n0 || n > block.n1) return;
        let lowest = Infinity;
        let lowestPlane = -1;
        planes.forEach((entry, planeIndex) => {
          if (entry.block !== blocks[blockIndex]) return;
          const height = planeHeight(entry.spec, block, e, n);
          if (height < lowest) {
            lowest = height;
            lowestPlane = planeIndex;
          }
        });
        if (lowest > topHeight) {
          topHeight = lowest;
          topPlane = lowestPlane;
        }
      });
      if (topPlane < 0) continue;
      const index = row * size + col;
      mask[index] = 1;
      dsm[index] = GROUND_ELEVATION + topHeight;
      labels[index] = topPlane;
    }
  }

  const segments: SolarSegment[] = [];
  planes.forEach((entry, planeIndex) => {
    let count = 0;
    let sumE = 0;
    let sumN = 0;
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    for (let index = 0; index < labels.length; index += 1) {
      if (labels[index] !== planeIndex) continue;
      const row = Math.floor(index / size);
      const col = index - row * size;
      const e = (col + 0.5 - size / 2) * mpp;
      const n = (size / 2 - (row + 0.5)) * mpp;
      count += 1;
      sumE += e;
      sumN += n;
      minE = Math.min(minE, e - mpp / 2);
      maxE = Math.max(maxE, e + mpp / 2);
      minN = Math.min(minN, n - mpp / 2);
      maxN = Math.max(maxN, n + mpp / 2);
    }
    if (!count) return;
    const pitchDegrees = (Math.atan(entry.block.rise / 12) * 180) / Math.PI;
    const ground = count * mpp * mpp;
    const centerE = sumE / count;
    const centerN = sumN / count;
    segments.push({
      pitchDegrees,
      azimuthDegrees: entry.spec.azimuth,
      areaMeters2: ground / Math.cos((pitchDegrees * Math.PI) / 180),
      groundAreaMeters2: ground,
      center: fromEnu(center.lat, center.lng, centerE, centerN),
      bbox: {
        sw: fromEnu(center.lat, center.lng, minE, minN),
        ne: fromEnu(center.lat, center.lng, maxE, maxN),
      },
      planeHeightMeters: GROUND_ELEVATION + planeHeight(entry.spec, entry.block, centerE, centerN),
    });
  });

  return {
    segments,
    grid: { width: size, height: size, metersPerPixel: mpp, mask, dsm },
    bounds,
    center,
  };
}

export const FT = 3.280839895;

/** Sloped length of a run at a given rise/12. */
export function slopedRun(run: number, rise: number) {
  return run * Math.hypot(1, rise / 12);
}

/** True length of a 90° hip or valley over a given run at equal pitches. */
export function hipLength(run: number, rise: number) {
  return Math.hypot(run * Math.SQRT2, (run * rise) / 12);
}
