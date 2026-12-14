/**
 * Camera and label layout for the measurement snapshot.
 * Geometry stays in the image's pixel space. Nothing here changes squares,
 * pitches, or edge lengths.
 */

export type DiagramPoint = { x: number; y: number };

export type DiagramEdgeKind = "ridge" | "hip" | "valley" | "eave" | "rake" | "step_flashing" | "flashing";

export type ViewEdge = {
  kind: DiagramEdgeKind;
  feet: number;
  points: DiagramPoint[];
};

export type ViewPlane = {
  id: string;
  pitch: string;
  pitchRise: number;
  sqFt: number;
  azimuth?: number;
  points: DiagramPoint[];
};

export type ViewDiagram = {
  width: number;
  height: number;
  planes: ViewPlane[];
  edges: ViewEdge[];
};

export type ContentBounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type Camera = { tx: number; ty: number; scale: number };

export type RoofHit =
  | { type: "edge"; index: number; kind: DiagramEdgeKind; feet: number }
  | { type: "plane"; id: string; pitch: string; sqFt: number; azimuth: number };

export type PlacedLabel = {
  key: string;
  text: string;
  x: number;
  y: number;
  kind: "edge" | "pitch";
};

export type StructurePinInput = {
  id: string;
  name: string;
  included: boolean;
  isMain: boolean;
  roofFound: boolean;
  squares: number | null;
};

export type StructureAnchor = StructurePinInput & { x: number; y: number };

const MIN_EDGE_SCREEN_PX = 48;
const MIN_FACET_SCREEN_AREA = 2400;
const MIN_FACET_SCREEN_SIDE = 32;

export function frameSize(diagram: Pick<ViewDiagram, "width" | "height">) {
  return {
    width: diagram.width > 1 ? diagram.width : 640,
    height: diagram.height > 1 ? diagram.height : 400,
  };
}

export function imageFrame(diagram: Pick<ViewDiagram, "width" | "height">): ContentBounds {
  const size = frameSize(diagram);
  return { minX: 0, minY: 0, maxX: size.width, maxY: size.height };
}

export function diagramPoints(diagram: Pick<ViewDiagram, "planes" | "edges">): DiagramPoint[] {
  const points: DiagramPoint[] = [];
  for (const plane of diagram.planes) {
    for (const point of plane.points) {
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) points.push(point);
    }
  }
  for (const edge of diagram.edges) {
    for (const point of edge.points) {
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) points.push(point);
    }
  }
  return points;
}

/**
 * Tight bounds around the roof, with a little padding.
 * Points that fall well outside the snapshot are ignored when the image
 * already contains a roof, so a second structure stored in another photo's
 * pixel space does not pull the frame back out to the neighborhood.
 * Every cluster that does sit on this image is included.
 */
export function roofFitBounds(
  diagram: ViewDiagram,
  options?: { paddingRatio?: number; minPad?: number },
): ContentBounds {
  const frame = imageFrame(diagram);
  const paddingRatio = options?.paddingRatio ?? 0.07;
  const minPad = options?.minPad ?? 10;
  const points = diagramPoints(diagram);
  if (points.length < 2) return frame;
  const margin = 12;
  const onImage = points.filter(
    (point) =>
      point.x >= frame.minX - margin &&
      point.y >= frame.minY - margin &&
      point.x <= frame.maxX + margin &&
      point.y <= frame.maxY + margin,
  );
  const used = onImage.length >= 2 ? onImage : points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of used) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const padX = Math.max(minPad, spanX * paddingRatio);
  const padY = Math.max(minPad, spanY * paddingRatio);
  return { minX: minX - padX, minY: minY - padY, maxX: maxX + padX, maxY: maxY + padY };
}

export function fitCamera(
  viewport: { width: number; height: number },
  bounds: ContentBounds,
  paddingPx: number,
): Camera {
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const innerW = Math.max(1, viewport.width - paddingPx * 2);
  const innerH = Math.max(1, viewport.height - paddingPx * 2);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return {
    scale,
    tx: viewport.width / 2 - cx * scale,
    ty: viewport.height / 2 - cy * scale,
  };
}

