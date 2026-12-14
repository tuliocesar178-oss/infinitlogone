// Pure rules of the unified Painel Operacional: one predicate per indicator so a
// count and the list it opens can never diverge.
import {
  ACTIVE_STATUSES,
  DELIVERED_STATUSES,
  activeBoardIncident,
  activeMonitoringIncidents,
  isMonitoredFreight,
  type BoardOrder,
} from "@/lib/operation-board";
import {
  DEFAULT_MONITORING,
  deadline,
  deliveryPlannedAt,
  periodBounds,
  saoDay,
  scopedOrders,
  timestamp,
  within,
  type DetectedAlert,
  type MonitoringSettings,
} from "@/lib/operation-board-monitor";
import { countedKm } from "@/lib/km-report";

export const BOARD_HOME = "/painel-operacao";

export type PanelDriver = {
  user_id: string;
  full_name: string | null;
  phone: string | null;
  photo_url: string | null;
  status: string;
  availability: string;
  approval_status: string;
  last_seen_at: string | null;
  city: string | null;
};

export type PanelIncident = {
  id: string;
  order_id: string;
  type: string;
  description: string | null;
  severity: string | null;
  priority?: string | null;
  created_at: string;
  resolved_at: string | null;
  closed_at?: string | null;
  acknowledged_at?: string | null;
  request_id?: string | null;
};

export const ALERT_LABELS: Record<string, string> = {
  route_deviation: "Desvio de rota",
  prolonged_stop: "Parada prolongada",
  gps_lost: "Sem rastreamento",
  delivery_late: "Entrega em atraso",
  deadline_near: "Prazo próximo",
  traffic: "Trânsito",
  breakdown: "Problema mecânico",
  accident: "Acidente",
  other: "Outra ocorrência",
};

/* ---------------------------------- Kanban --------------------------------- */

export type KanbanColumn = { key: string; title: string; statuses: readonly string[]; optional?: boolean };

// Columns group the real freight status; nothing here changes a status.
export const KANBAN_COLUMNS: readonly KanbanColumn[] = [
  { key: "draft", title: "Em preparação", statuses: ["planning", "created", "preparing"], optional: true },
  { key: "awaiting", title: "Aguardando motorista", statuses: ["awaiting_driver", "negotiating"] },
  { key: "accepted", title: "Motorista aceitou", statuses: ["driver_assigned"] },
  { key: "to_pickup", title: "Em deslocamento para coleta", statuses: ["en_route_pickup", "in_transit_to_pickup", "near_pickup", "arriving_pickup"] },
  { key: "at_pickup", title: "Aguardando carregamento", statuses: ["at_pickup"] },
  { key: "loading", title: "Coleta iniciada", statuses: ["loading"] },
  { key: "loaded", title: "Carga conferida", statuses: ["picked_up", "loaded"] },
  { key: "transit", title: "Em viagem", statuses: ["out_for_delivery", "in_transit"] },
  { key: "near", title: "Próximo ao destino", statuses: ["near_destination", "arriving_destination", "at_destination"] },
  { key: "unloading", title: "Descarga iniciada", statuses: ["unloading"] },
  { key: "done", title: "Finalizado", statuses: ["delivered", "finalized"] },
  { key: "paused", title: "Etapa pausada por ocorrência", statuses: ["incident"], optional: true },
];

export function kanbanColumn(status: string): string | null {
  return KANBAN_COLUMNS.find((column) => column.statuses.includes(status))?.key ?? null;
}

export function orderHasIncident(order: BoardOrder): boolean {
  return Boolean(activeBoardIncident(order)) || (isMonitoredFreight(order) && order.status === "incident");
}

export type PanelPeriod = "all" | "today" | "tomorrow" | "week" | "last7" | "last30" | "month" | "custom";
export const PERIOD_LABELS: Record<PanelPeriod, string> = {
  all: "Todos",
  today: "Hoje",
  tomorrow: "Amanhã",
  week: "Próximos 7 dias",
  last7: "Últimos 7 dias",
  last30: "Últimos 30 dias",
  month: "Este mês",
  custom: "Personalizado",
};

const DAY = 86_400_000;

