import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { encodePng, sourceMetersPerPixel } from "./solar-imagery.ts";
import {
  applyMeasurementAdjustments,
  bundlesForSquares,
  coordKey,
  deriveFromSegments,
  deriveWithRaster,
  formatMeasureDate,
  fromEnu,
  imageryIsBefore,
  mergeEdgeHint,
  normalizeAddressKey,
  orderFromWaste,
  parseBuildingInsights,
  boundsAreGeographic,
  pitchLabelFromDegrees,
  pitchRiseFromDegrees,
  projectLatLng,
  priceRangeForRoof,
  roofTypeLabel,
  scoreConfidence,
  satelliteResultIsStale,
  slopedSqFtFromMeters,
  snapWasteChoice,
  sourceBadge,
  SOLAR_MEASURE_VERSION,
  squaresFromSqFt,
  storiesFromHeights,
  suggestedSatelliteWaste,
  traceRoofRaster,
  unassignedRoofScale,
  usableGeoBounds,
  versionNote,
  type GeoBounds,
  type RasterGrid,
  type SolarSegment,
} from "./solar-roof.ts";

const sixTwelve = (Math.atan(6 / 12) * 180) / Math.PI;
assert.ok(Math.abs(pitchRiseFromDegrees(0) - 0) < 1e-9);
assert.ok(Math.abs(pitchRiseFromDegrees(sixTwelve) - 6) < 0.01);
assert.ok(Math.abs(pitchRiseFromDegrees(45) - 12) < 0.01);
assert.equal(pitchLabelFromDegrees(sixTwelve), "6/12");
assert.equal(pitchLabelFromDegrees(45), "12/12");

const sqFt = slopedSqFtFromMeters(100);
assert.ok(Math.abs(sqFt - 1076.391041671) < 0.001);
assert.equal(squaresFromSqFt(sqFt), 10.76);
assert.equal(squaresFromSqFt(3460), 34.6);

assert.equal(bundlesForSquares(39), 117);
assert.deepEqual(orderFromWaste(34.6, 12), {
  orderSquares: 38.75,
  wasteSquares: 4.15,
  bundles: 116,
});
assert.equal(orderFromWaste(34.6, 12.7).orderSquares, 38.99);

assert.equal(snapWasteChoice(9), 8);
assert.equal(snapWasteChoice(11), 10);
assert.equal(snapWasteChoice(13), 12);
assert.equal(snapWasteChoice(16), 15);
assert.equal(snapWasteChoice(20), 17);
assert.equal(suggestedSatelliteWaste({ facets: 2, hipsLf: 0, valleysLf: 0, squares: 30 }), 10);
assert.equal(suggestedSatelliteWaste({ facets: 14, hipsLf: 40, valleysLf: 64, squares: 34 }), 17);

assert.equal(normalizeAddressKey({ street: " 123 Main St.", city: "Dallas", state: "TX", postalCode: "75201" }), "123 main st dallas tx 75201");
assert.equal(coordKey(32.90123, -97.10049), "32.9012,-97.1005");

assert.equal(imageryIsBefore("2026-03-18", "2026-10-14"), true);
assert.equal(imageryIsBefore("2026-10-14", "2026-10-14"), false);
assert.equal(imageryIsBefore("2026-11-01", "2026-10-14"), false);
assert.equal(versionNote(1, null), "v1");
assert.equal(versionNote(2, "2026-10-15"), "v2 · replaced v1 (Oct 15)");
assert.equal(formatMeasureDate("2026-12-02"), "Dec 2, 2026");
assert.equal(sourceBadge("satellite_ai", "2026-12-02"), "AI measured · Dec 2, 2026");
assert.equal(sourceBadge("eagleview", "2026-12-02"), "EagleView · Dec 2, 2026");

const high = scoreConfidence({
  quality: "HIGH",
  imageryDate: "2026-03-18",
  facets: 4,
  outline: "dsm",
  planeFit: 0.9,
  now: new Date("2026-12-08T00:00:00Z"),
});
assert.equal(high.confidence, "high");
assert.ok(high.score >= 75);
assert.ok(high.notes.some((note) => note.tone === "good" && /leaf-off|3D surface/.test(note.text)));

const low = scoreConfidence({
  quality: "LOW",
  imageryDate: "2018-01-01",
  facets: 30,
  outline: "none",
  planeFit: 0.2,
  now: new Date("2026-12-08T00:00:00Z"),
});
assert.equal(low.confidence, "low");
assert.ok(low.notes.some((note) => /EagleView/.test(note.text)));

