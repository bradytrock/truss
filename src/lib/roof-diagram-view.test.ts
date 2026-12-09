import assert from "node:assert/strict";
import {
  cameraScaleLimits,
  clampCamera,
  fitCamera,
  hitTestRoof,
  layoutRoofLabels,
  pinchCamera,
  roofFitBounds,
  structureAnchors,
  zoomCamera,
  type ViewDiagram,
} from "./roof-diagram-view.ts";

function wideDiagram(): ViewDiagram {
  return {
    width: 1200,
    height: 800,
    planes: [
      {
        id: "house:a",
        pitch: "9/12",
        pitchRise: 9,
        sqFt: 1400,
        points: [
          { x: 480, y: 300 },
          { x: 640, y: 300 },
          { x: 640, y: 460 },
          { x: 480, y: 460 },
        ],
      },
      {
        id: "garage:a",
        pitch: "4/12",
        pitchRise: 4,
        sqFt: 400,
        points: [
          { x: 700, y: 360 },
          { x: 780, y: 360 },
          { x: 780, y: 430 },
          { x: 700, y: 430 },
        ],
      },
    ],
    edges: [
      { kind: "eave", feet: 53, points: [{ x: 480, y: 460 }, { x: 640, y: 460 }] },
      { kind: "ridge", feet: 32, points: [{ x: 500, y: 340 }, { x: 620, y: 340 }] },
      { kind: "rake", feet: 9, points: [{ x: 480, y: 300 }, { x: 480, y: 330 }] },
      { kind: "eave", feet: 42, points: [{ x: 700, y: 430 }, { x: 780, y: 430 }] },
    ],
  };
}

const wide = wideDiagram();
const fitted = roofFitBounds(wide);
assert.ok(fitted.minX > 400, `fit should drop the empty neighborhood, minX=${fitted.minX}`);
assert.ok(fitted.maxX < 860, `fit should end near the garage, maxX=${fitted.maxX}`);
assert.ok(fitted.minY > 240 && fitted.maxY < 520);
assert.ok(fitted.minX < 480 && fitted.maxY > 460, "padding stays outside the roof");
assert.ok(fitted.minX < 700 && fitted.maxX > 780, "garage cluster stays in the fit");

const stray: ViewDiagram = {
  width: 1200,
  height: 800,
  planes: [
    {
      id: "on-image",
      pitch: "6/12",
      pitchRise: 6,
      sqFt: 100,
      points: [
        { x: 100, y: 100 },
        { x: 180, y: 100 },
        { x: 180, y: 160 },
        { x: 100, y: 160 },
      ],
    },
  ],
  edges: [{ kind: "ridge", feet: 20, points: [{ x: 2400, y: 2400 }, { x: 2600, y: 2500 }] }],
};
const tight = roofFitBounds(stray);
assert.ok(tight.maxX < 400, "a diagram stored in another photo's pixels does not widen this frame");
assert.ok(tight.minX < 100 && tight.maxY > 160);

const empty = roofFitBounds({ width: 640, height: 400, planes: [], edges: [] });
assert.equal(empty.minX, 0);
assert.equal(empty.maxX, 640);
assert.equal(empty.maxY, 400);

const view = { width: 400, height: 300 };
const camera = fitCamera(view, { minX: 100, minY: 100, maxX: 200, maxY: 200 }, 20);
const centerX = 150 * camera.scale + camera.tx;
const centerY = 150 * camera.scale + camera.ty;
assert.ok(Math.abs(centerX - 200) < 0.01);
assert.ok(Math.abs(centerY - 150) < 0.01);
assert.ok(camera.scale > 2);

const zoomed = zoomCamera(camera, { sx: centerX, sy: centerY }, 2, { min: 0.1, max: 20 });
assert.ok(Math.abs(150 * zoomed.scale + zoomed.tx - centerX) < 0.01);
assert.ok(Math.abs(150 * zoomed.scale + zoomed.ty - centerY) < 0.01);
assert.ok(Math.abs(zoomed.scale - camera.scale * 2) < 0.001);

