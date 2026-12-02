import { describe, expect, it } from "vitest";
import { activeMonitoringIncidents } from "../src/lib/operation-board";

const orders = [
  { id: "active", status: "in_transit", deleted_at: null },
  { id: "done", status: "finalized", deleted_at: null },
  { id: "delivered", status: "delivered", deleted_at: null },
  { id: "cancelled", status: "cancelled", deleted_at: null },
  { id: "deleted", status: "in_transit", deleted_at: "2026-12-02T00:00:00Z" },
];
const incidents = orders.map(order => ({ id: `incident-${order.id}`, order_id: order.id, resolved_at: null, closed_at: null }));

describe("Torre: mesma seleção para indicadores, alertas e cartões", () => {
  it("conta apenas ocorrência do frete não encerrado", () => {
    expect(activeMonitoringIncidents(incidents, orders).map(i => i.id)).toEqual(["incident-active"]);
  });
  it("não apaga ocorrências históricas ao filtrar", () => {
    activeMonitoringIncidents(incidents, orders);
    expect(incidents.map(i => i.id)).toEqual(["incident-active", "incident-done", "incident-delivered", "incident-cancelled", "incident-deleted"]);
  });
  it("remove imediatamente após atualização do status do frete", () => {
    expect(activeMonitoringIncidents(incidents, orders.map(o => ({ ...o, status: "finalized" })))).toEqual([]);
  });
  it("exclui ocorrências encerradas mesmo sem resolved_at", () => {
    expect(activeMonitoringIncidents([{ order_id: "active", resolved_at: null, closed_at: "2026-12-02T00:00:00Z" }], orders)).toEqual([]);
  });
  it("exclui ocorrências resolvidas mesmo em frete ativo", () => {
    expect(activeMonitoringIncidents([{ order_id: "active", resolved_at: "2026-12-02T00:00:00Z", closed_at: null }], orders)).toEqual([]);
  });
  it("não mostra ocorrências sem frete autorizado na lista", () => {
    expect(activeMonitoringIncidents([{ order_id: "unavailable" }], orders)).toEqual([]);
  });
});