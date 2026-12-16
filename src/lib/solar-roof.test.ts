import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { encodePng, sourceMetersPerPixel } from "./solar-imagery.ts";
import { aggregateStructureRoofs } from "./solar-structures.ts";
import {
  applyMeasurementAdjustments,
  bundlesForSquares,
  coordKey,
  deriveFromSegments,
  derivePinnedRoof,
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
  roofCoverageScale,
  roofTypeLabel,
  scaleSegmentsForCoverage,
  scoreConfidence,
  satelliteResultIsStale,
  slimBuildingInsights,
  slopedSqFtFromMeters,
  snapWasteChoice,
  straightenDiagramLine,
  sourceBadge,
  SOLAR_MEASURE_VERSION,
  squaresFromSqFt,
  storiesFromHeights,
  suggestedSatelliteWaste,
  keepConnectedMaskComponent,
  maskHasRoofAt,
  traceRoofRaster,
  usableGeoBounds,
  versionNote,
  type GeoBounds,
  type RasterGrid,
  type RasterPlane,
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
assert.equal(snapWasteChoice(20), 20);
assert.equal(snapWasteChoice(25), 20);
assert.equal(suggestedSatelliteWaste({ facets: 2, hipsLf: 0, valleysLf: 0, squares: 30 }), 10);
assert.equal(suggestedSatelliteWaste({ facets: 14, hipsLf: 40, valleysLf: 64, squares: 34 }), 17);
// Shed 8%, simple hip ~15%, very cut-up roof 20%.
assert.equal(suggestedSatelliteWaste({ facets: 1, hipsLf: 0, valleysLf: 0, squares: 12 }), 8);
assert.equal(suggestedSatelliteWaste({ facets: 4, hipsLf: 100, valleysLf: 0, squares: 30 }), 15);
assert.equal(suggestedSatelliteWaste({ facets: 18, hipsLf: 220, valleysLf: 180, squares: 40 }), 20);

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

assert.equal(roofCoverageScale({}), 1);
assert.equal(
  roofCoverageScale({
    wholeRoof: { areaMeters2: 100, groundAreaMeters2: 90 },
    building: { areaMeters2: 100, groundAreaMeters2: 90 },
  }),
  1,
);
assert.equal(
  roofCoverageScale({
    wholeRoof: { areaMeters2: 100, groundAreaMeters2: 100 },
    building: { areaMeters2: 120, groundAreaMeters2: 111.7 },
  }),
  1.117,
);
assert.equal(
  roofCoverageScale({
    wholeRoof: { areaMeters2: 100, groundAreaMeters2: 100 },
    building: { areaMeters2: 200, groundAreaMeters2: 200 },
  }),
  1.5,
);
assert.ok(
  Math.abs(
    (scaleSegmentsForCoverage([{ areaMeters2: 100, groundAreaMeters2: 80 } as SolarSegment], 1.1)[0]
      ?.areaMeters2 ?? 0) - 110,
  ) < 1e-9,
);

const sample = {
  imageryDate: { year: 2022, month: 4, day: 6 },
  imageryQuality: "HIGH",
  center: { latitude: 37.44497, longitude: -122.13915 },
  solarPotential: {
    wholeRoofStats: { areaMeters2: 761.8732, groundAreaMeters2: 745.95 },
    buildingStats: { areaMeters2: 800, groundAreaMeters2: 820.545 },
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
assert.ok(parsed.wholeRoof);
assert.ok(parsed.building);
assert.ok(Math.abs(parsed.coverageScale - 820.545 / 745.95) < 1e-9);
const fromSample = deriveFromSegments(parsed.segments, {
  imageryDate: parsed.imageryDate,
  imageryQuality: parsed.imageryQuality,
  wholeRoof: parsed.wholeRoof,
  building: parsed.building,
  now: new Date("2026-12-08T00:00:00Z"),
});
const expectedSqFt = slopedSqFtFromMeters((452.00052 + 309.87268) * parsed.coverageScale);
assert.ok(Math.abs(fromSample.totalAreaSqFt - Math.round(expectedSqFt)) <= 1, `sqft ${fromSample.totalAreaSqFt}`);
assert.ok(Math.abs(fromSample.totalSquares - squaresFromSqFt(expectedSqFt)) < 0.02);
assert.equal(fromSample.predominantPitch, "2/12");
assert.equal(fromSample.facets, 2);
assert.ok(fromSample.eavesLf >= 0 && fromSample.ridgesLf >= 0);
assert.ok(fromSample.confidenceNotes.some((note) => /outside segment coverage/i.test(note.text)));
assert.equal(parseBuildingInsights({ solarPotential: { roofSegmentStats: [] } }).segments.length, 0);

const slim = slimBuildingInsights(sample);
assert.ok(slim.wholeRoofStats);
assert.ok(slim.buildingStats);
assert.equal(Array.isArray(slim.roofSegmentStats) && slim.roofSegmentStats.length, 2);
const fromSlim = parseBuildingInsights(slim);
assert.ok(Math.abs(fromSlim.coverageScale - parsed.coverageScale) < 1e-9);

// MFS-8: Whitby 100 Falcon Ct — segment sum was 53.29 sq; actual ~59.55.
// Pitch is already in Solar areaMeters2 (495.11 / 377.33 ≈ 10/12). The shortfall
// is unsegmented roof covered by buildingStats ground area.
const whitbySegArea = 495.114458;
const whitbySegGround = 377.33;
assert.ok(Math.abs(slopedSqFtFromMeters(whitbySegArea) - 5329) < 0.5);
// 10/12 pitch factor ≈ 1.302; Solar areaMeters2 already includes tilt.
assert.ok(Math.abs(whitbySegArea / whitbySegGround - 1.302) < 0.02);
const whitbyScale = roofCoverageScale({
  wholeRoof: { areaMeters2: whitbySegArea, groundAreaMeters2: whitbySegGround },
  building: { areaMeters2: whitbySegArea * 1.117, groundAreaMeters2: whitbySegGround * 1.117 },
});
assert.ok(Math.abs(whitbyScale - 1.117) < 1e-9);
const whitbySquares = squaresFromSqFt(slopedSqFtFromMeters(whitbySegArea * whitbyScale));
assert.ok(Math.abs(whitbySquares - 59.52) < 0.05, `whitby ${whitbySquares}`);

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
  wholeRoof: { areaMeters2: 400, groundAreaMeters2: 400 },
  building: { areaMeters2: 448, groundAreaMeters2: 448 },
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
assert.equal(insights.coverageScale, 448 / 400);
const fromInsights = deriveFromSegments(insights.segments, {
  wholeRoof: insights.wholeRoof,
  building: insights.building,
  coverageScale: insights.coverageScale,
});
const fromStatsOnly = deriveFromSegments(insights.segments, {
  wholeRoof: insights.wholeRoof,
  building: insights.building,
});
assert.equal(fromInsights.totalAreaSqFt, fromStatsOnly.totalAreaSqFt);
assert.equal(fromInsights.areaScale, 448 / 400);
const onceSqFt = Math.round(495.114458 * (448 / 400) * 10.76391041671);
assert.equal(fromInsights.totalAreaSqFt, onceSqFt);
assert.ok(fromInsights.totalSquares < squaresFromSqFt(onceSqFt) * 1.12);

const garage: SolarSegment = {
  ...falcon,
  areaMeters2: 80,
  groundAreaMeters2: 70,
  center: { lat: house.lat + 0.0004, lng: house.lng },
};
const garageRoof = deriveFromSegments([garage], {
  wholeRoof: { areaMeters2: 80, groundAreaMeters2: 70 },
  building: { areaMeters2: 80, groundAreaMeters2: 70 },
});
assert.equal(garageRoof.areaScale, 1);
const combined = aggregateStructureRoofs([
  { name: "House", included: true, roof: scaled },
  { name: "Garage", included: true, roof: garageRoof },
]);
assert.ok(combined);
assert.equal(combined?.totalAreaSqFt, scaled.totalAreaSqFt + garageRoof.totalAreaSqFt);
assert.equal(combined?.areaScale, 1);
assert.equal(combined?.calcVersion, SOLAR_MEASURE_VERSION);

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

const FT_PER_M = 3.280839895;
const pitchRad = (sixTwelve * Math.PI) / 180;
const pitchTan = Math.tan(pitchRad);
const pitchCos = Math.cos(pitchRad);

function withinPct(got: number, expected: number, pct: number, label: string) {
  const err = Math.abs(got - expected) / Math.max(Math.abs(expected), 1e-6);
  assert.ok(err <= pct, `${label}: got ${got.toFixed(1)} expected ${expected.toFixed(1)} (${(err * 100).toFixed(1)}%)`);
}

/** Axis-aligned gable: 40m × 20m, ridge on centerline, pitch 6/12. */
{
  const mpp = 0.5;
  const W = 40;
  const D = 20;
  const width = Math.round(W / mpp);
  const height = Math.round(D / mpp);
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  const ridgeRow = height / 2;
  const H = 10;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      mask[row * width + col] = 1;
      dsm[row * width + col] = H - Math.abs(row + 0.5 - ridgeRow) * mpp * pitchTan;
    }
  }
  const gableTrace = traceRoofRaster(
    { width, height, metersPerPixel: mpp, mask, dsm },
    [
      {
        id: "n",
        col: width / 2,
        row: height * 0.25,
        pitchDegrees: sixTwelve,
        azimuthDegrees: 0,
        heightMeters: H - (D / 4) * pitchTan,
        areaMeters2: (W * (D / 2)) / pitchCos,
      },
      {
        id: "s",
        col: width / 2,
        row: height * 0.75,
        pitchDegrees: sixTwelve,
        azimuthDegrees: 180,
        heightMeters: H - (D / 4) * pitchTan,
        areaMeters2: (W * (D / 2)) / pitchCos,
      },
    ],
  );
  const expRidge = W * FT_PER_M;
  const expEave = 2 * W * FT_PER_M;
  const expRake = (4 * (D / 2)) / pitchCos * FT_PER_M;
  // Before: plan-only rakes ~131.2'; after pitch conversion ~146.7.
  withinPct(gableTrace.lengths.ridgesLf, expRidge, 0.05, "gable ridge");
  withinPct(gableTrace.lengths.eavesLf, expEave, 0.05, "gable eave");
  withinPct(gableTrace.lengths.rakesLf, expRake, 0.05, "gable rake");
  assert.ok(gableTrace.lengths.hipsLf < 3, `gable hip ${gableTrace.lengths.hipsLf}`);
  assert.ok(gableTrace.lengths.valleysLf < 3, `gable valley ${gableTrace.lengths.valleysLf}`);
  assert.ok(gableTrace.edges.some((edge) => edge.kind === "ridge"));
  assert.ok(gableTrace.edges.some((edge) => edge.kind === "eave"));
  assert.ok(gableTrace.edges.some((edge) => edge.kind === "rake"));
}

/** Square hip roof rotated 30° from north: 20m side, pitch 6/12. */
{
  const mpp = 0.5;
  const size = 20;
  const rotDeg = 30;
  const rot = (rotDeg * Math.PI) / 180;
  const pad = 6;
  const extent = size * Math.SQRT2 + pad * 2;
  const width = Math.ceil(extent / mpp);
  const height = Math.ceil(extent / mpp);
  const cx = width / 2;
  const cy = height / 2;
  const half = size / 2;
  const H0 = 5;
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const e = (col + 0.5 - cx) * mpp;
      const n = (cy - row - 0.5) * mpp;
      const le = e * Math.cos(rot) + n * Math.sin(rot);
      const ln = -e * Math.sin(rot) + n * Math.cos(rot);
      if (Math.abs(le) <= half && Math.abs(ln) <= half) {
        mask[row * width + col] = 1;
        dsm[row * width + col] = H0 + Math.min(half - Math.abs(le), half - Math.abs(ln)) * pitchTan;
      }
    }
  }
  const hipPlanes = [
    { localE: 0, localN: half / 2, azLocal: 0 },
    { localE: half / 2, localN: 0, azLocal: 90 },
    { localE: 0, localN: -half / 2, azLocal: 180 },
    { localE: -half / 2, localN: 0, azLocal: 270 },
  ].map((p, i) => {
    const e = p.localE * Math.cos(rot) - p.localN * Math.sin(rot);
    const n = p.localE * Math.sin(rot) + p.localN * Math.cos(rot);
    return {
      id: ["n", "e", "s", "w"][i] ?? `p${i}`,
      col: cx + e / mpp,
      row: cy - n / mpp,
      pitchDegrees: sixTwelve,
      azimuthDegrees: (((p.azLocal - rotDeg) % 360) + 360) % 360,
      heightMeters: H0 + (half / 2) * pitchTan,
      areaMeters2: (size * half) / pitchCos,
    };
  });
  const hipTrace = traceRoofRaster({ width, height, metersPerPixel: mpp, mask, dsm }, hipPlanes);
  const expEave = 4 * size * FT_PER_M;
  const expHip = 4 * half * Math.sqrt(2 + pitchTan * pitchTan) * FT_PER_M;
  // Before (pixel normals + Manhattan hips): eaves ~117, rakes ~194, hips mislabeled as valleys.
  // After: eaves ~265, hips ~188–197, rakes near zero.
  withinPct(hipTrace.lengths.eavesLf, expEave, 0.05, "rotated hip eave");
  withinPct(hipTrace.lengths.hipsLf, expHip, 0.05, "rotated hip length");
  assert.ok(hipTrace.lengths.rakesLf < expEave * 0.08, `rotated hip rake ${hipTrace.lengths.rakesLf}`);
  assert.ok(hipTrace.lengths.valleysLf < 5, `rotated hip valley ${hipTrace.lengths.valleysLf}`);
  assert.ok(hipTrace.edges.some((edge) => edge.kind === "hip"));
  assert.ok(hipTrace.edges.some((edge) => edge.kind === "eave"));
}

