/** Client-safe parcel geometry helpers. */

export function pointInParcelRing(point: { lat: number; lng: number }, ring: Array<{ lat: number; lng: number }>) {
  if (ring.length < 3) return null;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[i]!;
    const b = ring[j]!;
    const intersect =
      a.lng > point.lng !== b.lng > point.lng &&
      point.lat < ((b.lat - a.lat) * (point.lng - a.lng)) / (b.lng - a.lng + Number.EPSILON) + a.lat;
    if (intersect) inside = !inside;
  }
  return inside;
}
