import distance from '@turf/distance';
import { point } from '@turf/helpers';
import type { Position } from './model';

export interface NavigationFix { position: Position; capturedAt: number; accuracy: number; speed: number | null; heading: number | null; }
export interface NavigationMotion { anchor: NavigationFix; heading: number | null; speed: number | null; }

/** Prefer a moving GPS course; derive it only from significant, recent movement. */
export function navigationMotion(fix: NavigationFix, previous: NavigationMotion | null): NavigationMotion {
  if (previous && fix.capturedAt <= previous.anchor.capturedAt) return previous;
  const speed = fix.speed !== null && Number.isFinite(fix.speed) && fix.speed >= 0 ? fix.speed : null;
  const course = fix.heading !== null && Number.isFinite(fix.heading) && fix.heading >= 0 && fix.heading < 360 ? fix.heading : null;
  const elapsed = previous ? (fix.capturedAt - previous.anchor.capturedAt) / 1000 : 0;
  const meters = previous ? distance(point(previous.anchor.position), point(fix.position)) * 1000 : 0;
  const significant = !!previous && elapsed > 0 && elapsed <= 15 && meters >= Math.max(8, fix.accuracy, previous.anchor.accuracy) && meters / elapsed <= 60;
  let heading = previous?.heading ?? null;
  if (course !== null && speed !== null && speed > 1 && fix.accuracy <= 50) heading = course;
  else if (significant && (speed === null || speed > 1)) {
    const [lng, lat] = previous!.anchor.position;
    const radians = Math.PI / 180;
    const delta = (fix.position[0] - lng) * radians;
    const y = Math.sin(delta) * Math.cos(fix.position[1] * radians);
    const x = Math.cos(lat * radians) * Math.sin(fix.position[1] * radians) - Math.sin(lat * radians) * Math.cos(fix.position[1] * radians) * Math.cos(delta);
    heading = (Math.atan2(y, x) / radians + 360) % 360;
  }
  return { anchor: !previous || significant || elapsed > 15 ? fix : previous.anchor, heading, speed: speed ?? (significant ? meters / elapsed : previous?.speed ?? null) };
}

/** More road visible at higher speeds; unknown speed keeps a close city view. */
export function navigationZoom(speed: number | null): number {
  const valid = speed !== null && Number.isFinite(speed) ? Math.max(0, speed) : 0;
  return 17.5 - Math.min(1, valid / 22) * 1.7;
}

/** Manual zoom/pan takes priority until the driver explicitly recenters. */
export function navigationCameraFollows(follow: boolean, manuallyMoved: boolean): boolean {
  return follow && !manuallyMoved;
}

/** Keep the truck horizontally centered and below the midpoint of the free map. */
export function navigationPadding(height: number, top: number, bottom: number, following = false) {
  const topInset = Math.min(height * .32, top + 16);
  const bottomInset = Math.min(height * .45, bottom + 16);
  const free = Math.max(0, height - topInset - bottomInset);
  return { top: topInset + (following ? free * .28 : 0), bottom: bottomInset, left: 24, right: 24 };
}