/** Bounds in São Paulo calendar days; reuses the board's boundary rules. */
export function panelBounds(period: PanelPeriod, now: number, from = "", to = ""): [number, number] {
  const today = saoDay(now);
  if (period === "last7") return periodBounds("custom", now, saoDay(now - 6 * DAY), today);
  if (period === "last30") return periodBounds("custom", now, saoDay(now - 29 * DAY), today);
  if (period === "month") return periodBounds("custom", now, `${today.slice(0, 8)}01`, today);
  if (period === "all") return periodBounds("today", now);
  return periodBounds(period, now, from, to);
}

export function previousBounds(bounds: [number, number]): [number, number] {
  return [bounds[0] - (bounds[1] - bounds[0]), bounds[0]];
}

export const completedAt = (order: BoardOrder) => timestamp(order.actual_delivery_at ?? order.completed_at);

export type KanbanFilters = {
  client?: string | undefined;
  work?: string | undefined;
  driver?: string | undefined;
  column?: string | undefined;
  incident?: string | undefined;
  period?: PanelPeriod | undefined;
  q?: string | undefined;
};

/**
 * Freights shown on the board. Cancelled ones never appear; finished ones are
 * limited to the chosen period (today when no period is chosen) so the last
 * column does not grow without bound.
 */
export function kanbanOrders(orders: readonly BoardOrder[], filters: KanbanFilters, now: number): BoardOrder[] {
  const period = filters.period ?? "all";
  const bounds = panelBounds(period, now);
  const term = filters.q?.trim().toLocaleLowerCase("pt-BR") ?? "";
  return [...new Map(orders.map((o) => [o.id, o])).values()].filter((o) => {
    const column = kanbanColumn(o.status);
    if (!column) return false;
    if (filters.client && o.client_name !== filters.client) return false;
    if (filters.work && o.work?.name !== filters.work) return false;
    if (filters.driver && o.driver_id !== filters.driver) return false;
    if (filters.column && column !== filters.column) return false;
    if (filters.incident === "with" && !orderHasIncident(o)) return false;
    if (filters.incident === "without" && orderHasIncident(o)) return false;
    const done = DELIVERED_STATUSES.includes(o.status);
    if (done && !within(completedAt(o), bounds)) return false;
    if (!done && period !== "all" && !within(deliveryPlannedAt(o) ?? timestamp(o.created_at), bounds)) return false;
    if (!term) return true;
    return [o.code, o.client_name, o.work?.name, o.driver?.full_name, o.vehicle?.plate, o.origin_city, o.destination_city]
      .some((value) => value?.toLocaleLowerCase("pt-BR").includes(term));
  });
}

/* -------------------------------- Indicators ------------------------------- */

const AWAITING_DRIVER = ["awaiting_driver", "negotiating"];
const AWAITING_PICKUP = ["driver_assigned", "en_route_pickup", "in_transit_to_pickup", "near_pickup", "arriving_pickup", "at_pickup"];
const LOADING = ["loading", "picked_up", "loaded"];
const IN_TRANSIT = ["out_for_delivery", "in_transit"];
const NEAR_DESTINATION = ["near_destination", "arriving_destination", "at_destination", "unloading"];

export const FREIGHT_INDICATORS = [
  { key: "active", label: "Fretes ativos", hint: "Publicados e ainda não concluídos." },
  { key: "awaiting_driver", label: "Aguardando motorista", hint: "Publicados sem motorista confirmado." },
  { key: "awaiting_pickup", label: "Aguardando coleta", hint: "Motorista confirmado até a chegada na coleta." },
  { key: "loading", label: "Em carregamento", hint: "Coleta iniciada ou carga conferida." },
  { key: "transit", label: "Em trânsito", hint: "Em viagem para o destino." },
  { key: "near", label: "Próximos ao destino", hint: "Chegando, no destino ou descarregando." },
  { key: "done", label: "Finalizados hoje", hint: "Entregues ou finalizados hoje." },
  { key: "incident", label: "Com ocorrências", hint: "Fretes ativos com ocorrência aberta." },
] as const;
export type FreightIndicatorKey = (typeof FREIGHT_INDICATORS)[number]["key"];

export const DRIVER_INDICATORS = [
  { key: "online", label: "Motoristas online", hint: "Aprovados com o aplicativo online." },
  { key: "available", label: "Motoristas disponíveis", hint: "Online, disponíveis e sem frete em andamento." },
  { key: "operating", label: "Motoristas em operação", hint: "Com frete em andamento." },
  { key: "offline", label: "Motoristas offline", hint: "Aprovados, offline e sem frete em andamento." },
] as const;
export type DriverIndicatorKey = (typeof DRIVER_INDICATORS)[number]["key"];

