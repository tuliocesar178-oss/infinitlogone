import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { FileText, MapPinned } from 'lucide-react';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useOrderStops } from '@/hooks/use-order-stops';
import { getStopEvidence, type StopEvidenceFile } from '@/lib/freight-stops.functions';
import { formatKg, stopHasCargo, stopKindLabel, stopTitle } from '@/lib/freight-stops';

const CLIENT_STOP_STATUS: Record<string, string> = { pending: 'Aguardando', en_route: 'A caminho', arrived: 'No local', working: 'Em descarga ou coleta', confirmed: 'Carga conferida', done: 'Concluída', skipped: 'Não realizada' };
const when = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
const sharedStopSchema = z.object({
  id: z.string(), order_id: z.string(), order_code: z.string(), origin: z.string().nullable(), sequence: z.number(), kind: z.string(),
  company_name: z.string().nullable(), place_name: z.string().nullable(), address: z.string().nullable(), city: z.string().nullable(), status: z.string(),
  planned_at: z.string().nullable(), started_at: z.string().nullable(), arrived_at: z.string().nullable(), completed_at: z.string().nullable(),
  planned_weight_kg: z.number().nullable(), actual_weight_kg: z.number().nullable(), planned_volumes: z.number().nullable(), actual_volumes: z.number().nullable(),
  materials: z.string().nullable(), receiver_name: z.string().nullable(), divergence_note: z.string().nullable(),
});
export type ClientStop = z.infer<typeof sharedStopSchema>;

function StopCard({ stop, files, origin }: { stop: Omit<ClientStop, 'order_id' | 'order_code' | 'origin'>; files: StopEvidenceFile[]; origin?: string | null }) {
  const steps = [['Motorista a caminho', stop.started_at], ['Chegada ao local', stop.arrived_at], ['Concluída', stop.completed_at]] as const;
  return <li className="rounded-xl border border-border p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0"><p className="text-sm font-semibold">{stopKindLabel(stop.kind)} · {stopTitle({ place: stop.place_name, company: stop.company_name, city: stop.city })}</p>
        <p className="break-words text-xs text-muted-foreground">{stop.address || 'Endereço não informado'}</p></div>
      <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', stop.status === 'done' ? 'bg-success/15 text-success' : 'bg-accent text-foreground')}>{CLIENT_STOP_STATUS[stop.status] ?? stop.status}</span>
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
      {origin && <div><dt className="text-muted-foreground">Origem da carga</dt><dd>{origin}</dd></div>}
      <div><dt className="text-muted-foreground">Previsão de chegada</dt><dd>{when(stop.planned_at) ?? 'Não informada'}</dd></div>
      {stopHasCargo(stop.kind) && <div><dt className="text-muted-foreground">Carga prevista</dt><dd>{formatKg(stop.planned_weight_kg)}{stop.planned_volumes != null ? ` · ${stop.planned_volumes} vol.` : ''}</dd></div>}
      {stop.status === 'done' && stopHasCargo(stop.kind) && <div><dt className="text-muted-foreground">Carga entregue</dt><dd>{formatKg(stop.actual_weight_kg)}{stop.actual_volumes != null ? ` · ${stop.actual_volumes} vol.` : ''}</dd></div>}
      {stop.receiver_name && <div><dt className="text-muted-foreground">Recebido por</dt><dd>{stop.receiver_name}</dd></div>}
    </dl>
    <ol className="mt-3 space-y-1 text-xs" aria-label="Histórico das etapas">{steps.filter(([, at]) => at).map(([label, at]) => <li key={label}><span className="font-medium">{label}</span> · {when(at)}</li>)}</ol>
    {stop.divergence_note && <p className="mt-2 break-words text-xs text-warning">Divergência registrada: {stop.divergence_note}</p>}
    {files.length > 0 && <ul className="mt-3 flex flex-wrap gap-2" aria-label="Comprovantes da entrega">{files.map(file => <li key={file.id}>
      <a href={file.url ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent"><FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{file.label ?? 'Comprovante'}</span></a>
    </li>)}</ul>}
  </li>;
}
function useEvidence(orderId: string, enabled: boolean) {
  const fn = useServerFn(getStopEvidence);
  return useQuery({ queryKey: ['stop-evidence', orderId], queryFn: () => fn({ data: { orderId } }), enabled, staleTime: 60_000 });
}
/** Stops of the client's own freight; stops that belong to another client never reach this screen. */
export function ClientStops({ orderId }: { orderId: string }) {
  const stops = useOrderStops(orderId).data ?? [];
  const evidence = useEvidence(orderId, stops.length > 0);
  if (!stops.length) return null;
  return <section className="card-soft p-5 sm:p-6" aria-label="Entregas desta viagem">
    <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-muted-foreground"><MapPinned className="h-4 w-4" />Entregas desta viagem</h3>
    <ol className="mt-4 space-y-3">{stops.map(stop => <StopCard key={stop.id} stop={stop} files={(evidence.data ?? []).filter(file => file.stop_id === stop.id)} />)}</ol>
  </section>;
}
export function useSharedStops() {
  return useQuery({ queryKey: ['client-shared-stops'], queryFn: async (): Promise<ClientStop[]> => {
    const { data, error } = await supabase.rpc('get_my_stop_deliveries');
    if (error) throw error;
    return z.array(sharedStopSchema).parse(data ?? []);
  }, staleTime: 30_000, refetchInterval: 60_000 });
}
/** Deliveries of this client inside freights of other clients: only its own stops, origin city and proofs. */
export function SharedStopDeliveries({ stops }: { stops: ClientStop[] }) {
  const orders = [...new Set(stops.map(stop => stop.order_id))];
  if (!orders.length) return null;
  return <section aria-label="Entregas em viagens compartilhadas" className="space-y-4">
    <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Entregas em viagens compartilhadas</h2>
    {orders.map(orderId => <SharedOrder key={orderId} stops={stops.filter(stop => stop.order_id === orderId)} orderId={orderId} />)}
  </section>;
}
function SharedOrder({ orderId, stops }: { orderId: string; stops: ClientStop[] }) {
  const evidence = useEvidence(orderId, true);
  return <div className="card-soft p-5"><p className="text-sm font-bold">Frete {stops[0]?.order_code}</p>
    <ol className="mt-3 space-y-3">{stops.map(stop => <StopCard key={stop.id} stop={stop} origin={stop.origin} files={(evidence.data ?? []).filter(file => file.stop_id === stop.id)} />)}</ol></div>;
}