assert.equal(
  priceRangeForRoof({ totalSquares: 20, suggestedSquares: 23, pricePerSquare: 450, bookUnitPrices: [100] }).basis,
  "setting",
);
assert.equal(priceRangeForRoof({ totalSquares: 20, suggestedSquares: 23, pricePerSquare: 450, bookUnitPrices: [] }).low, 9000);
assert.equal(priceRangeForRoof({ totalSquares: 20, suggestedSquares: 23, pricePerSquare: 450, bookUnitPrices: [] }).high, 10350);
const book = priceRangeForRoof({ totalSquares: 20, suggestedSquares: 23, pricePerSquare: null, bookUnitPrices: [400, 600] });
assert.equal(book.basis, "price_book");
assert.equal(book.low, 8000);
assert.equal(book.high, 13800);
assert.equal(priceRangeForRoof({ totalSquares: 20, suggestedSquares: 23, pricePerSquare: null, bookUnitPrices: [] }).basis, "none");

const hint = mergeEdgeHint(
  { ridgesLf: 60, hipsLf: 0, valleysLf: 20, eavesLf: 120, rakesLf: 40, stepFlashingLf: 0 },
  { ridgesLf: 66, hipsLf: 10, valleysLf: 80, eavesLf: 10 },
);
assert.equal(hint.ridgesLf, 66);
assert.equal(hint.hipsLf, 10);
assert.equal(hint.valleysLf, 20);
assert.equal(hint.eavesLf, 120);
assert.equal(hint.usedHint, true);

const origin = { lat: 32.9, lng: -97.1 };
function plane(east: number, north: number, width: number, depth: number, azimuth: number): SolarSegment {
  const center = fromEnu(origin.lat, origin.lng, east, north);
  const sw = fromEnu(origin.lat, origin.lng, east - width / 2, north - depth / 2);
  const ne = fromEnu(origin.lat, origin.lng, east + width / 2, north + depth / 2);
  const ground = width * depth;
  const sloped = ground / Math.cos((sixTwelve * Math.PI) / 180);
  return {
    pitchDegrees: sixTwelve,
    azimuthDegrees: azimuth,
    areaMeters2: sloped,
    groundAreaMeters2: ground,
    center,
    bbox: { sw, ne },
    planeHeightMeters: 6,
  };
}

const gable = deriveFromSegments(
  [plane(0, 8, 20, 16, 0), plane(0, -8, 20, 16, 180)],
  { imageryDate: "2026-03-18", imageryQuality: "HIGH", now: new Date("2026-12-08T00:00:00Z") },
);
assert.equal(gable.facets, 2);
assert.equal(gable.predominantPitch, "6/12");
assert.equal(gable.roofType, "Gable");
assert.ok(Math.abs(gable.ridgesLf - 65.6) < 1.5, `ridge ${gable.ridgesLf}`);
assert.ok(Math.abs(gable.eavesLf - 131.2) < 1.5, `eave ${gable.eavesLf}`);
assert.ok(gable.rakesLf > 200, `rake ${gable.rakesLf}`);
assert.ok(gable.hipsLf < 1, `hip ${gable.hipsLf}`);
assert.ok(gable.valleysLf < 1, `valley ${gable.valleysLf}`);
assert.equal(gable.dripEdgeLf, Math.round((gable.eavesLf + gable.rakesLf) * 10) / 10);
assert.ok(gable.totalSquares > 70);
assert.equal(gable.diagram.planes.length, 2);
assert.ok(gable.diagram.edges.some((edge) => edge.kind === "ridge"));

const valley = deriveFromSegments(
  [plane(0, 8, 20, 16, 180), plane(0, -8, 20, 16, 0)],
  { imageryQuality: "MEDIUM" },
);
assert.ok(Math.abs(valley.valleysLf - 65.6) < 1.5, `valley ${valley.valleysLf}`);
assert.ok(Math.abs(valley.ridgesLf - 131.2) < 1.5, `outer ridges ${valley.ridgesLf}`);

const hipEast = plane(6, 0, 12, 16, 90);
const hipNorth = plane(0, 6, 16, 12, 0);
const hip = deriveFromSegments([hipEast, hipNorth], { imageryQuality: "HIGH" });
assert.ok(hip.hipsLf > 20, `hip ${hip.hipsLf}`);
assert.equal(roofTypeLabel({ facets: 4, hipsLf: hip.hipsLf, valleysLf: 0, rakesLf: 40, ridgesLf: 20 }), "Hip with gable wing");

