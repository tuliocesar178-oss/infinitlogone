import { describe, expect, it } from "bun:test";
import { NAV_GROUPS } from "../src/components/app-shell";
import { homeForRole } from "../src/lib/roles";
import type { BoardOrder } from "../src/lib/operation-board";
import { filterTrackingOrders } from "../src/lib/operational-tracking";
import { DEFAULT_MONITORING, boardKpis, scopedOrders } from "../src/lib/operation-board-monitor";
import {
  KANBAN_COLUMNS, buildAlerts, comparePeriods, driverIndicatorRows, freightIndicatorOrders, kanbanColumn, kanbanOrders, kpiOrders,
  operationStats, panelBounds, type PanelDriver, type PanelIncident,
} from "../src/lib/operation-panel";

const now = Date.parse("2026-12-14T15:00:00Z"); // 12:00 in São Paulo
const iso = (offsetMinutes: number) => new Date(now + offsetMinutes * 60_000).toISOString();
let seq = 0;
function order(patch: Partial<BoardOrder> = {}): BoardOrder {
  seq++;
  return { id: `o${seq}`, code: `PED-${seq}`, status: "in_transit", driver_id: null, vehicle_id: null, client_name: "Alfa", driver: null, vehicle: null, incident: null, work: null, deleted_at: null, created_at: iso(-600), updated_at: iso(-600), last_ping_at: null, delivery_window_start: null, delivery_window_end: null, pickup_window_start: null, scheduled_at: null, completed_at: null, actual_delivery_at: null, recorded_distance_km: null, distance_km: null, antt_distance_km: null, ...patch } as BoardOrder;
}
const driver = (patch: Partial<PanelDriver>): PanelDriver => ({ user_id: "d1", full_name: "Motorista", phone: null, photo_url: null, status: "offline", availability: "offline", approval_status: "active", last_seen_at: null, city: null, ...patch });
const incident = (patch: Partial<PanelIncident>): PanelIncident => ({ id: "i1", order_id: "x", type: "breakdown", description: "Pane", severity: "medium", created_at: iso(-30), resolved_at: null, ...patch });

describe("menu lateral", () => {
  for (const role of ["admin", "logistics"] as const) {
    it(`${role}: só Painel Operacional, sem Torre de Controle nem Dashboard`, () => {
      const labels = (NAV_GROUPS[role] ?? []).flatMap((g) => g.items).map((i) => i.label);
      expect(labels.filter((l) => l === "Painel Operacional")).toHaveLength(1);
      expect(labels).not.toContain("Torre de Controle");
      expect(labels).not.toContain("Dashboard");
      expect(labels).not.toContain("Painéis Operacionais");
    });
  }
  it("equipe operacional entra pelo Painel Operacional; motorista e cliente não", () => {
    for (const role of ["admin", "supervisor", "logistics", "operacional"] as const) expect(homeForRole(role)).toBe("/painel-operacao");
    expect(homeForRole("driver")).toBe("/driver");
    expect(homeForRole("client")).toBe("/client");
  });
  it("menus de motorista e cliente não têm o Painel Operacional", () => {
    const labels = (NAV_GROUPS["client"] ?? []).flatMap((g) => g.items).map((i) => i.label);
    expect(labels).not.toContain("Painel Operacional");
    expect(NAV_GROUPS["driver"]).toBeUndefined();
  });
});

describe("quadro de acompanhamento", () => {
  it("tem as dez colunas pedidas, na ordem", () => {
    expect(KANBAN_COLUMNS.filter((c) => !c.optional).map((c) => c.title)).toEqual(["Aguardando motorista", "Motorista aceitou", "Em deslocamento para coleta", "Aguardando carregamento", "Coleta iniciada", "Carga conferida", "Em viagem", "Próximo ao destino", "Descarga iniciada", "Finalizado"]);
  });
  it("cada situação real cai em uma única coluna e cancelado não aparece", () => {
    expect(kanbanColumn("driver_assigned")).toBe("accepted");
    expect(kanbanColumn("loading")).toBe("loading");
    expect(kanbanColumn("unloading")).toBe("unloading");
    expect(kanbanColumn("finalized")).toBe("done");
    expect(kanbanColumn("cancelled")).toBeNull();
    const statuses = KANBAN_COLUMNS.flatMap((c) => c.statuses);
    expect(new Set(statuses).size).toBe(statuses.length);
  });
  it("finalizados antigos ficam fora; filtros de cliente e ocorrência valem", () => {
    const today = order({ status: "delivered", actual_delivery_at: iso(-60) });
    const old = order({ status: "delivered", actual_delivery_at: iso(-3 * 1440) });
    const withIncident = order({ client_name: "Beta", incident: { id: "i", type: "breakdown", description: null, severity: null, created_at: iso(-5) } });
    const cancelled = order({ status: "cancelled" });
    const all = [today, old, withIncident, cancelled];
    expect(kanbanOrders(all, {}, now).map((o) => o.id)).toEqual([today.id, withIncident.id]);
    expect(kanbanOrders(all, { period: "last7" }, now).map((o) => o.id)).toContain(old.id);
    expect(kanbanOrders(all, { client: "Beta" }, now).map((o) => o.id)).toEqual([withIncident.id]);
    expect(kanbanOrders(all, { incident: "with" }, now).map((o) => o.id)).toEqual([withIncident.id]);
    expect(kanbanOrders(all, { incident: "without" }, now).map((o) => o.id)).toEqual([today.id]);
  });
});

