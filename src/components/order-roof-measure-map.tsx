"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MeasurementStructurePin } from "@/lib/solar-structures";

const IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const STREETS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export type OrderMapMode = "satellite" | "parcel" | "street";

const MAIN_PIN = `<svg width="28" height="36" viewBox="0 0 28 36" aria-hidden="true">
  <path d="M14 34C14 34 3 21.2 3 13a11 11 0 1 1 22 0C25 21.2 14 34 14 34z" fill="#b91c1c" stroke="#fff" stroke-width="2"/>
  <circle cx="14" cy="13" r="4" fill="#fff"/>
</svg>`;

const EXTRA_PIN = `<svg width="24" height="32" viewBox="0 0 28 36" aria-hidden="true">
  <path d="M14 34C14 34 3 21.2 3 13a11 11 0 1 1 22 0C25 21.2 14 34 14 34z" fill="#1d4ed8" stroke="#fff" stroke-width="2"/>
  <circle cx="14" cy="13" r="4" fill="#fff"/>
</svg>`;

function pinIcon(main: boolean) {
  return L.divIcon({
    className: "order-roof-pin",
    iconSize: main ? [28, 36] : [24, 32],
    iconAnchor: main ? [14, 34] : [12, 30],
    html: main ? MAIN_PIN : EXTRA_PIN,
  });
}

export function OrderRoofMeasureMap({
  center,
  zoom,
  mode,
  pins,
  parcelRing,
  parcelLabel,
  placingExtra,
  streetViewUrl,
  onMapClick,
  onPinMove,
  onZoomChange,
}: {
  center: { lat: number; lng: number };
  zoom: number;
  mode: OrderMapMode;
  pins: MeasurementStructurePin[];
  parcelRing: Array<{ lat: number; lng: number }> | null;
  parcelLabel: string;
  placingExtra: boolean;
  streetViewUrl: string | null;
  onMapClick: (next: { lat: number; lng: number }) => void;
  onPinMove: (id: string, next: { lat: number; lng: number }) => void;
  onZoomChange: (zoom: number) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{ imagery?: L.TileLayer; streets?: L.TileLayer; parcel?: L.Polyline; label?: L.Marker }>({});
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const onMapClickRef = useRef(onMapClick);
  const onPinMoveRef = useRef(onPinMove);
  const onZoomChangeRef = useRef(onZoomChange);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
    onPinMoveRef.current = onPinMove;
    onZoomChangeRef.current = onZoomChange;
  }, [onMapClick, onPinMove, onZoomChange]);

  useEffect(() => {
    const node = el.current;
    if (!node || mapRef.current) return;
    const map = L.map(node, {
      zoomControl: true,
      attributionControl: true,
      maxZoom: 22,
    }).setView([center.lat, center.lng], zoom);
    const imagery = L.tileLayer(IMAGERY, {
      attribution: "Tiles &copy; Esri",
      maxZoom: 22,
      maxNativeZoom: 19,
    }).addTo(map);
    const streets = L.tileLayer(STREETS, {
      attribution: "Tiles &copy; Esri",
      maxZoom: 22,
      maxNativeZoom: 19,
    });
    layersRef.current = { imagery, streets };
    map.on("click", (event: L.LeafletMouseEvent) => {
      onMapClickRef.current({ lat: event.latlng.lat, lng: event.latlng.lng });
    });
    map.on("zoomend", () => onZoomChangeRef.current(map.getZoom()));
    mapRef.current = map;
    const markers = markersRef.current;
    const resize = () => map.invalidateSize();
    const timer = window.setTimeout(resize, 60);
    const later = window.setTimeout(resize, 280);
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(later);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markers.clear();
    };
    // Mount once; center/zoom updates happen below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const { imagery, streets } = layersRef.current;
    if (mode === "street" && streetViewUrl) return;
    if (mode === "satellite" || mode === "parcel") {
      if (streets && map.hasLayer(streets)) map.removeLayer(streets);
      if (imagery && !map.hasLayer(imagery)) imagery.addTo(map);
    } else {
      if (imagery && map.hasLayer(imagery)) map.removeLayer(imagery);
      if (streets && !map.hasLayer(streets)) streets.addTo(map);
    }
  }, [mode, streetViewUrl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const existing = layersRef.current.parcel;
    const label = layersRef.current.label;
    if (existing) {
      map.removeLayer(existing);
      layersRef.current.parcel = undefined;
    }
    if (label) {
      map.removeLayer(label);
      layersRef.current.label = undefined;
    }
    if (mode !== "parcel" || !parcelRing?.length) return;
    const latlngs = parcelRing.map((point) => L.latLng(point.lat, point.lng));
    const line = L.polyline(latlngs, {
      color: "#eab308",
      weight: 2,
      dashArray: "6 6",
      opacity: 0.95,
    }).addTo(map);
    layersRef.current.parcel = line;
    const mid = parcelRing[Math.floor(parcelRing.length / 2)] ?? parcelRing[0];
    if (mid && parcelLabel) {
      layersRef.current.label = L.marker([mid.lat, mid.lng], {
        interactive: false,
        icon: L.divIcon({
          className: "",
          html: `<span style="display:inline-block;background:#eab308;color:#1c1917;font:600 11px/1.2 system-ui,sans-serif;padding:4px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.2)">Parcel · ${parcelLabel.replace(/[<>&]/g, "")}</span>`,
          iconSize: [1, 1],
          iconAnchor: [0, 0],
        }),
      }).addTo(map);
    }
  }, [mode, parcelLabel, parcelRing]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const keep = new Set(pins.map((pin) => pin.id));
    for (const [id, marker] of markersRef.current) {
      if (keep.has(id)) continue;
      map.removeLayer(marker);
      markersRef.current.delete(id);
    }
    for (const pin of pins) {
      const existing = markersRef.current.get(pin.id);
      if (existing) {
        existing.setLatLng([pin.lat, pin.lng]);
        existing.setIcon(pinIcon(pin.isMain));
        continue;
      }
      const marker = L.marker([pin.lat, pin.lng], {
        draggable: pin.isMain || true,
        zIndexOffset: pin.isMain ? 600 : 500,
        icon: pinIcon(pin.isMain),
        title: pin.name,
      }).addTo(map);
      marker.on("dragend", () => {
        const next = marker.getLatLng();
        onPinMoveRef.current(pin.id, { lat: next.lat, lng: next.lng });
      });
      markersRef.current.set(pin.id, marker);
    }
  }, [pins]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.lat, center.lng], map.getZoom(), { animate: true });
  }, [center.lat, center.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (Math.abs(map.getZoom() - zoom) > 0.01) map.setZoom(zoom);
  }, [zoom]);

  if (mode === "street" && streetViewUrl) {
    return (
      <iframe
        title="Street View"
        src={streetViewUrl}
        className="h-full min-h-[28rem] w-full border-0"
        allow="accelerometer; gyroscope; fullscreen"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
    );
  }

  return (
    <div
      ref={el}
      className={`project-map-leaflet h-full min-h-[28rem] w-full ${placingExtra ? "cursor-crosshair" : "cursor-crosshair"}`}
      role="application"
      aria-label="Satellite map for placing roof pins"
    />
  );
}

export function reCenterMap(mapEl: HTMLElement | null, lat: number, lng: number, zoom = 20) {
  // Intentionally unused helper placeholder for callers that hold a map ref.
  void mapEl;
  void lat;
  void lng;
  void zoom;
}
