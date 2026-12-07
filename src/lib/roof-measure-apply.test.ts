import assert from "node:assert/strict";
import {
  materialLinesFromRoofDrawing,
  materialOrderLineDrafts,
  measurementsFromRoofDrawing,
  roofReportApplyBlockers,
  roofReportIsReadyToApply,
  supplierMaterialsFromMeasurements,
} from "./roof-measure-apply.ts";
import {
  addFacet,
  emptyDrawing,
  setAllFacetPitches,
  setFacetPitch,
  setFeetPerPixel,
  setWastePercent,
} from "./roof-measure.ts";

const base = {
  ...emptyDrawing(),
  points: [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 100, y: 0 },
    { id: "c", x: 100, y: 100 },
    { id: "d", x: 0, y: 100 },
  ],
};

const traced = addFacet(base, ["a", "b", "c", "d"]);
const calibrated = setFeetPerPixel(setFacetPitch(traced, traced.facets[0].id, 6), 1);
const withWaste = setWastePercent(calibrated, 15);

assert.deepEqual(
  roofReportApplyBlockers({ status: "draft", drawing: withWaste, imagePath: "photo.jpg" }),
  ["Mark the roof report ready before applying measurements."],
);
assert.ok(
  roofReportApplyBlockers({
    status: "ready",
    drawing: traced,
    imagePath: "photo.jpg",
  }).some((item) => /scale/i.test(item)),
);
assert.equal(
  roofReportIsReadyToApply({
    status: "ready",
    drawing: withWaste,
    imagePath: "photo.jpg",
  }),
  true,
);

const measurements = measurementsFromRoofDrawing(withWaste);
assert.ok((measurements.totalSquares ?? 0) > 0);
assert.equal(measurements.wastePercent, 15);
assert.equal(measurements.facets, 1);
assert.ok((measurements.suggestedSquares ?? 0) > (measurements.totalSquares ?? 0));

const materials = materialLinesFromRoofDrawing(withWaste);
assert.ok(materials.some((line) => /shingle/i.test(line.name) && line.qty > 0));

const fromEv = supplierMaterialsFromMeasurements({
  totalSquares: 24,
  suggestedSquares: 27.6,
  wastePercent: 15,
  eavesLf: 120,
  ridgesLf: 40,
  hipsLf: 30,
  valleysLf: 20,
  dripEdgeLf: 160,
  stepFlashingLf: 18,
});
assert.ok(fromEv.length > 0);
assert.ok(fromEv.every((line) => line.qty > 0));

const drafts = materialOrderLineDrafts(fromEv, "mo-1", 3);
assert.equal(drafts[0]?.sortOrder, 3);
assert.equal(drafts[0]?.materialOrderId, "mo-1");
assert.equal(drafts[0]?.catalogItemId, null);

const withSecond = {
  ...calibrated,
  points: [
    ...calibrated.points,
    { id: "e", x: 200, y: 0 },
    { id: "f", x: 200, y: 100 },
  ],
};
const twoFacets = addFacet(withSecond, ["b", "e", "f", "c"]);
const bulk = setAllFacetPitches(twoFacets, 8);
assert.equal(bulk.facets.length, 2);
assert.ok(bulk.facets.every((facet) => facet.pitchRise === 8));

console.log("roof-measure-apply.test.ts ok");
