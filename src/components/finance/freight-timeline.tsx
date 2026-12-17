import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FINANCE_KEYS, fetchFreightTimeline } from "@/lib/finance-api";
import { formatDateTime } from "@/lib/finance-flow";

export interface FreightTimelineProps {
  orderId: string;
}

/** Linha do tempo operacional e financeira do frete; somente leitura. */
export function FreightTimeline({ orderId }: FreightTimelineProps) {
  const { data, isLoading, error } = useQuery({
    queryKey: FINANCE_KEYS.timeline(orderId),
    queryFn: () => fetchFreightTimeline(orderId),
    staleTime: 15_000,
  });

  if (isLoading) return <Skeleton className="h-32 w-full" />;
  if (error) return <p role="alert" className="text-sm text-destructive">Não foi possível carregar a linha do tempo: {error.message}</p>;
  if (!data?.length) return <p className="text-sm text-muted-foreground">Nenhum evento registrado ainda.</p>;

  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {data.map((entry, index) => (
        <li key={`${entry.key}-${entry.at}-${index}`} className="relative">
          <span aria-hidden className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand ring-4 ring-card" />
          <p className="text-sm font-medium">{entry.label}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(entry.at)}{entry.actor ? ` · ${entry.actor}` : ""}
          </p>
          {entry.detail ? <p className="mt-1 text-xs text-muted-foreground">Motivo: {entry.detail}</p> : null}
        </li>
      ))}
    </ol>
  );
}

export interface FreightTimelineDialogProps {
  order: { id: string; code: string } | null;
  onClose: () => void;
}

export function FreightTimelineDialog({ order, onClose }: FreightTimelineDialogProps) {
  return (
    <Dialog open={!!order} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Linha do tempo do frete {order?.code}</DialogTitle>
          <DialogDescription>Eventos da operação e do pagamento, com data, horário e responsável.</DialogDescription>
        </DialogHeader>
        {order ? <FreightTimeline orderId={order.id} /> : null}
      </DialogContent>
    </Dialog>
  );
}
