import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import type { NavigationRoute, Position } from '@/lib/navigation/model';
import { drawNavigationRoute, ROUTE_SOURCE, ROUTE_LINE, ROUTE_CASING, ROUTE_COMPLETED_LINE, validPosition } from '@/lib/navigation/map-route';
import { moveConfirmedMarker } from '@/lib/marker-motion';
import { animationDuration } from '@/lib/tracking-sample';
import { navigationPadding, navigationZoom, navigationCameraFollows } from '@/lib/navigation/camera';
import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface NavigationMapProps {
  route: NavigationRoute | null;
  position: Position | null;
  target: Position | null;
  heading: number | null;
  speed?: number | null;
  capturedAt?: number | null;
  stale?: boolean;
  follow: boolean;
  centerRequest: number;
  /** Incremented to show the whole remaining route. */
  overviewRequest: number;
  /** Called when the driver pans, zooms or rotates by hand. */
  onUserMove?: () => void;
}

/** Top-down truck in the brand colors; points "up" so rotation equals heading. */
function truckElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-label', 'Seu caminhão');
  el.className = 'text-brand';
  el.innerHTML = `<svg width="26" height="40" viewBox="0 0 26 40" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))" aria-hidden="true">
    <rect x="3" y="12" width="20" height="26" rx="2" fill="hsl(222 60% 18%)" stroke="white" stroke-width="1.5"/>
    <rect x="4" y="2" width="18" height="11" rx="4" fill="currentColor" stroke="white" stroke-width="1.5"/>
    <rect x="7" y="4" width="12" height="3.5" rx="1" fill="white" opacity=".85"/>
  </svg>`;
  return el;
}