const adjusted = applyMeasurementAdjustments(gable, { wastePercent: 15, stories: 2, layers: 1, stepFlashingLf: 24 });
assert.equal(adjusted.wastePercent, 15);
assert.equal(adjusted.stories, 2);
assert.equal(adjusted.stepFlashingLf, 24);
assert.ok(adjusted.suggestedSquares > gable.totalSquares);

const sample = {
  imageryDate: { year: 2022, month: 4, day: 6 },
  imageryQuality: "HIGH",
  center: { latitude: 37.44497, longitude: -122.13915 },
  solarPotential: {
    roofSegmentStats: [
      {
        pitchDegrees: 11.350553,
        azimuthDegrees: 269.6291,
        stats: { areaMeters2: 452.00052, groundAreaMeters2: 443.16 },
        center: { latitude: 37.4449728, longitude: -122.1393637 },
        boundingBox: {
          sw: { latitude: 37.4447321, longitude: -122.1394224 },
          ne: { latitude: 37.4451909, longitude: -122.1392928 },
        },
        planeHeightAtCenterMeters: 10.7835045,
      },
      {
        pitchDegrees: 12.273684,
        azimuthDegrees: 179.12555,
        stats: { areaMeters2: 309.87268, groundAreaMeters2: 302.79 },
        center: { latitude: 37.4449286, longitude: -122.1389889 },
        boundingBox: {
          sw: { latitude: 37.4448617, longitude: -122.1392095 },
          ne: { latitude: 37.444982, longitude: -122.1387809 },
        },
        planeHeightAtCenterMeters: 10.2,
      },
    ],
    solarPanels: [{ unused: true }],
    financialAnalyses: [{ unused: true }],
  },
};

const parsed = parseBuildingInsights(sample);
assert.equal(parsed.segments.length, 2);
assert.equal(parsed.imageryDate, "2022-04-06");
assert.equal(parsed.imageryQuality, "HIGH");
const fromSample = deriveFromSegments(parsed.segments, {
  imageryDate: parsed.imageryDate,
  imageryQuality: parsed.imageryQuality,
  now: new Date("2026-12-08T00:00:00Z"),
});
const expectedSqFt = slopedSqFtFromMeters(452.00052 + 309.87268);
assert.ok(Math.abs(fromSample.totalAreaSqFt - Math.round(expectedSqFt)) <= 1, `sqft ${fromSample.totalAreaSqFt}`);
assert.ok(Math.abs(fromSample.totalSquares - squaresFromSqFt(expectedSqFt)) < 0.02);
assert.equal(fromSample.predominantPitch, "2/12");
assert.equal(fromSample.facets, 2);
assert.ok(fromSample.eavesLf >= 0 && fromSample.ridgesLf >= 0);
assert.equal(parseBuildingInsights({ solarPotential: { roofSegmentStats: [] } }).segments.length, 0);

const width = 20;
const height = 16;
const mask = new Uint8Array(width * height);
mask.fill(1);
const dsm = new Float32Array(width * height);
const tan = Math.tan((sixTwelve * Math.PI) / 180);
for (let row = 0; row < height; row += 1) {
  for (let col = 0; col < width; col += 1) {
    const northPlane = row < 8;
    const centerRow = northPlane ? 4 : 12;
    const north = (centerRow - row);
    const along = northPlane ? north : -north;
    dsm[row * width + col] = 8 - along * tan;
  }
}
const grid: RasterGrid = { width, height, metersPerPixel: 1, mask, dsm };
const traced = traceRoofRaster(grid, [
  { id: "n", col: 10, row: 4, pitchDegrees: sixTwelve, azimuthDegrees: 0, heightMeters: 8, areaMeters2: 320 },
  { id: "s", col: 10, row: 12, pitchDegrees: sixTwelve, azimuthDegrees: 180, heightMeters: 8, areaMeters2: 320 },
]);
assert.ok(traced.planeFit > 0.9, `fit ${traced.planeFit}`);
assert.ok(traced.lengths.ridgesLf > 50, `raster ridge ${traced.lengths.ridgesLf}`);
assert.ok(traced.lengths.eavesLf > 100, `raster eave ${traced.lengths.eavesLf}`);
assert.ok(traced.lengths.hipsLf < 5, `raster hip ${traced.lengths.hipsLf}`);
assert.ok(traced.lengths.valleysLf < 5, `raster valley ${traced.lengths.valleysLf}`);
assert.equal(traced.polygons.length, 2);

