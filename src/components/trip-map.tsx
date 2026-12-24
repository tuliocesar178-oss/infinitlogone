import { useEffect, useMemo, useRef, useState } from "react";
import { moveConfirmedMarker } from '@/lib/marker-motion';
import { animationDuration } from '@/lib/tracking-sample';
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

const TOKEN = import.meta.env.VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN as
  | string
  | undefined;
if (TOKEN) mapboxgl.accessToken = TOKEN;

export type TripMapProps = {
  driver?: { lat: number; lng: number } | null;
  destination?: { lat: number; lng: number } | null;
  origin?: { lat: number; lng: number } | null;
  routeGeoJSON?: GeoJSON.LineString | null;
  className?: string;
  interactive?: boolean;
  driverLabel?: string | null;
  vehicleLabel?: string | null;
  driverHeading?: number | null;
  driverAt?: string | null;
  driverId?: string | null;
  driverStale?: boolean;
  /** Intermediate stops of a multi-stop freight, in sequence. */
  stops?: TripMapStop[];
};
export interface TripMapStop { lat: number; lng: number; number: number; kind: string; title: string; done?: boolean; }
const STOP_MARKER: Record<string, string> = { pickup: 'bg-success text-success-foreground', operational: 'bg-warning text-warning-foreground' };

function resolveRouteColor(): string {
  const element = document.createElement('span'); element.className = 'text-brand'; document.body.append(element);
  const canvas = document.createElement('canvas'); const context = canvas.getContext('2d');
  if (!context) { element.remove(); throw new Error('Cor do mapa indisponível.'); }
  context.fillStyle = getComputedStyle(element).color; element.remove(); context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data; return `rgb(${r}, ${g}, ${b})`;
}
export function TripMap({
  driver,
  destination,
  origin,
  routeGeoJSON,
  className,
  interactive = true,
  driverLabel,
  vehicleLabel,
  driverHeading, driverAt, driverId, driverStale, stops,
}: TripMapProps) {
  const stopMarkers = useRef<mapboxgl.Marker[]>([]);
  const stopsKey = (stops ?? []).map(stop => `${stop.number}:${stop.kind}:${stop.lat}:${stop.lng}:${stop.done ? 1 : 0}`).join('|');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const driverMarker = useRef<mapboxgl.Marker | null>(null);
  const destMarker = useRef<mapboxgl.Marker | null>(null);
  const originMarker = useRef<mapboxgl.Marker | null>(null);
  const cancelMotion = useRef<(() => void) | null>(null);
  const previousCapture = useRef<number | null>(null);
  const previousId = useRef(driverId);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current || !TOKEN) return;
    const center: [number, number] = driver
      ? [driver.lng, driver.lat]
      : destination
        ? [destination.lng, destination.lat]
        : [-46.6333, -23.5505];
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center,
      zoom: 11,
      interactive,
      attributionControl: false,
    });
    mapRef.current = map;
    map.on("load", () => setReady(true));
    return () => {
      cancelMotion.current?.();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // update markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (destination) {
      if (!destMarker.current) {
        destMarker.current = new mapboxgl.Marker({ element: Object.assign(document.createElement("div"), { className: "h-5 w-5 rounded-full border-2 border-background bg-destructive" }) })
          .setLngLat([destination.lng, destination.lat])
          .addTo(map);
      } else destMarker.current.setLngLat([destination.lng, destination.lat]);
    }
    if (origin) {
      if (!originMarker.current) {
        const el = document.createElement("div");
        el.className = "h-4 w-4 rounded-full border-2 border-background bg-muted-foreground shadow-sm";
        originMarker.current = new mapboxgl.Marker({ element: el })
          .setLngLat([origin.lng, origin.lat])
          .addTo(map);
      } else originMarker.current.setLngLat([origin.lng, origin.lat]);
    }
    if (driver) {
      if (!driverMarker.current) {
        const el = document.createElement("div");
        el.textContent = "🚚";
        el.className = "text-2xl drop-shadow-sm";
        const popupText = [driverLabel, vehicleLabel].filter(Boolean).join(" · ");
        driverMarker.current = new mapboxgl.Marker({ element: el, anchor: "center", rotationAlignment: "map", rotation: driverHeading ?? 0 })
          .setLngLat([driver.lng, driver.lat])
          .setPopup(popupText ? new mapboxgl.Popup({ offset: 18 }).setText(popupText) : new mapboxgl.Popup().setText("Veículo em rota"))
          .addTo(map);
        previousCapture.current = driverAt ? Date.parse(driverAt) : Date.now();
        previousId.current = driverId;
      } else {
        const marker = driverMarker.current;
        const captured = driverAt ? Date.parse(driverAt) : Date.now();
        const changed = previousId.current !== driverId;
        if (changed || previousCapture.current === null || captured > previousCapture.current) {
          cancelMotion.current?.();
          cancelMotion.current = moveConfirmedMarker(marker, [driver.lng, driver.lat], changed ? 0 : animationDuration(previousCapture.current, captured, driverStale), driverHeading ?? null);
          previousCapture.current = captured; previousId.current = driverId;
        }

      }
    }
  }, [driver?.lat, driver?.lng, destination?.lat, destination?.lng, origin?.lat, origin?.lng, ready, driverLabel, vehicleLabel, driverHeading, driverAt, driverId, driverStale]);

  // stop markers: number and type of each stop
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    stopMarkers.current.forEach(marker => marker.remove());
    stopMarkers.current = (stops ?? []).map(stop => {
      const el = document.createElement('div');
      el.textContent = String(stop.number);
      el.title = stop.title;
      el.setAttribute('aria-label', stop.title);
      el.className = `grid h-6 w-6 place-items-center rounded-full border-2 border-background text-[11px] font-bold shadow-sm ${STOP_MARKER[stop.kind] ?? 'bg-brand text-brand-foreground'} ${stop.done ? 'opacity-50' : ''}`;
      return new mapboxgl.Marker({ element: el }).setLngLat([stop.lng, stop.lat]).setPopup(new mapboxgl.Popup({ offset: 14 }).setText(stop.title)).addTo(map);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey, ready]);

  // fit bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const pts: [number, number][] = [];
    if (driver) pts.push([driver.lng, driver.lat]);
    if (destination) pts.push([destination.lng, destination.lat]);
    if (origin) pts.push([origin.lng, origin.lat]);
    for (const stop of stops ?? []) pts.push([stop.lng, stop.lat]);
    if (pts.length < 2) return;
    const bounds = pts.reduce(
      (b, p) => b.extend(p as mapboxgl.LngLatLike),
      new mapboxgl.LngLatBounds(pts[0], pts[0]),
    );
    map.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 800 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination?.lat, destination?.lng, origin?.lat, origin?.lng, ready, stopsKey]);

  // route line
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const src = map.getSource("route") as mapboxgl.GeoJSONSource | undefined;
    if (routeGeoJSON) {
      const data = {
        type: "Feature" as const,
        properties: {},
        geometry: routeGeoJSON,
      };
      if (src) src.setData(data);
      else {
        map.addSource("route", { type: "geojson", data: data });
        map.addLayer({
          id: "route",
          type: "line",
          source: "route",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": resolveRouteColor(),
            "line-width": 5,
            "line-opacity": 0.85,
          },
        });
      }
    } else if (src) {
      src.setData({ type: "FeatureCollection", features: [] });
    }
  }, [routeGeoJSON, ready]);

  if (!TOKEN) {
    return (
      <div className={className}>
        <div className="grid h-full min-h-[240px] place-items-center rounded-2xl bg-surface-2 text-sm text-muted-foreground">
          Mapbox não configurado.
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className={className} />;
}