describe("indicadores da visão geral", () => {
  const orders = [
    order({ status: "awaiting_driver" }), order({ status: "negotiating" }), order({ status: "at_pickup", driver_id: "d2" }), order({ status: "loading", driver_id: "d3" }),
    order({ status: "in_transit", driver_id: "d4" }), order({ status: "unloading", driver_id: "d5" }), order({ status: "planning" }),
    order({ status: "delivered", actual_delivery_at: iso(-30) }), order({ status: "delivered", actual_delivery_at: iso(-2 * 1440) }), order({ status: "cancelled" }),
    order({ status: "in_transit", deleted_at: iso(-1) }),
  ];
  const count = (key: Parameters<typeof freightIndicatorOrders>[0]) => freightIndicatorOrders(key, orders, now).length;
  it("conta fretes ativos sem rascunhos, concluídos, cancelados ou excluídos", () => {
    expect(count("active")).toBe(6);
    expect(count("awaiting_driver")).toBe(2);
    expect(count("awaiting_pickup")).toBe(1);
    expect(count("loading")).toBe(1);
    expect(count("transit")).toBe(1);
    expect(count("near")).toBe(1);
    expect(count("done")).toBe(1);
  });
  it("as etapas somam o total de fretes ativos", () => {
    expect(count("awaiting_driver") + count("awaiting_pickup") + count("loading") + count("transit") + count("near")).toBe(count("active"));
  });
  it("ocorrência de frete finalizado não conta", () => {
    const open = { id: "i", type: "breakdown", description: null, severity: null, created_at: iso(-5) };
    const rows = [order({ incident: open }), order({ status: "delivered", actual_delivery_at: iso(-5), incident: open })];
    expect(freightIndicatorOrders("incident", rows, now)).toHaveLength(1);
  });
  it("motoristas: online, disponíveis, em operação e offline, só aprovados", () => {
    const fleet = [
      driver({ user_id: "d4", status: "on_trip", availability: "em_frete" }),
      driver({ user_id: "a", status: "available", availability: "disponivel" }),
      driver({ user_id: "b", status: "offline", availability: "disponivel" }),
      driver({ user_id: "c", status: "available", availability: "disponivel", approval_status: "rejected" }),
    ];
    const total = (key: Parameters<typeof driverIndicatorRows>[0]) => driverIndicatorRows(key, fleet, orders).map((d) => d.user_id);
    expect(total("online")).toEqual(["d4", "a"]);
    expect(total("available")).toEqual(["a"]);
    expect(total("operating")).toEqual(["d4"]);
    expect(total("offline")).toEqual(["b"]);
  });
});

describe("alertas", () => {
  it("ordena por prioridade e só usa registros reais", () => {
    const late = order({ status: "awaiting_driver", pickup_window_start: iso(-30) });
    const future = order({ status: "awaiting_driver", pickup_window_start: iso(600) });
    const running = order({ driver_id: "d1" });
    const finished = order({ status: "delivered", actual_delivery_at: iso(-10) });
    const alerts = buildAlerts({
      orders: [late, future, running, finished],
      incidents: [incident({ id: "c", order_id: running.id, priority: "critical" }), incident({ id: "r", order_id: running.id, request_id: "req" }), incident({ id: "done", order_id: finished.id, priority: "critical" }), incident({ id: "res", order_id: running.id, resolved_at: iso(-1) })],
      detected: [{ order_id: running.id, type: "gps_lost", description: "Sem atualização GPS há 10 min", severity: "medium", alert_key: "k", metadata: { started_at: iso(-10) } }],
      now,
    });
    // Same priority: the oldest comes first.
    expect(alerts.map((a) => a.id)).toEqual(["incident:c", `unassigned:${late.id}`, `unassigned:${future.id}`, "incident:r", "detected:k"]);
    expect(alerts.map((a) => a.level)).toEqual(["critical", "high", "medium", "medium", "medium"]);
    expect(alerts[0]?.level).toBe("critical");
    expect(alerts.find((a) => a.id === "incident:r")?.title).toContain("Solicitação do motorista");
  });
  it("sem dados não há alertas", () => expect(buildAlerts({ orders: [], incidents: [], detected: [], now })).toEqual([]));
});

