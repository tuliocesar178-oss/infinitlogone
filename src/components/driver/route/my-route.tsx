import { CheckCircle2, Flag, Lock, Phone, Truck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOrderStops, type OrderStop } from '@/hooks/use-order-stops';
import { STOPS_OPEN_STATUSES, formatKg, nextStop, remainingLoad, stopClosed, stopHasCargo, stopKindLabel, stopProgress, stopStatusLabel, stopTitle } from '@/lib/freight-stops';
import { StopFlow } from './stop-flow';

export interface MyRouteOrder {
  id: string; status: string; origin_address: string; destination_address: string;
  distance_km?: number | null; pickup_window_start?: string | null; delivery_window_end?: string | null; cargo_weight_kg?: number | null;
}
export interface MyRouteProps { order: MyRouteOrder; userId: string | null; position: [number, number] | null; readOnly?: boolean; className?: string; }
const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : null;

/** "MINHA ROTA": the whole trip of a multi-stop freight. A simple freight has no stops and shows nothing here. */
export function MyRoute({ order, userId, position, readOnly, className }: MyRouteProps) {
  const query = useOrderStops(order.id);
  const stops = query.data ?? [];
  if (query.error) return <p role="alert" className={cn('p-4 text-sm text-destructive', className)}>Não foi possível carregar as paradas do frete.</p>;
  if (!stops.length) return null;
  const next = nextStop(stops), progress = stopProgress(stops), open = STOPS_OPEN_STATUSES.includes(order.status);
  const load = remainingLoad(order.cargo_weight_kg ?? null, stops);
  return <section aria-label="Minha rota" className={cn('space-y-3', className)}>
    <header>
      <h2 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Minha rota</h2>
      <p className="mt-1 text-sm font-semibold">{progress.done + progress.skipped} de {progress.total} parada(s) concluída(s){order.distance_km != null ? ` · ${Number(order.distance_km).toLocaleString('pt-BR')} km no total` : ''}</p>
      {!readOnly && load != null && <p className="text-xs text-muted-foreground">Carga no veículo: {formatKg(load)}</p>}
    </header>
    <ol className="space-y-2">
      <Point icon={<Truck className="h-4 w-4" />} title="Coleta" address={order.origin_address} time={when(order.pickup_window_start)} />
      {stops.map(stop => <StopItem key={stop.id} stop={stop} current={!readOnly && next?.id === stop.id} open={open} userId={userId} position={position} readOnly={readOnly} />)}
      <Point icon={<Flag className="h-4 w-4" />} title="Destino final" address={order.destination_address} time={when(order.delivery_window_end)} />
    </ol>
    {!readOnly && next && !open && <p role="status" className="text-xs text-muted-foreground">As paradas ficam disponíveis depois da coleta inicial, com a viagem iniciada.</p>}
  </section>;
}
function Point({ icon, title, address, time }: { icon: React.ReactNode; title: string; address: string; time: string | null }) {
  return <li className="flex gap-3 rounded-xl border border-dashed border-border p-3">
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-brand">{icon}</span>
    <div className="min-w-0"><p className="text-sm font-semibold">{title}</p><p className="break-words text-xs text-muted-foreground">{address || 'Não informado'}</p>{time && <p className="text-xs text-muted-foreground">Previsto: {time}</p>}</div>
  </li>;
}
function StopItem({ stop, current, open, userId, position, readOnly }: { stop: OrderStop; current: boolean; open: boolean; userId: string | null; position: [number, number] | null; readOnly?: boolean }) {
  const closed = stopClosed(stop.status), cargo = stopHasCargo(stop.kind);
  return <li className={cn('rounded-xl border p-3', current ? 'border-brand bg-brand/5' : 'border-border', closed && 'opacity-70')} aria-current={current ? 'step' : undefined}>
    <div className="flex gap-3">
      <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold', closed ? 'bg-success text-success-foreground' : 'bg-brand text-brand-foreground')}>{closed ? <CheckCircle2 className="h-4 w-4" /> : stop.sequence}</span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold">Parada {stop.sequence} · {stopKindLabel(stop.kind)}</p>
        <p className="break-words text-sm">{stopTitle({ place: stop.place_name, company: stop.company_name, city: stop.city })}</p>
        <p className="break-words text-xs text-muted-foreground">{stop.address || 'Endereço não informado'}{stop.reference ? ` · Ref.: ${stop.reference}` : ''}</p>
        {when(stop.planned_at) && <p className="text-xs text-muted-foreground">Previsto: {when(stop.planned_at)}</p>}
        {cargo && <p className="text-xs font-medium">{stop.kind === 'pickup' ? 'Coletar' : 'Descarregar'}: {formatKg(stop.planned_weight_kg)}{stop.planned_volumes != null ? ` · ${stop.planned_volumes} volume(s)` : ''}{stop.materials ? ` · ${stop.materials}` : ''}</p>}
        {stop.contact_name && <p className="text-xs text-muted-foreground">Responsável: {stop.contact_name}</p>}
        {stop.contact_phone && <a href={`tel:${stop.contact_phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand"><Phone className="h-3.5 w-3.5" />{stop.contact_phone}</a>}
        {stop.notes && <p className="break-words text-xs text-muted-foreground">Observações: {stop.notes}</p>}
        {!readOnly && <p className="text-xs font-semibold text-muted-foreground">{stopStatusLabel(stop.status)}{stop.status === 'done' && stop.actual_weight_kg != null ? ` · ${formatKg(stop.actual_weight_kg)}` : ''}</p>}
        {stop.divergence_note && <p className="break-words text-xs text-warning">Divergência: {stop.divergence_note}</p>}
      </div>
    </div>
    {current && open && userId && <div className="mt-3"><StopFlow key={`${stop.id}:${stop.status}`} stop={stop} userId={userId} position={position} /></div>}
    {!readOnly && !closed && !current && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />Liberada depois da parada anterior.</p>}
  </li>;
}
