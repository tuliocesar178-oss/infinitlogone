import { createFileRoute, Link, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ListChecks, MapPinned, MessageSquare, Plus, Radio, Repeat2, Search, Tv, UserSearch } from "lucide-react";
import { financialAreaTarget, getUserRolesCached } from "@/lib/roles";
import { AppShell } from "@/components/app-shell";
import { BoardHeader } from "@/components/operation-board/board-header";
import { BoardAlerts } from "@/components/operation-board/board-alerts";
import { BoardSettings } from "@/components/operation-board/board-settings";
import { KPI_ITEMS, type KpiKey } from "@/components/operation-board/board-kpis";
import { OrderDrawer } from "@/components/ops/order-drawer";
import { OperationalMapWorkspace } from "@/components/ops/operational-map-workspace";
import { PanelSection } from "@/components/operation-panel/panel-section";
import { OverviewIndicators } from "@/components/operation-panel/overview-indicators";
import { RecordsSheet } from "@/components/operation-panel/records-sheet";
import { useReservationRules } from "@/hooks/use-reservation-rules";
import { DEFAULT_RESERVATION_RULES, RESERVATION_INDICATORS, reservationGroups } from "@/lib/reservations";
import { FreightKanban } from "@/components/operation-panel/freight-kanban";
import { AlertCenter } from "@/components/operation-panel/alert-center";
import { OperationStats } from "@/components/operation-panel/operation-stats";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { activeMonitoringIncidents } from "@/lib/operation-board";
import { BOARD_ROLES, ROTATION_SECONDS, scopedOrders } from "@/lib/operation-board-monitor";
import { syncBoardAlerts } from "@/lib/operation-board.functions";
import { STATUS_LABEL } from "@/lib/order-status";
import { operationalTrackingQuery, useOperationalTracking } from "@/hooks/use-operational-tracking";
import {
  ALERT_LABELS,
  DRIVER_INDICATORS,
  FREIGHT_INDICATORS,
  PERIOD_LABELS,
  chartOrders,
  driverIndicatorRows,
  freightIndicatorOrders,
  kpiOrders,
  operatingDriverIds,
  panelBounds,
  type DriverIndicatorKey,
  type FreightIndicatorKey,
  type KanbanFilters,
  type PanelPeriod,
} from "@/lib/operation-panel";