const bounds: GeoBounds = { west: -97.11, south: 32.89, east: -97.09, north: 32.91, width, height };
const withRaster = deriveWithRaster({
  segments: [plane(0, 8, 20, 16, 0), plane(0, -8, 20, 16, 180)],
  grid,
  imageryDate: "2026-03-18",
  imageryQuality: "HIGH",
  bounds,
  now: new Date("2026-12-08T00:00:00Z"),
});
assert.ok(withRaster);
assert.equal(withRaster?.facets, 2);
assert.ok((withRaster?.totalSquares ?? 0) > 70);
assert.equal(withRaster?.calcVersion, SOLAR_MEASURE_VERSION);

// A real roof photo spans a fraction of a degree. Clamping that span to 1°
// collapsed every segment onto a single pixel.
const photo: GeoBounds = { west: -97.113, south: 33.081, east: -97.111, north: 33.083, width: 400, height: 200 };
const centerPx = projectLatLng(33.082, -97.112, photo);
assert.ok(Math.abs(centerPx.x - 200) < 0.01, `photo x ${centerPx.x}`);
assert.ok(Math.abs(centerPx.y - 100) < 0.01, `photo y ${centerPx.y}`);

const house = { lat: 33.08295, lng: -97.112 };
assert.equal(
  boundsAreGeographic({ west: 8830, south: 3.2e6, east: 8980, north: 3.2e6 + 150, width: 303, height: 305 }, house),
  false,
);
assert.equal(boundsAreGeographic(photo, { lat: 33.082, lng: -97.112 }), true);
const framed = usableGeoBounds(
  { west: 8830, south: 3.2e6, east: 8980, north: 3.2e6 + 200, width: 303, height: 305 },
  house,
  0.75,
);
assert.equal(boundsAreGeographic(framed, house), true);
const onRoof = projectLatLng(house.lat, house.lng, framed);
assert.ok(Math.abs(onRoof.x - 303 / 2) < 1, `framed x ${onRoof.x}`);
assert.ok(Math.abs(onRoof.y - 305 / 2) < 1, `framed y ${onRoof.y}`);

assert.equal(unassignedRoofScale({ segmentGroundMeters2: 377.33, wholeRoofGroundMeters2: 377.33, buildingGroundMeters2: 377.33 }), 1);
assert.equal(
  unassignedRoofScale({ segmentGroundMeters2: 400, wholeRoofGroundMeters2: 400, buildingGroundMeters2: 448 }),
  1.12,
);
assert.equal(unassignedRoofScale({ segmentGroundMeters2: 400, wholeRoofGroundMeters2: 400, buildingGroundMeters2: 1200 }), 1);
assert.equal(unassignedRoofScale({ segmentGroundMeters2: 400, wholeRoofGroundMeters2: 400, buildingGroundMeters2: 390 }), 1);
assert.equal(unassignedRoofScale({ segmentGroundMeters2: 400 }), 1);

// 100 Falcon Ct's 17 segments sum to 495.114458 m² of already-sloped area.
// That is 5,329 sq ft / 53.29 squares. Pitch is not applied a second time.
const tenTwelve = (Math.atan(10 / 12) * 180) / Math.PI;
const falcon: SolarSegment = {
  pitchDegrees: tenTwelve,
  azimuthDegrees: 180,
  areaMeters2: 495.114458,
  groundAreaMeters2: 377.33,
  center: house,
  bbox: {
    sw: { lat: 33.0828361, lng: -97.1121226 },
    ne: { lat: 33.0830476, lng: -97.1118681 },
  },
  planeHeightMeters: 194,
};
const falconRoof = deriveFromSegments([falcon], {
  imageryDate: "2024-02-19",
  imageryQuality: "HIGH",
  now: new Date("2026-12-08T00:00:00Z"),
});
assert.equal(falconRoof.totalAreaSqFt, 5329);
assert.equal(falconRoof.totalSquares, 53.29);
assert.equal(falconRoof.predominantPitch, "10/12");
assert.equal(falconRoof.stories, 1);
assert.equal(falconRoof.areaScale, 1);
const slopeAgain = 1 / Math.cos((tenTwelve * Math.PI) / 180);
assert.ok(falconRoof.totalSquares < 53.29 * slopeAgain * 0.9);

