import { Link } from '@tanstack/react-router';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ChevronRight } from 'lucide-react';
import { clientStatusLabel, statusBadgeClass } from '@/lib/order-status';
import { brl } from '@/lib/pf';

export interface HistoryOrder {
  id: string; code: string; tracking_code: string; status: string; created_at: string;
  pickup_window_start: string | null; completed_at: string | null; delivery_window_end: string | null;
  origin_address: string | null; destination_address: string | null; cargo_product: string | null; cargo_description: string | null;
  recorded_distance_km: number | null; distance_km: number | null; client_amount: number | null; price: number | null; deleted_at: string | null;
  work: { name: string } | null; driver: { full_name: string | null } | null; vehicle: { plate: string; model: string | null } | null;
}
const day = (v: string | null) => v ? format(new Date(v), 'dd/MM/yyyy', { locale: ptBR }) : '—';

export function HistoryRow({ o }: { o: HistoryOrder }) {
  const km = o.recorded_distance_km ?? o.distance_km;
  const value = o.client_amount ?? o.price;
  return <article className="grid grid-cols-1 gap-3 py-4 md:grid-cols-[1.1fr_2fr_1.3fr_auto] md:items-center">
    <div><p className="font-semibold">{o.code}</p>
      <span className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(o.status)}`}>{clientStatusLabel(o.status)}</span>
      <p className="mt-1 text-xs text-muted-foreground">Coleta {day(o.pickup_window_start)} · {o.completed_at ? 'Concluído' : 'Entrega'} {day(o.completed_at ?? o.delivery_window_end)}</p></div>
    <div className="min-w-0 text-sm"><p className="break-words"><span className="text-muted-foreground">De:</span> {o.origin_address || '—'}</p><p className="break-words"><span className="text-muted-foreground">Para:</span> {o.destination_address || '—'}</p>
      <p className="text-xs text-muted-foreground">{o.work?.name ? `Obra ${o.work.name} · ` : ''}{o.cargo_product || o.cargo_description || 'Produto não informado'}</p></div>
    <div className="text-sm"><p>{o.driver?.full_name || 'Motorista a definir'}</p><p className="text-xs text-muted-foreground">{o.vehicle ? `${o.vehicle.plate}${o.vehicle.model ? ` · ${o.vehicle.model}` : ''}` : 'Veículo a definir'}</p>
      <p className="text-xs text-muted-foreground">{km != null ? `${Number(km).toLocaleString('pt-BR')} km` : 'Distância indisponível'}{value != null ? ` · ${brl(Number(value))}` : ''}</p></div>
    <Link to="/rastreio/$code" params={{ code: o.tracking_code }} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Detalhes <ChevronRight className="h-4 w-4" /></Link>
  </article>;
}