export default function NavigationMap(props: NavigationMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const latest = useRef(props); latest.current = props;
  const fitted = useRef<NavigationRoute | null>(null);
  const driverRef = useRef<mapboxgl.Marker | null>(null);
  const targetRef = useRef<mapboxgl.Marker | null>(null);
  const cancelMotion = useRef<(() => void) | null>(null);
  const previousCapture = useRef<number | null>(null);
  const lastCenter = useRef(0);
  const lastOverview = useRef(0);
  const gesturing = useRef(false);
  const pendingDraw = useRef(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const colors = useRef<HTMLSpanElement>(null);
  const completedColor = useRef<HTMLSpanElement>(null);

  function pauseFollow() {
    gesturing.current = true;
    mapRef.current?.stop();
    latest.current.onUserMove?.();
  }
  function changeZoom(direction: 'in' | 'out') {
    const map = mapRef.current;
    if (!map) return;
    // SDK zoom buttons do not always emit originalEvent. Pause explicitly
    // before zooming so GPS animation cannot overwrite the driver's choice.
    pauseFollow();
    if (direction === 'in') map.zoomIn({ duration: 250 });
    else map.zoomOut({ duration: 250 });
  }

  function mapColor(cssColor: string) {
    // Mapbox's color parser does not support the design system's OKLCH values.
    const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Conversão de cor indisponível.');
    context.fillStyle = cssColor; context.fillRect(0, 0, 1, 1);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
  }
  function padding(following = false) {
    const height = container.current?.clientHeight ?? 800;
    const topPanel = document.querySelector('[data-navigation-top]')?.getBoundingClientRect();
    const bottomPanel = document.querySelector('[data-navigation-bottom]')?.getBoundingClientRect();
    return navigationPadding(height, topPanel?.bottom ?? 130, bottomPanel?.height ?? 120, following);
  }
  /** Glide the truck to the new fix instead of jumping. */
  function moveTruck(to: Position, heading: number | null) {
    const marker = driverRef.current;
    if (!marker) return;
    const captured = latest.current.capturedAt ?? Date.now();
    if (previousCapture.current !== null && captured <= previousCapture.current) return;
    cancelMotion.current?.();
    const map = mapRef.current;
    const fromZoom = map?.getZoom() ?? 17;
    const toZoom = navigationZoom(latest.current.speed ?? null);
    if (navigationCameraFollows(latest.current.follow, gesturing.current)) map?.stop();
    cancelMotion.current = moveConfirmedMarker(marker, to, animationDuration(previousCapture.current, captured, latest.current.stale), heading, undefined, (center, bearing, progress) => {
      // One clock for truck and camera. Never predict positions beyond a GPS fix.
      if (map && navigationCameraFollows(latest.current.follow, gesturing.current) && !latest.current.stale) map.jumpTo({ center, bearing: heading === null ? map.getBearing() : bearing, zoom: fromZoom + (toZoom - fromZoom) * progress, pitch: 50, padding: padding(true) });
    });
    previousCapture.current = captured;
  }
  function overview(map: mapboxgl.Map, route: NavigationRoute, position: Position | null) {
    const bounds = new mapboxgl.LngLatBounds();
    route.geometry.coordinates.forEach(coord => bounds.extend([coord[0], coord[1]]));
    if (position) bounds.extend(position);
    map.fitBounds(bounds, { padding: padding(), maxZoom: 16, pitch: 0, bearing: 0, duration: 600 });
  }
  function updateMap(forceFit = false) {
    const map = mapRef.current;
    if (!map) return;
    // New map tiles can be loading while the style and navigation layers are
    // usable. Do not discard a GPS fix just because the camera changed zoom.
    if (!map.isStyleLoaded() && !map.getLayer(ROUTE_LINE)) { pendingDraw.current = true; return; }
    const { route, position, target, heading, follow, centerRequest, overviewRequest } = latest.current;
    if (route && colors.current && completedColor.current) {
      try {
        pendingDraw.current = !drawNavigationRoute(map, route, {
          line: mapColor(getComputedStyle(colors.current).color),
          casing: mapColor(getComputedStyle(colors.current).backgroundColor),
          completed: mapColor(getComputedStyle(completedColor.current).color),
        }, position);
        setMapError(null);
      } catch { setMapError('A geometria da rota é inválida. Recalcule para tentar novamente.'); return; }
    } else {
      const source = map.getSource(ROUTE_SOURCE) as mapboxgl.GeoJSONSource | undefined;
      source?.setData({ type: 'FeatureCollection', features: [] });
      fitted.current = null;
    }
    if (target && validPosition(target)) {
      if (!targetRef.current) { const el = document.createElement('div'); el.className = 'h-5 w-5 rounded-full border-4 border-background bg-destructive shadow-lg'; targetRef.current = new mapboxgl.Marker({ element: el }).setLngLat(target).addTo(map); }
      else targetRef.current.setLngLat(target);
    } else { targetRef.current?.remove(); targetRef.current = null; }
    const moved = !!driverRef.current && !!position && (latest.current.capturedAt ?? Date.now()) > (previousCapture.current ?? 0);
    if (position && validPosition(position)) {
      if (!driverRef.current) {
        driverRef.current = new mapboxgl.Marker({ element: truckElement(), rotationAlignment: 'map', pitchAlignment: 'map', rotation: heading ?? 0 }).setLngLat(position).addTo(map);
        previousCapture.current = latest.current.capturedAt ?? Date.now();
      }
      else moveTruck(position, heading);
    }
    // Camera: overview on a new route or explicit request; follow only while
    // following. When the driver moved the map by hand, keep their view.
    const overviewAsked = overviewRequest !== lastOverview.current; lastOverview.current = overviewRequest;
    const centerAsked = centerRequest !== lastCenter.current; lastCenter.current = centerRequest;
    if (overviewAsked && route) { overview(map, route, position); fitted.current = route; }
    else if ((navigationCameraFollows(follow, gesturing.current) || centerAsked) && position) {
      const newRoute = fitted.current !== route;
      if (!moved || centerAsked || newRoute) map.easeTo({ center: position, zoom: navigationZoom(latest.current.speed ?? null), pitch: 50, bearing: heading ?? map.getBearing(), duration: 700, easing: t => t, padding: padding(true) });
      fitted.current = route;
    } else if (route && (fitted.current !== route || forceFit)) { overview(map, route, position); fitted.current = route; }
    else if (!route && target && forceFit) map.easeTo({ center: target, zoom: 14, duration: 500 });
  }
  const updateRef = useRef(updateMap); updateRef.current = updateMap;

  useEffect(() => {
    const token = import.meta.env.VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN;
    if (!container.current || !token) { setMapError('Mapa indisponível: conexão Mapbox não configurada.'); return; }
    let map: mapboxgl.Map;
    try { map = new mapboxgl.Map({ container: container.current, accessToken: token, style: 'mapbox://styles/mapbox/streets-v12', ...(latest.current.target || latest.current.position ? { center: latest.current.target ?? latest.current.position ?? undefined, zoom: 14 } : {}) }); }
    catch { setMapError('Não foi possível iniciar o mapa. Verifique o suporte gráfico do navegador.'); return; }
    mapRef.current = map;
    const redraw = () => { fitted.current = null; updateRef.current(true); };
    // style.load can precede isStyleLoaded(); retry at idle only when layers are missing.
    const restore = () => { if (latest.current.route && (!map.getLayer(ROUTE_LINE) || !map.getLayer(ROUTE_CASING) || !map.getLayer(ROUTE_COMPLETED_LINE))) redraw(); else if (pendingDraw.current) updateRef.current(); };
    const failure = (event: mapboxgl.ErrorEvent) => { setMapError(`Falha ao carregar o mapa: ${event.error.message}`); };
    // Only gestures carry originalEvent; programmatic camera moves do not.
    const manual = (event: object) => { if ('originalEvent' in event && event.originalEvent) pauseFollow(); };
    const resize = () => { map.resize(); updateRef.current(); };
    map.on('load', redraw); map.on('style.load', redraw); map.on('idle', restore); map.on('error', failure);
    map.on('dragstart', manual); map.on('zoomstart', manual); map.on('rotatestart', manual); map.on('pitchstart', manual);
    const observer = new ResizeObserver(resize); observer.observe(container.current);
    const panels = new ResizeObserver(() => {
      const panel = document.querySelector('[data-navigation-bottom]');
      container.current?.closest('main')?.style.setProperty('--navigation-panel-height', `${panel?.getBoundingClientRect().height ?? 180}px`);
      updateRef.current();
    });
    document.querySelectorAll('[data-navigation-top], [data-navigation-bottom]').forEach(panel => panels.observe(panel));
    return () => {
      observer.disconnect();
      panels.disconnect();
      cancelMotion.current?.();
      map.off('load', redraw); map.off('style.load', redraw); map.off('idle', restore); map.off('error', failure);
      map.off('dragstart', manual); map.off('zoomstart', manual); map.off('rotatestart', manual); map.off('pitchstart', manual);
      driverRef.current?.remove(); targetRef.current?.remove(); driverRef.current = null; targetRef.current = null;
      map.remove(); mapRef.current = null;
    };
  }, []);
  // Only an explicit return to following unlocks the camera, never a GPS fix.
  useEffect(() => { if (props.follow) gesturing.current = false; }, [props.follow, props.centerRequest]);
  useEffect(() => { if (props.stale) { cancelMotion.current?.(); mapRef.current?.stop(); } updateRef.current(); }, [props.position?.[0], props.position?.[1], props.target?.[0], props.target?.[1], props.heading, props.speed, props.capturedAt, props.stale, props.follow, props.centerRequest, props.overviewRequest, props.route]);
  return <div className="absolute inset-0" aria-label="Mapa de navegação Mapbox"><span ref={colors} className="hidden text-brand bg-background" /><span ref={completedColor} className="hidden text-muted-foreground" /><div ref={container} className="h-full w-full touch-none" />
    <div role="group" aria-label="Zoom do mapa" className="absolute left-3 top-[42%] z-10 flex flex-col gap-1 rounded-2xl border border-border bg-background p-1 text-foreground shadow-lg">
      <Button size="icon" variant="ghost" className="h-11 w-11 rounded-xl" aria-label="Aproximar mapa" onClick={() => changeZoom('in')}><Plus className="h-6 w-6" /></Button>
      <Button size="icon" variant="ghost" className="h-11 w-11 rounded-xl" aria-label="Afastar mapa" onClick={() => changeZoom('out')}><Minus className="h-6 w-6" /></Button>
    </div>
    {mapError && <div role="alert" className="absolute inset-x-3 top-1/3 z-20 rounded-lg bg-background/95 p-3 text-sm text-destructive">{mapError}</div>}</div>;
}
