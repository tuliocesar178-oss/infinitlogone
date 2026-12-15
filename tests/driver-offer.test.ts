import { describe, expect, test } from 'bun:test';
import {
  acceptState, defaultVehicleId, formatWeight, fullAddress, offerEssentialsMissing, parseDriverOffer,
  pricePerKm, requirementValue, type OfferVehicle, type VehicleCheck,
} from '../src/lib/driver-offer';

function vehicle(id: string, checks: VehicleCheck[], current = false): OfferVehicle {
  return {
    id, plate: 'ABC1D23', vehicle_type: 'Truck', brand: null, model: null, body_type: null, axles: 3,
    capacity_kg: null, is_current: current,
    compatibility: {
      has_vehicle: true, checks,
      blocked: checks.some((check) => check.level === 'mandatory' && check.result === 'mismatch'),
    },
  };
}
const mismatch = (level: 'mandatory' | 'preferred'): VehicleCheck =>
  ({ key: 'vehicle_type', level, result: 'mismatch', required: 'Carreta', actual: 'Truck' });
const base = { available: true, status: 'pending', acknowledged: true, hasException: false };

describe('aceite da oferta pelo motorista', () => {
  test('não aceita sem confirmar a leitura dos requisitos obrigatórios', () => {
    const vehicles = [vehicle('a', [])];
    expect(acceptState({ ...base, vehicles, vehicleId: 'a', acknowledged: false }))
      .toEqual({ canAccept: false, block: 'unconfirmed', warning: null });
    expect(acceptState({ ...base, vehicles, vehicleId: 'a' }).canAccept).toBe(true);
  });

  test('veículo que não atende a um requisito obrigatório bloqueia o aceite', () => {
    const vehicles = [vehicle('a', [mismatch('mandatory')])];
    expect(acceptState({ ...base, vehicles, vehicleId: 'a' }).block).toBe('incompatible');
  });

  test('requisito preferencial não atendido não bloqueia', () => {
    const vehicles = [vehicle('a', [mismatch('preferred')])];
    expect(acceptState({ ...base, vehicles, vehicleId: 'a' }).canAccept).toBe(true);
  });

  test('exceção registrada pela equipe libera o veículo incompatível', () => {
    const vehicles = [vehicle('a', [mismatch('mandatory')])];
    expect(acceptState({ ...base, vehicles, vehicleId: 'a', hasException: true }))
      .toEqual({ canAccept: true, block: null, warning: 'exception' });
  });

  test('sem veículo cadastrado aceita com aviso; dado não cadastrado também avisa', () => {
    expect(acceptState({ ...base, vehicles: [], vehicleId: null }))
      .toEqual({ canAccept: true, block: null, warning: 'no_vehicle' });
    const unknown: VehicleCheck = { key: 'axles', level: 'mandatory', result: 'unknown', required: '3', actual: null };
    expect(acceptState({ ...base, vehicles: [vehicle('a', [unknown])], vehicleId: 'a' }).warning).toBe('unverified');
  });

  test('oferta encerrada ou em negociação não pode ser aceita', () => {
    const vehicles = [vehicle('a', [])];
    expect(acceptState({ ...base, vehicles, vehicleId: 'a', available: false }).block).toBe('unavailable');
    expect(acceptState({ ...base, vehicles, vehicleId: 'a', status: 'negotiating' }).block).toBe('negotiating');
  });

  test('com mais de um veículo, sugere o que atende aos requisitos', () => {
    const vehicles = [vehicle('ruim', [mismatch('mandatory')], true), vehicle('bom', [])];
    expect(defaultVehicleId(vehicles, null)).toBe('bom');
    expect(defaultVehicleId(vehicles, 'ruim')).toBe('ruim');
    expect(defaultVehicleId([], null)).toBeNull();
  });
});

describe('apresentação da oferta', () => {
  test('peso em quilos e toneladas, sem inventar valor ausente', () => {
    expect(formatWeight(600)).toBe('600 kg');
    expect(formatWeight(15000)).toBe('15 t (15.000 kg)');
    expect(formatWeight(null)).toBeNull();
    expect(formatWeight(0)).toBeNull();
  });

  test('valor por km só existe com distância cadastrada', () => {
    expect(pricePerKm(1800, 600)).toBe(3);
    expect(pricePerKm(1800, null)).toBeNull();
    expect(pricePerKm(0, 600)).toBeNull();
  });

  test('requisitos exibem a unidade e o endereço não repete partes', () => {
    expect(requirementValue('axles', '3')).toBe('3 eixos');
    expect(requirementValue('capacity', '15000')).toBe('15 t (15.000 kg)');
    expect(requirementValue('body_type', null)).toBe('Não informado');
    expect(fullAddress({ address: 'Rua A', number: '10', neighborhood: 'Centro', city: 'Betim', state: 'MG' }))
      .toBe('Rua A, 10 · Centro · Betim/MG');
    expect(fullAddress({ address: null, number: null, neighborhood: null, city: null, state: null })).toBeNull();
  });

  test('resposta inválida do servidor é tratada como oferta inexistente', () => {
    expect(parseDriverOffer(null)).toBeNull();
    expect(parseDriverOffer({ offer: { id: 'x' } })).toBeNull();
    expect(parseDriverOffer({ offer: { id: 'o' }, order: { id: 'p' }, available: true })?.vehicles).toEqual([]);
  });

  test('equipe é avisada do que o motorista verá como não informado', () => {
    const filled = { cargo_product: 'Areia', cargo_description: '', cargo_type: '', cargo_weight_kg: '12000',
      pickup_date: '2026-12-20', delivery_date: '2026-12-21', req_vehicle_type: 'Truck' };
    expect(offerEssentialsMissing(filled)).toEqual([]);
    expect(offerEssentialsMissing({ ...filled, cargo_product: '', cargo_weight_kg: '', delivery_date: '' }))
      .toEqual(['produto transportado', 'peso da carga', 'data de entrega']);
  });
});
