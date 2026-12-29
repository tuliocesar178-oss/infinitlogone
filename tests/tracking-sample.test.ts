import { describe, expect, it } from 'vitest';
import { animationDuration, headingDelta, newerPosition, trackingFresh, validGpsTime } from '../src/lib/tracking-sample';
import { trackingPosition } from '../src/lib/operational-tracking';
const now = Date.parse('2026-12-02T00:24:00Z');
describe('GPS chronological contract', () => {
  it('rejects duplicate and out-of-order fixes', () => { expect(validGpsTime(now, now, now)).toBe(false); expect(validGpsTime(now - 1000, now, now)).toBe(false); expect(validGpsTime(now + 1000, now, now)).toBe(true); });
  it('rejects excessively old and future capture clocks', () => { expect(validGpsTime(now - 30001, now)).toBe(false); expect(validGpsTime(now + 5001, now)).toBe(false); });
  it('newer server snapshot wins over older realtime sample', () => { expect(newerPosition('2026-12-02T00:23:59Z', '2026-12-02T00:24:00Z')).toBe(false); });
  it('never claims stale GPS is live', () => { expect(trackingFresh(new Date(now - 30001).toISOString(), now)).toBe(false); expect(trackingFresh(new Date(now - 1000).toISOString(), now)).toBe(true); });
  it('animates only confirmed endpoints at sample cadence, without extrapolation', () => { expect(animationDuration(now, now + 1000)).toBe(1000); expect(animationDuration(now, now + 15000, true)).toBe(0); expect(animationDuration(now, now)).toBe(0); });
  it('heading turns through the shortest arc', () => { expect(headingDelta(359, 1)).toBe(2); expect(headingDelta(1, 359)).toBe(-2); });
  it('refetch cannot prefer an older order snapshot over a newer driver point', () => { expect(trackingPosition({ current_lat: -23, current_lng: -46, last_ping_at: '2026-12-02T00:23:00Z' }, { current_lat: -22, current_lng: -44, last_seen_at: '2026-12-02T00:24:00Z' })).toEqual({ current_lat: -22, current_lng: -44, last_ping_at: '2026-12-02T00:24:00Z' }); });
});
import { gpsRejectionFinal } from '../src/lib/tracking-sample';
describe('GPS samples the server will never accept', () => {
  it('drops positions of a closed or removed freight', () => {
    expect(gpsRejectionFinal({ code: '42501', message: 'Trip is not active' })).toBe(true);
    expect(gpsRejectionFinal({ code: '42501', message: 'Order not authorized' })).toBe(true);
    expect(gpsRejectionFinal({ code: '22023', message: 'Invalid GPS sample' })).toBe(true);
  });
  it('keeps retrying sign-in, network and unknown failures', () => {
    expect(gpsRejectionFinal({ code: '42501', message: 'Authentication required' })).toBe(false);
    expect(gpsRejectionFinal({ code: '42501', message: 'Driver not authorized' })).toBe(false);
    expect(gpsRejectionFinal({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(false);
    expect(gpsRejectionFinal({})).toBe(false);
  });
});
