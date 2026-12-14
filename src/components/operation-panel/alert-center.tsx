import { memo, useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, BellRing, Radio, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardOrder } from "@/lib/operation-board";
import type { DetectedAlert } from "@/lib/operation-board-monitor";
import { ALERT_LEVEL_LABEL, buildAlerts, type AlertLevel, type PanelAlert, type PanelIncident } from "@/lib/operation-panel";

export interface AlertCenterProps {
  orders: BoardOrder[];
  incidents: PanelIncident[];
  detected: DetectedAlert[];
  now: number;
  connected: boolean;
  onOpen: (orderId: string) => void;
}

const LEVEL_CLASS: Record<AlertLevel, string> = {
  critical: "border-destructive bg-destructive/10 text-destructive",
  high: "border-destructive/60 text-destructive",
  medium: "border-warning/60 text-warning",
  low: "border-border text-muted-foreground",
};
const ICON: Record<PanelAlert["source"], React.ComponentType<{ className?: string }>> = { incident: AlertTriangle, request: BellRing, detected: Radio, unassigned: UserX };
const ago = (at: string | null, now: number) => {
  if (!at) return "";
  const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
  return minutes < 60 ? `há ${minutes} min` : minutes < 1440 ? `há ${Math.floor(minutes / 60)} h` : `há ${Math.floor(minutes / 1440)} d`;
};

/** Prioritised list of what needs action now; every row opens its freight. */
export const AlertCenter = memo(function AlertCenter({ orders, incidents, detected, now, connected, onOpen }: AlertCenterProps) {
  const alerts = useMemo(() => buildAlerts({ orders, incidents, detected, now }), [orders, incidents, detected, now]);
  const byId = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const levels = (["critical", "high", "medium", "low"] as const).map((level) => ({ level, total: alerts.filter((a) => a.level === level).length }));
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {levels.map((l) => <span key={l.level} className={cn("rounded-md border px-2 py-1 font-medium tabular-nums", LEVEL_CLASS[l.level])}>{ALERT_LEVEL_LABEL[l.level]}: {l.total}</span>)}
        <Button asChild variant="outline" size="sm" className="ml-auto"><Link to="/ops/ocorrencias">Central de Ocorrências</Link></Button>
      </div>
      {!connected && <p role="status" className="rounded-md border border-warning/60 bg-warning/10 px-3 py-2 text-sm text-warning">Conexão ao vivo instável: os alertas podem estar desatualizados até a reconexão.</p>}
      <ul className="grid min-w-0 gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {alerts.map((a) => {
          const order = byId.get(a.orderId);
          const Icon = ICON[a.source];
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onOpen(a.orderId)} className={cn("grid w-full grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-md border bg-background p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring", LEVEL_CLASS[a.level].split(" ")[0])}>
                <Icon className={cn("mt-0.5 h-5 w-5", LEVEL_CLASS[a.level].split(" ").at(-1))} />
                <span className="min-w-0">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">{a.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{ALERT_LEVEL_LABEL[a.level]} · {ago(a.at, now)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-foreground/80">{a.detail}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">#{order?.code ?? "Frete"} · {order?.driver?.full_name ?? "Sem motorista"} · {order?.client_name ?? "Cliente não informado"}</span>
                </span>
              </button>
            </li>
          );
        })}
        {!alerts.length && <li className="col-span-full py-8 text-center text-sm text-muted-foreground">Nenhum alerta exige ação neste momento.</li>}
      </ul>
    </div>
  );
});
