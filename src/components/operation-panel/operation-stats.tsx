import { memo, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { BoardKpis, type KpiKey } from "@/components/operation-board/board-kpis";
import { BoardPerformance } from "@/components/operation-board/board-performance";
import { StatusCards } from "@/components/orders/status-cards";
import type { BoardOrder } from "@/lib/operation-board";
import type { MonitoringSettings } from "@/lib/operation-board-monitor";
import { formatKm } from "@/lib/km-report";
import { STATUS_LABEL } from "@/lib/order-status";
import type { Database } from "@/integrations/supabase/types";
import { PERIOD_LABELS, comparePeriods, operationStats, panelBounds, stageCounts, type PanelPeriod, type RankRow } from "@/lib/operation-panel";

type Incident = Database["public"]["Tables"]["incidents"]["Row"];
export interface OperationStatsProps {
  orders: BoardOrder[];
  incidents: Incident[];
  pendingOfferOrderIds: string[];
  now: number;
  settings: MonitoringSettings;
  period: PanelPeriod;
  from: string;
  to: string;
  selectedKpi: string | null;
  onPeriod: (patch: { period?: PanelPeriod; from?: string; to?: string }) => void;
  onKpi: (key: KpiKey) => void;
  onChartFilter: (key: string, value: string) => void;
}

const PERIODS: PanelPeriod[] = ["today", "last7", "last30", "month", "tomorrow", "week", "custom"];
const inputClass = "h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm";

function Ranking({ title, rows, unit }: { title: string; rows: RankRow[]; unit: string }) {
  const max = Math.max(1, ...rows.map((r) => r.freights));
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.key} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{row.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground"><b className="text-foreground">{row.freights}</b> {unit} · {row.done} concl.{row.km > 0 ? ` · ${formatKm(row.km)}` : ""}</span>
              </div>
              <progress className="h-1.5 w-full accent-brand" max={max} value={row.freights} aria-label={`${row.label}: ${row.freights} ${unit}`} />
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">Sem registros no período.</p>}
    </div>
  );
}

/** Management view of the period: same data and rules as the live areas above. */
export const OperationStats = memo(function OperationStats({ orders, incidents, pendingOfferOrderIds, now, settings, period, from, to, selectedKpi, onPeriod, onKpi, onChartFilter }: OperationStatsProps) {
  const bounds = useMemo(() => panelBounds(period, now, from, to), [period, now, from, to]);
  const stats = useMemo(() => operationStats(orders, incidents, bounds), [orders, incidents, bounds]);
  const comparison = useMemo(() => comparePeriods(orders, now), [orders, now]);
  const stages = useMemo(() => stageCounts(orders, pendingOfferOrderIds, now), [orders, pendingOfferOrderIds, now]);
  const recent = useMemo(() => [...orders].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 6), [orders]);
  const label = `${new Date(bounds[0]).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} — ${new Date(bounds[1] - 1).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
  const tiles = [
    { label: "Fretes realizados", value: String(stats.done) },
    { label: "Fretes ativos agora", value: String(stats.active) },
    { label: "Fretes cancelados", value: String(stats.cancelled) },
    { label: "Fretes cadastrados", value: String(stats.created) },
    { label: "Entregas concluídas", value: stats.completionRate == null ? "—" : `${stats.completionRate}%`, hint: stats.completionRate == null ? "Sem fretes no período" : `${stats.done} de ${stats.scoped.length} fretes do período` },
    { label: "Quilometragem percorrida", value: formatKm(stats.km), hint: stats.estimatedKm ? "Inclui distância planejada onde não há medição" : "Fretes concluídos no período" },
    { label: "Ocorrências registradas", value: String(stats.incidents) },
  ];
  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Período de análise" value={period} onChange={(e) => onPeriod({ period: e.target.value as PanelPeriod })} className={inputClass}>
          {PERIODS.map((p) => <option key={p} value={p}>{PERIOD_LABELS[p]}</option>)}
        </select>
        {period === "custom" && <>
          <input aria-label="Data inicial" type="date" value={from} onChange={(e) => onPeriod({ from: e.target.value })} className={inputClass} />
          <input aria-label="Data final" type="date" value={to} min={from} onChange={(e) => onPeriod({ to: e.target.value })} className={inputClass} />
        </>}
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>

      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-7">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 rounded-md border border-border bg-background p-3">
            <dt className="truncate text-xs font-medium text-muted-foreground">{t.label}</dt>
            <dd className="mt-1 truncate text-2xl font-bold tabular-nums">{t.value}</dd>
            {t.hint && <dd className="mt-0.5 text-xs text-muted-foreground">{t.hint}</dd>}
          </div>
        ))}
      </dl>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Comparação de fretes finalizados</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {comparison.map((c) => {
            const Icon = c.current > c.previous ? ArrowUpRight : c.current < c.previous ? ArrowDownRight : Minus;
            return (
              <div key={c.key} className="rounded-md border border-border bg-background p-3">
                <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
                <p className="mt-1 flex items-center gap-2 text-2xl font-bold tabular-nums">{c.current}<Icon className={cn("h-5 w-5", c.current > c.previous ? "text-success" : c.current < c.previous ? "text-destructive" : "text-muted-foreground")} aria-hidden /></p>
                <p className="text-xs text-muted-foreground">{c.previous} em {c.previousLabel}{c.pct != null ? ` · ${c.pct > 0 ? "+" : ""}${c.pct}%` : ""}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Ranking title="Desempenho por motorista" rows={stats.byDriver} unit="fretes" />
        <Ranking title="Fretes por cliente" rows={stats.byClient} unit="fretes" />
        <Ranking title="Fretes por obra" rows={stats.byWork} unit="fretes" />
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Entregas do período</h3>
        <BoardKpis orders={stats.scoped} allOrders={orders} now={now} settings={settings} selected={selectedKpi ?? ""} onSelect={onKpi} />
      </div>

      <BoardPerformance orders={orders} incidents={incidents} bounds={bounds} period={label} onFilter={onChartFilter} />

      <div>
        <h3 className="mb-2 text-sm font-semibold">Fretes por etapa</h3>
        <StatusCards counts={stages} />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Fretes recentes</h3>
          <Link to="/ops/pedidos" className="text-xs font-medium text-brand hover:underline">Ver todos</Link>
        </div>
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {recent.map((o) => (
            <li key={o.id}>
              <Link to="/ops/pedidos/$id" params={{ id: o.id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-border bg-background p-3 hover:border-brand">
                <span className="min-w-0">
                  <span className="block truncate font-mono text-sm font-semibold">{o.code}</span>
                  <span className="block truncate text-xs text-muted-foreground">{o.client_name ?? "—"} · {o.origin_city ?? "—"} → {o.destination_city ?? "—"} · {STATUS_LABEL[o.status] ?? o.status}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
          {!recent.length && <li className="text-sm text-muted-foreground">Nenhum frete cadastrado.</li>}
        </ul>
      </div>
    </div>
  );
});
