import { describe, expect, it, vi } from 'vitest';
import { subscribeGps } from '../src/lib/shared-gps';
describe('one GPS watcher for all active trips and navigation', () => {
  it('keeps capture while another trip remains mounted and clears only at final unsubscribe', () => {
    const watchPosition = vi.fn(() => 42); const clearWatch = vi.fn();
    vi.stubGlobal('navigator', { geolocation: { watchPosition, clearWatch } });
    const first = subscribeGps(vi.fn(), vi.fn()); const second = subscribeGps(vi.fn(), vi.fn());
    expect(watchPosition).toHaveBeenCalledTimes(1);
    first(); expect(clearWatch).not.toHaveBeenCalled();
    second(); expect(clearWatch).toHaveBeenCalledExactlyOnceWith(42);
    vi.unstubAllGlobals();
  });
});