import assert from "node:assert/strict";
import { lineAmount } from "./estimate-totals.ts";
import { buildGbbPdfModel, gbbAuthorizationCopy, gbbPdfLede, gbbReviewCue } from "./gbb-pdf-model.ts";

type Fixture = {
  title: string;
  quantity: number;
  unit: string;
  unitCost: number;
  package: string;
};

function lines(rows: Fixture[]) {
  return rows.map((row, index) => ({
    title: row.title,
    description: "",
    quantity: row.quantity,
    unit: row.unit,
    unitCost: row.unitCost,
    optional: false,
    selected: true,
    package: row.package,
    groupName: row.package,
    sortOrder: index,
  }));
}

const shared = (pkg: string, rows: Array<[string, number, string, number]>): Fixture[] =>
  rows.map(([title, quantity, unit, unitCost]) => ({ title, quantity, unit, unitCost, package: pkg }));

const goodRows: Array<[string, number, string, number]> = [
  ["CertainTeed Landmark AR", 201, "sq", 132.41],
  ["CertainTeed XT-25 3-Tab (hip & ridge)", 6, "lf", 136.5],
  ["TriBuilt Synthetic underlayment", 6, "roll", 118.76],
  ['Drip Edge 2"x2" Painted', 37, "pc", 13.13],
  ["Metal Valley 20'x50'", 2, "roll", 124.28],
  ["TriBuilt Starter Strip (100 LF) OC", 3, "bdl", 79.03],
  ['Nails 1" Plastic Caps Hand Drive', 6, "box", 32.93],
  ["Beacon/QXO Delivery Fee", 1, "ea", 149.5],
  ["TriBuilt Ice and Water 2 sq", 1, "roll", 111.48],
  ["TriBuilt Paint - All Colors", 1, "ea", 11.92],
];

const betterRows: Array<[string, number, string, number]> = [
  ["CertainTeed Landmark AR", 201, "sq", 132.41],
  ["CertainTeed Shadow Ridge (30 LF)", 7, "bdl", 121.42],
  ["TriBuilt Synthetic underlayment", 6, "roll", 118.76],
  ['Coil Nails 1 1/2"', 6, "box", 83.2],
  ['Drip Edge 2"x2" Painted', 37, "pc", 13.13],
  ["Metal Valley 20'x50'", 2, "roll", 124.28],
  ["TriBuilt Starter Strip (100 LF) OC", 3, "bdl", 79.03],
  ['Nails 1" Plastic Caps Hand Drive', 6, "box", 32.93],
  ["Beacon/QXO Delivery Fee", 1, "ea", 149.5],
  ["TriBuilt Ice and Water 2 sq", 1, "roll", 111.48],
  ["TriBuilt Paint - All Colors", 1, "ea", 11.92],
];

const bestRows: Array<[string, number, string, number]> = [
  ["CertainTeed Landmark ClimateFlex (IR)", 201, "sq", 199.37],
  ["CertainTeed Cedar Crest 12 in (20 LF)", 10, "bdl", 113.44],
  ["TriBuilt Synthetic underlayment", 7, "roll", 118.76],
  ['Drip Edge 2"x2" Painted', 37, "pc", 13.13],
  ['Coil Nails 1 1/4"', 6, "box", 73.45],
  ["Metal Valley 20'x50'", 2, "roll", 124.28],
  ["TriBuilt Starter Strip (100 LF) OC", 3, "bdl", 79.03],
  ['Nails 1" Plastic Caps Hand Drive', 7, "box", 32.93],
  ["Beacon/QXO Delivery Fee", 1, "ea", 149.5],
  ["Metal Valley 20'x50'", 1, "roll", 124.28],
  ["TriBuilt Ice and Water 2 sq", 1, "roll", 111.48],
  ["TriBuilt Clear Caulk", 1, "ea", 11.92],
  ["TriBuilt Caulk - All Colors", 1, "ea", 10.05],
];

const roofLines = lines([
  ...shared("good", goodRows),
  ...shared("better", betterRows),
  ...shared("best", bestRows),
]);

function totalFor(key: string) {
  return roofLines.filter((line) => line.package === key).reduce((sum, line) => sum + lineAmount(line), 0);
}

const model = buildGbbPdfModel({
  estimateName: "Roof replacement proposal",
  intro: "",
  lines: roofLines,
  totalFor,
});

