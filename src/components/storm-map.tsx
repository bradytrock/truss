"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { HailBlipCard, HailHoverChip } from "@/components/storm-popup/hail-blip-card";
import { JobPinPopup, type StormJobPin } from "@/components/storm-popup/job-pin-popup";
import { CommandMapLegend, CommandMapTimeline } from "@/components/command-map-chrome";
import { clusterJobPins, crewMapLabel, PROJECT_MAP_CENTER, type CrewFreshness } from "@/lib/project-map";
import { alertDrawRank, alertPaint } from "@/lib/weather/alerts";
import { hailBin } from "@/lib/weather/hail";
import type { OutlookArea, StormReport, WeatherAlert } from "@/lib/weather/types";
import {
  hailAtPoint,
  hoverChip,
  hoverReadout,
  popupPanDelta,
  toPopupHit,
  type HailPopupHit,
  type HoverChip,
} from "@/lib/weather/hail-point";
import type { HailStorm } from "@/lib/weather/sample-storms";
import { RADAR_ATTRIBUTION, RADAR_EMPTY_TILE, RADAR_MAX_NATIVE_ZOOM, RADAR_OPACITY, radarFrames } from "@/lib/weather-radar";

const PAD_TOP = 112;
const PAD_BOTTOM = 72;

type MapCrewMarker = {
  staffId: string;
  name: string;
  lat: number;
  lng: number;
  freshness: CrewFreshness;
  updatedLabel: string;
};

const NO_STORMS: HailStorm[] = [];
const NO_HIDDEN: string[] = [];
const NO_OUTLOOKS: OutlookArea[] = [];
const NO_ALERTS: WeatherAlert[] = [];
const NO_REPORTS: StormReport[] = [];
const NO_CREW: MapCrewMarker[] = [];

type OpenPopup =
  | { kind: "hail"; lat: number; lng: number; hits: HailPopupHit[]; hiddenCount: number }
  | { kind: "job"; id: string };

type MapHover = {
  x: number;
  y: number;
  text: string;
  coords: string;
  chip: HoverChip;
  pending: boolean;
};

