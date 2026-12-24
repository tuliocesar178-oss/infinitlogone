import { Link, useNavigate } from "@tanstack/react-router";
import { isReservationLockError } from "@/lib/reservations";
import { useMemo, useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { brl, labelOf, PAYMENT_METHODS, PAYMENT_TERMS } from "@/lib/pf";
import { useTestMode, readTestMode, evidenceError } from "@/lib/test-mode";
import { TestModeNotice } from "@/components/ops/completeness-notice";
import { STATUS_LABEL } from "@/lib/order-status";
import { haversineKm } from "@/lib/geo";
import {
  nextDriverAction,
  ACTION_LABEL,
  ACTION_TRANSITIONS,
  type DriverAction,
} from "@/lib/order-flow";
import {
  MapPin, Package, CircleDollarSign, Clock, Check, X, Navigation,
  Camera, MessageCircle, Truck, Upload, PenLine, ChevronRight, ChevronUp,
  Phone
} from "lucide-react";
import { RouteMiniMap, ExpandableRouteMap } from "./route-mini-map";
import { navTarget, distanceToTargetKm, isWithinActionRadius, fmtDistance } from "@/lib/geofence";
import { EvidencePhotoPicker } from "@/components/driver/evidence-photo-picker";
import type { DriverPhotoSelection } from "@/lib/driver-photo-categories";
import { uploadDriverPhotos } from "@/lib/driver-photo-upload";
import { MyRoute } from "@/components/driver/route/my-route";
import { useOrderStops } from "@/hooks/use-order-stops";
import { isStopsLockError, stopsBlockFinal } from "@/lib/freight-stops";


export type Order = {
  id: string;
  code: string;
  tracking_code: string;
  status: string;
  origin_address: string;
  origin_city: string | null;
  origin_lat: number | null;
  origin_lng: number | null;
  destination_address: string;
  destination_city: string | null;
  destination_lat: number | null;
  destination_lng: number | null;
  cargo_type: string | null;
  cargo_weight_kg: number | null;
  volumes: number | null;
  driver_amount: number | null;
  distance_km?: number | null;
  distance_to_destination_km: number | null;
  eta_minutes: number | null;
  pickup_window_start: string | null;
  delivery_window_end: string | null;
  vehicle?: {
    id: string;
    plate: string | null;
    brand: string | null;
    model: string | null;
    year: number | null;
    color: string | null;
    vehicle_type: string | null;
    body_type: string | null;
    photo_url: string | null;
  } | null;
};

export function OfferCard({
  offer,
  order,
  program,
  userId,
  live,
  onChanged,
}: {
  offer: any;
  order: any;
  program: any;
  userId: string;
  live?: any;
  onChanged?: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const driverPos: [number, number] | null = live ? [live.lng, live.lat] : null;

  const distToPickup = useMemo(() => {
    if (!driverPos || !order?.origin_lat || !order?.origin_lng) return null;
    return haversineKm(
      { lat: driverPos[1], lng: driverPos[0] },
      { lat: order.origin_lat, lng: order.origin_lng }
    );
  }, [driverPos, order]);

  /** Acceptance happens only on the full offer screen, after the requirements are shown. */
  async function decline() {
    try {
      const { data, error } = await supabase.rpc("decline_freight_offer", { _offer_id: offer.id });
      if (error || !(data as { ok?: boolean } | null)?.ok) throw new Error("Não foi possível recusar a oferta.");
      toast.success("Oferta recusada");
      qc.invalidateQueries({ queryKey: ["driver-offers", userId] });
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }

  async function negotiate() {
    const raw = window.prompt(`Proposta atual: ${brl(Number(offer.offered_price))}\n\nInforme sua contraproposta (R$):`);
    if (!raw) return;
    const amount = Number(raw.replace(",", "."));
    if (!amount || amount <= 0) return toast.error("Valor inválido");
    const note = window.prompt("Observação (opcional)") ?? "";
    try {
      await supabase.from("freight_offers").update({ status: "negotiating" as any }).eq("id", offer.id);
      await supabase.from("negotiations").insert({
        offer_id: offer.id, proposed_by: userId, amount, note: note || null, status: "proposed",
      });
      await supabase.from("orders").update({ status: "negotiating" as any }).eq("id", offer.order_id);
      toast.success("Proposta enviada à logística");
      qc.invalidateQueries({ queryKey: ["driver-offers", userId] });
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }

  return (
    <div className="card-soft overflow-hidden group cursor-pointer active:scale-[0.99] transition-transform" onClick={() => navigate({ to: "/driver/ofertas/$id", params: { id: offer.id } })}>
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-6 py-3">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted-foreground">Nova oferta</div>
          <div className="font-mono text-sm font-semibold">{program?.pf_code ?? order?.code}</div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          Oferta ativa
        </span>
      </div>
      <div className="relative border-b border-border/60">
        <ExpandableRouteMap
          origin={order?.origin_lat && order?.origin_lng ? [order.origin_lng, order.origin_lat] : null}
          destination={order?.destination_lat && order?.destination_lng ? [order.destination_lng, order.destination_lat] : null}
          driver={driverPos}
          orderStatus={order.status}
          className="h-32 w-full rounded-none"
        />
        <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
          {order?.distance_km != null && (
            <div className="rounded-full bg-brand px-3 py-1 text-[11px] font-black text-white shadow-md">
              {order.distance_km} km
            </div>
          )}
          {distToPickup != null && (
            <div className="rounded-full bg-emerald-500 px-3 py-1 text-[10px] font-black text-white shadow-md animate-in fade-in slide-in-from-right-2">
              A {distToPickup.toFixed(1)} km da coleta
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-4 p-6 sm:grid-cols-2">
        <I icon={<MapPin className="h-4 w-4 text-emerald-500" />} k="Origem" v={order?.origin_city ?? order?.origin_address} />
        <I icon={<MapPin className="h-4 w-4 text-red-500" />} k="Destino" v={order?.destination_city ?? order?.destination_address} />
        <I icon={<Package className="h-4 w-4" />} k="Carga" v={order?.cargo_type} />
        <I icon={<Truck className="h-4 w-4" />} k="Peso" v={order?.cargo_weight_kg ? `${order.cargo_weight_kg} kg` : null} />
        <I icon={<Clock className="h-4 w-4 text-emerald-600" />} k="Coleta prevista" v={order?.pickup_window_start ? new Date(order.pickup_window_start).toLocaleString("pt-BR") : null} />
        <I icon={<Clock className="h-4 w-4 text-red-600" />} k="Entrega prevista" v={order?.delivery_window_end ? new Date(order.delivery_window_end).toLocaleString("pt-BR") : null} />
        <I k="Forma pgto" v={labelOf(PAYMENT_METHODS, program?.payment_method)} />
        <I k="Prazo" v={labelOf(PAYMENT_TERMS, program?.payment_term)} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-surface-2 px-6 py-4">
        <div className="flex items-center gap-2">
          <CircleDollarSign className="h-5 w-5 text-brand" />
          <div>
            <div className="text-xs uppercase tracking-widest text-muted-foreground">Valor</div>
            <div className="text-2xl font-bold">{brl(Number(offer.offered_price))}</div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 p-4" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => void decline()}
          title="Recusar"
          className="flex items-center justify-center rounded-xl border border-border bg-background py-3 text-sm font-semibold hover:bg-accent text-red-500">
          <X className="h-5 w-5" />
        </button>
        <button onClick={negotiate}
          title="Negociar"
          className="flex items-center justify-center rounded-xl border border-brand bg-background py-3 text-sm font-semibold text-brand hover:bg-brand/5">
          <MessageCircle className="h-5 w-5" />
        </button>
        <Link 
          to={"/driver/chat" as any} 
          search={{ orderId: order.id } as any}
          className="flex items-center justify-center rounded-xl border border-border bg-background py-3 text-sm font-semibold hover:bg-accent">
          <MessageCircle className="h-5 w-5" />
        </Link>
<button onClick={() => navigate({ to: "/driver/ofertas/$id", params: { id: offer.id } })}
          className="flex items-center justify-center gap-1 rounded-xl bg-brand py-3 text-sm font-bold text-brand-foreground hover:opacity-90">
          Ver oferta
        </button>
      </div>
    </div>
  );
}

export function ActiveOrderPanel({
  order,
  userId,
  onChanged,
  live,
}: {
  order: Order;
  userId: string;
  onChanged: () => void;
  live?: {
    lat: number;
    lng: number;
    speedKmh: number | null;
    distanceToTargetKm: number | null;
    gpsLost: boolean;
  } | null;
}) {
  const [step, setStep] = useState<"idle" | "pickup" | "delivery">("idle");
  const [fallbackPos, setFallbackPos] = useState<[number, number] | null>(null);
  const nextAction = useMemo(() => nextDriverAction(order.status as never), [order.status]);

  const driverPos: [number, number] | null = live ? [live.lng, live.lat] : fallbackPos;
  const target = navTarget(order.status, order);
  const distKm =
    live?.distanceToTargetKm ??
    (driverPos ? distanceToTargetKm({ lat: driverPos[1], lng: driverPos[0] }, target) : null);
  const mode = useTestMode();
  const unlocked = mode.enabled || isWithinActionRadius(order.status, distKm);
  // Multi-stop freight: the final unloading waits for the required stops (also enforced by the database).
  const stopsPending = stopsBlockFinal(useOrderStops(order.id).data ?? []);

  useEffect(() => {
    if (live) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => setFallbackPos([pos.coords.longitude, pos.coords.latitude]),
      (err) => console.error("Map Geo error:", err),
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [live]);

  async function runAction(action: DriverAction) {
    try {
      const to = ACTION_TRANSITIONS[action].to;
      const from = order.status;
      const updatePayload: any = {
        status: to as any,
        updated_at: new Date().toISOString(),
      };

      if (action === "start_pickup" || action === "start_delivery") {
        updatePayload.started_trip_at = new Date().toISOString();
      }

      const { error: updateError } = await supabase.from("orders").update(updatePayload).eq("id", order.id);

      if (updateError) {
        console.error("Update error details:", updateError);
        throw new Error(isReservationLockError(updateError.message) || isStopsLockError(updateError.message) ? updateError.message : `Erro ao atualizar pedido: ${updateError.message}`);
      }

      let lat: number | null = driverPos?.[1] ?? null;
      let lng: number | null = driverPos?.[0] ?? null;
      if (lat == null) {
        try {
          const pos = await new Promise<GeolocationPosition>((res, rej) =>
            navigator.geolocation.getCurrentPosition(res, rej, { timeout: 3000, enableHighAccuracy: true }),
          );
          lat = pos.coords.latitude; lng = pos.coords.longitude;
        } catch (geoErr) {
          console.warn("Geo localization failed, continuing without coordinates:", geoErr);
        }
      }

      const { error: eventError } = await supabase.from("order_events").insert({
        order_id: order.id,
        event_type: `driver_${action}`,
        from_status: from as any,
        to_status: to as any,
        actor_id: userId,
        payload: { lat, lng },
      });

      if (eventError) {
        console.warn("Event insertion failed but order was updated:", eventError);
      }

      toast.success(ACTION_LABEL[action]);
      onChanged();
    } catch (e) {
      console.error("Action error:", e);
      toast.error(e instanceof Error ? e.message : "Erro");
    }
  }

  return (
    <div className="card-soft overflow-hidden">
      <div className="h-64 w-full">
        <RouteMiniMap
          origin={order.origin_lat && order.origin_lng ? [order.origin_lng, order.origin_lat] : null}
          destination={order.destination_lat && order.destination_lng ? [order.destination_lng, order.destination_lat] : null}
          driver={driverPos}
          orderStatus={order.status}
          className="h-full w-full rounded-none"
          interactive={true}
          showRoute={true}
          originInfo={{ title: "Coleta", address: order.origin_address || "" }}
          destinationInfo={{ title: "Entrega", address: order.destination_address || "" }}
        />
      </div>

      <div className="border-b border-border bg-brand p-6 text-brand-foreground">
        <div className="text-[10px] font-semibold uppercase tracking-widest opacity-80">Frete em andamento</div>
        <div className="mt-1 font-mono text-lg font-bold">{order.code}</div>
        <div className="mt-1 text-sm opacity-90">{STATUS_LABEL[order.status] ?? order.status}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span className="rounded-full bg-white/15 px-2.5 py-1">
            {target.kind === "pickup" ? "Coleta" : "Entrega"} • {fmtDistance(distKm)}
          </span>
          {live?.speedKmh != null && (
            <span className="rounded-full bg-white/15 px-2.5 py-1">{Math.round(live.speedKmh)} km/h</span>
          )}
          <span className="rounded-full bg-white/15 px-2.5 py-1">
            {live ? (live.gpsLost ? "GPS instável" : "Rastreamento ativo") : "Aguardando GPS"}
          </span>
        </div>
      </div>

      {order.vehicle && (
        <div className="border-b border-border bg-surface-2 p-6">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Veículo utilizado
          </div>
          <div className="mt-3 flex items-center gap-3">
            {order.vehicle.photo_url ? (
              <img
                src={order.vehicle.photo_url}
                alt={[order.vehicle.brand, order.vehicle.model].filter(Boolean).join(" ") || "Veículo"}
                className="h-16 w-24 rounded-xl object-cover"
              />
            ) : (
              <div className="grid h-16 w-24 place-items-center rounded-xl bg-background text-xs font-semibold text-muted-foreground">
                Veículo
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate font-semibold">
                {[order.vehicle.brand, order.vehicle.model].filter(Boolean).join(" ") || "Veículo"}
              </div>
              <div className="text-sm text-muted-foreground">
                Placa: {order.vehicle.plate ?? "—"}
              </div>
              <div className="text-xs text-muted-foreground">
                {[order.vehicle.year, order.vehicle.vehicle_type, order.vehicle.body_type, order.vehicle.color]
                  .filter(Boolean)
                  .join(" · ") || "Especificações não informadas"}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 p-6 sm:grid-cols-2">
        <I icon={<MapPin className="h-4 w-4" />} k="Origem" v={order.origin_city ?? order.origin_address} />
        <I icon={<MapPin className="h-4 w-4" />} k="Destino" v={order.destination_city ?? order.destination_address} />
        <I k="Distância restante" v={order.distance_to_destination_km ? `${order.distance_to_destination_km.toFixed(1)} km` : null} />
        <I k="ETA" v={order.eta_minutes ? `${order.eta_minutes} min` : null} />
      </div>

      <MyRoute order={order} userId={userId} position={driverPos} className="border-t border-border p-6" />

      {step === "pickup" && (
        <PickupEvidenceForm orderId={order.id} userId={userId} position={driverPos} onDone={() => { setStep("idle"); runAction("loaded"); }} onCancel={() => setStep("idle")} />
      )}
      {step === "delivery" && (
        <DeliveryEvidenceForm orderId={order.id} userId={userId} position={driverPos} onDone={() => { setStep("idle"); runAction("delivered"); }} onCancel={() => setStep("idle")} />
      )}

      {step === "idle" && nextAction && (
        <div className="space-y-3 border-t border-border p-6">
          <Link
            to="/driver/navegacao/$id"
            params={{ id: order.id }}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-brand py-6 text-lg font-black uppercase tracking-[0.2em] text-white shadow-2xl shadow-brand/20 active:scale-[0.98] transition-all"
          >
            <Navigation className="h-6 w-6" /> Iniciar navegação
          </Link>

          {nextAction === "start_pickup" && (
            <ActionBtn onClick={() => runAction("start_pickup")} icon={<Navigation className="h-5 w-5" />} label="INICIAR DESLOCAMENTO" className="py-6 text-lg" />
          )}
          {nextAction === "start_loading" && (
            <ActionBtn
              onClick={() => unlocked ? runAction("start_loading") : toast.error("Aproxime-se do local de coleta (100 m) para liberar.")}
              icon={<Package className="h-5 w-5" />}
              label="INICIAR CARREGAMENTO"
              tone={unlocked ? "primary" : "ghost"}
            />
          )}
          {nextAction === "loaded" && (
            <ActionBtn onClick={() => setStep("pickup")} icon={<Camera className="h-5 w-5" />} label="CHECKLIST DA COLETA" />
          )}
          {nextAction === "start_delivery" && (
            <ActionBtn onClick={() => runAction("start_delivery")} icon={<Truck className="h-5 w-5" />} label="SEGUIR PARA ENTREGA" className="py-6 text-lg" />
          )}
          {nextAction === "start_unloading" && stopsPending && (
            <p role="status" className="rounded-2xl border border-border bg-surface-2 p-4 text-center text-sm font-medium">Conclua as paradas em Minha Rota para liberar a entrega final.</p>
          )}
          {nextAction === "start_unloading" && !stopsPending && (
            <ActionBtn
              onClick={() => unlocked ? runAction("start_unloading") : toast.error("Aproxime-se do local de entrega (100 m) para liberar.")}
              icon={<Package className="h-5 w-5" />}
              label="INICIAR DESCARGA"
              tone={unlocked ? "primary" : "ghost"}
            />
          )}
          {nextAction === "delivered" && (
            <ActionBtn onClick={() => setStep("delivery")} icon={<PenLine className="h-5 w-5" />} label="ENVIAR COMPROVANTES" />
          )}

          {(nextAction === "start_loading" || (nextAction === "start_unloading" && !stopsPending)) && !unlocked && (
            <p className="text-center text-xs text-muted-foreground">
              Botão liberado automaticamente a 100 m do local ({fmtDistance(distKm)} restantes).
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Link
              to={"/driver/chat" as any}
              search={{ orderId: order.id } as any}
              className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface-2 py-4 text-sm font-bold uppercase tracking-wider hover:bg-accent transition-all"
            >
              <MessageCircle className="h-5 w-5 text-brand" /> Falar com Logística
            </Link>
            <button
              onClick={() => window.open(`tel:08000000000`, '_self')}
              className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface-2 py-4 text-sm font-bold uppercase tracking-wider hover:bg-accent transition-all"
            >
              <Phone className="h-5 w-5 text-emerald-600" /> Chamada de Voz
            </button>
          </div>
        </div>
      )}

      {!nextAction && step === "idle" && (
        <div className="border-t border-border p-6 text-center">
          <Link to="/driver/fretes" className="text-sm text-brand hover:underline">
            Ver histórico de fretes →
          </Link>
        </div>
      )}
    </div>
  );
}


function ActionBtn({ 
  onClick, icon, label, tone = "primary", className = "" 
}: { onClick: () => void; icon: React.ReactNode; label: string; tone?: "primary" | "ghost"; className?: string }) {
  return (
    <button onClick={onClick}
      className={`flex w-full items-center justify-center gap-2 rounded-2xl px-6 py-4 text-sm font-bold uppercase tracking-widest transition-all active:scale-[0.98] ${
        tone === "primary" ? "bg-brand text-brand-foreground hover:opacity-90 shadow-lg shadow-brand/20" : "border border-border bg-background hover:bg-accent"
      } ${className}`}>
      {icon} {label}
    </button>
  );
}

export function PickupEvidenceForm({ orderId, userId, position, onDone, onCancel }: { orderId: string; userId: string; position: [number, number] | null; onDone: () => void; onCancel: () => void }) {
  const [photos, setPhotos] = useState<DriverPhotoSelection[]>([]);
  const mode = useTestMode();
  const files = photos.filter(p => p.kind === "foto_carga");
  const invoiceFile = photos.find(p => p.kind === "foto_nf");
  const [volumes, setVolumes] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    const problem=evidenceError(await readTestMode(), "pickup", {cargoPhotos:files.length,invoice:!!invoiceFile});
    if(problem)return toast.error(problem);
    setSaving(true);
    try {
      const uploads = await uploadDriverPhotos(photos, orderId, userId, "pickup", position);
      const firstCargo = uploads.find((u) => u.kind === "foto_carga");
      const previous = await supabase.from("deliveries").select("pickup_photo_url").eq("order_id", orderId).maybeSingle();
      if (previous.error) throw previous.error;
      const deliveryResult=await supabase.from("deliveries").upsert({
        order_id: orderId, pickup_photo_url: firstCargo?.path ?? previous.data?.pickup_photo_url ?? null,
      } as never, { onConflict: "order_id" });
      if(deliveryResult.error)throw deliveryResult.error;
      if (volumes || notes) {
        await supabase.from("orders").update({
          volumes: volumes ? Number(volumes) : null,
          notes: notes || null,
        }).eq("id", orderId);
      }
      toast.success(uploads.length ? "Evidências de coleta enviadas" : "Coleta registrada · documentos pendentes");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro no upload");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4 border-t border-border p-6">
      <h3 className="text-sm font-semibold">Evidências da coleta</h3>
      <TestModeNotice />
      {mode.enabled && (!files.length || !invoiceFile) && <p className="text-sm text-warning">Foto da carga ou nota fiscal pendente</p>}
      <EvidencePhotoPicker stage="pickup" orderId={orderId} items={photos} onChange={setPhotos} disabled={saving} />
      <input value={volumes} onChange={(e) => setVolumes(e.target.value)} type="number"
        placeholder="Quantidade de volumes conferida"
        className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm" />
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)}
        placeholder="Observações (opcional)"
        className="w-full rounded-xl border border-border bg-surface p-3 text-sm" rows={3} />
      <div className="flex gap-2">
        <button onClick={onCancel} className="flex-1 rounded-xl border border-border bg-background py-3 text-sm hover:bg-accent">Cancelar</button>
        <button onClick={submit} disabled={saving}
          className="flex-1 rounded-xl bg-brand py-3 text-sm font-semibold text-brand-foreground hover:opacity-90 disabled:opacity-60">
          {saving ? "Enviando…" : "Confirmar coleta"}
        </button>
      </div>
    </div>
  );
}

export function DeliveryEvidenceForm({ orderId, userId, position, onDone, onCancel }: { orderId: string; userId: string; position: [number, number] | null; onDone: () => void; onCancel: () => void }) {
  const mode=useTestMode();
  const [photos, setPhotos] = useState<DriverPhotoSelection[]>([]);
  const signedInvoice = photos.find(p => p.kind === "canhoto");
  const deliveryPhotos = photos.filter(p => p.kind === "foto_entrega");
  const [receiverName, setReceiverName] = useState("");
  const [receiverDoc, setReceiverDoc] = useState("");
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canvasRef = (node: HTMLCanvasElement | null) => {
    if (!node) return;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    let drawing = false;
    const draw = (e: PointerEvent) => {
      if (!drawing) return;
      const rect = node.getBoundingClientRect();
      ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
      ctx.stroke();
    };
    node.onpointerdown = (e) => { drawing = true; ctx.beginPath(); ctx.moveTo(e.offsetX, e.offsetY); ctx.lineWidth = 2; ctx.strokeStyle = "#0f172a"; };
    node.onpointermove = draw;
    node.onpointerup = () => { drawing = false; setSignatureData(node.toDataURL("image/png")); };
    node.onpointerleave = () => { drawing = false; };
  };

  async function submit() {
    const problem=evidenceError(await readTestMode(), "delivery", {receiver:receiverName,deliveryPhotos:deliveryPhotos.length,signedInvoice:!!signedInvoice});
    if(problem)return toast.error(problem);
    setSaving(true);
    try {
      const uploads = await uploadDriverPhotos(photos, orderId, userId, "delivery", position);
      const signatureUploads: typeof uploads = [];
      let signaturePath: string | null = null;
      if (signatureData) {
        const blob = await (await fetch(signatureData)).blob();
        const p = `${orderId}/signature-${Date.now()}.png`;
        const up = await supabase.storage.from("order-files").upload(p, blob, { contentType: "image/png" });
        if (!up.error) {
          signaturePath = p;
          signatureUploads.push({ path: p, kind: "assinatura", name: "signature.png", type: "image/png", size: blob.size });
        }
      }
      if (signatureUploads.length) {
        const { error: attachmentError } = await supabase.from("order_attachments").insert(signatureUploads.map((u) => ({
          order_id: orderId, kind: u.kind, label: u.name, file_path: u.path,
          mime_type: u.type, size_bytes: u.size, uploaded_by: userId,
          event_status: "delivered", latitude: position?.[1] ?? null, longitude: position?.[0] ?? null,
          metadata: { source: "driver_delivery_checklist" },
        })) as never);
        if (attachmentError) throw attachmentError;
      }
      const previous = await supabase.from("deliveries").select("receiver_name,receiver_document,signature_url,delivery_photo_url,invoice_url").eq("order_id", orderId).maybeSingle();
      if (previous.error) throw previous.error;
      const deliveryResult=await supabase.from("deliveries").upsert({
        order_id: orderId,
        receiver_name: receiverName || previous.data?.receiver_name || null,
        receiver_document: receiverDoc || previous.data?.receiver_document || null,
        delivered_at: new Date().toISOString(),
        signature_url: signaturePath ?? previous.data?.signature_url ?? null,
        delivery_photo_url: uploads.find((u) => u.kind === "foto_entrega")?.path ?? previous.data?.delivery_photo_url ?? null,
        invoice_url: uploads.find((u) => u.kind === "canhoto")?.path ?? previous.data?.invoice_url ?? null,
      } as never, { onConflict: "order_id" });
      if(deliveryResult.error)throw deliveryResult.error;
      toast.success(uploads.length ? "Comprovantes enviados" : "Entrega registrada · comprovantes pendentes");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    } finally { setSaving(false); }
  }

  return (
    <div className="space-y-4 border-t border-border p-6">
      <h3 className="text-sm font-semibold">Comprovantes de entrega</h3>
      <TestModeNotice />
      {mode.enabled && !signedInvoice && !deliveryPhotos.length && <p className="text-sm text-warning">Comprovante não anexado</p>}
      <EvidencePhotoPicker stage="delivery" orderId={orderId} items={photos} onChange={setPhotos} disabled={saving} />
      <input value={receiverName} onChange={(e) => setReceiverName(e.target.value)}
        placeholder="Nome do recebedor" className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm" />
      <input value={receiverDoc} onChange={(e) => setReceiverDoc(e.target.value)}
        placeholder="Documento do recebedor" className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm" />
      <div>
        <div className="mb-1.5 text-xs font-medium uppercase tracking-widest text-muted-foreground">Assinatura</div>
        <canvas ref={canvasRef} width={480} height={160} className="w-full rounded-xl border border-border bg-white touch-none" />
      </div>
      <div className="flex gap-2">
        <button onClick={onCancel} className="flex-1 rounded-xl border border-border bg-background py-3 text-sm hover:bg-accent">Cancelar</button>
        <button onClick={submit} disabled={saving}
          className="flex-1 rounded-xl bg-brand py-3 text-sm font-semibold text-brand-foreground hover:opacity-90 disabled:opacity-60">
          {saving ? "Enviando…" : "Confirmar entrega"}
        </button>
      </div>
    </div>
  );
}

function FileInput({ label, onChange, multiple, count }: { label: string; onChange: (fs: File[]) => void; multiple?: boolean; count: number }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-surface-2 px-4 py-3 hover:bg-accent">
      <Upload className="h-4 w-4 text-brand" />
      <div className="flex-1">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{count > 0 ? `${count} arquivo(s) selecionado(s)` : "Clique para escolher"}</div>
      </div>
      <input type="file" hidden accept="image/*,application/pdf" capture="environment" multiple={multiple}
        onChange={(e) => onChange(Array.from(e.target.files ?? []))} />
    </label>
  );
}

function I({ k, v, icon }: { k: string; v: unknown; icon?: React.ReactNode }) {
  if (v === null || v === undefined || v === "" || v === "—") return null;
  return (
    <div className="flex items-start gap-3">
      {icon && <div className="mt-0.5 shrink-0 text-muted-foreground">{icon}</div>}
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          {k}
        </div>
        <div className="mt-0.5 truncate text-sm font-semibold">{String(v)}</div>
      </div>
    </div>
  );
}