/**
 * L-shaped roof: 32×16m main gable + 16×24m stem gable.
 * Valley between main-south and stem-east: run 8m → true 8*sqrt(2+tan²)=12m.
 */
{
  const mpp = 0.5;
  const width = 120;
  const height = 120;
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  const H = 10;
  for (let row = 20; row < 52; row += 1) {
    for (let col = 20; col < 84; col += 1) mask[row * width + col] = 1;
  }
  for (let row = 52; row < 100; row += 1) {
    for (let col = 20; col < 52; col += 1) mask[row * width + col] = 1;
  }
  const mainRidgeRow = 36;
  const stemRidgeCol = 36;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if ((mask[row * width + col] ?? 0) <= 0) continue;
      const hMain = H - Math.abs(row + 0.5 - mainRidgeRow) * mpp * pitchTan;
      const hStem = H - Math.abs(col + 0.5 - stemRidgeCol) * mpp * pitchTan;
      // Where the wings overlap south of the main ridge, the stem roof runs
      // into the main roof: the higher surface wins, which forms the valleys.
      if (col >= 52 || row < mainRidgeRow) dsm[row * width + col] = hMain;
      else if (row >= 52) dsm[row * width + col] = hStem;
      else dsm[row * width + col] = Math.max(hMain, hStem);
    }
  }
  const lTrace = traceRoofRaster(
    { width, height, metersPerPixel: mpp, mask, dsm },
    [
      { id: "mn", col: 52, row: 28, pitchDegrees: sixTwelve, azimuthDegrees: 0, heightMeters: H - 4 * pitchTan, areaMeters2: 300 },
      { id: "ms", col: 52, row: 44, pitchDegrees: sixTwelve, azimuthDegrees: 180, heightMeters: H - 4 * pitchTan, areaMeters2: 300 },
      { id: "sw", col: 28, row: 76, pitchDegrees: sixTwelve, azimuthDegrees: 270, heightMeters: H - 4 * pitchTan, areaMeters2: 300 },
      { id: "se", col: 44, row: 76, pitchDegrees: sixTwelve, azimuthDegrees: 90, heightMeters: H - 4 * pitchTan, areaMeters2: 300 },
    ],
  );
  // Two valleys (stem east and stem west into the main south plane), each 8m run.
  const expValley = 2 * 8 * Math.sqrt(2 + pitchTan * pitchTan) * FT_PER_M;
  const expRidge = (32 + 32) * FT_PER_M;
  const expEave = (32 + 16 + 24 + 24) * FT_PER_M;
  const expRake = 6 * (8 / pitchCos) * FT_PER_M;
  withinPct(lTrace.lengths.valleysLf, expValley, 0.05, "L valley");
  withinPct(lTrace.lengths.ridgesLf, expRidge, 0.03, "L ridge");
  withinPct(lTrace.lengths.eavesLf, expEave, 0.03, "L eave");
  withinPct(lTrace.lengths.rakesLf, expRake, 0.03, "L rake");
  assert.ok(lTrace.lengths.hipsLf < 2, `L hip ${lTrace.lengths.hipsLf}`);
  assert.equal(lTrace.lengths.flashingLf, 0);
  assert.equal(lTrace.lengths.stepFlashingLf, 0);
  assert.equal(lTrace.edges.filter((edge) => edge.kind === "valley").length, 2, "L valley label");
}