const scaled = deriveFromSegments([falcon], {
  imageryDate: "2024-02-19",
  imageryQuality: "HIGH",
  areaScale: 1.12,
  bounds: framed,
  now: new Date("2026-12-08T00:00:00Z"),
});
const scaledSqFt = Math.round(495.114458 * 1.12 * 10.76391041671);
assert.equal(scaled.totalAreaSqFt, scaledSqFt);
assert.equal(scaled.totalSquares, squaresFromSqFt(scaledSqFt));
assert.equal(scaled.areaScale, 1.12);
assert.equal(scaled.calcVersion, SOLAR_MEASURE_VERSION);
const xs = scaled.diagram.planes.flatMap((item) => item.points.map((point) => point.x));
const ys = scaled.diagram.planes.flatMap((item) => item.points.map((point) => point.y));
assert.ok(xs.length > 2);
assert.ok(Math.min(...xs) > -20 && Math.max(...xs) < framed.width + 20, `x ${Math.min(...xs)}..${Math.max(...xs)}`);
assert.ok(Math.min(...ys) > -20 && Math.max(...ys) < framed.height + 20, `y ${Math.min(...ys)}..${Math.max(...ys)}`);

assert.equal(storiesFromHeights([193.5, 194.2, 195.1]), 1);
assert.equal(storiesFromHeights([3, 3.4]), 1);
assert.equal(storiesFromHeights([6.4, 6.8]), 2);
assert.equal(storiesFromHeights([9.1, 10.4]), 3);

const insights = parseBuildingInsights({
  center: { latitude: house.lat, longitude: house.lng },
  solarPotential: {
    wholeRoofStats: { areaMeters2: 500, groundAreaMeters2: 400 },
    buildingStats: { areaMeters2: 900, groundAreaMeters2: 448 },
    roofSegmentStats: [
      {
        pitchDegrees: tenTwelve,
        azimuthDegrees: 180,
        planeHeightAtCenterMeters: 194,
        center: { latitude: house.lat, longitude: house.lng },
        boundingBox: {
          sw: { latitude: 33.0828, longitude: -97.1122 },
          ne: { latitude: 33.0831, longitude: -97.1118 },
        },
        stats: { areaMeters2: 495.114458, groundAreaMeters2: 377.33 },
      },
    ],
  },
});
assert.equal(insights.building?.groundAreaMeters2, 448);
assert.equal(insights.wholeRoof?.groundAreaMeters2, 400);
assert.equal(
  unassignedRoofScale({
    segmentGroundMeters2: insights.segments[0].groundAreaMeters2,
    wholeRoofGroundMeters2: insights.wholeRoof?.groundAreaMeters2,
    buildingGroundMeters2: insights.building?.groundAreaMeters2,
  }),
  448 / 400,
);

assert.equal(
  satelliteResultIsStale([{ source: "satellite_ai", status: "ready", adjusted: false, roof: { calcVersion: 0 } }]),
  true,
);
assert.equal(
  satelliteResultIsStale([{ source: "satellite_ai", status: "ready", adjusted: false, roof: { calcVersion: SOLAR_MEASURE_VERSION } }]),
  false,
);
assert.equal(
  satelliteResultIsStale([{ source: "satellite_ai", status: "ready", adjusted: true, roof: null }]),
  false,
);
assert.equal(
  satelliteResultIsStale([
    { source: "satellite_ai", status: "ready", adjusted: false, roof: { calcVersion: 0 } },
    { source: "satellite_ai", status: "pending", adjusted: false, roof: null },
  ]),
  false,
);
assert.equal(
  satelliteResultIsStale([
    { source: "satellite_ai", status: "ready", adjusted: false, roof: { calcVersion: 0 } },
    { source: "satellite_ai", status: "failed", adjusted: false, roof: null },
  ]),
  false,
);

const png = encodePng(2, 2, Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]));
assert.equal(png[0], 0x89);
assert.equal(png[1], 0x50);
assert.equal(png[2], 0x4e);
assert.equal(png[3], 0x47);
assert.equal(png.readUInt32BE(16), 2);
assert.equal(png.readUInt32BE(20), 2);
const idatLength = png.readUInt32BE(33);
const inflated = inflateSync(png.subarray(41, 41 + idatLength));
assert.equal(inflated.length, (2 * 3 + 1) * 2);
assert.equal(inflated[1], 255);
assert.equal(inflated[2], 0);
assert.equal(inflated[3], 0);

assert.equal(sourceMetersPerPixel(0.25, 33.08), 0.25);
assert.equal(sourceMetersPerPixel(50, 33.08), 0.25);
const degreeScale = 0.00000225 * 111_320 * Math.cos((33.08 * Math.PI) / 180);
assert.ok(Math.abs(sourceMetersPerPixel(0.00000225, 33.08) - degreeScale) < 1e-6);

console.log("solar-roof tests passed");
