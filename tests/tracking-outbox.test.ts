import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { acknowledgeGps, enqueueGps, pendingGps } from '../src/lib/tracking-outbox';
import type { TrackingSample } from '../src/lib/tracking-sample';
const user = 'queue-test-driver';
const sample: TrackingSample = { sampleId: 'cf2f3c98-4a42-4b23-96fa-02b9a75e302a', orderId: 'cf2f3c98-4a42-4b23-96fa-02b9a75e302b', position: [-46, -23], capturedAt: '2026-12-02T00:24:00Z', sentAt: '2026-12-02T00:24:00Z', speed: 30, heading: 359, accuracy: 5, altitude: null, distanceKm: null, etaMinutes: null, status: 'in_transit' };
describe('encrypted GPS retries', () => {
  it('retains chronological history across reload-compatible reads and isolates users', async () => {
    const later = { ...sample, sampleId: 'cf2f3c98-4a42-4b23-96fa-02b9a75e302c', capturedAt: '2026-12-02T00:24:01Z' };
    await Promise.all([enqueueGps(user, later), enqueueGps(user, sample)]);
    expect(await pendingGps('another-driver')).toEqual([]);
    expect((await pendingGps(user)).map(p => p.sampleId)).toEqual([sample.sampleId, later.sampleId]);
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('infinitlog-gps-outbox'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const row = await new Promise<Record<string, unknown>>((resolve, reject) => { const r = db.transaction('samples').objectStore('samples').get(sample.sampleId); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    expect(row['position']).toBeUndefined(); expect(row['ciphertext']).toBeInstanceOf(ArrayBuffer);
    if (!(row['ciphertext'] instanceof ArrayBuffer)) throw new Error('Ciphertext missing');
    expect(new TextDecoder().decode(row['ciphertext'])).not.toBe(JSON.stringify(sample));
    const key = await new Promise<CryptoKey>((resolve, reject) => { const r = db.transaction('keys').objectStore('keys').get(user); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    expect(key.extractable).toBe(false); db.close();
    await acknowledgeGps(sample.sampleId);
    expect((await pendingGps(user)).map(p => p.sampleId)).toEqual([later.sampleId]);
    await acknowledgeGps(later.sampleId); expect(await pendingGps(user)).toEqual([]);
  });
});