export function freightIndicatorOrders(key: FreightIndicatorKey, orders: readonly BoardOrder[], now: number): BoardOrder[] {
  const unique = [...new Map(orders.map((o) => [o.id, o])).values()];
  const today = periodBounds("today", now);
  return unique.filter((o) => {
    if (key === "done") return DELIVERED_STATUSES.includes(o.status) && within(completedAt(o), today);
    if (!isMonitoredFreight(o)) return false;
    if (key === "active") return AWAITING_DRIVER.includes(o.status) || ACTIVE_STATUSES.includes(o.status);
    if (key === "awaiting_driver") return AWAITING_DRIVER.includes(o.status);
    if (key === "awaiting_pickup") return AWAITING_PICKUP.includes(o.status);
    if (key === "loading") return LOADING.includes(o.status);
    if (key === "transit") return IN_TRANSIT.includes(o.status);
    if (key === "near") return NEAR_DESTINATION.includes(o.status);
    return orderHasIncident(o);
  });
}

export function operatingDriverIds(orders: readonly BoardOrder[]): Set<string> {
  return new Set(orders.filter((o) => isMonitoredFreight(o) && ACTIVE_STATUSES.includes(o.status)).map((o) => o.driver_id).filter((id): id is string => Boolean(id)));
}

export function driverIndicatorRows(key: DriverIndicatorKey, fleet: readonly PanelDriver[], orders: readonly BoardOrder[]): PanelDriver[] {
  const operating = operatingDriverIds(orders);
  return fleet.filter((d) => {
    if (d.approval_status !== "active") return false;
    const busy = operating.has(d.user_id);
    if (key === "operating") return busy;
    if (key === "online") return d.status !== "offline";
    if (key === "available") return d.status !== "offline" && d.availability === "disponivel" && !busy;
    return d.status === "offline" && !busy;
  });
}

/* ---------------------------------- Alerts --------------------------------- */

export type AlertLevel = "critical" | "high" | "medium" | "low";
export const ALERT_LEVEL_LABEL: Record<AlertLevel, string> = { critical: "Crítico", high: "Alta", medium: "Média", low: "Baixa" };
const LEVEL_ORDER: Record<AlertLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export type PanelAlert = {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  orderId: string;
  at: string | null;
  source: "incident" | "request" | "detected" | "unassigned";
};

/** Every alert comes from a stored incident, a server detection or a real freight state. */
export function buildAlerts(input: { orders: readonly BoardOrder[]; incidents: readonly PanelIncident[]; detected: readonly DetectedAlert[]; now: number }): PanelAlert[] {
  const { orders, incidents, detected, now } = input;
  const byId = new Map(orders.map((o) => [o.id, o]));
  const alerts: PanelAlert[] = [];
  for (const i of activeMonitoringIncidents(incidents, orders)) {
    const label = ALERT_LABELS[i.type] ?? i.type;
    alerts.push({
      id: `incident:${i.id}`,
      level: i.priority === "critical" ? "critical" : i.severity === "high" || i.priority === "high" ? "high" : "medium",
      title: i.request_id ? `Solicitação do motorista · ${label}` : label,
      detail: i.description ?? "Sem descrição",
      orderId: i.order_id,
      at: i.created_at,
      source: i.request_id ? "request" : "incident",
    });
  }
  for (const d of detected) {
    const order = byId.get(d.order_id);
    if (!order || !isMonitoredFreight(order)) continue;
    alerts.push({ id: `detected:${d.alert_key}`, level: d.severity === "high" ? "high" : "medium", title: ALERT_LABELS[d.type] ?? d.type, detail: d.description, orderId: d.order_id, at: d.metadata.started_at, source: "detected" });
  }
  for (const o of byId.values()) {
    if (!isMonitoredFreight(o) || !AWAITING_DRIVER.includes(o.status)) continue;
    const pickup = timestamp(o.pickup_window_start ?? o.scheduled_at);
    const level: AlertLevel = pickup == null ? "low" : pickup - now <= 2 * 3_600_000 ? "high" : "medium";
    alerts.push({
      id: `unassigned:${o.id}`,
      level,
      title: "Frete sem motorista",
      detail: pickup == null ? "Coleta sem data programada" : pickup < now ? "Horário de coleta já passou" : `Coleta programada para ${new Date(pickup).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}`,
      orderId: o.id,
      at: o.created_at,
      source: "unassigned",
    });
  }
  return alerts.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || (timestamp(a.at) ?? 0) - (timestamp(b.at) ?? 0));
}

