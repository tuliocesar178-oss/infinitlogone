import { describe, expect, it } from "bun:test";
import { QueryClient, dehydrate, hydrate } from "@tanstack/react-query";
import { DEFAULT_MONITORING } from "../src/lib/operation-board-monitor";
import { normalizeOperationBoard, normalizeOperationBoardCache, type OperationBoardData, type StoredOperationBoardData } from "../src/lib/operation-board-cache";

function currentBoard(patch: StoredOperationBoardData = {}): OperationBoardData {
  return {
    orders: [], incidents: [], detected: [], settings: DEFAULT_MONITORING,
    fleet: [], pendingOfferOrderIds: [], staff: [], isAdmin: false,
    updatedAt: "2026-12-15T13:40:00.000Z", ...patch,
  };
}

describe("cache do Painel Operacional", () => {
  it("completa listas ausentes em dados gravados por uma versão anterior", () => {
    const restored = normalizeOperationBoard({ updatedAt: "2026-12-15T13:40:00.000Z" });
    expect(restored.orders).toEqual([]);
    expect(restored.incidents).toEqual([]);
    expect(restored.detected).toEqual([]);
    expect(restored.fleet).toEqual([]);
    expect(restored.pendingOfferOrderIds).toEqual([]);
    expect(restored.staff).toEqual([]);
    expect(restored.settings).toEqual(DEFAULT_MONITORING);
    expect(restored.isAdmin).toBeFalse();
    expect(restored.updatedAt).toBe("2026-12-15T13:40:00.000Z");
  });

  it("não substitui listas e permissões já gravadas", () => {
    const board = currentBoard({
      fleet: [{ user_id: "d1", full_name: "Motorista", phone: null, photo_url: null, status: "available", availability: "disponivel", approval_status: "active", last_seen_at: null, city: null }],
      pendingOfferOrderIds: ["order-1"], isAdmin: true,
    });
    const restored = normalizeOperationBoard(board);
    expect(restored.fleet.map((driver) => driver.user_id)).toEqual(["d1"]);
    expect(restored.pendingOfferOrderIds).toEqual(["order-1"]);
    expect(restored.isAdmin).toBeTrue();
  });

  it("migra somente a consulta do painel ao restaurar o cache offline", () => {
    const source = new QueryClient();
    source.setQueryData(["operation-board"], { orders: [], incidents: [], settings: DEFAULT_MONITORING, updatedAt: "2026-12-15T13:40:00.000Z" });
    source.setQueryData(["outra-consulta"], { valor: 42 });

    const target = new QueryClient();
    hydrate(target, normalizeOperationBoardCache(dehydrate(source)));

    expect(target.getQueryData<OperationBoardData>(["operation-board"])?.fleet).toEqual([]);
    expect(target.getQueryData<OperationBoardData>(["operation-board"])?.pendingOfferOrderIds).toEqual([]);
    expect(target.getQueryData<{ valor: number }>(["outra-consulta"])?.valor).toBe(42);
  });
});
