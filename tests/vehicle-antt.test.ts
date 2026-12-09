import { describe, expect, test } from "bun:test";
import { buildFreightConfigurations, calculateConfigurationFloors, isBodyCompatible, suggestedVehicleKeys, vehicleCompatibility } from "../src/lib/vehicle-antt";
import type { AnttCalculation } from "../src/lib/antt";

const vehicles = [
  { id: "one", vehicle_type: "Carreta", axles: 5, capacity_kg: 26000, body_type: "Baú" },
  { id: "two", vehicle_type: "Carreta LS", axles: 6, capacity_kg: 33000, body_type: "Sider" },
  { id: "three", vehicle_type: "Carreta", axles: 5, capacity_kg: 26000, body_type: "Sider" },
];
const input = { distance_km: 400, cargo_class: "carga_geral", contract_type: "composicao" as const, high_performance: false, operation_type: "lotacao" as const };
describe("Vehicle ANTT comparison rules", () => {
  test("categories without registered data use the standard configuration; unknown names stay unpriced", () => {
    const options = buildFreightConfigurations([{ id: "x", vehicle_type: "Guindaste especial", axles: null, capacity_kg: null, body_type: null }], true);
    const by = (label: string) => options.find((option) => option.label === label);
    expect(by("VUC")).toMatchObject({ axles: 2, capacity: 3000, standardDefaults: true });
    expect(by("Truck")).toMatchObject({ axles: 3, capacity: 15000 });
    expect(by("Rodotrem")?.axles).toBe(9);
    expect(by("Guindaste especial")).toMatchObject({ axles: null, capacity: null });
  });
  test("uses effective registered configuration, deduplicating registrations", () => {
    const options = buildFreightConfigurations(vehicles);
    expect(options.filter((option) => option.label === "Carreta")).toHaveLength(1);
    expect(options.find((option) => option.label === "Carreta")?.axles).toBe(5);
    expect(options.find((option) => option.label === "Carreta LS")?.axles).toBe(6);
  });
  const batch = (calls: number[][]) => async (value: typeof input, axles: number[]) => {
    calls.push(axles);
    return Object.fromEntries(axles.map((count) => [count, { status: "ok", minimum_freight: value.distance_km * count, axles: count } as AnttCalculation]));
  };
  test("every category gets its own floor from a single batched calculation, before any selection", async () => {
    const calls: number[][] = [];
    const configs = buildFreightConfigurations([], true);
    const results = await calculateConfigurationFloors(configs, input, batch(calls));
    expect(calls).toEqual([[2, 3, 4, 5, 6, 7, 9]]);
    const floor = (label: string) => results[configs.find((item) => item.label === label)?.key ?? ""]?.minimum_freight;
    for (const label of ["VUC", "Van", "3/4", "Toco", "Truck", "Bitruck", "Carreta", "Carreta LS", "Vanderleia", "Bitrem", "Carreta de 4 eixos", "Bitrenzão", "Rodotrem"]) expect(floor(label)).toBeGreaterThan(0);
    expect(floor("Toco")).toBe(800);
    expect(floor("Truck")).toBe(1200);
    expect(floor("Carreta")).toBe(2000);
    expect(floor("Rodotrem")).toBe(3600);
  });
  test("changing the distance updates every floor; registered data overrides the standard", async () => {
    const configs = buildFreightConfigurations(vehicles);
    const updated = await calculateConfigurationFloors(configs, { ...input, distance_km: 500 }, batch([]));
    expect(updated["carreta:5:26000"]?.minimum_freight).toBe(2500);
    expect(updated["carreta ls:6:33000"]?.minimum_freight).toBe(3000);
  });
  test("configurations without axles never produce prices", async () => {
    let calls = 0;
    const unknown = buildFreightConfigurations([{ id: "x", vehicle_type: "Guindaste especial", axles: null, capacity_kg: null, body_type: null }]).filter((item) => item.axles === null);
    const results = await calculateConfigurationFloors(unknown, input, async () => { calls++; return {}; });
    expect(calls).toBe(0);
    expect(results).toEqual({});
  });
  test("weight marks insufficient vehicles and suggests the smallest that fits", () => {
    const configs = buildFreightConfigurations([], true);
    const by = (label: string) => configs.find((item) => item.label === label)!;
    const cargo = { weightKg: 10000, bodyType: "" };
    expect(vehicleCompatibility(by("Toco"), cargo).compatible).toBe(false);
    expect(vehicleCompatibility(by("Toco"), cargo).reason).toContain("excede");
    expect(vehicleCompatibility(by("Truck"), cargo).compatible).toBe(true);
    expect([...suggestedVehicleKeys(configs, cargo)]).toEqual([by("Truck").key]);
    expect(vehicleCompatibility(by("Toco"), { weightKg: 5000, bodyType: "" }).compatible).toBe(true);
    expect(suggestedVehicleKeys(configs, { weightKg: null, bodyType: "" }).size).toBe(0);
    expect(suggestedVehicleKeys(configs, { weightKg: 90000, bodyType: "" }).size).toBe(0);
  });
  test("bodywork respects compatibility recorded in the vehicle catalog", () => {
    const selected = buildFreightConfigurations(vehicles)[0];
    expect(isBodyCompatible(selected, "Baú")).toBe(true);
    expect(isBodyCompatible(selected, "Tanque")).toBe(false);
  });
});