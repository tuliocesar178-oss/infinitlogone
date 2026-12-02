import { describe, expect, it } from "vitest";
import { matchesFilter, priority, type BoardOrder } from "../src/lib/operation-board";

function freight(status: string): BoardOrder {
  return {
    id: "freight-1", status,
    incident: { id: "incident-1", type: "traffic", description: null, severity: "high", created_at: "2026-12-02T00:00:00Z" },
  } as BoardOrder;
}

describe("Torre: ocorrências ativas após encerramento do frete", () => {
  it.each(["delivered", "finalized", "completed", "cancelled"])("exclui frete %s do filtro de ocorrências", status => {
    expect(matchesFilter(freight(status), "incident")).toBe(false);
  });
  it("mantém ocorrência do frete em trânsito", () => {
    expect(matchesFilter(freight("in_transit"), "incident")).toBe(true);
  });
  it("não prioriza frete finalizado por ocorrência histórica", () => {
    expect(priority(freight("finalized"))).toBe(7);
  });
  it("preserva frete finalizado na consulta geral", () => {
    expect(matchesFilter(freight("finalized"), "all")).toBe(true);
  });
});