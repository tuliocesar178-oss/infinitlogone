import type { AnttCalculation, AnttCalculationInput } from "@/lib/antt";

export interface RegisteredFreightVehicle {
  id: string;
  vehicle_type: string | null;
  axles: number | null;
  capacity_kg: number | null;
  body_type: string | null;
}

export interface FreightVehicleConfiguration {
  key: string;
  label: string;
  value: string;
  axles: number | null;
  capacity: number | null;
  bodyTypes: string[];
  registered: boolean;
  /** True when axles or capacity come from the category's standard configuration, not a registered vehicle. */
  standardDefaults: boolean;
}

/**
 * Standard configuration per category, used when no registered vehicle supplies the data.
 * Single place to adjust axles/capacity; registered vehicle data always wins.
 */
export const STANDARD_VEHICLE_CONFIGURATIONS: Record<string, { axles: number; capacityKg: number | null }> = {
  "fiorino": { axles: 2, capacityKg: 600 },
  "furgão": { axles: 2, capacityKg: 1500 },
  "picape aberta": { axles: 2, capacityKg: 1000 },
  "caminhonete": { axles: 2, capacityKg: null },
  "van": { axles: 2, capacityKg: 1500 },
  "vuc": { axles: 2, capacityKg: 3000 },
  "3/4": { axles: 2, capacityKg: 4000 },
  "caminhão 3/4": { axles: 2, capacityKg: 4000 },
  "toco": { axles: 2, capacityKg: 6000 },
  "truck": { axles: 3, capacityKg: 15000 },
  "bitruck": { axles: 4, capacityKg: 18000 },
  "carreta": { axles: 5, capacityKg: 25000 },
  "carreta ls": { axles: 6, capacityKg: 32000 },
  "vanderleia": { axles: 6, capacityKg: 35000 },
  "carreta de 4 eixos": { axles: 7, capacityKg: 36000 },
  "carreta de 4º eixo": { axles: 7, capacityKg: 36000 },
  "bitrem": { axles: 7, capacityKg: 38000 },
  "bitrenzão": { axles: 9, capacityKg: 50000 },
  "rodotrem": { axles: 9, capacityKg: 50000 },
};

const INITIAL_HEAVY_TYPES = ["Carreta", "Carreta LS", "Vanderleia", "Carreta de 4 eixos", "Bitrem", "Bitrenzão", "Rodotrem"];
const LIGHT_TYPES = new Set(["fiorino", "van", "vuc", "3/4", "caminhão 3/4", "moto", "utilitário"]);
const normalize = (value: string) => value.trim().toLocaleLowerCase("pt-BR");

export type VehicleCategory = 'Leves' | 'Médios' | 'Pesados' | 'Outros';
export function vehicleCategory(name: string): VehicleCategory {
  const value = normalize(name);
  if (LIGHT_TYPES.has(value) || /furgão|furgao|picape|pickup|toco/.test(value)) return 'Leves';
  if (/truck|bitruck/.test(value)) return 'Médios';
  if (/carreta|vanderleia|bitrem|bitrenzão|bitrenzao|rodotrem/.test(value)) return 'Pesados';
  return 'Outros';
}

