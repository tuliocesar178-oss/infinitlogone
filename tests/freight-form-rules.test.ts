import { describe, expect, test } from 'bun:test';
import { freightPublicationError, shouldResumeFreightReadOnly, type FreightPublicationFacts } from '../src/lib/freight-form-rules';
import { buildFreightConfigurations, vehicleCategory } from '../src/lib/vehicle-antt';

const valid: FreightPublicationFacts = { testMode: false, clientName: 'Cliente', workRequired: true, workId: 'obra', originError: null, destinationError: null, routeReady: true, configurationReady: true, bodyCompatible: true, calculationPending: false, clientAmount: 2500, driverAmount: 1800, applicableFloor: 1700, mode: 'automatic', driverId: '' };
describe('single-page freight rules', () => {
  test('resuming a published order with five offers never redispatches or demotes it', () => {
    expect(shouldResumeFreightReadOnly('awaiting_driver', null, 5)).toBe(true);
    expect(shouldResumeFreightReadOnly('planning', null, 0)).toBe(false);
    expect(shouldResumeFreightReadOnly('driver_assigned', 'driver', 0)).toBe(true);
  });
  test('all sections are validated before publication', () => {
    expect(freightPublicationError(valid)).toBeNull();
    expect(freightPublicationError({ ...valid, workId: '' })).toBe('Selecione a obra de destino.');
    expect(freightPublicationError({ ...valid, originError: 'Ponto pendente' })).toBe('Coleta: Ponto pendente');
    expect(freightPublicationError({ ...valid, routeReady: false })).not.toBeNull();
    expect(freightPublicationError({ ...valid, configurationReady: false })).not.toBeNull();
  });
  test('commercial amount cannot mask a driver payment below ANTT', () => {
    expect(freightPublicationError({ ...valid, clientAmount: 2500, driverAmount: 1600 })).toContain('motorista abaixo');
    expect(freightPublicationError({ ...valid, clientAmount: 2500, driverAmount: 1800 })).toBeNull();
  });
  test('a scheduled freight without its reservation data is not published, even in test mode', () => {
    expect(freightPublicationError({ ...valid, reservationError: 'Frete agendado: informe a data da coleta.' })).toBe('Frete agendado: informe a data da coleta.');
    expect(freightPublicationError({ ...valid, testMode: true, reservationError: 'Frete agendado: informe a data da coleta.' })).toBe('Frete agendado: informe a data da coleta.');
    expect(freightPublicationError({ ...valid, reservationError: null })).toBeNull();
  });
  test('manual distribution requires a selected driver', () => {
    expect(freightPublicationError({ ...valid, mode: 'manual' })).toBe('Selecione um motorista para a distribuição manual.');
    expect(freightPublicationError({ ...valid, mode: 'manual', driverId: 'motorista' })).toBeNull();
  });
  test('temporary test mode does not bypass driver amount or legal floor', () => {
    expect(freightPublicationError({ ...valid, testMode: true, driverAmount: 0 })).not.toBeNull();
    expect(freightPublicationError({ ...valid, testMode: true, driverAmount: 1600 })).not.toBeNull();
  });
  test('categories preserve known vehicle metadata and unconfigured alternatives', () => {
    expect(vehicleCategory('VUC')).toBe('Leves');
    expect(vehicleCategory('Truck')).toBe('Médios');
    expect(vehicleCategory('Bitruck')).toBe('Médios');
    expect(vehicleCategory('Rodotrem')).toBe('Pesados');
    const configurations = buildFreightConfigurations([{ id: 'truck', vehicle_type: 'Truck', axles: 3, capacity_kg: 14000, body_type: 'Baú' }], true);
    expect(configurations.find(vehicle => vehicle.label === 'Truck')?.axles).toBe(3);
    expect(configurations.find(vehicle => vehicle.label === 'Truck')?.capacity).toBe(14000);
    expect(configurations.find(vehicle => vehicle.label === 'Furgão')?.axles).toBe(2);
    expect(configurations.find(vehicle => vehicle.label === 'Bitruck')?.capacity).toBe(18000);
  });
});