export function StormMap({
  pins,
  showRadar,
  focusId,
  rotation,
  onDropLead,
  onLogVisit,
  outlooks = NO_OUTLOOKS,
  alerts = NO_ALERTS,
  reports = NO_REPORTS,
  showHail = true,
  showOutlook = false,
  showWarnings = true,
  showPins = true,
  crew = NO_CREW,
  showCrew = false,
  selectedStaffId = null,
  onSelectCrew,
  embedded = false,
  fitTo = "storms",
  fitKey = "",
  liveStorms,
  swathNote = "",
  swathReady = false,
  fullscreen = false,
  onPopupChange,
  radarSite = "NEXRAD",
  hiddenStormIds,
  focusPoint = null,
  onRadarFrame,
}: {
  pins: StormJobPin[];
  showRadar: boolean;
  focusId?: string | null;
  rotation?: { url: string; bounds: { west: number; south: number; east: number; north: number } } | null;
  onDropLead: (lat: number, lng: number) => Promise<void>;
  onLogVisit: (jobId: string) => Promise<void>;
  outlooks?: OutlookArea[];
  alerts?: WeatherAlert[];
  reports?: StormReport[];
  showHail?: boolean;
  showOutlook?: boolean;
  /** County watches and warning polygons. Independent of the SPC outlook. */
  showWarnings?: boolean;
  showPins?: boolean;
  crew?: MapCrewMarker[];
  showCrew?: boolean;
  selectedStaffId?: string | null;
  onSelectCrew?: (id: string) => void;
  /** Field map: no "Storm Map" title, fit to jobs instead of swaths. */
  embedded?: boolean;
  fitTo?: "storms" | "pins";
  fitKey?: string;
  /** NOAA MRMS polygons for the jobs on screen. Sample storms are never drawn. */
  liveStorms?: HailStorm[];
  swathNote?: string;
  swathReady?: boolean;
  fullscreen?: boolean;
  onPopupChange?: (open: boolean) => void;
  radarSite?: string;
  /** Storms the desk has hidden. */
  hiddenStormIds?: string[];
  focusPoint?: { key: string; lat: number; lng: number } | null;
  onRadarFrame?: (frame: { label: string; minutesAgo: number }) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const ignoreUntil = useRef(0);
  const moveAt = useRef(0);
  const showHailRef = useRef(showHail);
  const fitToRef = useRef(fitTo);
  const embeddedRef = useRef(embedded);
  const onSelectCrewRef = useRef(onSelectCrew);
  const hiddenRef = useRef<string[]>([]);
  const stormsRef = useRef<HailStorm[]>([]);
  const pinsRef = useRef<StormJobPin[]>([]);
  const swathReadyRef = useRef(swathReady);
  const onPopupChangeRef = useRef(onPopupChange);
  const onRadarFrameRef = useRef(onRadarFrame);
  const lookupRef = useRef<(lat: number, lng: number) => void>(() => undefined);
  const radarFramesMemo = useMemo(() => radarFrames(), []);
  const [frameIndex, setFrameIndex] = useState(radarFramesMemo.length - 1);
  const [radarPlaying, setRadarPlaying] = useState(
    () => typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const frameIndexRef = useRef(frameIndex);
  const hidden = hiddenStormIds ?? NO_HIDDEN;
  const [zoom, setZoom] = useState(9);
  const [hover, setHover] = useState<MapHover | null>(null);
  const [popup, setPopup] = useState<OpenPopup | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [logging, setLogging] = useState(false);
  const storms = liveStorms ?? NO_STORMS;
  const anchor = useMemo(() => {
    if (!popup) return null;
    if (popup.kind === "job") return pinPoint(pins, popup.id);
    return { lat: popup.lat, lng: popup.lng };
  }, [pins, popup]);
  const anchorKey = anchor ? `${anchor.lat.toFixed(5)},${anchor.lng.toFixed(5)}` : "";
  const placeRef = useRef<() => void>(() => undefined);
  const pannedKey = useRef("");
  const fittedSource = useRef("");
  const fittedFocus = useRef<string | null>(null);
  const fitKeyRef = useRef<string | null>(null);
  const anchorRef = useRef(anchor);

  function arm() {
    ignoreUntil.current = Date.now() + 450;
  }

  const lookupHail = useCallback((lat: number, lng: number) => {
    return hailAtPoint(stormsRef.current, lat, lng, {
      jobs: pinsRef.current.map((pin) => ({ lat: pin.lat, lng: pin.lng })),
    }).map(toPopupHit);
  }, []);

  const openAt = useCallback((lat: number, lng: number) => {
    if (!showHailRef.current || !swathReadyRef.current) return;
    const hits = lookupHail(lat, lng);
    const hiddenNow = new Set(hiddenRef.current);
    const visible = hits.filter((hit) => !hiddenNow.has(hit.stormId));
    if (!visible.length) {
      setPopup(null);
      return;
    }
    setPopup({ kind: "hail", lat, lng, hits: visible, hiddenCount: hits.length - visible.length });
  }, [lookupHail]);

  useLayoutEffect(() => {
    showHailRef.current = showHail;
    fitToRef.current = fitTo;
    embeddedRef.current = embedded;
    onSelectCrewRef.current = onSelectCrew;
    onPopupChangeRef.current = onPopupChange;
    onRadarFrameRef.current = onRadarFrame;
    frameIndexRef.current = frameIndex;
    hiddenRef.current = hidden;
    stormsRef.current = storms;
    pinsRef.current = pins;
    swathReadyRef.current = swathReady;
    anchorRef.current = anchor;
    lookupRef.current = openAt;
    placeRef.current = () => {
      const map = mapRef.current;
      const node = popupRef.current;
      const current = anchorRef.current;
      if (!map || !current) return;
      const point = map.latLngToContainerPoint([current.lat, current.lng]);
      const size = map.getSize();
      const width = node?.offsetWidth ?? Math.min(300, size.x - 48);
      const height = node?.offsetHeight ?? 220;
      const padTop = embeddedRef.current ? 88 : PAD_TOP;
      let left = point.x - width / 2;
      let top = point.y - height - 18;
      if (top < padTop) top = point.y + 16;
      left = Math.max(12, Math.min(left, size.x - width - 12));
      const next = { left: Math.round(left), top: Math.round(top) };
      setPos((currentPos) => (currentPos && currentPos.left === next.left && currentPos.top === next.top ? currentPos : next));
    };
  }, [anchor, embedded, fitTo, frameIndex, hidden, onPopupChange, onRadarFrame, onSelectCrew, openAt, pins, showHail, storms, swathReady]);

  useEffect(() => {
    onPopupChangeRef.current?.(Boolean(popup));
  }, [popup]);

  useEffect(() => {
    if (!el.current || mapRef.current) return;
    const map = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(
      fitToRef.current === "pins" ? [PROJECT_MAP_CENTER.lat, PROJECT_MAP_CENTER.lng] : [32.9, -97.15],
      fitToRef.current === "pins" ? 8 : 9,
    );
    L.control.zoom({ position: embeddedRef.current ? "bottomright" : "topright" }).addTo(map);
    if (embeddedRef.current) {
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        attribution: "Tiles &copy; Esri",
        maxNativeZoom: 16,
        maxZoom: 18,
      }).addTo(map);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
        maxNativeZoom: 16,
        maxZoom: 18,
      }).addTo(map);
    } else {
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(map);
    }
    const swathPane = map.createPane("swath");
    swathPane.style.zIndex = "340";
    swathPane.style.pointerEvents = "none";
    const outlookPane = map.createPane("outlook");
    outlookPane.style.zIndex = "345";
    outlookPane.style.pointerEvents = "none";
    const alertPane = map.createPane("alerts");
    alertPane.style.zIndex = "360";
    alertPane.style.pointerEvents = "none";
    const radarPane = map.createPane("radar");
    radarPane.style.zIndex = "350";
    radarPane.style.pointerEvents = "none";
    mapRef.current = map;
    const onZoom = () => setZoom(map.getZoom());
    const onMove = () => placeRef.current();
    const onClick = (event: L.LeafletMouseEvent) => {
      if (Date.now() < ignoreUntil.current) return;
      const target = event.originalEvent.target;
      if (target instanceof Node && popupRef.current?.contains(target)) return;
      lookupRef.current(event.latlng.lat, event.latlng.lng);
    };
    const onHover = (event: L.LeafletMouseEvent) => {
      const now = Date.now();
      if (now - moveAt.current < 70) return;
      moveAt.current = now;
      const visibleStorms = stormsRef.current.filter((storm) => !hiddenRef.current.includes(storm.id));
      const hits = hailAtPoint(visibleStorms, event.latlng.lat, event.latlng.lng);
      const text = hoverReadout(hits);
      const chip = hoverChip(hits);
      const coords = `${event.latlng.lat.toFixed(4)}, ${event.latlng.lng.toFixed(4)}`;
      const pending = !swathReadyRef.current;
      const x = Math.round(event.containerPoint.x);
      const y = Math.round(event.containerPoint.y);
      setHover((current) => {
        if (
          current &&
          current.x === x &&
          current.y === y &&
          current.text === text &&
          current.coords === coords &&
          current.pending === pending &&
          sameChip(current.chip, chip)
        ) {
          return current;
        }
        return { x, y, text, coords, chip, pending };
      });
    };
    map.on("zoomend", onZoom);
    map.on("move", onMove);
    map.on("click", onClick);
    map.on("mousemove", onHover);
    map.on("mouseout", () => setHover(null));
    const initial = stormsRef.current.flatMap((storm) => storm.track.map((pair) => [pair[1], pair[0]] as L.LatLngTuple));
    if (fitToRef.current === "storms" && initial.length) map.fitBounds(L.latLngBounds(initial), { padding: [64, 64], maxZoom: 10, animate: false });
    const resize = () => map.invalidateSize();
    const timer = window.setTimeout(resize, 80);
    const observed = el.current;
    const observer = new ResizeObserver(resize);
    if (observed) observer.observe(observed);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitTo !== "storms" || fittedSource.current === "live") return;
    const points = storms.flatMap((storm) => storm.track.map((pair) => [pair[1], pair[0]] as L.LatLngTuple));
    if (!points.length) return;
    fittedSource.current = "live";
    map.fitBounds(L.latLngBounds(points), { padding: [64, 64], maxZoom: 10, animate: false });
  }, [fitTo, storms]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showHail) return;
    const group = L.layerGroup().addTo(map);
    const features = storms
      .filter((storm) => !hidden.includes(storm.id))
      .flatMap((storm) =>
        [...storm.bands]
          .sort((a, b) => a.sizeIn - b.sizeIn)
          .map((band) => ({
            type: "Feature" as const,
            properties: { sizeIn: band.sizeIn },
            geometry: band.geometry,
          })),
      );
    if (features.length) {
      const collection: GeoJSON.FeatureCollection = { type: "FeatureCollection", features };
      L.geoJSON(collection, {
        pane: "swath",
        interactive: false,
        style: (feature) => {
          const size = Number(feature?.properties?.sizeIn);
          const color = hailBin(size)?.color ?? "#dc2626";
          return { color, weight: 0.6, opacity: 0.55, fillColor: color, fillOpacity: 0.42 };
        },
      }).addTo(group);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [showHail, storms, hidden]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showPins) return;
    const group = L.layerGroup().addTo(map);
    const pinBorder = "#181818";
    const clusters = clusterJobPins(
      pins.map((pin) => ({ id: pin.id, lat: pin.lat, lng: pin.lng })),
      zoom,
    );
    for (const cluster of clusters) {
      const members = pins.filter((pin) => cluster.jobIds.includes(pin.id));
      if (members.length > 1) {
        const icon = L.divIcon({
          className: "project-map-cluster",
          iconSize: [36, 36],
          iconAnchor: [18, 18],
          html: `<button type="button" class="project-map-cluster-btn" aria-label="${members.length} jobs">${members.length}</button>`,
        });
        const marker = L.marker([cluster.lat, cluster.lng], { icon, zIndexOffset: 200 });
        marker.on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          ignoreUntil.current = Date.now() + 450;
          const bounds = L.latLngBounds(members.map((pin) => [pin.lat, pin.lng] as L.LatLngTuple));
          map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
        });
        marker.addTo(group);
        continue;
      }
      const pin = members[0];
      if (!pin) continue;
      const selected = popup?.kind === "job" && popup.id === pin.id;
      const icon = L.divIcon({
        className: "project-map-pin",
        iconSize: [18, 18],
        iconAnchor: [9, 9],
          html: `<button type="button" aria-label="${escapeAttr(pin.code || pin.name)}" style="width:18px;height:18px;border-radius:999px;border:${selected ? `3px solid ${pinBorder}` : "2px solid #fff"};background:${pin.color};box-shadow:0 1px 4px rgba(0,0,0,.45);cursor:pointer"></button>`,
      });
      const marker = L.marker([pin.lat, pin.lng], { icon, zIndexOffset: selected ? 400 : 100 });
      marker.on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        ignoreUntil.current = Date.now() + 450;
        setPopup({ kind: "job", id: pin.id });
      });
      marker.addTo(group);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [pins, popup, showPins, zoom]);

  const rotationUrl = rotation?.url ?? null;
  const rotationSouth = rotation?.bounds.south;
  const rotationWest = rotation?.bounds.west;
  const rotationNorth = rotation?.bounds.north;
  const rotationEast = rotation?.bounds.east;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !rotationUrl || rotationSouth == null || rotationWest == null || rotationNorth == null || rotationEast == null) return;
    const layer = L.imageOverlay(rotationUrl, [[rotationSouth, rotationWest], [rotationNorth, rotationEast]], {
      pane: "swath",
      opacity: 0.7,
      interactive: false,
    }).addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [rotationEast, rotationNorth, rotationSouth, rotationUrl, rotationWest]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showOutlook) return;
    const group = L.layerGroup().addTo(map);
    if (outlooks.length) {
      const collection: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: outlooks.map((area) => ({
          type: "Feature",
          properties: area,
          geometry: area.geometry,
        })),
      };
      L.geoJSON(collection, {
        pane: "outlook",
        interactive: false,
        style: (feature) => {
          const area = feature?.properties as OutlookArea | undefined;
          return {
            color: area?.stroke || "#92400e",
            weight: area?.product === "sigHail" ? 2 : 1.5,
            fillColor: area?.fill || "#f59e0b",
            fillOpacity: area?.product === "sigHail" ? 0.22 : 0.16,
            dashArray: area?.product === "sigHail" ? "4 3" : undefined,
          };
        },
      }).addTo(group);
    }
    for (const report of reports) {
      const hail = report.kind === "hail";
      L.circleMarker([report.lat, report.lng], {
        radius: hail ? 5 : 4,
        color: "#181818",
        weight: 1,
        fillColor: hail ? "#7e22ce" : report.kind === "tornado" ? "#7f1d1d" : "#2563eb",
        fillOpacity: 0.9,
        interactive: false,
      }).addTo(group);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [outlooks, reports, showOutlook]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showWarnings) return;
    const group = L.layerGroup().addTo(map);
    const features = alerts
      .flatMap((alert) => (alert.geometry ? [{ type: "Feature" as const, properties: alert, geometry: alert.geometry }] : []))
      .sort((a, b) => alertDrawRank(a.properties) - alertDrawRank(b.properties));
    if (features.length) {
      const warnings: GeoJSON.FeatureCollection = { type: "FeatureCollection", features };
      L.geoJSON(warnings, {
        pane: "alerts",
        interactive: false,
        style: (feature) => {
          const alert = feature?.properties as WeatherAlert | undefined;
          const paint = alertPaint(alert ?? { event: "" });
          return {
            color: paint.stroke,
            weight: paint.weight,
            opacity: 0.95,
            fillColor: paint.fill,
            fillOpacity: paint.fillOpacity,
            dashArray: paint.dash,
          };
        },
      }).addTo(group);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [alerts, showWarnings]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showCrew || !crew.length) return;
    const group = L.layerGroup().addTo(map);
    for (const person of crew) {
      const selected = person.staffId === selectedStaffId;
      const live = person.freshness === "live";
      const label = crewMapLabel(person.name);
      const width = Math.min(168, Math.max(72, label.length * 8 + 28));
      const icon = L.divIcon({
        className: "project-map-crew",
        iconSize: [width, 28],
        iconAnchor: [width / 2, 14],
        html: `<button type="button" class="project-map-crew-pill${live ? " is-live" : ""}${selected ? " is-selected" : ""}" aria-label="${escapeAttr(person.name)}">${escapeHtml(label)}</button>`,
      });
      const marker = L.marker([person.lat, person.lng], { icon, zIndexOffset: selected ? 800 : 600 });
      marker.on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        ignoreUntil.current = Date.now() + 450;
        onSelectCrewRef.current?.(person.staffId);
      });
      marker.bindTooltip(`${person.name} · ${person.updatedLabel}`, { direction: "top", offset: [0, -14] });
      marker.addTo(group);
    }
    return () => {
      map.removeLayer(group);
    };
  }, [crew, selectedStaffId, showCrew]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitTo !== "pins") return;
    if (fitKeyRef.current === fitKey) return;
    fitKeyRef.current = fitKey;
    const points: L.LatLngTuple[] = [];
    if (showPins) {
      for (const pin of pins) points.push([pin.lat, pin.lng]);
    }
    if (showCrew) {
      for (const person of crew) points.push([person.lat, person.lng]);
    }
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 12, animate: false });
    else map.setView([PROJECT_MAP_CENTER.lat, PROJECT_MAP_CENTER.lng], 8, { animate: false });
  }, [crew, fitKey, fitTo, pins, showCrew, showPins]);

  const radarLayers = useRef<L.TileLayer[]>([]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !showRadar) return;
    const layers = radarFramesMemo.map((frame, index) => {
      const layer = L.tileLayer(frame.url, {
        pane: "radar",
        opacity: 0,
        maxZoom: 19,
        maxNativeZoom: RADAR_MAX_NATIVE_ZOOM,
        errorTileUrl: RADAR_EMPTY_TILE,
        ...(index === radarFramesMemo.length - 1 ? { attribution: RADAR_ATTRIBUTION } : {}),
      });
      layer.addTo(map);
      return layer;
    });
    radarLayers.current = layers;
    const shown = Math.min(frameIndexRef.current, layers.length - 1);
    layers[shown]?.setOpacity(RADAR_OPACITY);
    return () => {
      radarLayers.current = [];
      for (const layer of layers) map.removeLayer(layer);
    };
  }, [radarFramesMemo, showRadar]);

  useEffect(() => {
    const layers = radarLayers.current;
    if (!showRadar || !layers.length) return;
    const shown = Math.min(frameIndex, layers.length - 1);
    layers.forEach((layer, index) => layer.setOpacity(index === shown ? RADAR_OPACITY : 0));
  }, [frameIndex, showRadar]);

  useEffect(() => {
    if (!showRadar || !radarPlaying) return;
    const hold = radarFramesMemo[frameIndex]?.holdMs ?? 800;
    const timer = window.setTimeout(() => {
      setFrameIndex((current) => (current + 1) % radarFramesMemo.length);
    }, hold);
    return () => window.clearTimeout(timer);
  }, [frameIndex, radarFramesMemo, radarPlaying, showRadar]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => map.invalidateSize(), 60);
    return () => window.clearTimeout(timer);
  }, [fullscreen]);

  useLayoutEffect(() => {
    const map = mapRef.current;
    const node = popupRef.current;
    const current = anchorRef.current;
    const key = popup && current ? `${popup.kind}:${anchorKey}` : "";
    if (!map || !node || !current || !key) return;
    if (pannedKey.current !== key) {
      pannedKey.current = key;
      const point = map.latLngToContainerPoint([current.lat, current.lng]);
      const size = map.getSize();
      const delta = popupPanDelta({
        x: point.x,
        y: point.y,
        mapWidth: size.x,
        mapHeight: size.y,
        popupWidth: node.offsetWidth,
        popupHeight: node.offsetHeight,
        padTop: embeddedRef.current ? 88 : PAD_TOP,
        padBottom: embeddedRef.current ? 96 : PAD_BOTTOM,
        padX: 16,
      });
      if (delta.x || delta.y) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        map.panBy([delta.x, delta.y], { animate: !reduce });
      }
    }
    placeRef.current();
    const observer = new ResizeObserver(() => placeRef.current());
    observer.observe(node);
    return () => observer.disconnect();
  }, [popup, anchorKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPopup(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!focusId) {
      fittedFocus.current = null;
      return;
    }
    const pin = pins.find((item) => item.id === focusId);
    if (!map || !pin || fittedFocus.current === focusId) return;
    fittedFocus.current = focusId;
    map.flyTo([pin.lat, pin.lng], Math.max(map.getZoom(), fitTo === "pins" ? 14 : 12), { duration: 0.45 });
  }, [fitTo, focusId, pins]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    map.flyTo([focusPoint.lat, focusPoint.lng], Math.max(map.getZoom(), 10), { duration: 0.45 });
  }, [focusPoint]);

  useEffect(() => {
    const frame = radarFramesMemo[frameIndex];
    if (!frame) return;
    onRadarFrameRef.current?.({ label: frame.label, minutesAgo: frame.minutesAgo });
  }, [frameIndex, radarFramesMemo]);

  const job = popup?.kind === "job" ? pins.find((pin) => pin.id === popup.id) : undefined;
  const selectFrame = (index: number) => {
    setRadarPlaying(false);
    setFrameIndex(index);
  };

  return (
    <div className={`relative z-0 h-full min-h-0 w-full ${embedded ? `bg-[#efece6] command-map${fullscreen ? " command-map-full" : ""}` : "storm-map-leaflet bg-[#0e1116] text-white"}`}>
      {/* Leaflet owns this node's class list after mount; a changing className would wipe
          leaflet-container and collapse every tile to zero width. Keep it constant. */}
      <div ref={el} className="project-map-leaflet h-full min-h-0 w-full" />
      {embedded ? (
        <>
          {swathNote ? <p className="sr-only">{swathNote}</p> : null}
          <CommandMapLegend
            showHail={showHail}
            showRadar={showRadar}
            className="pointer-events-none absolute top-[4.75rem] right-3 z-20 hidden md:block"
          />
          {showRadar ? (
            <CommandMapTimeline
              frames={radarFramesMemo}
              frameIndex={frameIndex}
              playing={radarPlaying}
              radarSite={radarSite}
              fullscreen={fullscreen}
              onSelectFrame={selectFrame}
              onTogglePlaying={() => setRadarPlaying((current) => !current)}
            />
          ) : null}
          {showHail && hover && !popup ? (
            <div className="pointer-events-none absolute z-30" style={{ left: hover.x, top: hover.y }} aria-live="polite">
              <div className={`absolute left-1/2 -translate-x-1/2 ${hover.y > 72 ? "bottom-3.5" : "top-3.5"}`}>
                <HailHoverChip chip={hover.chip} pending={hover.pending} />
              </div>
              <span className="absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#181818] shadow-[0_1px_3px_rgba(0,0,0,0.35)]" />
            </div>
          ) : null}
        </>
      ) : (
        <DeskReadout hover={hover} />
      )}
      {popup && anchor ? (
        <div ref={popupRef} className="absolute z-30" style={{ left: pos?.left ?? 16, top: pos?.top ?? 120 }}>
          {popup.kind === "job" && job ? (
            <JobPinPopup
              key={job.id}
              pin={job}
              logging={logging}
              onClose={() => setPopup(null)}
              onInteract={arm}
              onLogVisit={() => {
                setLogging(true);
                void onLogVisit(job.id)
                  .catch(() => undefined)
                  .finally(() => setLogging(false));
              }}
              lookupHail={lookupHail}
            />
          ) : null}
          {popup.kind === "hail" ? (
            <HailBlipCard
              lat={popup.lat}
              lng={popup.lng}
              hits={popup.hits}
              hiddenCount={popup.hiddenCount}
              pins={pins}
              dropping={dropping}
              onClose={() => setPopup(null)}
              onInteract={arm}
              onOpenJob={(id) => setPopup({ kind: "job", id })}
              onDropLead={() => {
                setDropping(true);
                void onDropLead(popup.lat, popup.lng)
                  .then(() => setPopup(null))
                  .catch(() => undefined)
                  .finally(() => setDropping(false));
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function sameChip(left: HoverChip, right: HoverChip) {
  if (left.kind !== right.kind) return false;
  if (left.kind === "clear" || right.kind === "clear") return true;
  return left.inches === right.inches && left.date === right.date && left.color === right.color;
}

function DeskReadout({ hover }: { hover: MapHover | null }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[calc(100%-1.5rem)] rounded-full bg-[#121826]/95 px-3 py-1.5 text-xs text-white shadow-lg" aria-live="polite">
      <span className="text-white/85">{hover?.text ?? "No hail here"}</span>
      {hover ? <span className="ml-2 text-white/50">{hover.coords}</span> : null}
    </div>
  );
}

function pinPoint(pins: StormJobPin[], id: string) {
  const pin = pins.find((item) => item.id === id);
  return pin ? { lat: pin.lat, lng: pin.lng } : null;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === "&") return "&amp;";
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    if (ch === '"') return "&quot;";
    return "&#39;";
  });
}

function escapeAttr(value: string) {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === "&") return "&amp;";
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    if (ch === '"') return "&quot;";
    return "&#39;";
  });
}