/* --------------------------------- Statistics ------------------------------ */

export type RankRow = { key: string; label: string; freights: number; done: number; km: number };

function rank(rows: Map<string, RankRow>): RankRow[] {
  return [...rows.values()].sort((a, b) => b.freights - a.freights || b.km - a.km || a.label.localeCompare(b.label, "pt-BR")).slice(0, 8);
}

/**
 * Management numbers of a period. "Scoped" follows the board rule already in
 * use: a freight belongs to the period by its real conclusion, or by its
 * planned delivery while pending; cancelled freights are counted apart.
 */
export function operationStats(orders: readonly BoardOrder[], incidents: readonly PanelIncident[], bounds: [number, number]) {
  const unique = [...new Map(orders.map((o) => [o.id, o])).values()];
  const scoped = scopedOrders(unique, bounds);
  const done = scoped.filter((o) => DELIVERED_STATUSES.includes(o.status));
  const cancelled = unique.filter((o) => o.status === "cancelled" && within(timestamp(o.updated_at), bounds));
  const created = unique.filter((o) => within(timestamp(o.created_at), bounds));
  const active = unique.filter((o) => isMonitoredFreight(o) && (AWAITING_DRIVER.includes(o.status) || ACTIVE_STATUSES.includes(o.status)));
  let km = 0;
  let estimatedKm = false;
  const drivers = new Map<string, RankRow>();
  const clients = new Map<string, RankRow>();
  const works = new Map<string, RankRow>();
  const add = (map: Map<string, RankRow>, key: string | null | undefined, label: string | null | undefined, isDone: boolean, distance: number) => {
    if (!key) return;
    const row = map.get(key) ?? { key, label: label || "Não informado", freights: 0, done: 0, km: 0 };
    row.freights++;
    if (isDone) { row.done++; row.km += distance; }
    map.set(key, row);
  };
  for (const o of scoped) {
    const isDone = DELIVERED_STATUSES.includes(o.status);
    const counted = isDone ? countedKm(o) : { km: 0, estimated: false };
    if (isDone) { km += counted.km; estimatedKm ||= counted.estimated && counted.km > 0; }
    add(drivers, o.driver_id, o.driver?.full_name ?? "Motorista", isDone, counted.km);
    add(clients, o.client_name, o.client_name, isDone, counted.km);
    add(works, o.work?.name, o.work?.name, isDone, counted.km);
  }
  return {
    scoped,
    created: created.length,
    active: active.length,
    done: done.length,
    cancelled: cancelled.length,
    km,
    estimatedKm,
    incidents: incidents.filter((i) => within(timestamp(i.created_at), bounds)).length,
    completionRate: scoped.length ? Math.round((done.length / scoped.length) * 100) : null,
    byDriver: rank(drivers),
    byClient: rank(clients),
    byWork: rank(works),
  };
}

export type PeriodComparison = { key: "day" | "week" | "month"; label: string; current: number; previous: number; previousLabel: string; pct: number | null };

/** Finished freights: today vs yesterday, last 7 days vs the 7 before, last 30 vs the 30 before. */
export function comparePeriods(orders: readonly BoardOrder[], now: number): PeriodComparison[] {
  const unique = [...new Map(orders.map((o) => [o.id, o])).values()].filter((o) => DELIVERED_STATUSES.includes(o.status));
  const count = (bounds: [number, number]) => unique.filter((o) => within(completedAt(o), bounds)).length;
  const rows: { key: PeriodComparison["key"]; label: string; previousLabel: string; bounds: [number, number] }[] = [
    { key: "day", label: "Hoje", previousLabel: "ontem", bounds: panelBounds("today", now) },
    { key: "week", label: "Últimos 7 dias", previousLabel: "7 dias anteriores", bounds: panelBounds("last7", now) },
    { key: "month", label: "Últimos 30 dias", previousLabel: "30 dias anteriores", bounds: panelBounds("last30", now) },
  ];
  return rows.map((row) => {
    const current = count(row.bounds);
    const previous = count(previousBounds(row.bounds));
    return { key: row.key, label: row.label, previousLabel: row.previousLabel, current, previous, pct: previous > 0 ? Math.round(((current - previous) / previous) * 100) : null };
  });
}

