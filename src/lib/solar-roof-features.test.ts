/**
 * Known-roof checks for the Google Solar measurement path.
 *
 * Each roof is built from simple blocks with hand-computed answers, rasterized
 * into the same mask + DSM + segment stats Solar returns, then measured with the
 * production code. Answers are in feet; tolerances are a few percent because
 * the trace runs on a 0.25 m pixel grid.
 */
import assert from "node:assert/strict";
import { geographicBoundsFromUtm, utmToLatLng, utmZoneFromEpsg } from "./solar-imagery.ts";
import { buildRoofFixture, FT, hipLength, slopedRun, type RoofBlock } from "./solar-roof-fixtures.ts";
import { deriveFromSegments, deriveWithRaster, type DerivedRoof } from "./solar-roof.ts";

type Truth = {
  ridge: number;
  hip: number;
  valley: number;
  eave: number;
  rake: number;
  step: number;
  sqFt: number;
};

const SLOPE_6 = Math.hypot(1, 6 / 12);

function measure(blocks: RoofBlock[]) {
  const fixture = buildRoofFixture(blocks);
  const raster = deriveWithRaster({
    segments: fixture.segments,
    grid: fixture.grid,
    imageryDate: "2026-04-02",
    imageryQuality: "HIGH",
    bounds: fixture.bounds,
    now: new Date("2026-12-01T00:00:00Z"),
  });
  assert.ok(raster, "raster measurement returned a roof");
  assert.equal(raster.outline, "dsm", "raster trace was used, not the bounding-box fallback");
  const bbox = deriveFromSegments(fixture.segments, { imageryQuality: "HIGH" });
  return { raster, bbox, fixture };
}

function near(actual: number, expected: number, pct: number, label: string, slackFt = 1) {
  const allowed = Math.max(slackFt, Math.abs(expected) * pct);
  assert.ok(
    Math.abs(actual - expected) <= allowed,
    `${label}: got ${actual.toFixed(1)}, expected ${expected.toFixed(1)} (±${allowed.toFixed(1)})`,
  );
}

function checkLengths(roof: DerivedRoof, truth: Truth, name: string, pct = 0.04) {
  near(roof.ridgesLf, truth.ridge * FT, pct, `${name} ridge`);
  near(roof.hipsLf, truth.hip * FT, pct, `${name} hip`);
  near(roof.valleysLf, truth.valley * FT, pct, `${name} valley`);
  near(roof.eavesLf, truth.eave * FT, pct, `${name} eave`);
  near(roof.rakesLf, truth.rake * FT, pct, `${name} rake`);
  near(roof.stepFlashingLf, truth.step * FT, pct, `${name} step flashing`);
  near(roof.dripEdgeLf, (truth.eave + truth.rake) * FT, pct, `${name} drip edge`);
  near(roof.dripEdgeLf, roof.eavesLf + roof.rakesLf, 0, `${name} drip edge = eaves + rakes`, 0.11);
  near(roof.totalAreaSqFt, truth.sqFt, 0.01, `${name} area`);
}

// --- Gable: 12 × 8 m, ridge east-west, 6/12. ---
{
  const { raster, bbox } = measure([{ e0: -6, e1: 6, n0: -4, n1: 4, eaveHeight: 3, rise: 6, shape: "gable-ew" }]);
  const truth: Truth = {
    ridge: 12,
    hip: 0,
    valley: 0,
    eave: 2 * 12,
    rake: 4 * slopedRun(4, 6),
    step: 0,
    sqFt: 12 * 8 * SLOPE_6 * FT * FT,
  };
  checkLengths(raster, truth, "gable");
  checkLengths(bbox, truth, "gable (bbox)", 0.02);
  assert.equal(raster.predominantPitch, "6/12");
  assert.equal(raster.pitchRange, "6/12");
  assert.equal(raster.roofType, "Gable");
  assert.equal(raster.wastePercent, 10);
  assert.equal(raster.steepSqFt, 0);
}

// --- Hip: 16 × 10 m, 6/12. Ridge = 16 − 10 = 6 m; four hips over a 5 m run. ---
{
  const { raster, bbox } = measure([{ e0: -8, e1: 8, n0: -5, n1: 5, eaveHeight: 3, rise: 6, shape: "hip-ew" }]);
  const truth: Truth = {
    ridge: 6,
    hip: 4 * hipLength(5, 6),
    valley: 0,
    eave: 2 * (16 + 10),
    rake: 0,
    step: 0,
    sqFt: 16 * 10 * SLOPE_6 * FT * FT,
  };
  checkLengths(raster, truth, "hip");
  assert.equal(raster.roofType, "Hip");
  assert.equal(raster.wastePercent, 15);
  // The bounding-box fallback used to call each hip-end triangle's top a ridge
  // (74 ft of ridge on this roof) and shrink every facet to a rectangle.
  assert.ok(bbox.ridgesLf < truth.ridge * FT * 1.35, `bbox hip ridge ${bbox.ridgesLf}`);
  near(bbox.hipsLf, truth.hip * FT, 0.08, "hip (bbox) hips");
  near(bbox.eavesLf, truth.eave * FT, 0.04, "hip (bbox) eaves");
  assert.equal(bbox.rakesLf, 0);
}