// Interior unlabeled holes (chimney) must not inflate outer eaves/rakes.
{
  const mpp = 1;
  const width = 24;
  const height = 16;
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  mask.fill(1);
  const ridgeRow = 8;
  const H = 8;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      dsm[row * width + col] = H - Math.abs(row + 0.5 - ridgeRow) * mpp * pitchTan;
    }
  }
  // Unlabeled hole inside the mask (chimney): leave a 3×3 block unassigned by
  // zeroing DSM fit — simulate by clearing labels via absurd heights + keeping mask.
  for (let row = 6; row <= 8; row += 1) {
    for (let col = 10; col <= 12; col += 1) {
      dsm[row * width + col] = H + 20;
    }
  }
  const holeTrace = traceRoofRaster(
    { width, height, metersPerPixel: mpp, mask, dsm },
    [
      { id: "n", col: 12, row: 4, pitchDegrees: sixTwelve, azimuthDegrees: 0, heightMeters: H - 2 * pitchTan, areaMeters2: 200 },
      { id: "s", col: 12, row: 12, pitchDegrees: sixTwelve, azimuthDegrees: 180, heightMeters: H - 2 * pitchTan, areaMeters2: 200 },
    ],
  );
  const cleanMask = new Uint8Array(mask);
  const cleanDsm = new Float32Array(dsm);
  for (let row = 6; row <= 8; row += 1) {
    for (let col = 10; col <= 12; col += 1) {
      cleanDsm[row * width + col] = H - Math.abs(row + 0.5 - ridgeRow) * mpp * pitchTan;
    }
  }
  const cleanTrace = traceRoofRaster(
    { width, height, metersPerPixel: mpp, mask: cleanMask, dsm: cleanDsm },
    [
      { id: "n", col: 12, row: 4, pitchDegrees: sixTwelve, azimuthDegrees: 0, heightMeters: H - 2 * pitchTan, areaMeters2: 200 },
      { id: "s", col: 12, row: 12, pitchDegrees: sixTwelve, azimuthDegrees: 180, heightMeters: H - 2 * pitchTan, areaMeters2: 200 },
    ],
  );
  const holeOuter = holeTrace.lengths.eavesLf + holeTrace.lengths.rakesLf;
  const cleanOuter = cleanTrace.lengths.eavesLf + cleanTrace.lengths.rakesLf;
  assert.ok(
    Math.abs(holeOuter - cleanOuter) < cleanOuter * 0.08,
    `chimney hole inflated outer edges: hole ${holeOuter} clean ${cleanOuter}`,
  );
}