/** Registered data wins; otherwise the category's standard configuration applies. Unknown names stay unpriced. */
export function buildFreightConfigurations(vehicles: RegisteredFreightVehicle[], includeAll = false): FreightVehicleConfiguration[] {
  const grouped = new Map<string, FreightVehicleConfiguration>();
  for (const vehicle of vehicles) {
    const label = vehicle.vehicle_type?.trim();
    if (!label || (!includeAll && LIGHT_TYPES.has(normalize(label)))) continue;
    const standard = STANDARD_VEHICLE_CONFIGURATIONS[normalize(label)];
    const ownAxles = vehicle.axles != null && Number.isInteger(vehicle.axles) && vehicle.axles > 0 ? vehicle.axles : null;
    const ownCapacity = vehicle.capacity_kg != null && vehicle.capacity_kg > 0 ? Number(vehicle.capacity_kg) : null;
    const axles = ownAxles ?? standard?.axles ?? null;
    const capacity = ownCapacity ?? standard?.capacityKg ?? null;
    const standardDefaults = (ownAxles === null && axles !== null) || (ownCapacity === null && capacity !== null);
    const key = `${normalize(label)}:${axles ?? "unknown"}:${capacity ?? "unknown"}`;
    const body = vehicle.body_type?.trim();
    const existing = grouped.get(key);
    if (existing) {
      if (body && !existing.bodyTypes.includes(body)) existing.bodyTypes.push(body);
    } else {
      grouped.set(key, { key, label, value: label, axles, capacity, bodyTypes: body ? [body] : [], registered: ownAxles !== null, standardDefaults });
    }
  }
  const result: FreightVehicleConfiguration[] = [];
  const initialTypes = includeAll ? ['Furgão', 'Picape aberta', 'Fiorino', 'VUC', 'Van', '3/4', 'Toco', 'Truck', 'Bitruck', ...INITIAL_HEAVY_TYPES] : INITIAL_HEAVY_TYPES;
  for (const label of initialTypes) {
    const matches = [...grouped.values()].filter((item) => normalize(item.label) === normalize(label));
    const standard = STANDARD_VEHICLE_CONFIGURATIONS[normalize(label)];
    result.push(...(matches.length ? matches : [{ key: `standard:${normalize(label)}`, label, value: label, axles: standard?.axles ?? null, capacity: standard?.capacityKg ?? null, bodyTypes: [], registered: false, standardDefaults: Boolean(standard) }]));
    matches.forEach((item) => grouped.delete(item.key));
  }
  return [...result, ...grouped.values()];
}

/** Price every card from one batched calculation; equal axle counts share a result. */
export async function calculateConfigurationFloors(
  configurations: FreightVehicleConfiguration[],
  input: Omit<AnttCalculationInput, "axles">,
  calculateBatch: (input: Omit<AnttCalculationInput, "axles">, axles: number[]) => Promise<Record<number, AnttCalculation>>,
): Promise<Record<string, AnttCalculation>> {
  const axles = [...new Set(configurations.flatMap((item) => (item.axles !== null ? [item.axles] : [])))].sort((a, b) => a - b);
  if (!axles.length) return {};
  const byAxles = await calculateBatch(input, axles);
  const out: Record<string, AnttCalculation> = {};
  for (const item of configurations) {
    const calculation = item.axles !== null ? byAxles[item.axles] : undefined;
    if (calculation) out[item.key] = calculation;
  }
  return out;
}

export interface CargoRequirements { weightKg: number | null; bodyType: string }
export interface VehicleCompatibility { compatible: boolean; reason: string | null }
const tons = (kg: number) => `${(kg / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} t`;

/** Only known facts flag a vehicle: an unknown capacity is never treated as insufficient. */
export function vehicleCompatibility(configuration: FreightVehicleConfiguration, cargo: CargoRequirements): VehicleCompatibility {
  if (cargo.weightKg !== null && cargo.weightKg > 0 && configuration.capacity !== null && cargo.weightKg > configuration.capacity) {
    return { compatible: false, reason: `Carga de ${tons(cargo.weightKg)} excede a capacidade de ${tons(configuration.capacity)}.` };
  }
  if (!isBodyCompatible(configuration, cargo.bodyType)) {
    return { compatible: false, reason: `Carroceria ${cargo.bodyType} não consta nesta configuração.` };
  }
  return { compatible: true, reason: null };
}

/** Suggests the smallest known capacity that carries the load; never an insufficient or unknown one. */
export function suggestedVehicleKeys(configurations: FreightVehicleConfiguration[], cargo: CargoRequirements): Set<string> {
  const weight = cargo.weightKg;
  if (weight === null || weight <= 0) return new Set();
  const fits = configurations.filter((item) => item.capacity !== null && item.axles !== null && item.capacity >= weight && vehicleCompatibility(item, cargo).compatible);
  const smallest = Math.min(...fits.map((item) => item.capacity ?? Infinity));
  return new Set(fits.filter((item) => item.capacity === smallest).map((item) => item.key));
}

export function isBodyCompatible(configuration: FreightVehicleConfiguration | null, body: string): boolean {
  return !body || !configuration?.bodyTypes.length || configuration.bodyTypes.includes(body);
}