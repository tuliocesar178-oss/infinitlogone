import { MyRoute } from '@/components/driver/route/my-route';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { acceptFailureMessage, acceptState, defaultVehicleId, parseDriverOffer } from '@/lib/driver-offer';
import { isReservation } from '@/lib/reservations';
import { OfferSummary } from '@/components/driver/offer/offer-summary';
import { OfferVehicleRequirements } from '@/components/driver/offer/offer-vehicle';
import { OfferRoute } from '@/components/driver/offer/offer-route';
import { OfferCargo } from '@/components/driver/offer/offer-cargo';
import { OfferContacts, OfferDocuments, OfferPayment } from '@/components/driver/offer/offer-conditions';
import { OfferActions } from '@/components/driver/offer/offer-actions';

export const Route = createFileRoute('/_authenticated/driver/ofertas/$id')({
  head: () => ({ meta: [
    { title: 'Oferta de frete — INFINITLOG' },
    { name: 'description', content: 'Requisitos, rota, carga e valor da oferta de frete para o motorista INFINITLOG VAPT VUPT.' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: DriverOfferPage,
});

function BackLink() {
  return (
    <Button asChild variant="ghost" className="h-11 px-2">
      <Link to="/driver/ofertas"><ChevronLeft className="h-5 w-5" />Ofertas</Link>
    </Button>
  );
}

function DriverOfferPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const position = useRef<{ lat: number; lng: number } | null>(null);
  const [chosenVehicle, setChosenVehicle] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);

  // The position only enriches the acceptance record; the offer never waits for it.
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (result) => { position.current = { lat: result.coords.latitude, lng: result.coords.longitude }; },
      () => undefined,
      { maximumAge: 60_000, timeout: 8_000 },
    );
  }, []);

  const query = useQuery({
    queryKey: ['driver-offer-detail', id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_driver_offer', { _offer_id: id });
      if (error) throw new Error('Não foi possível carregar a oferta.');
      return parseDriverOffer(data);
    },
    refetchInterval: 20_000,
    retry: 2,
  });

  if (query.isPending) {
    return <div className="grid min-h-dvh place-items-center p-6 text-sm text-muted-foreground" role="status">Carregando oferta…</div>;
  }
  if (query.isError) {
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6" role="alert">
        <BackLink />
        <p className="text-sm">Não foi possível carregar a oferta. Verifique a internet e tente de novo.</p>
        <Button className="h-12 w-full" onClick={() => void query.refetch()}>Tentar novamente</Button>
      </div>
    );
  }
  const data = query.data;
  if (!data) {
    return (
      <div className="mx-auto max-w-xl space-y-4 p-6">
        <BackLink />
        <p className="text-sm font-semibold">Oferta não encontrada ou já encerrada.</p>
      </div>
    );
  }

  const vehicleId = defaultVehicleId(data.vehicles, chosenVehicle ?? data.offer.vehicle_id);
  const state = acceptState({
    available: data.available, status: data.offer.status, vehicles: data.vehicles, vehicleId,
    acknowledged, hasException: Boolean(data.offer.exception_reason),
  });

  async function refreshLists() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['driver-offers-all'] }),
      queryClient.invalidateQueries({ queryKey: ['driver-offers'] }),
      queryClient.invalidateQueries({ queryKey: ['driver-active'] }),
      queryClient.invalidateQueries({ queryKey: ['driver-freights'] }),
      queryClient.invalidateQueries({ queryKey: ['driver-reservations'] }),
    ]);
  }

  async function accept() {
    setBusy('accept');
    try {
      const { data: result, error } = await supabase.rpc('accept_freight_offer', {
        _offer_id: id,
        _lat: position.current?.lat,
        _lng: position.current?.lng,
        _vehicle_id: vehicleId ?? undefined,
        _acknowledged: acknowledged,
      });
      if (error) throw new Error('Não foi possível confirmar o aceite. Verifique a internet e tente de novo.');
      const outcome = result as { ok?: boolean; reason?: string } | null;
      if (!outcome?.ok) {
        toast.error(acceptFailureMessage(outcome?.reason));
        await query.refetch();
        return;
      }
      const reservation = isReservation(data?.order ?? {});
      toast.success(reservation ? 'Reserva confirmada! Ela está em Minhas Reservas.' : 'Frete aceito! Veja os detalhes do frete.');
      await refreshLists();
      void navigate({ to: reservation ? '/driver/reservas' : '/driver' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível confirmar o aceite.');
    } finally {
      setBusy(null);
    }
  }

  async function decline(reason: string) {
    setBusy('decline');
    try {
      const { data: result, error } = await supabase.rpc('decline_freight_offer', { _offer_id: id, _reason: reason || undefined });
      if (error || !(result as { ok?: boolean } | null)?.ok) throw new Error('Não foi possível recusar a oferta. Tente de novo.');
      toast.success('Oferta recusada.');
      await refreshLists();
      void navigate({ to: '/driver/ofertas' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível recusar a oferta.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="pb-44">
      <header className="border-b border-border py-1">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <BackLink />
          <span className="pr-2 text-xs font-semibold text-muted-foreground">Nova oferta de frete</span>
        </div>
      </header>
      <div className="mx-auto max-w-xl space-y-3 py-3">
        {!data.available && (
          <p role="status" className="rounded-xl border border-border bg-surface p-4 text-sm font-semibold">
            Esta oferta foi encerrada e não pode mais ser aceita.
          </p>
        )}
        <OfferSummary data={data} />
        <OfferVehicleRequirements data={data} vehicleId={vehicleId} onVehicleChange={setChosenVehicle} state={state} />
        <OfferCargo order={data.order} offerId={data.offer.id} />
        <OfferRoute order={data.order} />
        <MyRoute readOnly userId={null} position={null} className="card-soft p-5" order={{ id: data.order.id, status: 'awaiting_driver', origin_address: data.order.origin_address ?? '', destination_address: data.order.destination_address ?? '', distance_km: data.order.distance_km, pickup_window_start: data.order.pickup_window_start }} />
        <OfferDocuments data={data} />
        <OfferPayment data={data} />
        <OfferContacts data={data} />
      </div>
      <OfferActions state={state} acknowledged={acknowledged} onAcknowledge={setAcknowledged} busy={busy}
        onAccept={() => void accept()} onDecline={(reason) => void decline(reason)} />
    </div>
  );
}