// Fallback hip length uses diagonal formula, not rafter length D/cos(pitch).
{
  const hipEast = plane(6, 0, 12, 16, 90);
  const hipNorth = plane(0, 6, 16, 12, 0);
  const hipFallback = deriveFromSegments([hipEast, hipNorth], { imageryQuality: "HIGH" });
  const run = Math.min(16, 12); // plane D extents after fit — assert hip > rafter-style floor
  assert.ok(hipFallback.hipsLf > 20, `fallback hip ${hipFallback.hipsLf}`);
  // Rafter-style min(D)/cos would understate vs diagonal sqrt(plan²+rise²) for 90° meet.
  assert.ok(hipFallback.hipsLf > run * FT_PER_M * 0.9, `fallback hip vs run ${hipFallback.hipsLf}`);
}

// Connected-component mask: neighbor buildings must not stay in the filtered mask.
{
  const width = 12;
  const height = 8;
  const mask = new Uint8Array(width * height);
  for (let row = 1; row <= 5; row += 1) {
    for (let col = 1; col <= 4; col += 1) mask[row * width + col] = 1;
  }
  for (let row = 1; row <= 5; row += 1) {
    for (let col = 7; col <= 10; col += 1) mask[row * width + col] = 1;
  }
  const filtered = keepConnectedMaskComponent(mask, width, height, 2, 3);
  let left = 0;
  let right = 0;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      if (!filtered[row * width + col]) continue;
      if (col <= 4) left += 1;
      if (col >= 7) right += 1;
    }
  }
  assert.ok(left >= 15, `left component ${left}`);
  assert.equal(right, 0, "neighbor roof must be cleared");
  assert.equal(maskHasRoofAt(mask, width, height, 2, 3), true);
  assert.equal(maskHasRoofAt(mask, width, height, 11, 7, 1), false);
}