export function cameraScaleLimits(fitScale: number, frameScale: number) {
  const safeFit = Number.isFinite(fitScale) && fitScale > 0 ? fitScale : 1;
  const safeFrame = Number.isFinite(frameScale) && frameScale > 0 ? frameScale : safeFit;
  const min = Math.max(0.02, Math.min(safeFit, safeFrame) * 0.92);
  const max = Math.max(min * 2, safeFit * 16, safeFrame * 28, 4);
  return { min, max };
}

function clampScale(scale: number, limits: { min: number; max: number }) {
  if (!Number.isFinite(scale) || scale <= 0) return limits.min;
  return Math.min(limits.max, Math.max(limits.min, scale));
}

/** Zoom around an anchor that stays under the same screen point. */
export function zoomCamera(
  camera: Camera,
  anchor: { sx: number; sy: number },
  factor: number,
  limits: { min: number; max: number },
): Camera {
  return pinchCamera(camera, anchor, anchor, factor, limits);
}

/**
 * Pinch: the diagram point under `startAnchor` moves to `nextAnchor`
 * while the scale multiplies by `factor`.
 */
export function pinchCamera(
  origin: Camera,
  startAnchor: { sx: number; sy: number },
  nextAnchor: { sx: number; sy: number },
  factor: number,
  limits: { min: number; max: number },
): Camera {
  const safe = origin.scale > 0 ? origin.scale : 1;
  const scale = clampScale(safe * (Number.isFinite(factor) && factor > 0 ? factor : 1), limits);
  const dx = (startAnchor.sx - origin.tx) / safe;
  const dy = (startAnchor.sy - origin.ty) / safe;
  return { scale, tx: nextAnchor.sx - dx * scale, ty: nextAnchor.sy - dy * scale };
}

/** Keep the snapshot on screen. The roof can sit against an edge, not past it into empty space. */
export function clampCamera(
  camera: Camera,
  viewport: { width: number; height: number },
  frame: ContentBounds,
): Camera {
  const scale = camera.scale > 0 ? camera.scale : 1;
  if (viewport.width <= 0 || viewport.height <= 0) return { ...camera, scale };
  const frameW = (frame.maxX - frame.minX) * scale;
  const frameH = (frame.maxY - frame.minY) * scale;
  let tx = camera.tx;
  let ty = camera.ty;
  if (frameW <= viewport.width) tx = (viewport.width - frameW) / 2 - frame.minX * scale;
  else tx = Math.min(-frame.minX * scale, Math.max(viewport.width - frame.maxX * scale, tx));
  if (frameH <= viewport.height) ty = (viewport.height - frameH) / 2 - frame.minY * scale;
  else ty = Math.min(-frame.minY * scale, Math.max(viewport.height - frame.maxY * scale, ty));
  return { tx, ty, scale };
}

export function diagramFitKey(diagram: ViewDiagram, imageUrl: string, activeId: string) {
  let hash = diagram.planes.length * 17 + diagram.edges.length;
  const points = diagramPoints(diagram);
  const step = Math.max(1, Math.floor(points.length / 8));
  for (let index = 0; index < points.length; index += step) {
    const point = points[index];
    if (!point) continue;
    hash = (Math.imul(hash, 33) + Math.round(point.x) + Math.round(point.y) * 131) | 0;
  }
  return `${imageUrl}|${diagram.width}x${diagram.height}|${activeId}|${hash}`;
}

export function centroid(points: DiagramPoint[]): DiagramPoint {
  if (!points.length) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

export function polylineLength(points: DiagramPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const next = points[index];
    if (!prev || !next) continue;
    length += Math.hypot(next.x - prev.x, next.y - prev.y);
  }
  return length;
}

export function polylineMidpoint(points: DiagramPoint[]): DiagramPoint {
  const first = points[0];
  if (!first) return { x: 0, y: 0 };
  if (points.length === 1) return first;
  const total = polylineLength(points);
  let remain = total / 2;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const next = points[index];
    if (!prev || !next) continue;
    const span = Math.hypot(next.x - prev.x, next.y - prev.y);
    if (remain <= span || index === points.length - 1) {
      const t = span === 0 ? 0 : Math.max(0, Math.min(1, remain / span));
      return { x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t };
    }
    remain -= span;
  }
  return first;
}

