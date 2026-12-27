import { expect, test } from 'bun:test';
import { moveConfirmedMarker } from '../src/lib/marker-motion';

test('camera frame shares confirmed marker position and turns through shortest arc', () => {
  const keys = ['requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia'] as const;
  const originals = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  let frame: FrameRequestCallback | null = null;
  let canceled = false;
  Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: (callback: FrameRequestCallback) => { frame = callback; return 1; } });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, value: () => { canceled = true; } });
  Object.defineProperty(globalThis, 'matchMedia', { configurable: true, value: () => ({ matches: false }) });
  let position: [number, number] = [0, 0];
  let rotation = 350;
  const marker = { getLngLat: () => ({ lng: position[0], lat: position[1] }), getRotation: () => rotation, setLngLat: (next: [number, number]) => { position = next; }, setRotation: (next: number) => { rotation = next; } };
  try {
    const cancel = moveConfirmedMarker(marker, [1, 1], 1000, 10, undefined, (center, bearing, progress) => {
      expect(center).toEqual(position);
      expect(bearing).toBe(rotation);
      expect(progress).toBeGreaterThanOrEqual(0);
      expect(progress).toBeLessThanOrEqual(1);
      expect(center[0]).toBeGreaterThanOrEqual(0);
      expect(center[0]).toBeLessThanOrEqual(1);
    });
    expect(frame).not.toBeNull();
    // A mid-animation sample remains between confirmed endpoints, not predicted ahead.
    (frame as unknown as FrameRequestCallback)(performance.now() + 500);
    expect(position[0]).toBeGreaterThan(.49);
    expect(position[0]).toBeLessThan(.6);
    expect(rotation).toBeGreaterThan(359);
    expect(rotation).toBeLessThan(362);
    cancel();
    expect(canceled).toBe(true);
  } finally {
    keys.forEach((key, index) => { const original = originals[index]; if (original) Object.defineProperty(globalThis, key, original); else Reflect.deleteProperty(globalThis, key); });
  }
});