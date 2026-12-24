import { lazy, Suspense } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { CalendarClock, MapPin, Route } from 'lucide-react';
import { AddressFields } from '@/components/addresses/address-fields';
import { Button } from '@/components/ui/button';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SummaryValue } from './fields';
import { ScheduleModeField } from './schedule-mode-field';
import { stopKindLabel, stopTitle } from '@/lib/freight-stops';

const TripMap = lazy(() => import('@/components/trip-map').then(module => ({ default: module.TripMap })));
export function RouteSections() {
  const c = useFreightForm();
  const geometry = c.routeQuery.data?.geometry;
  return <>
    <FreightSection id="rota" title="Origem e destino" number="03" icon={<Route className="h-4 w-4" />}>
      <div className="grid min-w-0 grid-cols-1 gap-7 xl:grid-cols-2">
        <EndpointFields type="origin" />
        <EndpointFields type="destination" />
      </div>
      <div className="mt-6 border-t border-border pt-5">
        {c.routeQuery.isFetching && <p role="status" className="text-sm text-muted-foreground">Calculando distância rodoviária…</p>}
        {c.routeQuery.isError && <p role="alert" className="text-sm text-destructive">Não foi possível calcular a rota. <Button variant="link" onClick={() => void c.routeQuery.refetch()}>Tentar novamente</Button></p>}
        <dl className="grid grid-cols-2 gap-5 lg:grid-cols-4">
          <SummaryValue label={c.stops.length ? `Distância total (${c.stops.length} parada${c.stops.length > 1 ? 's' : ''})` : 'Distância rodoviária'} value={c.routeInfo ? `${c.routeInfo.distance_km.toLocaleString('pt-BR')} km` : 'Pontos pendentes'} />
          <SummaryValue label="Tempo de deslocamento" value={c.routeInfo ? `${Math.floor(c.routeInfo.duration_minutes / 60)}h ${Math.round(c.routeInfo.duration_minutes % 60)}min` : 'Não calculado'} />
          <SummaryValue label="Origem" value={[c.origin.city, c.origin.state].filter(Boolean).join(' / ')} />
          <SummaryValue label="Destino" value={[c.destination.city, c.destination.state].filter(Boolean).join(' / ')} />
        </dl>
        {c.routeInfo && geometry && <div className="mt-5 h-72 overflow-hidden rounded-md border border-border" aria-label="Mapa da rota rodoviária"><ClientOnly fallback={<div className="h-full animate-pulse bg-secondary" />}><Suspense fallback={<div className="h-full animate-pulse bg-secondary" />}><TripMap className="h-full w-full" origin={c.origin.lat != null && c.origin.lng != null ? { lat: c.origin.lat, lng: c.origin.lng } : null} destination={c.destination.lat != null && c.destination.lng != null ? { lat: c.destination.lat, lng: c.destination.lng } : null} routeGeoJSON={geometry} stops={c.stops.flatMap((stop, index) => stop.address.lat != null && stop.address.lng != null && stop.address.precision !== 'unconfirmed' ? [{ lat: stop.address.lat, lng: stop.address.lng, number: index + 1, kind: stop.kind, title: `Parada ${index + 1} · ${stopKindLabel(stop.kind)} · ${stopTitle({ place: stop.place, company: stop.company, city: stop.address.city })}` }] : [])} /></Suspense></ClientOnly></div>}
      </div>
    </FreightSection>
    <ScheduleFields />
  </>;
}
function EndpointFields({ type }: { type: 'origin' | 'destination' }) {
  const c = useFreightForm();
  const pickup = type === 'origin';
  const prefix = pickup ? 'pickup' : 'delivery';
  return <div className="min-w-0 space-y-4">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><MapPin className="h-4 w-4 text-brand" />{pickup ? 'Origem / coleta' : 'Destino / entrega'}</h3>
    <AddressFields label={pickup ? 'Endereço de coleta' : 'Endereço de entrega'} value={pickup ? c.origin : c.destination} onChange={value => c.updateAddress(type, value)} />
    <FieldGrid>
      <TextField label="Empresa / local" value={c.f[`${prefix}_company`]} onChange={v => c.set(`${prefix}_company`, v)} />
      <TextField label={pickup ? 'Responsável pela coleta' : 'Responsável pelo recebimento'} value={c.f[`${prefix}_contact`]} onChange={v => c.set(`${prefix}_contact`, v)} />
      <TextField label="Telefone de contato" type="tel" value={c.f[`${prefix}_phone`]} onChange={v => c.set(`${prefix}_phone`, v)} />
      <TextField label="WhatsApp" type="tel" value={c.f[`${prefix}_whatsapp`]} onChange={v => c.set(`${prefix}_whatsapp`, v)} />
      <TextField label="Doca" value={c.f[`${prefix}_dock`]} onChange={v => c.set(`${prefix}_dock`, v)} />
      <TextField label="Portaria" value={c.f[`${prefix}_gate`]} onChange={v => c.set(`${prefix}_gate`, v)} />
    </FieldGrid>
  </div>;
}
function ScheduleFields() {
  const c = useFreightForm();
  const scheduled = c.f.schedule_mode === 'scheduled';
  return <FreightSection id="datas" title="Datas e horários" number="04" icon={<CalendarClock className="h-4 w-4" />}>
    <ScheduleModeField />
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">{(['pickup', 'delivery'] as const).map(prefix => <div key={prefix} className="space-y-4">
      <h3 className="text-sm font-semibold">{prefix === 'pickup' ? 'Coleta e carregamento' : 'Entrega e descarregamento'}</h3>
      <FieldGrid>
        <TextField label={prefix === 'pickup' ? 'Data prevista de coleta' : 'Data prevista de entrega'} type="date" required={scheduled} value={c.f[`${prefix}_date`]} onChange={v => c.set(`${prefix}_date`, v)} />
        <TextField label={prefix === 'pickup' ? 'Carregamento previsto (min)' : 'Descarregamento previsto (min)'} type="number" min="0" value={c.f[`${prefix}_franchise_minutes`]} onChange={v => c.set(`${prefix}_franchise_minutes`, v)} />
        <TextField label={scheduled ? (prefix === 'pickup' ? 'Horário previsto da coleta' : 'Horário previsto da entrega') : 'Início da janela'} type="time" required={scheduled} value={c.f[`${prefix}_time`]} onChange={v => c.set(`${prefix}_time`, v)} />
        <TextField label="Fim da janela" type="time" value={c.f[`${prefix}_end_time`]} onChange={v => c.set(`${prefix}_end_time`, v)} />
      </FieldGrid>
    </div>)}</div>
  </FreightSection>;
}