assert.equal(model.heading, "Choose your roof");
assert.equal(model.squares, 201);
assert.deepEqual(
  model.options.map((option) => option.key),
  ["good", "better", "best"],
);
assert.deepEqual(
  model.options.map((option) => option.tone),
  ["plain", "value", "premium"],
);
assert.equal(model.options[1]?.badge, "Best value");
assert.equal(model.options[0]?.badge, null);
assert.equal(model.options[0]?.product, "CertainTeed Landmark AR");
assert.equal(model.options[1]?.product, "CertainTeed Landmark AR");
assert.equal(model.options[2]?.product, "CertainTeed Landmark ClimateFlex (IR)");
assert.equal(model.options[0]?.priceNote, "Starting option");
assert.equal(model.options[1]?.priceNote, "Only $530.14 more than Good");
assert.equal(model.options[1]?.priceNoteEmphasis, true);
assert.equal(model.options[2]?.priceNote, "Impact-resistant upgrade");
assert.deepEqual(
  model.options.map((option) => option.specs.map((spec) => `${spec.label}: ${spec.value}`)),
  [
    [
      "Hip & ridge: XT-25 3-tab cut caps",
      "Underlayment: Synthetic · 6 rolls",
      'Fasteners: 1" plastic cap nails',
    ],
    [
      "Hip & ridge: Shadow Ridge accessory caps",
      "Underlayment: Synthetic · 6 rolls",
      'Fasteners: 1½" coil nails + cap nails',
    ],
    [
      'Hip & ridge: Cedar Crest 12" high-profile',
      "Underlayment: Synthetic · 7 rolls",
      'Fasteners: 1¼" coil nails + cap nails',
    ],
  ],
);
assert.equal(model.options[0]?.detailTitle, "CertainTeed Landmark AR");
assert.equal(model.options[1]?.detailTitle, "CertainTeed Landmark AR + Shadow Ridge");
assert.equal(model.options[2]?.detailTitle, "CertainTeed Landmark ClimateFlex (IR) + Cedar Crest");
assert.equal(model.options[0]?.subtitle, "Landmark AR · XT-25 3-tab ridge");
assert.equal(model.options[1]?.subtitle, "Landmark AR · Shadow Ridge caps");
assert.equal(model.options[2]?.subtitle, 'Landmark ClimateFlex (IR) · Cedar Crest 12" caps');
assert.deepEqual(model.included, [
  "Ice & water shield",
  "Starter strip on all eaves",
  'Painted 2"×2" drip edge',
  "Metal valleys",
  "Paint & sealant touch-up",
  "Material delivery",
]);
assert.equal(model.options[0]?.lines[0]?.title, "CertainTeed Landmark AR");
assert.equal(model.options[0]?.lines.at(-1)?.title, "TriBuilt Paint - All Colors");
assert.ok((model.options[0]?.lines[0]?.amount ?? 0) > (model.options[0]?.lines[1]?.amount ?? 0));

assert.match(
  gbbPdfLede({ intro: "", count: 3, squares: 201, roofing: true, page: 3 }),
  /Three complete systems for your 201-square roof\. Each price is the full amount for that option - check one on page 3\./,
);
assert.equal(
  gbbReviewCue({ termsStart: 4, termsEnd: 5, signPage: 6 }),
  "Review terms on pages 4-5, then sign on page 6 ->",
);
assert.match(gbbAuthorizationCopy("T Rock Roofing & Contracting", 3), /option checked on page 3/);

const interior = buildGbbPdfModel({
  estimateName: "Interior repaint",
  lines: [
    { title: "Walls", quantity: 1, unitCost: 2000, package: "good", groupName: "Good" },
    { title: "Walls and trim", quantity: 1, unitCost: 3500, package: "better", groupName: "Better" },
    { title: "Walls, trim, and ceilings", quantity: 1, unitCost: 5000, package: "best", groupName: "Best" },
  ],
  totalFor: (key) => (key === "best" ? 5000 : key === "better" ? 3500 : 2000),
});
assert.equal(interior.heading, "Choose your option");
assert.equal(interior.squares, null);

const lump = buildGbbPdfModel({
  estimateName: "Roof",
  lines: [
    { title: "3-tab shingles", quantity: 1, unit: "LS", unitCost: 4000, package: "good" },
    { title: "Architectural shingles", quantity: 1, unit: "LS", unitCost: 6000, package: "better" },
  ],
  totalFor: (key) => (key === "better" ? 6000 : 4000),
});
assert.equal(lump.squares, null);
assert.match(gbbPdfLede({ intro: "", count: 2, squares: lump.squares, roofing: lump.roofing, page: 2 }), /^Two complete systems\./);
assert.doesNotMatch(
  gbbPdfLede({ intro: "", count: 2, squares: lump.squares, roofing: lump.roofing, page: 2 }),
  /square roof/,
);
assert.match(gbbPdfLede({ intro: "", count: 3, squares: null, roofing: false, page: 2 }), /^Three complete options\./);

console.log("gbb pdf model tests passed");
