import { headingDelta } from './tracking-sample';
interface Marker { getLngLat: () => { lng: number; lat: number }; getRotation: () => number; setLngLat: (value: [number, number]) => unknown; setRotation: (value: number) => unknown }
/** Visual interpolation only between confirmed GPS endpoints. No extrapolation. */
export function moveConfirmedMarker(marker: Marker, to: [number, number], duration: number, heading: number | null, complete?: () => void, onFrame?: (position: [number, number], rotation: number, progress: number) => void): () => void {
  const from = marker.getLngLat(); const angle = marker.getRotation(); const turn = heading === null ? 0 : headingDelta(angle, heading);
  const start = performance.now(); let raf: number | null = null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frame = (now: number) => {
    const t = duration <= 0 || reduced ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
    const position: [number, number] = [from.lng + (to[0] - from.lng) * t, from.lat + (to[1] - from.lat) * t];
    const rotation = angle + turn * t;
    marker.setLngLat(position);
    if (heading !== null) marker.setRotation(rotation);
    onFrame?.(position, rotation, t);
    if (t < 1) raf = requestAnimationFrame(frame); else { raf = null; complete?.(); }
  };
  frame(start); return () => { if (raf !== null) cancelAnimationFrame(raf); };
}