const pinched = pinchCamera(
  { tx: 0, ty: 0, scale: 1 },
  { sx: 100, sy: 50 },
  { sx: 110, sy: 60 },
  2,
  { min: 0.1, max: 20 },
);
assert.equal(pinched.scale, 2);
assert.ok(Math.abs(100 * pinched.scale + pinched.tx - 110) < 0.01);
assert.ok(Math.abs(50 * pinched.scale + pinched.ty - 60) < 0.01);

const clamped = clampCamera({ tx: 40, ty: -10, scale: 1 }, { width: 100, height: 80 }, { minX: 0, minY: 0, maxX: 200, maxY: 50 });
assert.equal(clamped.tx + 0, 0);
assert.equal(clamped.ty, 15);

const limits = cameraScaleLimits(4, 0.5);
assert.ok(limits.min < 0.5);
assert.ok(limits.max > 4);

const square: ViewDiagram = {
  width: 200,
  height: 200,
  planes: [
    {
      id: "facet",
      pitch: "9/12",
      pitchRise: 9,
      sqFt: 240,
      points: [
        { x: 10, y: 10 },
        { x: 110, y: 10 },
        { x: 110, y: 90 },
        { x: 10, y: 90 },
      ],
    },
  ],
  edges: [
    { kind: "eave", feet: 40, points: [{ x: 10, y: 90 }, { x: 110, y: 90 }] },
    { kind: "rake", feet: 6, points: [{ x: 10, y: 10 }, { x: 10, y: 28 }] },
  ],
};

const edgeHit = hitTestRoof(square, { x: 60, y: 91 }, 3);
assert.equal(edgeHit?.type, "edge");
if (edgeHit?.type === "edge") assert.equal(edgeHit.kind, "eave");
const planeHit = hitTestRoof(square, { x: 40, y: 40 }, 2);
assert.equal(planeHit?.type, "plane");
if (planeHit?.type === "plane") {
  assert.equal(planeHit.pitch, "9/12");
  assert.equal(planeHit.sqFt, 240);
}
assert.equal(hitTestRoof(square, { x: 180, y: 180 }, 2), null);

const zoomedOut = layoutRoofLabels({ diagram: square, scale: 1, hideLabels: false });
assert.ok(zoomedOut.some((label) => label.text === "40'"));
assert.equal(zoomedOut.some((label) => label.text === "6'"), false);
const zoomedIn = layoutRoofLabels({ diagram: square, scale: 4, hideLabels: false });
assert.ok(zoomedIn.some((label) => label.text === "6'"));
assert.equal(layoutRoofLabels({ diagram: square, scale: 4, hideLabels: true }).length, 0);

const piled: ViewDiagram = {
  width: 400,
  height: 400,
  planes: [
    {
      id: "a",
      pitch: "9/12",
      pitchRise: 9,
      sqFt: 100,
      points: [
        { x: 10, y: 10 },
        { x: 200, y: 10 },
        { x: 200, y: 200 },
        { x: 10, y: 200 },
      ],
    },
    {
      id: "b",
      pitch: "4/12",
      pitchRise: 4,
      sqFt: 100,
      points: [
        { x: 10, y: 10 },
        { x: 200, y: 10 },
        { x: 200, y: 200 },
        { x: 10, y: 200 },
      ],
    },
  ],
  edges: [],
};
const separated = layoutRoofLabels({ diagram: piled, scale: 2, hideLabels: false });
assert.equal(separated.length, 1);
const forced = layoutRoofLabels({
  diagram: square,
  scale: 1,
  hideLabels: false,
  pinnedKeys: new Set(["edge:1"]),
});
assert.ok(forced.some((label) => label.text === "6'"));

const anchors = structureAnchors(
  [
    { id: "h", name: "house", included: true, isMain: true, roofFound: true, squares: 28 },
    { id: "g", name: "garage", included: true, isMain: false, roofFound: true, squares: 8 },
    { id: "shed", name: "shed", included: false, isMain: false, roofFound: true, squares: 3 },
  ],
  wide,
);
assert.equal(anchors.length, 2);
assert.ok((anchors.find((item) => item.id === "h")?.x ?? 0) < 660);
assert.ok((anchors.find((item) => item.id === "g")?.x ?? 0) > 700);
assert.equal(
  structureAnchors([{ id: "h", name: "house", included: true, isMain: true, roofFound: true, squares: 28 }], wide).length,
  0,
);

console.log("roof diagram view test passed");