function edgeNormal(points: DiagramPoint[]): DiagramPoint {
  let best = 0;
  let x = 0;
  let y = -1;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const next = points[index];
    if (!prev || !next) continue;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const length = Math.hypot(dx, dy);
    if (length > best) {
      best = length;
      x = -dy / length;
      y = dx / length;
    }
  }
  return { x, y };
}

function polygonArea(points: DiagramPoint[]) {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    if (!current || !next) continue;
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function boundsOf(points: DiagramPoint[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  if (!Number.isFinite(minX)) return { w: 0, h: 0 };
  return { w: maxX - minX, h: maxY - minY };
}

export function pointInPolygon(point: DiagramPoint, polygon: DiagramPoint[]) {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if (!a || !b) continue;
    const crosses = a.y > point.y !== b.y > point.y;
    if (!crosses) continue;
    const x = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-9) + a.x;
    if (point.x < x) inside = !inside;
  }
  return inside;
}

export function distanceToPolyline(point: DiagramPoint, points: DiagramPoint[]) {
  if (!points.length) return Infinity;
  const first = points[0];
  if (points.length === 1 && first) return Math.hypot(point.x - first.x, point.y - first.y);
  let best = Infinity;
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2));
    best = Math.min(best, Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)));
  }
  return best;
}

export function hitTestRoof(diagram: ViewDiagram, point: DiagramPoint, slop: number): RoofHit | null {
  let bestEdge = -1;
  let bestDistance = slop;
  for (let index = 0; index < diagram.edges.length; index += 1) {
    const edge = diagram.edges[index];
    if (!edge || edge.points.length < 2) continue;
    const distance = distanceToPolyline(point, edge.points);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestEdge = index;
    }
  }
  if (bestEdge >= 0) {
    const edge = diagram.edges[bestEdge];
    if (edge) return { type: "edge", index: bestEdge, kind: edge.kind, feet: edge.feet };
  }
  let bestPlane: { plane: ViewPlane; area: number } | null = null;
  for (const plane of diagram.planes) {
    if (!pointInPolygon(point, plane.points)) continue;
    const area = Math.abs(polygonArea(plane.points));
    if (!bestPlane || area < bestPlane.area) bestPlane = { plane, area };
  }
  if (!bestPlane) return null;
  return {
    type: "plane",
    id: bestPlane.plane.id,
    pitch: bestPlane.plane.pitch,
    sqFt: bestPlane.plane.sqFt,
    azimuth: bestPlane.plane.azimuth ?? 0,
  };
}

export function roofLabelBox(text: string) {
  return { w: Math.max(28, Math.ceil(text.length * 6.7 + 12)), h: 18 };
}

type ScreenRect = { x: number; y: number; w: number; h: number };