// --- Cross gable (T): 16 × 8 m main gable plus an 8 m wide wing to the south, same 6/12 and ridge height. ---
{
  const { raster } = measure([
    { e0: -8, e1: 8, n0: 0, n1: 8, eaveHeight: 3, rise: 6, shape: "gable-ew" },
    { e0: -4, e1: 4, n0: -8, n1: 4, eaveHeight: 3, rise: 6, shape: "gable-ns" },
  ]);
  const truth: Truth = {
    ridge: 16 + 12,
    hip: 0,
    valley: 2 * hipLength(4, 6),
    // Main north eave, main south eave either side of the wing, both wing eaves.
    eave: 16 + (16 - 8) + 2 * 8,
    // Two main gable ends and the wing's gable end.
    rake: 6 * slopedRun(4, 6),
    step: 0,
    // Plan area is the footprint (main block + wing south of it); one pitch, so sloped = plan × slope factor.
    sqFt: (16 * 8 + 8 * 8) * SLOPE_6 * FT * FT,
  };
  checkLengths(raster, truth, "cross gable");
  assert.equal(raster.roofType, "Cross gable");
  assert.equal(raster.wastePercent, 12);
}

// --- One-story garage running into a two-story wall: step flashing up both garage slopes. ---
{
  const { raster } = measure([
    { e0: -6, e1: 6, n0: 0, n1: 8, eaveHeight: 6, rise: 6, shape: "gable-ew" },
    { e0: -3, e1: 3, n0: -8, n1: 0, eaveHeight: 2.5, rise: 6, shape: "gable-ns" },
  ]);
  const truth: Truth = {
    ridge: 12 + 8,
    hip: 0,
    // No valley: the garage tucks under the house eave, it does not meet the house roof.
    valley: 0,
    eave: 2 * 12 + 2 * 8,
    rake: 4 * slopedRun(4, 6) + 2 * slopedRun(3, 6),
    step: 2 * slopedRun(3, 6),
    sqFt: (12 * 8 + 6 * 8) * SLOPE_6 * FT * FT,
  };
  checkLengths(raster, truth, "garage against wall");
  assert.ok(raster.diagram.edges.some((edge) => edge.kind === "step_flashing"), "step flashing drawn");
}

// --- Steep shed: one 10 × 6 m plane at 9/12. The only facet has no neighbors, so its outline is one closed loop. ---
{
  const { raster } = measure([{ e0: -5, e1: 5, n0: -3, n1: 3, eaveHeight: 3, rise: 9, shape: "shed-s" }]);
  assert.equal(raster.predominantPitch, "9/12");
  assert.equal(raster.steepPercent, 100);
  assert.equal(raster.roofType, "Shed");
  assert.equal(raster.wastePercent, 8);
  near(raster.eavesLf, 10 * FT, 0.04, "shed eave");
  // The top of a shed gets drip edge like a rake, not ridge cap: two sloped sides plus the high edge.
  near(raster.rakesLf, (2 * slopedRun(6, 9) + 10) * FT, 0.04, "shed rakes and high edge");
  near(raster.dripEdgeLf, (2 * slopedRun(6, 9) + 2 * 10) * FT, 0.04, "shed drip edge");
  assert.equal(raster.ridgesLf, 0, "a shed has no ridge cap");
  near(raster.totalAreaSqFt, 10 * 6 * Math.hypot(1, 9 / 12) * FT * FT, 0.01, "shed area");
}

// --- Solar data layers are UTM: place them on the map from the file's own box. ---
{
  assert.deepEqual(utmZoneFromEpsg(32613), { zone: 13, south: false });
  assert.deepEqual(utmZoneFromEpsg(32756), { zone: 56, south: true });
  assert.equal(utmZoneFromEpsg(4326), null);
  // Reference values from PROJ (EPSG:32613 / 32756 → EPSG:4326).
  const denver = utmToLatLng(501234.5, 4398765.4, 13, false);
  assert.ok(Math.abs(denver.lat - 39.73878263) < 1e-7 && Math.abs(denver.lng - -104.98559242) < 1e-7, JSON.stringify(denver));
  const sydney = utmToLatLng(334000, 6252000, 56, true);
  assert.ok(Math.abs(sydney.lat - -33.8592617) < 1e-7 && Math.abs(sydney.lng - 151.2055147) < 1e-7, JSON.stringify(sydney));

  const box = geographicBoundsFromUtm(
    { west: 501184.5, east: 501284.5, south: 4398715.4, north: 4398815.4, width: 400, height: 400 },
    32613,
  );
  assert.ok(box);
  const centerLat = (box.north + box.south) / 2;
  const centerLng = (box.east + box.west) / 2;
  assert.ok(Math.abs(centerLat - denver.lat) < 1e-7 && Math.abs(centerLng - denver.lng) < 1e-7, "box centered on the file");
  const heightMeters = (box.north - box.south) * 111_320;
  assert.ok(Math.abs(heightMeters - 100) < 0.5, `box height ${heightMeters}`);
  assert.equal(geographicBoundsFromUtm({ west: 0, east: 1, south: 0, north: 1, width: 4, height: 4 }, null), null);
}

console.log("solar-roof-features tests passed");
