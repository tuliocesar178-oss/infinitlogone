import { expect, test } from 'bun:test';
import { navigationPadding } from '../src/lib/navigation/camera';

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