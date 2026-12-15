import { lazy, Suspense, useState } from 'react';
import { ExternalLink, MapPin, Navigation } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinutes, fullAddress, type DriverOfferOrder } from '@/lib/driver-offer';
import { OfferBlock, OfferField, OfferFields } from './offer-block';

const RouteMap = lazy(() => import('@/components/driver/route-mini-map').then((module) => ({ default: module.RouteMiniMap })));

function timeWindow(start: string | null, end: string | null): string | null {
  const format = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  if (start && end && start !== end) return `${format(start)} até ${format(end)}`;
  return start ? format(start) : end ? format(end) : null;
}

/** Phones in data-saver mode or with little memory only load the map when asked. */
function prefersLightMap(): boolean {
  if (typeof navigator === 'undefined') return true;
  const info = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  return info.connection?.saveData === true || (typeof info.deviceMemory === 'number' && info.deviceMemory <= 2);
}

function Stop({ title, tone, order, side }: { title: string; tone: string; order: DriverOfferOrder; side: 'origin' | 'destination' }) {
  const pickup = side === 'origin';
  const address = fullAddress(pickup
    ? { address: order.origin_address, number: order.origin_number, neighborhood: order.origin_neighborhood, city: order.origin_city, state: order.origin_state }
    : { address: order.destination_address, number: order.destination_number, neighborhood: order.destination_neighborhood, city: order.destination_city, state: order.destination_state });
  return (
    <div>
      <h3 className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${tone}`}><MapPin className="h-4 w-4" aria-hidden="true" />{title}</h3>
      <p className="mt-1 break-words text-sm font-semibold">{address ?? 'Endereço não informado'}</p>
      <OfferFields className="mt-3">
        <OfferField label="CEP" essential value={pickup ? order.origin_zip : order.destination_zip} />
        <OfferField label={pickup ? 'Data e horário de coleta' : 'Data e horário de entrega'} essential
          value={pickup ? timeWindow(order.pickup_window_start, order.pickup_window_end) : timeWindow(order.delivery_window_start, order.delivery_window_end)} />
        <OfferField label={pickup ? 'Tempo previsto de carregamento' : 'Tempo previsto de descarregamento'}
          value={formatMinutes(pickup ? order.pickup_franchise_minutes : order.delivery_franchise_minutes)} />
        <OfferField label="Ponto de referência" value={pickup ? order.pickup_reference : order.delivery_reference} />
        <OfferField label="Doca" value={pickup ? order.pickup_dock : order.delivery_dock} />
        <OfferField label="Portaria" value={pickup ? order.pickup_gate : order.delivery_gate} />
      </OfferFields>
    </div>
  );
}

export function OfferRoute({ order }: { order: DriverOfferOrder }) {
  const origin: [number, number] | null = order.origin_lat != null && order.origin_lng != null ? [order.origin_lng, order.origin_lat] : null;
  const destination: [number, number] | null = order.destination_lat != null && order.destination_lng != null ? [order.destination_lng, order.destination_lat] : null;
  const [showMap, setShowMap] = useState(() => !prefersLightMap());
  const external = origin && destination
    ? `https://www.google.com/maps/dir/?api=1&origin=${origin[1]},${origin[0]}&destination=${destination[1]},${destination[0]}&travelmode=driving`
    : null;
  return (
    <OfferBlock open title="Informações da rota" icon={<Navigation className="h-4 w-4" />}>
      <OfferFields className="mb-4">
        <OfferField label="Distância estimada" essential
          value={order.distance_km ? `${Number(order.distance_km).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : null} />
        <OfferField label="Duração prevista da viagem" essential value={formatMinutes(order.estimated_minutes)} />
      </OfferFields>
      <div className="space-y-5">
        <Stop title="Coleta" tone="text-success" order={order} side="origin" />
        <Stop title="Entrega" tone="text-destructive" order={order} side="destination" />
      </div>
      {origin && destination && (
        <div className="mt-5">
          {showMap ? (
            <Suspense fallback={<div className="h-44 w-full rounded-lg bg-muted" role="status" aria-label="Carregando mapa" />}>
              <RouteMap origin={origin} destination={destination} interactive={false} className="h-44 w-full rounded-lg" />
            </Suspense>
          ) : (
            <Button type="button" variant="outline" className="h-12 w-full" onClick={() => setShowMap(true)}>Ver mapa da rota</Button>
          )}
          <div className="mt-3 grid grid-cols-1 gap-2">
            {external && <Button asChild variant="outline" className="h-12">
              <a href={external} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Ver rota no aplicativo de mapas</a>
            </Button>}
            <p className="text-xs text-muted-foreground">A navegação INFINITLOG com a rota passo a passo abre depois que você aceitar o frete.</p>
          </div>
        </div>
      )}
    </OfferBlock>
  );
}
