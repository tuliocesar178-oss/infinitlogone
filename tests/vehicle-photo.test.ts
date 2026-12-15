import { describe, expect, it } from 'bun:test';
import {
  VEHICLE_PHOTO_MAX_BYTES, isVehiclePhotoPath, vehicleMatchesRequirement, vehiclePhotoPath, vehiclePhotoProblem,
} from '../src/lib/vehicle-photo';

const VEHICLE = '941b11c4-6842-447e-92e2-765d7e0c7148';
const OTHER = '075ce755-4069-4fa2-8358-f683c84ce6a7';

describe('foto do veículo', () => {
  it('aceita JPG, JPEG, PNG e WEBP', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(vehiclePhotoProblem({ type, size: 1024 })).toBeNull();
    }
  });

  it('recusa outros formatos, como PDF, GIF e HEIC', () => {
    for (const type of ['application/pdf', 'image/gif', 'image/heic', '']) {
      expect(vehiclePhotoProblem({ type, size: 1024 })).toBe('Use uma foto JPG, PNG ou WEBP.');
    }
  });

  it('valida o tamanho do arquivo', () => {
    expect(vehiclePhotoProblem({ type: 'image/jpeg', size: VEHICLE_PHOTO_MAX_BYTES })).toBeNull();
    expect(vehiclePhotoProblem({ type: 'image/jpeg', size: VEHICLE_PHOTO_MAX_BYTES + 1 })).toBe('A foto deve ter no máximo 5 MB.');
    expect(vehiclePhotoProblem({ type: 'image/jpeg', size: 0 })).toBe('O arquivo da foto está vazio.');
  });

  it('vincula a foto ao identificador do veículo', () => {
    const path = vehiclePhotoPath(VEHICLE, 'abc-123', 'image/jpeg');
    expect(path).toBe(`${VEHICLE}/photo/abc-123.jpg`);
    expect(isVehiclePhotoPath(VEHICLE, path)).toBe(true);
  });

  it('não exibe a foto de um veículo diferente do utilizado no frete', () => {
    const path = vehiclePhotoPath(OTHER, 'abc-123', 'image/webp');
    expect(isVehiclePhotoPath(VEHICLE, path)).toBe(false);
  });

  it('recusa caminhos fora da pasta de fotos do veículo', () => {
    expect(isVehiclePhotoPath(VEHICLE, `${VEHICLE}/crlv.pdf`)).toBe(false);
    expect(isVehiclePhotoPath(VEHICLE, `${VEHICLE}/photo/../../x.jpg`)).toBe(false);
    expect(isVehiclePhotoPath(VEHICLE, `${VEHICLE}/photo/a.jpg?token=1`)).toBe(false);
    expect(isVehiclePhotoPath(VEHICLE, null)).toBe(false);
    expect(() => vehiclePhotoPath('nao-e-uuid', 'a', 'image/png')).toThrow();
    expect(() => vehiclePhotoPath(VEHICLE, '../a', 'image/png')).toThrow();
  });

  it('indica se o veículo cadastrado corresponde ao solicitado no frete', () => {
    expect(vehicleMatchesRequirement('Carreta LS', 'carreta ls')).toBe('match');
    expect(vehicleMatchesRequirement('Caminhão 3/4', 'CAMINHAO 3/4')).toBe('match');
    expect(vehicleMatchesRequirement('Truck', 'Fiorino')).toBe('mismatch');
    expect(vehicleMatchesRequirement(null, 'Fiorino')).toBe('unknown');
    expect(vehicleMatchesRequirement('Truck', null)).toBe('unknown');
  });
});