function intersects(a: ScreenRect, b: ScreenRect, gap: number) {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

/**
 * Labels keep a constant screen size. Short edges drop out while zoomed out
 * and come back as their on-screen length grows. Overlaps lose to the longer
 * feature, with a small sideways nudge tried first.
 */
export function layoutRoofLabels(input: {
  diagram: ViewDiagram;
  scale: number;
  hideLabels: boolean;
  pinnedKeys?: ReadonlySet<string>;
  labelBox?: (text: string) => { w: number; h: number };
}): PlacedLabel[] {
  if (input.hideLabels || !(input.scale > 0)) return [];
  const boxFor = input.labelBox ?? roofLabelBox;
  const pinned = input.pinnedKeys ?? new Set<string>();
  type Candidate = {
    key: string;
    text: string;
    x: number;
    y: number;
    kind: "edge" | "pitch";
    priority: number;
    normal: DiagramPoint | null;
    forced: boolean;
  };
  const candidates: Candidate[] = [];
  input.diagram.edges.forEach((edge, index) => {
    if (edge.points.length < 2 || !(edge.feet > 0)) return;
    const key = `edge:${index}`;
    const screenLength = polylineLength(edge.points) * input.scale;
    const forced = pinned.has(key);
    if (!forced && screenLength < MIN_EDGE_SCREEN_PX) return;
    const mid = polylineMidpoint(edge.points);
    candidates.push({
      key,
      text: `${Math.round(edge.feet)}'`,
      x: mid.x,
      y: mid.y,
      kind: "edge",
      priority: screenLength + (forced ? 10_000 : 0),
      normal: edgeNormal(edge.points),
      forced,
    });
  });
  for (const plane of input.diagram.planes) {
    if (plane.points.length < 3) continue;
    const key = `plane:${plane.id}`;
    const screenArea = Math.abs(polygonArea(plane.points)) * input.scale * input.scale;
    const side = boundsOf(plane.points);
    const minSide = Math.min(side.w, side.h) * input.scale;
    const forced = pinned.has(key);
    if (!forced && (screenArea < MIN_FACET_SCREEN_AREA || minSide < MIN_FACET_SCREEN_SIDE)) continue;
    const center = centroid(plane.points);
    candidates.push({
      key,
      text: plane.pitch,
      x: center.x,
      y: center.y,
      kind: "pitch",
      priority: screenArea / 80 + (forced ? 10_000 : 0),
      normal: null,
      forced,
    });
  }
  candidates.sort((a, b) => b.priority - a.priority);
  const occupied: ScreenRect[] = [];
  const placed: PlacedLabel[] = [];
  for (const candidate of candidates) {
    const box = boxFor(candidate.text);
    const nudge = candidate.normal ? (box.h * 0.85) / input.scale : 0;
    const shifts = candidate.normal
      ? [
          { x: candidate.normal.x * nudge, y: candidate.normal.y * nudge },
          { x: -candidate.normal.x * nudge, y: -candidate.normal.y * nudge },
          { x: 0, y: 0 },
        ]
      : [{ x: 0, y: 0 }];
    let chosen: { x: number; y: number; rect: ScreenRect } | null = null;
    for (const shift of shifts) {
      const x = candidate.x + shift.x;
      const y = candidate.y + shift.y;
      const rect = {
        x: x * input.scale - box.w / 2,
        y: y * input.scale - box.h / 2,
        w: box.w,
        h: box.h,
      };
      if (occupied.some((other) => intersects(rect, other, 4))) continue;
      chosen = { x, y, rect };
      break;
    }
    if (!chosen && candidate.forced) {
      const rect = {
        x: candidate.x * input.scale - box.w / 2,
        y: candidate.y * input.scale - box.h / 2,
        w: box.w,
        h: box.h,
      };
      chosen = { x: candidate.x, y: candidate.y, rect };
    }
    if (!chosen) continue;
    occupied.push(chosen.rect);
    placed.push({ key: candidate.key, text: candidate.text, x: chosen.x, y: chosen.y, kind: candidate.kind });
  }
  return placed;
}

/** Numbered pins for included structures whose planes were prefixed onto this snapshot. */
export function structureAnchors(structures: StructurePinInput[], diagram: ViewDiagram): StructureAnchor[] {
  const included = structures.filter((item) => item.included);
  if (included.length < 2) return [];
  const frame = imageFrame(diagram);
  const anchors: StructureAnchor[] = [];
  for (const structure of included) {
    const prefix = `${structure.name}:`;
    const points = diagram.planes
      .filter((plane) => plane.id.startsWith(prefix))
      .flatMap((plane) => plane.points)
      .filter(
        (point) =>
          point.x >= frame.minX - 12 &&
          point.y >= frame.minY - 12 &&
          point.x <= frame.maxX + 12 &&
          point.y <= frame.maxY + 12,
      );
    if (!points.length) continue;
    const center = centroid(points);
    anchors.push({ ...structure, x: center.x, y: center.y });
  }
  return anchors.length >= 2 ? anchors : [];
}

export function edgeKindLabel(kind: DiagramEdgeKind) {
  if (kind === "step_flashing") return "Step flashing";
  if (kind === "flashing") return "Wall flashing";
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
}
