"use client";

/**
 * Pan and zoom the dated measurement snapshot.
 * The roof is drawn in that photo's pixel space, so the image and the SVG
 * share one transform and stay locked together. Live Leaflet tiles are a
 * different picture than this imagery date, so they stay on the order and
 * storm maps.
 */

import { LocateFixed, Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { formatMeasureDate, straightenDiagramLine, type RoofDiagram } from "@/lib/solar-roof";
import {
  cameraScaleLimits,
  centroid,
  clampCamera,
  diagramFitKey,
  edgeKindLabel,
  fitCamera,
  frameSize,
  hitTestRoof,
  imageFrame,
  layoutRoofLabels,
  pinchCamera,
  polylineMidpoint,
  roofFitBounds,
  structureAnchors,
  zoomCamera,
  type Camera,
  type DiagramEdgeKind,
  type DiagramPoint,
  type PlacedLabel,
  type RoofHit,
  type StructureAnchor,
  type ViewDiagram,
} from "@/lib/roof-diagram-view";
import { cn } from "@/lib/utils";

const EDGE_COLOR: Record<DiagramEdgeKind, string> = {
  ridge: "#dc2626",
  hip: "#f97316",
  valley: "#3b82f6",
  eave: "#22c55e",
  rake: "#a855f7",
  step_flashing: "#737373",
  flashing: "#ca8a04",
};

const LEGEND: DiagramEdgeKind[] = ["ridge", "hip", "valley", "eave", "rake", "step_flashing", "flashing"];
const FIT_PAD = 28;

export type RoofMapStructure = {
  id: string;
  name: string;
  included: boolean;
  isMain: boolean;
  roofFound: boolean;
  squares: number | null;
  imageUrl: string;
  diagram: RoofDiagram | null;
};

type Selection =
  | { kind: "edge"; index: number }
  | { kind: "plane"; id: string }
  | { kind: "structure"; id: string };

type Drag = { id: number; startX: number; startY: number; origin: Camera; moved: boolean };
type Pinch = { startDist: number; origin: Camera; startMidX: number; startMidY: number };

function hitKey(hit: RoofHit | null) {
  if (!hit) return "";
  return hit.type === "edge" ? `edge:${hit.index}` : `plane:${hit.id}`;
}

function asView(diagram: RoofDiagram): ViewDiagram {
  return diagram;
}

function hasGeometry(diagram: RoofDiagram | null | undefined): diagram is RoofDiagram {
  return Boolean(diagram && (diagram.planes.length > 0 || diagram.edges.length > 0));
}

function formatFeet(feet: number) {
  const rounded = Math.round(feet * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded} ft` : `${rounded.toFixed(1)} ft`;
}

function formatSquares(value: number) {
  return `${value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} sq`;
}

function strokePx(state: "idle" | "hover" | "selected", scale: number) {
  const px = state === "selected" ? 5 : state === "hover" ? 3.75 : 2.5;
  return px / Math.max(scale, 0.05);
}

export function RoofDiagramViewer({
  imageUrl,
  diagram,
  hideLabels,
  imageryDate,
  predatesLabel,
  predatesKind,
  structures = [],
  onToggleLabels,
}: {
  imageUrl: string;
  diagram: RoofDiagram;
  hideLabels: boolean;
  imageryDate: string | null;
  predatesLabel: string;
  predatesKind: string;
  structures?: RoofMapStructure[];
  onToggleLabels: () => void;
}) {
  const measurementKey = diagramFitKey(asView(diagram), imageUrl, "");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [seenKey, setSeenKey] = useState(measurementKey);
  if (seenKey !== measurementKey) {
    setSeenKey(measurementKey);
    setActiveId(null);
  }

  const included = structures.filter((item) => item.included);
  const active = activeId ? included.find((item) => item.id === activeId) : undefined;
  const activeDiagram = hasGeometry(active?.diagram) ? active.diagram : null;
  const displayedDiagram = activeDiagram ?? diagram;
  const displayedImage = activeDiagram ? active?.imageUrl || "" : imageUrl;
  const view = asView({
    ...displayedDiagram,
    edges: displayedDiagram.edges.map((edge) => ({ ...edge, points: straightenDiagramLine(edge.points) })),
  });
  const [planView, setPlanView] = useState(true);
  const size = frameSize(view);
  const anchors = activeDiagram ? [] : structureAnchors(included, asView(diagram));
  const fitKey = diagramFitKey(view, displayedImage, activeId ?? "");

  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(imageFrame(view));
  const limitsRef = useRef({ min: 0.05, max: 12 });
  const fitRef = useRef<Camera | null>(null);
  const adjustedRef = useRef(false);
  const cameraRef = useRef<Camera>({ tx: 0, ty: 0, scale: 1 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<Drag | null>(null);
  const pinchRef = useRef<Pinch | null>(null);
  const gestureBaseRef = useRef<Camera | null>(null);

  const [camera, setCamera] = useState<Camera>({ tx: 0, ty: 0, scale: 1 });
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<RoofHit | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [canHover, setCanHover] = useState(false);
  const [failedUrl, setFailedUrl] = useState("");

  const publish = useCallback((next: Camera, userAdjusted: boolean) => {
    const node = viewportRef.current;
    const box = node ? { width: node.clientWidth, height: node.clientHeight } : { width: 0, height: 0 };
    const clamped = box.width > 1 ? clampCamera(next, box, frameRef.current) : next;
    cameraRef.current = clamped;
    if (userAdjusted) adjustedRef.current = true;
    setCamera(clamped);
  }, []);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, factor: number) => {
      const node = viewportRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      publish(
        zoomCamera(cameraRef.current, { sx: clientX - rect.left, sy: clientY - rect.top }, factor, limitsRef.current),
        true,
      );
    },
    [publish],
  );

  const zoomCenter = useCallback(
    (factor: number) => {
      const node = viewportRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    },
    [zoomAt],
  );

  const fitNow = useCallback(() => {
    const fitted = fitRef.current;
    if (!fitted) return;
    adjustedRef.current = false;
    cameraRef.current = fitted;
    setCamera(fitted);
  }, []);

  useLayoutEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const frame = imageFrame(view);
    const bounds = roofFitBounds(view);
    frameRef.current = frame;
    let cancelled = false;
    const apply = (reset: boolean) => {
      if (cancelled) return;
      const box = { width: node.clientWidth, height: node.clientHeight };
      setViewport((current) => (current.width === box.width && current.height === box.height ? current : box));
      if (box.width < 2 || box.height < 2) return;
      const fitted = clampCamera(fitCamera(box, bounds, FIT_PAD), box, frame);
      fitRef.current = fitted;
      limitsRef.current = cameraScaleLimits(fitted.scale, fitCamera(box, frame, 0).scale);
      if (reset || !adjustedRef.current) {
        adjustedRef.current = false;
        cameraRef.current = fitted;
        setCamera(fitted);
      } else {
        setCamera((current) => {
          const clamped = clampCamera(current, box, frame);
          cameraRef.current = clamped;
          return clamped;
        });
      }
    };
    adjustedRef.current = false;
    setSelection(null);
    setHover(null);
    apply(true);
    const observer = new ResizeObserver(() => apply(false));
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
    // fitKey is a hash of the snapshot. Bounds are derived from that same render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  useEffect(() => {
    const media = window.matchMedia("(hover: hover) and (pointer: fine)");
    const apply = () => setCanHover(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * rect.height : event.deltaY;
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0015));
      zoomAt(event.clientX, event.clientY, factor);
    };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gestureBaseRef.current = cameraRef.current;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const scale = (event as Event & { scale?: number }).scale;
      const base = gestureBaseRef.current;
      if (!scale || !base || pointersRef.current.size >= 2) return;
      const rect = node.getBoundingClientRect();
      publish(
        zoomCamera(base, { sx: rect.width / 2, sy: rect.height / 2 }, scale, limitsRef.current),
        true,
      );
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("gesturestart", onGestureStart, { passive: false });
    node.addEventListener("gesturechange", onGestureChange, { passive: false });
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("gesturestart", onGestureStart);
      node.removeEventListener("gesturechange", onGestureChange);
    };
  }, [publish, zoomAt]);

  const maxRise = Math.max(1, ...view.planes.map((plane) => plane.pitchRise), 1);
  const pinnedKeys = new Set<string>();
  if (selection?.kind === "edge") pinnedKeys.add(`edge:${selection.index}`);
  if (selection?.kind === "plane") pinnedKeys.add(`plane:${selection.id}`);
  const labels = layoutRoofLabels({ diagram: view, scale: camera.scale, hideLabels, pinnedKeys });

  const selectedStructure = selection?.kind === "structure" ? included.find((item) => item.id === selection.id) : undefined;
  const anchorPoint = selectionAnchor(view, selection, anchors);
  const imageFailed = Boolean(displayedImage) && failedUrl === displayedImage;

  function framePoints(points: DiagramPoint[]) {
    const node = viewportRef.current;
    if (!node || points.length < 2) return;
    const box = { width: node.clientWidth, height: node.clientHeight };
    const focus = roofFitBounds({
      width: size.width,
      height: size.height,
      planes: [{ id: "focus", pitch: "", pitchRise: 0, sqFt: 0, points }],
      edges: [],
    });
    publish(fitCamera(box, focus, FIT_PAD), true);
  }

  function selectHit(hit: RoofHit | null) {
    if (!hit) {
      setSelection(null);
      return;
    }
    setSelection(hit.type === "edge" ? { kind: "edge", index: hit.index } : { kind: "plane", id: hit.id });
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("button, [role='dialog']")) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    viewportRef.current?.focus({ preventScroll: true });
    if (pointersRef.current.size >= 2) {
      const pair = firstPair(pointersRef.current);
      if (pair) {
        pinchRef.current = {
          startDist: Math.max(1, Math.hypot(pair.a.x - pair.b.x, pair.a.y - pair.b.y)),
          origin: cameraRef.current,
          startMidX: (pair.a.x + pair.b.x) / 2,
          startMidY: (pair.a.y + pair.b.y) / 2,
        };
      }
      dragRef.current = null;
      return;
    }
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: cameraRef.current,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      const pair = firstPair(pointersRef.current);
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!pair || !rect) return;
      const dist = Math.max(1, Math.hypot(pair.a.x - pair.b.x, pair.a.y - pair.b.y));
      publish(
        pinchCamera(
          pinch.origin,
          { sx: pinch.startMidX - rect.left, sy: pinch.startMidY - rect.top },
          { sx: (pair.a.x + pair.b.x) / 2 - rect.left, sy: (pair.a.y + pair.b.y) / 2 - rect.top },
          dist / pinch.startDist,
          limitsRef.current,
        ),
        true,
      );
      return;
    }
    const drag = dragRef.current;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      publish({ ...drag.origin, tx: drag.origin.tx + dx, ty: drag.origin.ty + dy }, true);
      return;
    }
    if (event.target instanceof Element && event.target.closest("button, [role='dialog']")) {
      setHover(null);
      return;
    }
    if (!canHover || event.pointerType !== "mouse") return;
    const point = toDiagram(event.clientX, event.clientY);
    const hit = hitTestRoof(view, point, 12 / Math.max(cameraRef.current.scale, 0.05));
    setHover((current) => (hitKey(current) === hitKey(hit) ? current : hit));
  }

  function endPointer(event: PointerEvent<HTMLDivElement>, allowClick: boolean) {
    const drag = dragRef.current;
    const tapped = allowClick && drag?.id === event.pointerId && !drag.moved;
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (drag?.id === event.pointerId) dragRef.current = null;
    if (pointersRef.current.size === 1) {
      const entry = [...pointersRef.current.entries()][0];
      if (entry) {
        dragRef.current = {
          id: entry[0],
          startX: entry[1].x,
          startY: entry[1].y,
          origin: cameraRef.current,
          moved: true,
        };
      }
    }
    if (!tapped) return;
    const point = toDiagram(event.clientX, event.clientY);
    const slop = (event.pointerType === "touch" ? 26 : 16) / Math.max(cameraRef.current.scale, 0.05);
    selectHit(hitTestRoof(view, point, slop));
    setHover(null);
  }

  function toDiagram(clientX: number, clientY: number) {
    const node = viewportRef.current;
    const cam = cameraRef.current;
    if (!node || !(cam.scale > 0)) return { x: 0, y: 0 };
    const rect = node.getBoundingClientRect();
    return { x: (clientX - rect.left - cam.tx) / cam.scale, y: (clientY - rect.top - cam.ty) / cam.scale };
  }

  function selectLabel(label: PlacedLabel) {
    if (label.kind === "edge") {
      const index = Number(label.key.slice("edge:".length));
      if (Number.isInteger(index)) setSelection({ kind: "edge", index });
      return;
    }
    setSelection({ kind: "plane", id: label.key.slice("plane:".length) });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      setSelection(null);
      setHover(null);
      return;
    }
    if (event.target instanceof Element && event.target.closest("button")) return;
    const step = Math.max(24, Math.min(viewport.width || 240, viewport.height || 240) * 0.12);
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomCenter(1.25);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomCenter(1 / 1.25);
    } else if (event.key === "0") {
      event.preventDefault();
      fitNow();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      publish({ ...cameraRef.current, tx: cameraRef.current.tx + step, ty: cameraRef.current.ty }, true);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      publish({ ...cameraRef.current, tx: cameraRef.current.tx - step, ty: cameraRef.current.ty }, true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      publish({ ...cameraRef.current, tx: cameraRef.current.tx, ty: cameraRef.current.ty + step }, true);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      publish({ ...cameraRef.current, tx: cameraRef.current.tx, ty: cameraRef.current.ty - step }, true);
    }
  }

  function openStructure(structure: RoofMapStructure) {
    if (hasGeometry(structure.diagram)) {
      setActiveId(structure.id);
      setSelection(null);
      setHover(null);
      return;
    }
    const anchor = anchors.find((item) => item.id === structure.id);
    if (!anchor) return;
    setSelection({ kind: "structure", id: structure.id });
    const points = asView(diagram).planes.filter((plane) => plane.id.startsWith(`${structure.name}:`)).flatMap((plane) => plane.points);
    framePoints(points);
  }

  const multi = included.length > 1;
  const popoverStyle = anchorPoint && viewport.width > 0 ? detailStyle(anchorPoint, camera, viewport) : null;

  return (
    <div>
      <div
        ref={viewportRef}
        data-roof-map
        role="application"
        tabIndex={0}
        aria-label="Roof map. Drag to pan, scroll or pinch to zoom. Keys: plus, minus, arrows, 0 to fit, escape to clear."
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => endPointer(event, true)}
        onPointerCancel={(event) => endPointer(event, false)}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button, [role='dialog']")) return;
          event.preventDefault();
          zoomAt(event.clientX, event.clientY, 1.6);
        }}
        className={cn(
          "relative h-[min(72vw,26rem)] w-full min-h-64 touch-none overflow-hidden rounded-xl select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-[28rem]",
          planView ? "bg-[#f4f7fb]" : "bg-[#1c3a2a]",
          hover ? "cursor-pointer" : "cursor-grab active:cursor-grabbing",
        )}
      >
        <div
          className="pointer-events-none absolute top-0 left-0 origin-top-left"
          style={{
            width: size.width,
            height: size.height,
            transformOrigin: "0 0",
            transform: `translate(${camera.tx}px, ${camera.ty}px) scale(${camera.scale})`,
            ["--inv-scale" as string]: String(1 / Math.max(camera.scale, 0.05)),
          }}
        >
          {displayedImage && !imageFailed && !planView ? (
            // The aerial is the measurement background. Next/Image would require remote patterns for every storage host.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayedImage}
              alt="Satellite view of the roof"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full max-w-none object-fill"
              onError={() => setFailedUrl(displayedImage)}
            />
          ) : null}
          <svg
            viewBox={`0 0 ${size.width} ${size.height}`}
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            aria-hidden
          >
            {view.planes.map((plane, index) => {
              const state = planeState(plane.id, hover, selection, selectedStructure?.name);
              return (
                <polygon
                  key={`${plane.id}-${index}`}
                  points={plane.points.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill={planView ? planFill(plane.pitchRise, maxRise, state) : planeFill(plane.pitchRise, maxRise, state)}
                  stroke={state === "idle" ? (planView ? "#334155" : "none") : "#facc15"}
                  strokeWidth={state === "idle" ? (planView ? 1.15 / Math.max(camera.scale, 0.05) : 0) : strokePx(state, camera.scale)}
                  strokeLinejoin="round"
                />
              );
            })}
            {view.edges.map((edge, index) => {
              const state = edgeState(index, hover, selection);
              const points = edge.points.map((point) => `${point.x},${point.y}`).join(" ");
              const color = EDGE_COLOR[edge.kind];
              return (
                <g key={`${edge.kind}-${index}`}>
                  {state === "idle" ? null : (
                    <polyline
                      points={points}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={strokePx(state, camera.scale) + 2.2 / Math.max(camera.scale, 0.05)}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}
                  <polyline
                    points={points}
                    fill="none"
                    stroke={color}
                    strokeWidth={strokePx(state, camera.scale)}
                    strokeDasharray={edge.kind === "flashing" || edge.kind === "step_flashing" ? `${4 / Math.max(camera.scale, 0.05)} ${3 / Math.max(camera.scale, 0.05)}` : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
          </svg>
          {hideLabels
            ? null
            : labels.map((label) => (
                <button
                  key={label.key}
                  type="button"
                  className="pointer-events-auto absolute z-10 rounded-md bg-neutral-950/90 px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white shadow"
                  style={{
                    left: label.x,
                    top: label.y,
                    transform: "translate(-50%, -50%) scale(var(--inv-scale))",
                  }}
                  aria-label={label.kind === "edge" ? `${label.text} edge` : `${label.text} pitch`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    selectLabel(label);
                  }}
                >
                  {label.text}
                </button>
              ))}
          {anchors.map((anchor, index) => (
            <button
              key={anchor.id}
              type="button"
                className={cn(
                "pointer-events-auto absolute z-20 flex size-6 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow",
                anchor.isMain ? "bg-red-700" : "bg-blue-700",
                selection?.kind === "structure" && selection.id === anchor.id && "ring-2 ring-yellow-300",
              )}
              style={{
                left: anchor.x,
                top: anchor.y,
                transform: "translate(-50%, -50%) scale(var(--inv-scale))",
              }}
              aria-label={`${anchor.name} pin`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                const points = asView(diagram)
                  .planes.filter((plane) => plane.id.startsWith(`${anchor.name}:`))
                  .flatMap((plane) => plane.points);
                setSelection({ kind: "structure", id: anchor.id });
                framePoints(points);
              }}
            >
              {index + 1}
            </button>
          ))}
        </div>

        <div className="pointer-events-none absolute top-3 left-3 z-20 flex max-w-[calc(100%-7.5rem)] flex-wrap gap-1.5">
          {imageryDate ? (
            <span className="rounded-full bg-neutral-950/80 px-2 py-1 text-[11px] font-medium text-white">
              Imagery {formatMeasureDate(imageryDate)}
            </span>
          ) : null}
          {predatesLabel ? (
            <span className="rounded-full bg-amber-200 px-2 py-1 text-[11px] font-medium text-amber-950">
              Predates {formatMeasureDate(predatesLabel, false)} {predatesKind}
            </span>
          ) : null}
        </div>
        <div className="absolute top-3 right-3 z-20 flex gap-1.5">
          <button
            type="button"
            className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-900 shadow"
            onClick={() => setPlanView((value) => !value)}
          >
            {planView ? "Aerial" : "Plan"}
          </button>
          <button
            type="button"
            className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-900 shadow"
            onClick={onToggleLabels}
          >
            {hideLabels ? "Show labels" : "Hide labels"}
          </button>
        </div>
        {planView ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-col items-center text-[10px] font-semibold text-slate-700">
            <span className="block h-0 w-0 border-x-[5px] border-b-[12px] border-x-transparent border-b-slate-700" />
            <span>N</span>
          </div>
        ) : null}
        <div className="absolute right-2 bottom-2 z-20 flex flex-col gap-1">
          <MapButton label="Zoom in" onClick={() => zoomCenter(1.25)}>
            <Plus />
          </MapButton>
          <MapButton label="Zoom out" onClick={() => zoomCenter(1 / 1.25)}>
            <Minus />
          </MapButton>
          <MapButton label="Fit roof" onClick={fitNow}>
            <LocateFixed />
          </MapButton>
        </div>

        {selection && popoverStyle ? (
          <div
            role="dialog"
            aria-label="Roof feature"
            className="absolute z-30 rounded-lg border border-border bg-popover p-2.5 text-popover-foreground shadow-lg"
            style={popoverStyle}
          >
            <button
              type="button"
              className="absolute top-1.5 right-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground"
              aria-label="Clear selection"
              onClick={() => setSelection(null)}
            >
              <X className="size-3.5" />
            </button>
            <DetailBody
              diagram={view}
              selection={selection}
              structure={selectedStructure}
              onOpenStructure={openStructure}
            />
          </div>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        {multi ? (
          <span className="inline-flex flex-wrap gap-1">
            <StructureChip active={activeId === null} onClick={() => setActiveId(null)}>
              All
            </StructureChip>
            {included.map((structure) => (
              <StructureChip key={structure.id} active={activeId === structure.id} onClick={() => openStructure(structure)}>
                {structure.name}
              </StructureChip>
            ))}
          </span>
        ) : null}
        {LEGEND.filter((kind) => (kind !== "step_flashing" && kind !== "flashing") || view.edges.some((edge) => edge.kind === kind)).map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: EDGE_COLOR[kind] }} />
            {edgeKindLabel(kind)}
          </span>
        ))}
        <span className="sm:ml-auto">{planView ? "Roof plan" : "Facet shade = pitch"}</span>
      </div>
    </div>
  );
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-md border border-black/10 bg-white text-neutral-900 shadow hover:bg-neutral-100 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

function StructureChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2 py-0.5 text-[11px] font-medium",
        active
          ? "border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900"
          : "border-border bg-background text-muted-foreground",
      )}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

function DetailBody({
  diagram,
  selection,
  structure,
  onOpenStructure,
}: {
  diagram: ViewDiagram;
  selection: Selection;
  structure: RoofMapStructure | undefined;
  onOpenStructure: (structure: RoofMapStructure) => void;
}) {
  if (selection.kind === "edge") {
    const edge = diagram.edges[selection.index];
    if (!edge) return null;
    return (
      <div className="pr-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <span className="size-2.5 rounded-full" style={{ background: EDGE_COLOR[edge.kind] }} />
          {edgeKindLabel(edge.kind)}
        </p>
        <p className="mt-0.5 text-sm tabular-nums">{formatFeet(edge.feet)}</p>
      </div>
    );
  }
  if (selection.kind === "plane") {
    const plane = diagram.planes.find((item) => item.id === selection.id);
    if (!plane) return null;
    const owner = structureName(plane.id, diagram);
    return (
      <div className="pr-4">
        <p className="text-sm font-semibold">Facet{owner ? ` · ${owner}` : ""}</p>
        <p className="mt-0.5 text-sm">{plane.pitch} pitch</p>
        <p className="text-sm text-muted-foreground tabular-nums">{plane.sqFt.toLocaleString("en-US")} sq ft</p>
      </div>
    );
  }
  if (!structure) return null;
  return (
    <div className="pr-4">
      <p className="text-sm font-semibold">{structure.name}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {structure.isMain ? "Main structure" : "Additional structure"}
        {structure.squares != null ? ` · ${formatSquares(structure.squares)}` : ""}
      </p>
      {structure.roofFound ? null : <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Check pin — it may be off the roof.</p>}
      {hasGeometry(structure.diagram) ? (
        <button type="button" className="mt-1.5 text-xs font-medium text-red-700 dark:text-red-300" onClick={() => onOpenStructure(structure)}>
          Show this roof
        </button>
      ) : null}
    </div>
  );
}

function structureName(planeId: string, diagram: ViewDiagram) {
  const index = planeId.indexOf(":");
  if (index <= 0) return "";
  const name = planeId.slice(0, index);
  const owned = diagram.planes.some((plane) => plane.id.startsWith(`${name}:`));
  return owned ? name : "";
}

function planeState(
  id: string,
  hover: RoofHit | null,
  selection: Selection | null,
  structureNameSelected: string | undefined,
): "idle" | "hover" | "selected" {
  if (selection?.kind === "plane" && selection.id === id) return "selected";
  if (structureNameSelected && id.startsWith(`${structureNameSelected}:`)) return "selected";
  if (hover?.type === "plane" && hover.id === id) return "hover";
  return "idle";
}

function edgeState(index: number, hover: RoofHit | null, selection: Selection | null): "idle" | "hover" | "selected" {
  if (selection?.kind === "edge" && selection.index === index) return "selected";
  if (hover?.type === "edge" && hover.index === index) return "hover";
  return "idle";
}

function planFill(rise: number, maxRise: number, state: "idle" | "hover" | "selected") {
  if (state === "selected") return "rgba(250, 204, 21, 0.62)";
  if (state === "hover") return "rgba(186, 230, 253, 0.95)";
  const t = Math.min(1, rise / Math.max(1, maxRise));
  const blue = Math.round(232 - t * 36);
  return `rgb(${blue - 18}, ${blue - 6}, ${blue})`;
}

function planeFill(rise: number, maxRise: number, state: "idle" | "hover" | "selected") {
  if (state === "selected") return "rgba(250, 204, 21, 0.55)";
  if (state === "hover") return "rgba(250, 204, 21, 0.38)";
  const alpha = 0.35 + (rise / Math.max(1, maxRise)) * 0.4;
  return `rgba(120, 53, 15, ${alpha.toFixed(3)})`;
}

function selectionAnchor(diagram: ViewDiagram, selection: Selection | null, anchors: StructureAnchor[]) {
  if (!selection) return null;
  if (selection.kind === "edge") {
    const edge = diagram.edges[selection.index];
    return edge && edge.points.length ? polylineMidpoint(edge.points) : null;
  }
  if (selection.kind === "plane") {
    const plane = diagram.planes.find((item) => item.id === selection.id);
    return plane && plane.points.length ? centroid(plane.points) : null;
  }
  const anchor = anchors.find((item) => item.id === selection.id);
  return anchor ? { x: anchor.x, y: anchor.y } : null;
}

function detailStyle(anchor: DiagramPoint, camera: Camera, viewport: { width: number; height: number }): CSSProperties {
  if (viewport.width < 520) return { left: 8, right: 52, bottom: 8 };
  const width = 200;
  const sx = anchor.x * camera.scale + camera.tx;
  const sy = anchor.y * camera.scale + camera.ty;
  return {
    width,
    left: Math.min(Math.max(8, sx + 12), Math.max(8, viewport.width - width - 52)),
    top: Math.min(Math.max(8, sy + 12), Math.max(8, viewport.height - 132)),
  };
}

function firstPair(pointers: Map<number, { x: number; y: number }>) {
  const points = [...pointers.values()];
  const a = points[0];
  const b = points[1];
  if (!a || !b) return null;
  return { a, b };
}