// Two roofs in one Solar building: each pin's squares are only the roof under that pin.
{
  const width = 100;
  const height = 100;
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  dsm.fill(6);
  for (let row = 10; row <= 30; row += 1) {
    for (let col = 10; col <= 30; col += 1) mask[row * width + col] = 1;
    for (let col = 70; col <= 90; col += 1) mask[row * width + col] = 1;
  }
  const bounds: GeoBounds = { west: -97.1, south: 32.9, east: -97.0, north: 33.0, width, height };
  const segmentAt = (lng: number, lat: number, area: number): SolarSegment => ({
    pitchDegrees: 0,
    azimuthDegrees: 0,
    areaMeters2: area,
    groundAreaMeters2: area,
    center: { lat, lng },
    bbox: { sw: { lat: lat - 0.001, lng: lng - 0.001 }, ne: { lat: lat + 0.001, lng: lng + 0.001 } },
    planeHeightMeters: 6,
  });
  const house = segmentAt(-97.08, 32.98, 400);
  const garage = segmentAt(-97.02, 32.98, 100);
  const grid: RasterGrid = { width, height, metersPerPixel: 0.5, mask, dsm };
  const pinned = {
    grid,
    bounds,
    imageryDate: null,
    imageryQuality: "HIGH",
    buildingId: "buildings/1",
    segments: [house, garage],
  };
  const houseRoof = derivePinnedRoof({ ...pinned, seed: { lat: 32.98, lng: -97.08 } });
  const garageRoof = derivePinnedRoof({ ...pinned, seed: { lat: 32.98, lng: -97.02 } });
  const houseSq = squaresFromSqFt(slopedSqFtFromMeters(400));
  const garageSq = squaresFromSqFt(slopedSqFtFromMeters(100));
  assert.ok(houseRoof.roof);
  assert.ok(garageRoof.roof);
  assert.ok(Math.abs((houseRoof.roof?.totalSquares ?? 0) - houseSq) < 0.05, `house pin ${houseRoof.roof?.totalSquares} expected ${houseSq}`);
  assert.ok(Math.abs((garageRoof.roof?.totalSquares ?? 0) - garageSq) < 0.05, `garage pin ${garageRoof.roof?.totalSquares} expected ${garageSq}`);
  assert.notEqual(houseRoof.componentKey, garageRoof.componentKey);
  const off = derivePinnedRoof({ ...pinned, seed: { lat: 32.95, lng: -97.05 } });
  assert.equal(off.roof, null);
  assert.equal(off.roofFound, false);
  const outlineOnly = derivePinnedRoof({ ...pinned, segments: [house], seed: { lat: 32.98, lng: -97.02 } });
  assert.ok(outlineOnly.roof);
  assert.ok((outlineOnly.roof?.totalSquares ?? 0) > 1);
  assert.ok((outlineOnly.roof?.totalSquares ?? 0) < houseSq / 2, `outline reused the house ${outlineOnly.roof?.totalSquares}`);
  assert.match(outlineOnly.componentKey, /mask:/);
}


