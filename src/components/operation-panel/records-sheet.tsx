import { Link } from "@tanstack/react-router";
import { AlertTriangle, MessageSquare, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { STATUS_LABEL } from "@/lib/order-status";
import type { BoardOrder } from "@/lib/operation-board";
import { orderHasIncident, type PanelDriver } from "@/lib/operation-panel";

export interface RecordsSheetProps {
  title: string | null;
  orders?: BoardOrder[] | undefined;
  drivers?: PanelDriver[] | undefined;
  operating?: Set<string> | undefined;
  onOpenOrder: (id: string) => void;
  onClose: () => void;
}

const time = (value: string | null) => (value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "Sem registro");

/** Lists the real records behind an indicator or a chart bar. */
export function RecordsSheet({ title, orders, drivers, operating, onOpenOrder, onClose }: RecordsSheetProps) {
  const total = orders?.length ?? drivers?.length ?? 0;
  return (
    <Sheet open={title != null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-4">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{total} registro(s)</SheetDescription>
        </SheetHeader>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
          {orders?.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onOpenOrder(o.id)} className="w-full rounded-md border border-border bg-background p-3 text-left hover:border-brand focus-visible:outline-2 focus-visible:outline-ring">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-brand">#{o.code}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{STATUS_LABEL[o.status] ?? o.status}</span>
                </span>
                <span className="mt-1 block truncate text-sm font-semibold">{o.client_name ?? "Cliente não informado"}{o.work?.name ? ` · ${o.work.name}` : ""}</span>
                <span className="block truncate text-xs text-muted-foreground">{o.origin_city ?? "Origem"} → {o.destination_city ?? "Destino"} · {o.driver?.full_name ?? "Sem motorista"}</span>
                {orderHasIncident(o) && <span className="mt-1 flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" />Ocorrência aberta</span>}
              </button>
            </li>
          ))}
          {drivers?.map((d) => (
            <li key={d.user_id} className="rounded-md border border-border bg-background p-3">
              <p className="truncate text-sm font-semibold">{d.full_name ?? "Motorista"}</p>
              <p className="truncate text-xs text-muted-foreground">
                {operating?.has(d.user_id) ? "Em operação" : d.status === "offline" ? "Offline" : d.availability === "disponivel" ? "Disponível" : "Online"}
                {d.city ? ` · ${d.city}` : ""} · Última posição: {time(d.last_seen_at)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm"><Link to="/ops/motoristas/$id" params={{ id: d.user_id }}><UserRound />Cadastro</Link></Button>
                <Button asChild variant="ghost" size="sm"><Link to="/ops/chat" search={{ driverId: d.user_id }}><MessageSquare />Chat</Link></Button>
              </div>
            </li>
          ))}
          {total === 0 && <li className="py-10 text-center text-sm text-muted-foreground">Nenhum registro nesta seleção.</li>}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
