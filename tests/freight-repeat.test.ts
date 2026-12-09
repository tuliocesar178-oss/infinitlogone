import { describe, expect, test } from 'bun:test';
import { orderToReusableFreight, repeatedFrom, templateToReusableFreight, toTemplateData } from '../src/lib/freight-repeat';

const address = (city: string, lat: number, lng: number) => ({ street: 'Rua A', number: '10', noNumber: false, complement: 'Galpão 2', neighborhood: 'Centro', city, state: 'SP', zip: '01000-000', reference: 'Portão azul', lat, lng, precision: 'manual' as const });
const order = {
  id: '11111111-1111-4111-8111-111111111111', code: 'PED-OLD', tracking_code: 'TRK-OLD', status: 'delivered' as const,
  driver_id: '22222222-2222-4222-8222-222222222222', vehicle_id: '33333333-3333-4333-8333-333333333333',
  client_id: '44444444-4444-4444-8444-444444444444', work_id: '55555555-5555-4555-8555-555555555555', client_name: 'Cliente A',
  origin_location_details: address('São Paulo', -23.5, -46.6), destination_location_details: address('Campinas', -22.9, -47.0),
  pickup_window_start: '2026-11-01T08:00:00Z', delivery_window_start: '2026-11-01T14:00:00Z', started_at: '2026-11-01T08:10:00Z', completed_at: '2026-11-01T15:00:00Z',
  pickup_franchise_minutes: 60, delivery_franchise_minutes: 45,
  invoice_number: 'NF-1', cte_number: 'CTE-1', mdfe_number: 'MDFE-1',
  cargo_product: 'Cimento', cargo_weight_kg: 12000, volumes: 300, cargo_dimensions: '2 x 1 x 1',
  required_vehicle_type: 'Truck', required_axles: 3, required_body_type: 'Baú', required_capacity_kg: 15000,
  client_amount: 2500, driver_amount: 1800, estimated_tolls: 120,
  antt_minimum_value: 999, antt_ccd: 5, antt_cc: 400, antt_cargo_class: 'granel_solido', antt_contract_type: 'composicao', antt_high_performance: false,
  current_lat: -23, current_lng: -46.9, published_at: '2026-10-31T10:00:00Z',
};

describe('Repetir frete', () => {
  const reused = orderToReusableFreight(order);
  test('copies client, work, confirmed addresses, cargo, vehicle and previous amounts as suggestions', () => {
    expect(reused.clientId).toBe(order.client_id);
    expect(reused.workId).toBe(order.work_id);
    expect(reused.addresses.origin).toMatchObject({ city: 'São Paulo', lat: -23.5, precision: 'manual', complement: 'Galpão 2' });
    expect(reused.form).toMatchObject({ client_name: 'Cliente A', destination_city: 'Campinas', destination_lat: '-22.9', pickup_reference: 'Portão azul',
      cargo_product: 'Cimento', cargo_weight_kg: '12000', volumes: '300', req_vehicle_type: 'Truck', req_axles: '3', req_body_type: 'Baú', req_capacity_kg: '15000',
      price: '2500', driver_price: '1800', toll: '120', antt_cargo_class: 'granel_solido' });
  });
  test('never copies dates, but keeps loading and unloading times as suggestions', () => {
    for (const field of ['pickup_date', 'pickup_time', 'pickup_end_time', 'delivery_date', 'delivery_time', 'delivery_end_time'] as const) expect(reused.form[field]).toBe('');
    expect(reused.form.pickup_franchise_minutes).toBe('60');
    expect(reused.form.delivery_franchise_minutes).toBe('45');
  });
  test('never copies the code, status, driver, fiscal documents or the old ANTT result', () => {
    expect(reused.form.invoice_number).toBe('');
    expect(reused.form.cte_number).toBe('');
    expect(reused.form.mdfe_number).toBe('');
    const serialized = JSON.stringify(reused);
    for (const leaked of ['PED-OLD', 'TRK-OLD', 'delivered', order.driver_id, order.vehicle_id, '999', '2026-11-01']) expect(serialized).not.toContain(leaked);
  });
  test('legacy freights without structured address must have the location confirmed again', () => {
    const legacy = orderToReusableFreight({ origin_address: 'Rua Velha, 5', origin_city: 'Santos', origin_state: 'SP', origin_lat: -23.9, origin_lng: -46.3, destination_address: 'Rua Nova' });
    expect(legacy.addresses.origin).toMatchObject({ street: 'Rua Velha, 5', precision: 'approximate', lat: -23.9 });
    expect(legacy.addresses.destination.precision).toBe('unconfirmed');
  });
  test('the internal link identifies the source freight', () => {
    expect(repeatedFrom([{ event_type: 'order_created', payload: {} }, { event_type: 'order_repeated', payload: { source_order_id: order.id, source_code: 'PED-OLD' } }])).toEqual({ id: order.id, code: 'PED-OLD' });
    expect(repeatedFrom([{ event_type: 'order_repeated', payload: { source_code: 'PED-OLD' } }])).toBeNull();
    expect(repeatedFrom([])).toBeNull();
  });
});

describe('Fretes fixos', () => {
  test('a model is a reusable configuration: no dates or operation documents are stored or restored', () => {
    const form = { ...orderToReusableFreight(order).form, pickup_date: '2026-12-20', delivery_time: '10:00', invoice_number: 'NF-9', order_number: 'OS-1' };
    const data = toTemplateData({ form, addresses: orderToReusableFreight(order).addresses, clientId: 'c', workId: 'w' });
    expect(data.form.pickup_date).toBe('');
    expect(data.form.delivery_time).toBe('');
    expect(data.form.invoice_number).toBe('');
    expect(data.form.order_number).toBe('');
    const restored = templateToReusableFreight({ ...data, form: { ...data.form, pickup_date: '2026-01-01', unknown_field: 'x' } });
    expect(restored.form.pickup_date).toBe('');
    expect(restored.form.cargo_product).toBe('Cimento');
    expect('unknown_field' in restored.form).toBe(false);
    expect(restored.clientId).toBe('c');
  });
  test('invalid stored data is rejected instead of half-filling the form', () => {
    expect(() => templateToReusableFreight({ form: {}, clientId: 'c' })).toThrow();
  });
});
