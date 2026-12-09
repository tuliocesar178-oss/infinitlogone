import { describe, expect, test } from "bun:test";
import { computeAnttFloor, type AnttRateTable } from "../src/lib/antt";

const table: AnttRateTable = { id: "t1", resolucao: "Resolução de teste", anexo: null, fonte: "ANTT", vigencia_inicio: "2026-07-17", vigencia_fim: null, active: true };
const input = { distance_km: 100, cargo_class: "carga_geral", axles: 3, contract_type: "composicao" as const, high_performance: false, operation_type: "lotacao" as const };

describe("ANTT floor from the versioned table", () => {
  test("floor is distance × CCD + CC and carries the table version", () => {
    const result = computeAnttFloor(input, table, { eixos: 3, ccd: "4.5", cc: "300" });
    expect(result.status).toBe("ok");
    expect(result.minimum_freight).toBe(750);
    expect(result.regulation).toBe("Resolução de teste");
    expect(result.effective_from).toBe("2026-07-17");
  });
  test("a missing coefficient or table never yields a value", () => {
    expect(computeAnttFloor(input, table, undefined).minimum_freight).toBeNull();
    expect(computeAnttFloor(input, null, undefined).status).toBe("missing_rate");
    expect(computeAnttFloor({ ...input, distance_km: 0 }, table, { eixos: 3, ccd: 4.5, cc: 300 }).minimum_freight).toBeNull();
  });
  test("operations outside the floor policy are not priced", () => {
    const result = computeAnttFloor({ ...input, operation_type: "fracionada" }, table, { eixos: 3, ccd: 4.5, cc: 300 });
    expect(result.status).toBe("not_applicable");
    expect(result.minimum_freight).toBeNull();
  });
});
