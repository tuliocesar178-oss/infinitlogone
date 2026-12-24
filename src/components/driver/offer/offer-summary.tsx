import { ArrowDown, CalendarClock } from 'lucide-react';
import { brasiliaDateTime, isReservation } from '@/lib/reservations';
import { brl } from '@/lib/pf';
import { formatMinutes, pricePerKm, type DriverOffer } from '@/lib/driver-offer';

function dateTime(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function place(city: string | null, state: string | null): string {
  return [city, state].filter(Boolean).join('/') || 'Não informado';
}

/** Value, route and dates stay on top so the driver never has to search for them. */
export function OfferSummary({ data }: { data: DriverOffer }) {
  const { offer, order } = data;
  const price = Number(offer.offered_price ?? 0);
  const reservation = isReservation(order);
  const perKm = pricePerKm(price, order.distance_km);
  const trip = [
    order.distance_km ? `${Number(order.distance_km).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} km` : null,
    formatMinutes(order.estimated_minutes),
  ].filter(Boolean).join(' · ');
  return (
    <section aria-label="Resumo da oferta" className="rounded-xl border border-brand/40 bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-brand">INFINITLOG VAPT VUPT</p>
          <h1 className="mt-1 truncate text-lg font-bold">Oferta {data.payment?.pf_code ?? order.code}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {order.client_name ? `${order.client_name} · ` : ''}Frete {order.code}
          </p>
        </div>
        <p className="shrink-0 text-right text-xs text-muted-foreground">
          Recebida em<br /><span className="font-semibold text-foreground">{dateTime(offer.created_at)}</span>
        </p>
      </div>

      {reservation && (
        <p role="note" className="mt-4 rounded-lg border border-brand/40 bg-brand/10 p-3 text-sm font-semibold">
          Reserva: frete agendado para {brasiliaDateTime(order.pickup_window_start)} (horário de Brasília). Ao aceitar, a reserva fica
          confirmada em Minhas Reservas e o início só é liberado na data programada.
        </p>
      )}

      <div className="mt-4 rounded-lg bg-brand/10 p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Valor do frete para o motorista</p>
        <p className="mt-1 text-4xl font-black tracking-tight text-brand">{brl(price)}</p>
        {perKm != null && <p className="mt-1 text-sm font-semibold">{brl(perKm)} por km da rota</p>}
      </div>

      <div className="mt-4 space-y-1">
        <p className="text-base font-bold">{place(order.origin_city, order.origin_state)}</p>
        <ArrowDown className="h-4 w-4 text-muted-foreground" aria-label="até" />
        <p className="text-base font-bold">{place(order.destination_city, order.destination_state)}</p>
        {trip && <p className="text-sm text-muted-foreground">{trip}</p>}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
        <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />Coleta</dt>
          <dd className="font-semibold">{dateTime(order.pickup_window_start) ?? 'Não informado'}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />Entrega</dt>
          <dd className="font-semibold">{dateTime(order.delivery_window_end ?? order.delivery_window_start) ?? 'Não informado'}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Sem prazo para responder: a oferta fica disponível até ser aceita, recusada ou cancelada pela operação.
      </p>
    </section>
  );
}