/**
 * Solar-like house: 0.25 m pixels, DSM noise, missing-height speckles, a tree
 * over one corner, planes with a few degrees of pitch/azimuth error, and a
 * lower garage against the house wall. Before the rewrite this read 128' of
 * eave (of 289'), 95' of valleys on a roof with none, and no step flashing.
 */
function solarLikeHouse(withTree: boolean) {
  // Hip house 24×12 m (6/12, eave 6 m) with a lower gable garage 8×8 m on the east (eave 3 m).
  const mpp = 0.25;
  const margin = 4;
  const width = Math.round((32 + margin * 2) / mpp);
  const height = Math.round((12 + margin * 2) / mpp);
  const tan = 0.5;
  let seed = 7;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  type Part = "n" | "s" | "e" | "w" | "gn" | "gs";
  function surface(E: number, N: number): { h: number; part: Part } | null {
    if (E >= 0 && E < 24 && N >= 0 && N < 12) {
      const dW = E, dE = 24 - E, dS = N, dN = 12 - N;
      const m = Math.min(dW, dE, dS, dN);
      const part: Part = m === dN ? "n" : m === dS ? "s" : m === dE ? "e" : "w";
      return { h: 6 + tan * m, part };
    }
    if (E >= 24 && E < 32 && N >= 2 && N < 10) {
      return { h: 3 + tan * (4 - Math.abs(N - 6)), part: N >= 6 ? "gn" : "gs" };
    }
    return null;
  }
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  const pixels = new Map<Part, Array<[number, number]>>();
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const E = (col + 0.5) * mpp - margin;
      const N = (height - row - 0.5) * mpp - margin;
      const hit = surface(E, N);
      const index = row * width + col;
      if (!hit) {
        dsm[index] = 0.3 * rand();
        continue;
      }
      mask[index] = 1;
      let h = hit.h + (rand() + rand() + rand() - 1.5) * 0.15;
      if (withTree && Math.hypot(E - 2, N - 11) < 2.5) h += 5; // tree canopy over the NW corner
      if (rand() < 0.005) h = Number.NaN;
      dsm[index] = h;
      const list = pixels.get(hit.part) ?? [];
      list.push([col, row]);
      pixels.set(hit.part, list);
    }
  }
  const spec: Record<Part, { az: number; pitchErr: number; azErr: number }> = {
    n: { az: 0, pitchErr: 1, azErr: 2 },
    s: { az: 180, pitchErr: -0.5, azErr: -1.5 },
    e: { az: 90, pitchErr: 0.5, azErr: 1 },
    w: { az: 270, pitchErr: 0, azErr: -2 },
    gn: { az: 0, pitchErr: 1, azErr: 2.5 },
    gs: { az: 180, pitchErr: -1, azErr: 0 },
  };
  const planes: RasterPlane[] = (Object.keys(spec) as Part[]).map((part) => {
    const list = pixels.get(part)!;
    let sc = 0, sr = 0, minCol = Infinity, maxCol = -Infinity, minRow = Infinity, maxRow = -Infinity;
    for (const [c, r] of list) {
      sc += c + 0.5; sr += r + 0.5;
      minCol = Math.min(minCol, c); maxCol = Math.max(maxCol, c + 1);
      minRow = Math.min(minRow, r); maxRow = Math.max(maxRow, r + 1);
    }
    const col = sc / list.length, row = sr / list.length;
    const E = col * mpp - margin, N = (height - row) * mpp - margin;
    return {
      id: part,
      col,
      row,
      bbox: { minCol, maxCol, minRow, maxRow },
      pitchDegrees: sixTwelve + spec[part].pitchErr,
      azimuthDegrees: (spec[part].az + spec[part].azErr + 360) % 360,
      heightMeters: surface(E, N)!.h,
      areaMeters2: (list.length * mpp * mpp) / Math.cos(Math.atan(0.5)),
    };
  });
  return traceRoofRaster({ width, height, metersPerPixel: mpp, mask, dsm }, planes);
}
{
  const clear = solarLikeHouse(false);
  const ft = (m: number) => m * FT_PER_M;
  const rakeTrue = 2 * Math.hypot(4, 2);
  withinPct(clear.lengths.ridgesLf, ft(12 + 8), 0.04, "house ridge");
  withinPct(clear.lengths.hipsLf, ft(4 * Math.hypot(6 * Math.SQRT2, 3)), 0.04, "house hip");
  withinPct(clear.lengths.eavesLf, ft(2 * (24 + 12) + 2 * 8), 0.03, "house eave");
  withinPct(clear.lengths.rakesLf, ft(rakeTrue), 0.04, "garage rake");
  withinPct(clear.lengths.stepFlashingLf, ft(rakeTrue), 0.04, "garage step flashing");
  assert.equal(clear.lengths.valleysLf, 0, "no valleys on a hip house");
  assert.equal(clear.lengths.flashingLf, 0, "no headwall on this house");
  assert.ok(clear.planeFit > 0.97, `house fit ${clear.planeFit}`);
  // No seam may run across the roof: nothing longer than the house's long side.
  const longest = Math.max(...clear.edges.map((edge) => edge.feet));
  assert.ok(longest <= ft(24) * 1.03, `edge crosses the roof: ${longest}`);
  for (const edge of clear.edges.filter((item) => item.kind === "hip")) {
    assert.ok(edge.feet <= ft(Math.hypot(6 * Math.SQRT2, 3)) * 1.08, `hip too long: ${edge.feet}`);
  }

  // A tree hides part of one corner. Lengths drop a little there; nothing new appears.
  const treed = solarLikeHouse(true);
  assert.ok(treed.lengths.eavesLf > clear.lengths.eavesLf * 0.88, `tree eave ${treed.lengths.eavesLf}`);
  assert.ok(treed.lengths.hipsLf > clear.lengths.hipsLf * 0.8, `tree hip ${treed.lengths.hipsLf}`);
  assert.equal(treed.lengths.valleysLf, 0);
  assert.ok(Math.abs(treed.lengths.ridgesLf - clear.lengths.ridgesLf) < 3, `tree ridge ${treed.lengths.ridgesLf}`);
}

