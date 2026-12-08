import assert from "node:assert/strict";
import { applySquaresToEstimateLines } from "./eagleview.ts";
import { roofFromRow } from "./solar-measure-server.ts";
import { eagleviewShape, orderFromWaste, type DerivedRoof } from "./solar-roof.ts";
import { persistedTotalsFromStructures } from "./solar-structures.ts";

function sampleRoof(squares: number, waste: number): DerivedRoof {
  const area = squares * 100;
  return {
    totalSquares: squares,
    totalAreaSqFt: area,
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: squares * (1 + waste / 100),
    pitchSummary: "6/12",
    predominantPitch: "6/12",
    pitchRange: "6/12",
    facets: 2,
    ridgesLf: squares === 30 ? 40 : 20,
    hipsLf: 10,
    valleysLf: 5,
    eavesLf: 80,
    rakesLf: 60,
    stepFlashingLf: 0,
    dripEdgeLf: 140,
    stories: 1,
    layers: 1,
    roofType: "Gable",
    confidence: "high",
    confidenceScore: 80,
    confidenceNotes: [],
    imageryDate: "2026-03-18",
    imageryQuality: "HIGH",
    pitchBands: [{ pitch: "6/12", rise: 6, sqFt: area, percent: 100 }],
    steepSqFt: 0,
    steepPercent: 0,
    steepSquares: 0,
    diagram: { width: 100, height: 100, outline: "dsm", planes: [], edges: [] },
    wasteReason: "test",
    disclaimer: "test",
    outline: "dsm",
    planeFit: 0.9,
  };
}

const house = sampleRoof(30, 10);
const garage = sampleRoof(10, 15);
const structures = [
  { name: "Main structure", included: true, roof: house, buildingId: "buildings/house", dedupeKey: "buildings/house|3000" },
  { name: "Garage", included: true, roof: garage, buildingId: "buildings/garage", dedupeKey: "buildings/garage|1000" },
];

const persisted = persistedTotalsFromStructures(structures);
assert.ok(persisted);
assert.equal(persisted?.totalSquares, 40);
assert.equal(persisted?.totalAreaSqFt, 4000);
assert.equal(persisted?.ridgesLf, 60);

// Saved derived roof is only the main structure. The row still has both included roofs.
const row = {
  adjusted: false,
  status: "ready",
  source: "satellite_ai",
  total_squares: house.totalSquares,
  measurements: {
    derived: house,
    combined: house,
    structures: [
      { id: "a", name: "Main structure", lat: 32.9, lng: -97.1, isMain: true, included: true, roof: house, approxSquares: 30, buildingId: "buildings/house", dedupeKey: "buildings/house|3000" },
      { id: "b", name: "Garage", lat: 32.901, lng: -97.1, isMain: false, included: true, roof: garage, approxSquares: 10, buildingId: "buildings/garage", dedupeKey: "buildings/garage|1000" },
    ],
  },
  structures: [
    { id: "a", name: "Main structure", lat: 32.9, lng: -97.1, isMain: true, included: true, approxSquares: 30, buildingId: "buildings/house" },
    { id: "b", name: "Garage", lat: 32.901, lng: -97.1, isMain: false, included: true, approxSquares: 10, buildingId: "buildings/garage" },
  ],
};
const stored = roofFromRow(row as never);
assert.ok(stored);
assert.equal(stored?.totalSquares, 40);
assert.equal(stored?.totalAreaSqFt, 4000);
assert.equal(stored?.ridgesLf, 60);

const measurements = eagleviewShape(stored!);
const lines = [
  { id: "system", title: "Roofing System", unit: "squares", quantity: 1 },
  { id: "ridge", title: "Ridge", unit: "ft", quantity: 1 },
];
const applied = applySquaresToEstimateLines(lines, stored!.totalSquares, stored!.wastePercent, measurements);
const system = applied.updated.find((line) => line.id === "system");
const ridge = applied.updated.find((line) => line.id === "ridge");
const expectedSquares = orderFromWaste(40, stored!.wastePercent).orderSquares;
assert.equal(system?.quantity, expectedSquares);
assert.equal(applied.quantity, expectedSquares);
assert.equal(ridge?.quantity, 60);
assert.ok(system!.quantity > orderFromWaste(30, house.wastePercent).orderSquares);

console.log("solar multi-structure apply test passed");
