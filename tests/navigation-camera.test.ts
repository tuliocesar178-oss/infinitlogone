import { expect, test } from 'bun:test';
import { navigationPadding, navigationMotion, navigationZoom, navigationCameraFollows, type NavigationFix } from '../src/lib/navigation/camera';

test('manual zoom overrides automatic following until recentering', () => {
  expect(navigationCameraFollows(true, true)).toBe(false);
  expect(navigationCameraFollows(false, false)).toBe(false);
  expect(navigationCameraFollows(true, false)).toBe(true);
});

test('centers horizontally and leaves more visible road ahead of the truck', () => {
  const padding = navigationPadding(853, 130, 190, true);
  expect(padding.left).toBe(padding.right);
  const truckY = (853 + padding.top - padding.bottom) / 2;
  expect(truckY).toBeGreaterThan((130 + 853 - 190) / 2);
  expect(truckY).toBeLessThan(853 - 190);
});
test('expanded panel never consumes the whole map and overview stays balanced', () => {
  const padding = navigationPadding(640, 180, 520);
  expect(padding.bottom).toBe(288);
  expect(padding.top + padding.bottom).toBeLessThan(640);
  expect(padding.left).toBe(padding.right);
});

const fix: NavigationFix = { position: [0, 0], capturedAt: 1000, accuracy: 10, speed: null, heading: null };
test('follows moving GPS heading and keeps orientation when stopped', () => {
  const moving = navigationMotion({ ...fix, speed: 8, heading: 90 }, null);
  expect(moving.heading).toBe(90);
  expect(navigationMotion({ ...fix, capturedAt: 2000, speed: 0, heading: 230 }, moving).heading).toBe(90);
});
test('derives heading from significant movement when GPS course is absent', () => {
  const initial = navigationMotion(fix, null);
  const east = navigationMotion({ ...fix, position: [.0003, 0], capturedAt: 4000 }, initial);
  expect(east.heading).toBeCloseTo(90, 0);
  const north = navigationMotion({ ...fix, position: [.0003, .0003], capturedAt: 7000 }, east);
  expect(north.heading).toBeCloseTo(0, 0);
});
test('ignores stationary drift, old fixes and direction after long GPS gap', () => {
  const initial = navigationMotion({ ...fix, speed: 8, heading: 350 }, null);
  expect(navigationMotion({ ...fix, position: [.00001, 0], capturedAt: 2000 }, initial).heading).toBe(350);
  expect(navigationMotion({ ...fix, heading: 50, speed: 8 }, initial)).toBe(initial);
  expect(navigationMotion({ ...fix, position: [.001, 0], capturedAt: 20000 }, initial).heading).toBe(350);
});
test('zoom shows more road at speed without unbounded zoom or invalid values', () => {
  expect(navigationZoom(22)).toBeLessThan(navigationZoom(0));
  expect(navigationZoom(null)).toBe(navigationZoom(0));
  expect(navigationZoom(NaN)).toBe(navigationZoom(0));
  expect(navigationZoom(200)).toBe(navigationZoom(22));
});