describe("indicadores gerenciais", () => {
  const done1 = order({ status: "delivered", actual_delivery_at: iso(-60), driver_id: "d1", driver: { full_name: "Ana", phone: null }, recorded_distance_km: 120, work: { name: "Obra 1" } });
  const done2 = order({ status: "finalized", actual_delivery_at: iso(-120), driver_id: "d1", driver: { full_name: "Ana", phone: null }, distance_km: 80, client_name: "Beta" });
  const pending = order({ status: "in_transit", delivery_window_start: iso(60), driver_id: "d2", driver: { full_name: "Bia", phone: null } });
  const yesterday = order({ status: "delivered", actual_delivery_at: iso(-1440) });
  const cancelled = order({ status: "cancelled", updated_at: iso(-20) });
  const all = [done1, done2, pending, yesterday, cancelled];
  const bounds = panelBounds("today", now);
  const stats = operationStats(all, [incident({ created_at: iso(-10) }), incident({ id: "i2", created_at: iso(-3000) })], bounds);
  it("separa realizados, cancelados, ativos e ocorrências do período", () => {
    expect(stats.done).toBe(2);
    expect(stats.cancelled).toBe(1);
    expect(stats.active).toBe(1);
    expect(stats.incidents).toBe(1);
  });
  it("percentual concluído = concluídos sobre fretes do período, sem cancelados", () => expect(stats.completionRate).toBe(67));
  it("quilometragem usa o medido e avisa quando há distância planejada", () => { expect(stats.km).toBe(200); expect(stats.estimatedKm).toBe(true); });
  it("ranking por motorista, cliente e obra", () => {
    expect(stats.byDriver[0]).toMatchObject({ label: "Ana", freights: 2, done: 2, km: 200 });
    expect(stats.byClient.map((r) => r.label)).toEqual(["Alfa", "Beta"]);
    expect(stats.byWork).toEqual([{ key: "Obra 1", label: "Obra 1", freights: 1, done: 1, km: 120 }]);
  });
  it("sem fretes no período não inventa percentual", () => expect(operationStats([], [], bounds).completionRate).toBeNull());
  it("compara hoje com ontem e 7 dias com os 7 anteriores", () => {
    const rows = comparePeriods(all, now);
    expect(rows[0]).toMatchObject({ key: "day", current: 2, previous: 1, pct: 100 });
    expect(rows[1]).toMatchObject({ key: "week", current: 3, previous: 0, pct: null });
  });
  it("a lista aberta por um indicador tem o mesmo total do indicador", () => {
    const scoped = scopedOrders(all, bounds), kpis = boardKpis(scoped, now, DEFAULT_MONITORING);
    for (const key of ["total", "done", "pending", "late", "drivers", "vehicles"] as const) expect(kpiOrders(key, scoped, all, now)).toHaveLength(kpis[key]);
  });
});

describe("filtros do mapa", () => {
  const fresh = iso(-1), old = iso(-120);
  const rows = [order({ driver_id: "d1", status: "en_route_pickup", last_ping_at: fresh }), order({ driver_id: "d2", status: "at_pickup", last_ping_at: old }), order({ driver_id: "d3", status: "in_transit", last_ping_at: fresh }), order({ driver_id: "d4", status: "delivered", last_ping_at: fresh })];
  const ids = (filter: Parameters<typeof filterTrackingOrders>[1]) => filterTrackingOrders(rows, filter, "", now, DEFAULT_MONITORING).map((o) => o.driver_id);
  it("nunca mostra fretes finalizados", () => expect(ids("all")).toEqual(["d1", "d2", "d3"]));
  it("online, offline, em deslocamento, aguardando coleta e em entrega", () => {
    expect(ids("online")).toEqual(["d1", "d3"]);
    expect(ids("offline")).toEqual(["d2"]);
    expect(ids("moving")).toEqual(["d1"]);
    expect(ids("pickup")).toEqual(["d2"]);
    expect(ids("delivery")).toEqual(["d3"]);
  });
});
