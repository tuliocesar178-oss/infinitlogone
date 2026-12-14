import { memo, useMemo, useState } from "react";
import { AlertTriangle, Clock3, MapPin, MapPinned, RotateCcw, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "@/lib/order-status";
import type { BoardOrder } from "@/lib/operation-board";
import { deadline, DEADLINE_LABELS, deliveryPlannedAt, type MonitoringSettings } from "@/lib/operation-board-monitor";
import { KANBAN_COLUMNS, PERIOD_LABELS, kanbanColumn, kanbanOrders, orderHasIncident, type KanbanFilters, type PanelPeriod } from "@/lib/operation-panel";

export interface FreightKanbanProps {
  orders: BoardOrder[];
  filters: KanbanFilters;
  now: number;
  settings: MonitoringSettings;
  onFilters: (patch: KanbanFilters) => void;
  onClear: () => void;
  onOpen: (id: string) => void;
  onRoute: (id: string) => void;
}

const PERIODS: PanelPeriod[] = ["all", "today", "week", "last7", "last30"];
const selectClass = "h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm";
const when = (value: number | null) => (value == null ? null : new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }));

function KanbanCard({ order, now, settings, onOpen, onRoute }: { order: BoardOrder; now: number; settings: MonitoringSettings; onOpen: (id: string) => void; onRoute: (id: string) => void }) {
  const timing = deadline(order, now, settings);
  const incident = orderHasIncident(order);
  const forecast = when(timing.eta) ?? when(timing.due ?? deliveryPlannedAt(order));
  const vehicle = [order.vehicle?.model, order.vehicle?.plate].filter(Boolean).join(" · ");
  return (
    <li className={cn("rounded-md border bg-background", incident ? "border-destructive" : timing.state === "late" ? "border-warning" : "border-border")}>
      <button type="button" onClick={() => onOpen(order.id)} aria-label={`Abrir detalhes do frete ${order.code}`} className="block w-full rounded-md p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
        <span className="flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-bold text-brand">#{order.code}</span>
          {incident && <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-destructive"><AlertTriangle className="h-3 w-3" />Ocorrência</span>}
        </span>
        <span className="mt-1 block truncate text-sm font-semibold">{order.client_name ?? "Cliente não informado"}</span>
        {order.work?.name && <span className="block truncate text-xs text-brand">Obra: {order.work.name}</span>}
        <span className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{order.origin_city ?? "Origem"} → {order.destination_city ?? "Destino"}</span></span>
        <span className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground"><Truck className="h-3 w-3 shrink-0" /><span className="truncate">{order.driver?.full_name ?? "Sem motorista"}{vehicle ? ` · ${vehicle}` : ""}</span></span>
        <span className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3 w-3 shrink-0" /><span className="truncate">{forecast ? `Previsão: ${forecast}` : "Sem previsão de entrega"}</span></span>
        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="rounded-sm bg-accent px-1.5 py-0.5 font-medium">{STATUS_LABEL[order.status] ?? order.status}</span>
          {timing.state !== "done" && timing.state !== "undefined" && <span className={cn(timing.state === "late" ? "text-destructive" : timing.state === "on_time" ? "text-muted-foreground" : "text-warning")}>{DEADLINE_LABELS[timing.state]}</span>}
        </span>
      </button>
      {order.driver_id && kanbanColumn(order.status) !== "done" && (
        <div className="border-t border-border px-2 py-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onRoute(order.id)}><MapPinned />Ver no mapa</Button>
        </div>
      )}
    </li>
  );
}

export const FreightKanban = memo(function FreightKanban({ orders, filters, now, settings, onFilters, onClear, onOpen, onRoute }: FreightKanbanProps) {
  const visible = useMemo(() => kanbanOrders(orders, filters, now), [orders, filters, now]);
  const columns = KANBAN_COLUMNS.filter((c) => !c.optional || visible.some((o) => c.statuses.includes(o.status)));
  const [mobileColumn, setMobileColumn] = useState<string>("");
  const firstFilled = columns.find((c) => visible.some((o) => c.statuses.includes(o.status)))?.key ?? columns[0]?.key ?? "";
  const shownOnMobile = columns.some((c) => c.key === mobileColumn) ? mobileColumn : firstFilled;
  const options = useMemo(() => ({
    client: [...new Set(orders.map((o) => o.client_name).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    work: [...new Set(orders.map((o) => o.work?.name).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    driver: [...new Map(orders.filter((o) => o.driver_id).map((o) => [o.driver_id ?? "", o.driver?.full_name ?? "Motorista"])).entries()],
  }), [orders]);
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Filtros do acompanhamento">
        <input aria-label="Buscar no acompanhamento" placeholder="Frete, cliente, placa, cidade…" value={filters.q ?? ""} onChange={(e) => onFilters({ q: e.target.value })} className="col-span-2 h-9 min-w-0 rounded-md border border-input bg-background px-3 text-sm sm:min-w-[160px] sm:flex-1" />
        <select aria-label="Filtrar por cliente" value={filters.client ?? ""} onChange={(e) => onFilters({ client: e.target.value })} className={selectClass}><option value="">Cliente: todos</option>{options.client.map((v) => <option key={v} value={v}>{v}</option>)}</select>
        <select aria-label="Filtrar por obra" value={filters.work ?? ""} onChange={(e) => onFilters({ work: e.target.value })} className={selectClass}><option value="">Obra: todas</option>{options.work.map((v) => <option key={v} value={v}>{v}</option>)}</select>
        <select aria-label="Filtrar por motorista" value={filters.driver ?? ""} onChange={(e) => onFilters({ driver: e.target.value })} className={selectClass}><option value="">Motorista: todos</option>{options.driver.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <select aria-label="Filtrar por período" value={filters.period ?? "all"} onChange={(e) => onFilters({ period: e.target.value as PanelPeriod })} className={selectClass}>{PERIODS.map((p) => <option key={p} value={p}>Período: {PERIOD_LABELS[p]}</option>)}</select>
        <select aria-label="Filtrar por status" value={filters.column ?? ""} onChange={(e) => onFilters({ column: e.target.value })} className={selectClass}><option value="">Status: todos</option>{KANBAN_COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.title}</option>)}</select>
        <select aria-label="Filtrar por ocorrência" value={filters.incident ?? ""} onChange={(e) => onFilters({ incident: e.target.value })} className={selectClass}><option value="">Ocorrência: todas</option><option value="with">Com ocorrência</option><option value="without">Sem ocorrência</option></select>
        <Button variant="ghost" size="sm" onClick={onClear}><RotateCcw />Limpar</Button>
      </div>
      <p className="text-xs text-muted-foreground">{visible.length} frete(s) · a etapa reflete os eventos registrados; para mudar, abra os detalhes do frete.{(filters.period ?? "all") === "all" && " Finalizados: somente os de hoje."}</p>
      <label className="flex items-center gap-2 text-sm md:hidden">
        <span className="shrink-0 text-muted-foreground">Etapa</span>
        <select aria-label="Etapa exibida" value={shownOnMobile} onChange={(e) => setMobileColumn(e.target.value)} className={cn(selectClass, "flex-1")}>
          {columns.map((c) => <option key={c.key} value={c.key}>{c.title} ({visible.filter((o) => c.statuses.includes(o.status)).length})</option>)}
        </select>
      </label>
      <div className="min-w-0 md:overflow-x-auto md:pb-2" tabIndex={0} role="region" aria-label="Quadro de acompanhamento dos fretes">
        <div className="md:flex md:min-w-max md:gap-3">
          {columns.map((column) => {
            const rows = visible.filter((o) => column.statuses.includes(o.status));
            return (
              <div key={column.key} className={cn("min-w-0 rounded-md border border-border bg-surface-2/40 md:flex md:max-h-[560px] md:w-64 md:shrink-0 md:flex-col", column.key !== shownOnMobile && "hidden md:flex")}>
                <h3 className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-sm font-semibold">
                  <span className="truncate">{column.title}</span>
                  <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs tabular-nums">{rows.length}</span>
                </h3>
                <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                  {rows.map((o) => <KanbanCard key={o.id} order={o} now={now} settings={settings} onOpen={onOpen} onRoute={onRoute} />)}
                  {!rows.length && <li className="py-6 text-center text-xs text-muted-foreground">Nenhum frete</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
