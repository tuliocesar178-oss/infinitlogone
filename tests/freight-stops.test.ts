import { describe, expect, it } from 'vitest';
import { emptyAddress } from '@/lib/addresses/model';
import { cargoPlan, driverStopActions, emptyStop, moveStop, nextStop, remainingLoad, stopDivergence, stopFilePath, stopPayload, stopsBlockFinal, stopsFormError, stopWaypoints, type StopState } from '@/lib/freight-stops';

const confirmed = { ...emptyAddress, street: 'Rua A', number: '10', city: 'Campinas', state: 'SP', lat: -22.9, lng: -47.06, precision: 'manual' as const };
const state = (patch: Partial<StopState>): StopState => ({ id: 'x', sequence: 1, kind: 'partial_unload', status: 'pending', required: true, planned_weight_kg: null, planned_volumes: null, actual_weight_kg: null, actual_volumes: null, ...patch });

describe('fractioned cargo', () => {
  it('follows the example of the request: 10 t collected, 3 + 2 + 4 unloaded, 1 t left for the final destination', () => {
    const plan = cargoPlan(10000, null, [{ kind: 'partial_unload', weight: 3000, volumes: null }, { kind: 'partial_unload', weight: 2000, volumes: null }, { kind: 'partial_unload', weight: 4000, volumes: null }]);
    expect(plan.rows.map(row => row.weightAfter)).toEqual([7000, 5000, 1000]);
    expect(plan.finalWeight).toBe(1000);
    expect(plan.over).toBe(false);
  });
  it('warns when the unloads exceed what was loaded', () => {
    const plan = cargoPlan(5000, null, [{ kind: 'partial_unload', weight: 3000, volumes: null }, { kind: 'final_delivery', weight: 2500, volumes: null }]);
    expect(plan.over).toBe(true);
    expect(plan.warnings[0]).toContain('Parada 2');
  });
  it('adds an additional pickup before the delivery (two pickups and one delivery)', () => {
    const plan = cargoPlan(4000, 10, [{ kind: 'pickup', weight: 6000, volumes: 5 }, { kind: 'operational', weight: null, volumes: null }]);
    expect(plan.finalWeight).toBe(10000);
    expect(plan.finalVolumes).toBe(15);
  });
  it('keeps a simple freight without stops untouched', () => {
    expect(cargoPlan(8000, 3, [])).toEqual({ rows: [], finalWeight: 8000, finalVolumes: 3, over: false, warnings: [] });
    expect(stopsFormError({ stops: [], sequenceConfirmed: false })).toBeNull();
    expect(stopsBlockFinal([])).toBe(false);
  });
  it('counts only confirmed quantities in the remaining load and flags divergences', () => {
    const stops = [state({ sequence: 1, status: 'done', planned_weight_kg: 3000, actual_weight_kg: 2800 }), state({ sequence: 2, planned_weight_kg: 2000 })];
    expect(remainingLoad(10000, stops)).toBe(7200);
    expect(stopDivergence(stops[0]!)).toBe(true);
    expect(stopDivergence(stops[1]!)).toBe(false);
  });
});

describe('stops of the registration', () => {
  it('never accepts a stop without a confirmed point and asks to confirm the sequence', () => {
    const stop = emptyStop('11111111-1111-4111-8111-111111111111');
    expect(stopsFormError({ stops: [stop], sequenceConfirmed: true })).toContain('Parada 1');
    const ready = { ...stop, address: confirmed };
    expect(stopsFormError({ stops: [ready], sequenceConfirmed: false })).toBe('Confirme a sequência da rota antes de salvar o frete.');
    expect(stopsFormError({ stops: [ready], sequenceConfirmed: true })).toBeNull();
    expect(stopWaypoints([{ lat: null, lng: null }])).toBeNull();
  });
  it('hides cargo and client of an operational stop and writes the time in Brasília', () => {
    const stop = { ...emptyStop('11111111-1111-4111-8111-111111111111', 'operational'), address: confirmed, weight: '500', clientId: 'abc', date: '2027-01-10', time: '08:00' };
    const payload = stopPayload(stop);
    expect(payload.planned_weight_kg).toBeNull();
    expect(payload.client_id).toBeNull();
    expect(payload.planned_at).toBe('2027-01-10T11:00:00.000Z');
    expect(payload.lat).toBe(-22.9);
  });
  it('reorders without losing stops', () => {
    expect(moveStop(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveStop(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('driver flow', () => {
  it('only the next stop in the defined order is available', () => {
    const stops = [{ sequence: 2, status: 'pending' }, { sequence: 1, status: 'done' }, { sequence: 3, status: 'pending' }];
    expect(nextStop(stops)?.sequence).toBe(2);
  });
  it('never offers to finish a stop before arrival, unloading and confirmation', () => {
    expect(driverStopActions({ kind: 'partial_unload', status: 'pending' })).toEqual(['start']);
    expect(driverStopActions({ kind: 'partial_unload', status: 'en_route' })).toEqual(['arrive']);
    expect(driverStopActions({ kind: 'partial_unload', status: 'arrived' })).not.toContain('finish');
    expect(driverStopActions({ kind: 'partial_unload', status: 'working' })).not.toContain('finish');
    expect(driverStopActions({ kind: 'partial_unload', status: 'confirmed' })).toContain('finish');
    expect(driverStopActions({ kind: 'operational', status: 'arrived' })).toEqual(['finish']);
    expect(driverStopActions({ kind: 'pickup', status: 'done' })).toEqual([]);
  });
  it('blocks the final delivery while a required stop is open, not after a partial closure', () => {
    expect(stopsBlockFinal([{ required: true, status: 'working' }])).toBe(true);
    expect(stopsBlockFinal([{ required: true, status: 'skipped' }, { required: false, status: 'pending' }])).toBe(false);
  });
  it('keeps each proof under its own stop', () => {
    expect(stopFilePath('o1', 's1', 'f1', 'canhoto 1.jpg')).toBe('o1/stops/s1/f1-canhoto_1.jpg');
  });
});