{
  const straight = straightenDiagramLine([
    { x: 0, y: 0 },
    { x: 4, y: 0.4 },
    { x: 8, y: 0 },
  ]);
  assert.equal(straight.length, 2, "nearly straight edge stays two points");
  const bent = straightenDiagramLine([
    { x: 0, y: 0 },
    { x: 4, y: 6 },
    { x: 8, y: 0 },
  ]);
  assert.equal(bent.length, 3, "a corner stays");
}

/** A DSM gap along the ridge must not drop the ridge measurement. */
{
  const mpp = 0.5;
  const W = 40;
  const D = 20;
  const width = Math.round(W / mpp);
  const height = Math.round(D / mpp);
  const mask = new Uint8Array(width * height);
  const dsm = new Float32Array(width * height);
  const ridgeRow = height / 2;
  const H = 10;
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      mask[row * width + col] = 1;
      const onRidge = Math.abs(row + 0.5 - ridgeRow) < 1.1;
      dsm[row * width + col] = onRidge ? H + 4 : H - Math.abs(row + 0.5 - ridgeRow) * mpp * pitchTan;
    }
  }
  const gapped = traceRoofRaster(
    { width, height, metersPerPixel: mpp, mask, dsm },
    [
      {
        id: "n",
        col: width / 2,
        row: height * 0.25,
        pitchDegrees: sixTwelve,
        azimuthDegrees: 0,
        heightMeters: H - (D / 4) * pitchTan,
        areaMeters2: (W * (D / 2)) / pitchCos,
      },
      {
        id: "s",
        col: width / 2,
        row: height * 0.75,
        pitchDegrees: sixTwelve,
        azimuthDegrees: 180,
        heightMeters: H - (D / 4) * pitchTan,
        areaMeters2: (W * (D / 2)) / pitchCos,
      },
    ],
  );
  withinPct(gapped.lengths.ridgesLf, W * FT_PER_M, 0.08, "gapped ridge");
  withinPct(gapped.lengths.eavesLf, 2 * W * FT_PER_M, 0.08, "gapped eave");
}

console.log("solar-roof tests passed");