/** Stage counts of the former Dashboard, computed from the shared board data. */
export function stageCounts(orders: readonly BoardOrder[], pendingOfferOrderIds: readonly string[], now: number) {
  const offers = new Set(pendingOfferOrderIds);
  const today = periodBounds("today", now);
  const counts = { planning: 0, preparing: 0, awaiting_driver: 0, offer_sent: 0, negotiation: 0, en_route_pickup: 0, at_pickup: 0, in_transit: 0, near_destination: 0, delivered_today: 0, incident: 0 };
  for (const o of new Map(orders.map((order) => [order.id, order])).values()) {
    if (o.status === "planning") counts.planning++;
    else if (o.status === "preparing" || o.status === "created") counts.preparing++;
    else if (o.status === "awaiting_driver") { if (offers.has(o.id)) counts.offer_sent++; else counts.awaiting_driver++; }
    else if (o.status === "negotiating") counts.negotiation++;
    else if (["driver_assigned", "en_route_pickup", "in_transit_to_pickup", "near_pickup", "arriving_pickup"].includes(o.status)) counts.en_route_pickup++;
    else if (LOADING.includes(o.status) || o.status === "at_pickup") counts.at_pickup++;
    else if (IN_TRANSIT.includes(o.status)) counts.in_transit++;
    else if (NEAR_DESTINATION.includes(o.status)) counts.near_destination++;
    else if (DELIVERED_STATUSES.includes(o.status) && within(completedAt(o), today)) counts.delivered_today++;
    else if (o.status === "incident") counts.incident++;
  }
  return counts;
}

/* ------------------------- Records behind a number ------------------------- */

/** Freights behind a delivery KPI; mirrors boardKpis so list and number agree. */
export function kpiOrders(key: string, scoped: readonly BoardOrder[], all: readonly BoardOrder[], now: number, settings: MonitoringSettings = DEFAULT_MONITORING): BoardOrder[] {
  const unique = (rows: readonly BoardOrder[]) => [...new Map(rows.map((o) => [o.id, o])).values()];
  if (key === "today") return unique(all).filter((o) => within(deliveryPlannedAt(o), periodBounds("today", now)));
  if (key === "next24") return unique(all).filter((o) => within(deliveryPlannedAt(o), [now, now + DAY]));
  if (key === "unplanned") return unique(all).filter((o) => isMonitoredFreight(o) && deliveryPlannedAt(o) == null);
  return unique(scoped).filter((o) => {
    if (key === "vehicles") return ACTIVE_STATUSES.includes(o.status) && Boolean(o.vehicle_id);
    if (key === "drivers") return ACTIVE_STATUSES.includes(o.status) && Boolean(o.driver_id);
    if (key === "done") return DELIVERED_STATUSES.includes(o.status);
    if (key === "pending") return !DELIVERED_STATUSES.includes(o.status) && o.status !== "cancelled";
    if (key === "late") return deadline(o, now, settings).state === "late";
    return true;
  });
}

export const DELAY_BUCKETS = ["Até 30 min", "31–120 min", "Mais de 2h"] as const;

/** Freights behind a chart bar or list row of the performance charts. */
export function chartOrders(filter: string, value: string, orders: readonly BoardOrder[], incidents: readonly PanelIncident[], bounds: [number, number]): BoardOrder[] {
  const unique = [...new Map(orders.map((o) => [o.id, o])).values()];
  const day = (t: number | null) => (t == null ? null : saoDay(t));
  if (filter === "category") {
    const ids = new Set(incidents.filter((i) => i.type === value && within(timestamp(i.created_at), bounds)).map((i) => i.order_id));
    return unique.filter((o) => ids.has(o.id));
  }
  return unique.filter((o) => {
    const planned = deliveryPlannedAt(o), actual = completedAt(o);
    if (filter === "day") return day(planned) === value || (DELIVERED_STATUSES.includes(o.status) && day(actual) === value);
    if (filter === "status") return o.status === value && (within(planned, bounds) || within(actual, bounds));
    if (filter === "delay") {
      const due = timestamp(o.delivery_window_end);
      if (!DELIVERED_STATUSES.includes(o.status) || !within(actual, bounds) || actual == null || due == null || actual <= due) return false;
      const minutes = (actual - due) / 60_000;
      return value === (minutes <= 30 ? DELAY_BUCKETS[0] : minutes <= 120 ? DELAY_BUCKETS[1] : DELAY_BUCKETS[2]);
    }
    return false;
  });
}

export { DEFAULT_MONITORING };
export type { MonitoringSettings };
