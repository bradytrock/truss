import assert from "node:assert/strict";
import {
  aggregateStructureRoofs,
  defaultExtraName,
  metersBetween,
  parseStructurePins,
  structureWarnings,
} from "./solar-structures.ts";
import type { DerivedRoof } from "./solar-roof.ts";

function sampleRoof(squares: number, waste: number, pitch = "6/12"): DerivedRoof {
  const area = squares * 100;
  return {
    totalSquares: squares,
    totalAreaSqFt: area,
    wastePercent: waste,
    suggestedWastePercent: waste,
    suggestedSquares: squares * (1 + waste / 100),
    pitchSummary: pitch,
    predominantPitch: pitch,
    pitchRange: pitch,
    facets: 2,
    ridgesLf: 40,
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
    pitchBands: [{ pitch, rise: 6, sqFt: area, percent: 100 }],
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

const pins = parseStructurePins([
  { id: "a", name: "Main structure", lat: 32.9, lng: -97.1, isMain: true, included: true },
  { id: "b", name: "Garage", lat: 32.9002, lng: -97.1, is_main: false, included: true },
  { id: "c", name: "Shed", lat: 0, lng: 0, isMain: false },
]);
assert.equal(pins.length, 2);
assert.equal(pins[0]?.isMain, true);
assert.equal(pins[1]?.name, "Garage");

assert.equal(defaultExtraName([{ name: "Garage" }, { name: "Shop" }]), "Barn");
assert.ok(metersBetween({ lat: 32.9, lng: -97.1 }, { lat: 32.9005, lng: -97.1 }) > 40);

const far = structureWarnings({
  pin: pins[1]!,
  address: { lat: 32.9, lng: -97.1 },
  insideParcel: false,
  roofFound: false,
});
assert.ok(far.some((item) => item.code === "outside_parcel"));
assert.ok(far.some((item) => item.code === "far_from_address") || far.some((item) => item.code === "off_roof"));

const house = sampleRoof(30, 10);
const garage = sampleRoof(10, 15);
const combined = aggregateStructureRoofs([
  { name: "Main structure", included: true, roof: house },
  { name: "Garage", included: true, roof: garage },
  { name: "Barn", included: false, roof: sampleRoof(20, 12) },
]);
assert.ok(combined);
assert.equal(combined?.totalSquares, 40);
assert.equal(combined?.ridgesLf, 80);
// Weighted waste: (30*10 + 10*15) / 40 = 11.25 → snaps to 12 or 10 depending on snapWasteChoice.
assert.ok(combined!.wastePercent === 10 || combined!.wastePercent === 12, `waste ${combined?.wastePercent}`);
assert.ok(combined!.confidenceNotes.some((note) => /Combined 2 structures/.test(note.text)));

const excluded = aggregateStructureRoofs([
  { name: "Main structure", included: true, roof: house },
  { name: "Garage", included: false, roof: garage },
]);
assert.equal(excluded?.totalSquares, 30);

console.log("solar-structures tests passed");