const SECTIONS = [
  { id: "overview", title: "Visão geral da operação" },
  { id: "map", title: "Mapa operacional ao vivo" },
  { id: "kanban", title: "Acompanhamento dos fretes" },
  { id: "alerts", title: "Alertas e ocorrências" },
  { id: "stats", title: "Indicadores da operação" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

type PanelSearch = { q?: string; client?: string; work?: string; driver?: string; col?: string; incident?: string; kperiod?: PanelPeriod; period?: PanelPeriod; from?: string; to?: string };
const TEXT_KEYS = ["q", "client", "work", "driver", "col", "incident", "from", "to"] as const;
const isPeriod = (value: unknown): value is PanelPeriod => typeof value === "string" && value in PERIOD_LABELS;

const boardQuery = operationalTrackingQuery;
const MapArea = memo(OperationalMapWorkspace);
type Selection = { kind: "overview" | "kpi" | "chart"; key: string; value?: string };

export const Route = createFileRoute("/_authenticated/painel-operacao")({
  validateSearch: (search: Record<string, unknown>): PanelSearch => {
    const result: PanelSearch = {};
    for (const key of TEXT_KEYS) { const value = search[key]; if (typeof value === "string" && value) result[key] = value; }
    if (isPeriod(search["kperiod"])) result.kperiod = search["kperiod"];
    if (isPeriod(search["period"])) result.period = search["period"];
    return result;
  },
  beforeLoad: async ({ context }) => {
    const user = (context as { user?: { id: string } }).user;
    if (!user) throw redirect({ to: "/auth" });
    const roles = await getUserRolesCached(user.id);
    const financialTarget = financialAreaTarget(roles, "/painel-operacao");
    if (financialTarget) throw redirect({ to: financialTarget });
    if (!roles.some((r) => BOARD_ROLES.includes(r))) throw redirect({ to: "/" });
  },
  loader: ({ context }) => context.queryClient.ensureQueryData(boardQuery),
  head: () => ({ meta: [
    { title: "Painel Operacional — INFINITLOG VAPT VUPT" },
    { name: "description", content: "Central de comando da operação: fretes, motoristas, mapa ao vivo, alertas e indicadores em uma única tela." },
    { property: "og:title", content: "Painel Operacional — INFINITLOG VAPT VUPT" },
    { property: "og:description", content: "Fretes, motoristas, mapa ao vivo, alertas e indicadores da operação." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: OperationPanel,
  pendingComponent: () => <div className="grid min-h-screen place-items-center bg-background text-foreground">Carregando o Painel Operacional…</div>,
  errorComponent: ({ error }: ErrorComponentProps) => <div role="alert" className="p-8 text-destructive">Não foi possível carregar o Painel Operacional{error instanceof Error && error.message ? `: ${error.message}` : "."} <Button variant="outline" onClick={() => window.location.reload()}>Tentar novamente</Button></div>,
  notFoundComponent: () => <p className="p-8">Painel indisponível.</p>,
});

/** Ticks on its own so the rest of the page does not re-render every second. */
function UpdatedAgo({ updatedAt }: { updatedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(updatedAt)) / 1000));
  return <span className="text-muted-foreground">Última atualização: <time dateTime={updatedAt} className="tabular-nums text-foreground">{new Date(updatedAt).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}</time> (há {seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)} min`})</span>;
}

function OperationPanel() {
  const query = useSuspenseQuery(boardQuery), data = query.data, qc = useQueryClient();
  const search = Route.useSearch(), navigate = Route.useNavigate();
  const { user } = Route.useRouteContext();
  // One realtime subscription for the whole page; the map reuses it through props.
  const tracking = useOperationalTracking();
  const connected = tracking.connected && !query.isError;
  // Coarse clock: deadlines and staleness do not need per-second recomputation of every area.
  const tick = Math.floor((tracking.now || Date.parse(data.updatedAt)) / 15_000) * 15_000;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [searchToken, setSearchToken] = useState(0);
  const [showTreatment, setShowTreatment] = useState(false);
  const [tv, setTv] = useState(false), [rotation, setRotation] = useState(false), [interval, setIntervalSeconds] = useState(ROTATION_SECONDS), [view, setView] = useState(1), [clock, setClock] = useState(0), [tvError, setTvError] = useState("");
  const sync = useServerFn(syncBoardAlerts), syncMutation = useMutation({ mutationFn: () => sync(), onSuccess: () => qc.invalidateQueries({ queryKey: ["operation-board"] }) });

  const prefsKey = `painel-operacional:${user.id}`;
  useEffect(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(prefsKey) ?? "{}"); if (saved && typeof saved === "object") setCollapsed(Object.fromEntries(Object.entries(saved).filter(([, v]) => v === true)) as Record<string, boolean>); } catch { localStorage.removeItem(prefsKey); }
  }, [prefsKey]);
  const toggle = useCallback((id: string) => setCollapsed((current) => { const next = { ...current, [id]: !current[id] }; localStorage.setItem(prefsKey, JSON.stringify(next)); return next; }), [prefsKey]);
  const reveal = useCallback((id: SectionId) => {
    setCollapsed((current) => (current[id] ? { ...current, [id]: false } : current));
    window.setTimeout(() => document.getElementById(`painel-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);

  useEffect(() => { // The map has its own full screen; only the whole page in full screen is TV mode.
    const onFull = () => setTv(document.fullscreenElement === document.documentElement); document.addEventListener("fullscreenchange", onFull); return () => document.removeEventListener("fullscreenchange", onFull); }, []);
  useEffect(() => { if (!tv) return; setClock(Date.now()); const t = window.setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(t); }, [tv]);
  useEffect(() => { if (!tv || !rotation) return; const t = window.setInterval(() => setView((v) => (v + 1) % SECTIONS.length), interval * 1000); return () => clearInterval(t); }, [tv, rotation, interval]);
  // Detections not yet stored as incidents are persisted by the server, from its own telemetry.
  useEffect(() => { const t = window.setTimeout(() => { if (data.detected.some((a) => !data.incidents.some((i) => i.alert_key === a.alert_key || (!i.resolved_at && i.type === a.type && i.order_id === a.order_id)))) syncMutation.mutate(); }, 2000); return () => clearTimeout(t); }, [data.updatedAt]);
  async function toggleTv() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); setTvError(""); } catch { setTvError("O navegador não permitiu o modo TV em tela cheia."); } }

  const change = useCallback((patch: PanelSearch) => void navigate({ to: ".", search: (prev) => Object.fromEntries(Object.entries({ ...prev, ...patch }).filter(([, v]) => v)) as PanelSearch, replace: true }), [navigate]);
  const filters = useMemo<KanbanFilters>(() => ({ q: search.q, client: search.client, work: search.work, driver: search.driver, column: search.col, incident: search.incident, period: search.kperiod }), [search.q, search.client, search.work, search.driver, search.col, search.incident, search.kperiod]);
  const onFilters = useCallback((patch: KanbanFilters) => {
    const next: PanelSearch = {};
    for (const key of ["q", "client", "work", "driver", "incident"] as const) if (key in patch) next[key] = patch[key] ?? "";
    if ("column" in patch) next.col = patch.column ?? "";
    if ("period" in patch && patch.period) next.kperiod = patch.period === "all" ? ("" as PanelPeriod) : patch.period;
    change(next);
  }, [change]);
  const clearFilters = useCallback(() => change({ q: "", client: "", work: "", driver: "", col: "", incident: "", kperiod: "" as PanelPeriod }), [change]);
  const period = search.period ?? "today", from = search.from ?? "", to = search.to ?? "";
  const onPeriod = useCallback((patch: { period?: PanelPeriod; from?: string; to?: string }) => change(patch), [change]);

  const openOrder = useCallback((id: string) => setDrawer(id), []);
  const showRoute = useCallback((id: string) => { setRouteId(id); reveal("map"); }, [reveal]);
  const selectOverview = useCallback((key: string) => setSelection({ kind: "overview", key }), []);
  const selectKpi = useCallback((key: KpiKey) => setSelection({ kind: "kpi", key }), []);
  const selectChart = useCallback((key: string, value: string) => setSelection({ kind: "chart", key, value }), []);

  const lateTolerance = (useReservationRules().data ?? DEFAULT_RESERVATION_RULES).late_tolerance_minutes;
  const records = useMemo(() => {
    if (!selection) return null;
    if (selection.kind === "overview") {
      const freight = FREIGHT_INDICATORS.find((i) => i.key === selection.key);
      if (freight) return { title: freight.label, orders: freightIndicatorOrders(selection.key as FreightIndicatorKey, data.orders, tick) };
      const reservation = RESERVATION_INDICATORS.find((i) => `res_${i.key}` === selection.key);
      if (reservation) return { title: reservation.label, orders: reservationGroups(data.orders, tick, lateTolerance)[reservation.key] };
      const driver = DRIVER_INDICATORS.find((i) => i.key === selection.key);
      return { title: driver?.label ?? "Motoristas", drivers: driverIndicatorRows(selection.key as DriverIndicatorKey, data.fleet, data.orders) };
    }
    const bounds = panelBounds(period, tick, from, to);
    if (selection.kind === "kpi") return { title: selection.key === "unplanned" ? "Fretes sem data prevista de entrega" : KPI_ITEMS.find((k) => k.key === selection.key)?.label ?? "Fretes", orders: kpiOrders(selection.key, scopedOrders(data.orders, bounds), data.orders, tick, data.settings) };
    const value = selection.value ?? "";
    const title = selection.key === "status" ? `Situação: ${STATUS_LABEL[value] ?? value}` : selection.key === "category" ? `Ocorrências: ${ALERT_LABELS[value] ?? value}` : selection.key === "day" ? `Entregas de ${value.split("-").reverse().join("/")}` : `Atraso: ${value}`;
    return { title, orders: chartOrders(selection.key, value, data.orders, data.incidents, bounds) };
  }, [selection, data.orders, data.fleet, data.incidents, data.settings, tick, period, from, to, lateTolerance]);
  const operating = useMemo(() => operatingDriverIds(data.orders), [data.orders]);

  const openIncidents = useMemo(() => activeMonitoringIncidents(data.incidents, data.orders), [data.incidents, data.orders]);
  const critical = openIncidents.filter((i) => i.priority === "critical").length;
  const unplanned = useMemo(() => kpiOrders("unplanned", [], data.orders, tick).length, [data.orders, tick]);
  const stale = !connected || tick - Date.parse(data.updatedAt) > 90_000;

  const visible = (id: SectionId, index: number) => !tv || !rotation || view === index;
  const body = (
    <div className={cn("min-w-0 space-y-4", tv && "p-4 lg:p-6")}>
      {!tv && (
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span role="status" className={cn("flex items-center gap-2 font-semibold", connected ? "text-success" : "text-warning")}><Radio className="h-4 w-4" />{connected ? "Conectado em tempo real" : "Reconectando"}</span>
            <UpdatedAgo updatedAt={data.updatedAt} />
            <span className="ml-auto flex items-center gap-2">
              {data.isAdmin && <BoardSettings settings={data.settings} />}
              <Button variant="outline" size="sm" onClick={() => void toggleTv()}><Tv />Modo TV</Button>
            </span>
          </div>
          <nav aria-label="Ações rápidas" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Button asChild size="sm"><Link to="/ops/pedidos/novo"><Plus />Novo frete</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/ops/pedidos" title="Escolha um frete na lista e use Repetir frete"><Repeat2 />Repetir frete</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/ops/pedidos"><Search />Consultar fretes</Link></Button>
            <Button variant="outline" size="sm" onClick={() => { reveal("map"); setSearchToken((v) => v + 1); }}><UserSearch />Localizar motorista</Button>
            <Button asChild variant="outline" size="sm"><Link to="/ops/ocorrencias"><AlertTriangle />Registrar ocorrência</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/ops/chat"><MessageSquare />Chat da operação</Link></Button>
          </nav>
        </header>
      )}
      {stale && <div role="status" className="border-l-4 border-warning bg-warning/10 px-4 py-2 text-sm text-warning">Dados temporariamente desatualizados · última atualização às {new Date(data.updatedAt).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}</div>}
      {tvError && <p role="alert" className="text-sm text-warning">{tvError}</p>}
      {syncMutation.isError && <p role="alert" className="text-sm text-warning">Falha ao registrar alertas automáticos. Nova tentativa na próxima atualização.</p>}
      {critical > 0 && <div className="flex flex-wrap items-center gap-3 border-l-4 border-destructive bg-destructive/10 px-4 py-2 text-sm"><AlertTriangle className="h-4 w-4 text-destructive" /><b>{critical} ocorrência(s) crítica(s)</b><Button variant="ghost" size="sm" onClick={() => reveal("alerts")}>Consultar</Button></div>}

      {visible("overview", 0) && <PanelSection id="overview" title={SECTIONS[0].title} summary="clique em um número para ver os registros" collapsed={Boolean(collapsed["overview"])} onToggle={toggle}>
        <OverviewIndicators orders={data.orders} fleet={data.fleet} now={tick} lateToleranceMinutes={lateTolerance} selected={selection?.kind === "overview" ? selection.key : null} onSelect={selectOverview} />
      </PanelSection>}

      {visible("map", 1) && <PanelSection id="map" title={SECTIONS[1].title} collapsed={Boolean(collapsed["map"])} onToggle={toggle}>
        <MapArea orders={data.orders} selectedId={routeId} connection={connected} clock={tick} searchToken={searchToken} />
      </PanelSection>}

      {visible("kanban", 2) && <PanelSection id="kanban" title={SECTIONS[2].title} collapsed={Boolean(collapsed["kanban"])} onToggle={toggle}>
        <FreightKanban orders={data.orders} filters={filters} now={tick} settings={data.settings} onFilters={onFilters} onClear={clearFilters} onOpen={openOrder} onRoute={showRoute} />
      </PanelSection>}

      {visible("alerts", 3) && <PanelSection id="alerts" title={SECTIONS[3].title} summary={`${openIncidents.length} ocorrência(s) aberta(s)`} collapsed={Boolean(collapsed["alerts"])} onToggle={toggle}>
        <AlertCenter orders={data.orders} incidents={data.incidents} detected={data.detected} now={tick} connected={connected} onOpen={openOrder} />
        <div className="mt-4 border-t border-border pt-3">
          <Button variant="outline" size="sm" className="h-auto min-h-8 max-w-full whitespace-normal text-left" aria-expanded={showTreatment} title="Definir responsável, registrar observação e encerrar" onClick={() => setShowTreatment((v) => !v)}><ListChecks />{showTreatment ? "Ocultar tratamento" : "Tratar ocorrências"}</Button>
          {showTreatment && <div className="mt-4"><BoardAlerts incidents={data.incidents} orders={data.orders} staff={data.staff} onSelect={showRoute} /></div>}
        </div>
      </PanelSection>}

      {visible("stats", 4) && <PanelSection id="stats" title={SECTIONS[4].title} collapsed={Boolean(collapsed["stats"])} onToggle={toggle} actions={unplanned > 0 ? <Button variant="ghost" size="sm" className="text-warning" onClick={() => setSelection({ kind: "kpi", key: "unplanned" })}><MapPinned />{unplanned} sem data prevista</Button> : undefined}>
        <OperationStats orders={data.orders} incidents={data.incidents} pendingOfferOrderIds={data.pendingOfferOrderIds} now={tick} settings={data.settings} period={period} from={from} to={to} selectedKpi={selection?.kind === "kpi" ? selection.key : null} onPeriod={onPeriod} onKpi={selectKpi} onChartFilter={selectChart} />
      </PanelSection>}

      <RecordsSheet title={records?.title ?? null} orders={records && "orders" in records ? records.orders : undefined} drivers={records && "drivers" in records ? records.drivers : undefined} operating={operating} onOpenOrder={openOrder} onClose={() => setSelection(null)} />
      {drawer && <OrderDrawer orderId={drawer} onClose={() => setDrawer(null)} />}
    </div>
  );

  if (tv) return (
    <div className="dark min-h-screen bg-background text-foreground">
      <BoardHeader now={new Date(clock || tick)} updatedSeconds={Math.max(0, Math.floor(((clock || tick) - Date.parse(data.updatedAt)) / 1000))} updatedAt={data.updatedAt} connected={connected} fullscreen rotation={rotation} interval={interval} onFullscreen={() => void toggleTv()} onRotation={setRotation} onInterval={setIntervalSeconds} onPrevious={() => setView((v) => (v + SECTIONS.length - 1) % SECTIONS.length)} />
      <main>{body}</main>
    </div>
  );
  return <AppShell title="Painel Operacional" subtitle="Central de comando da operação em tempo real">{body}</AppShell>;
}
