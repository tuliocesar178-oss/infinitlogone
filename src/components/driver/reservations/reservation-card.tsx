import { Link } from "@tanstack/react-router";
import { ArrowDown, CalendarClock, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/pf";
import { brasiliaDateTime, RESERVATION_STATE_LABEL, type ReservationState } from "@/lib/reservations";
import { addressLabel, countdownLabel, placeLabel, reservationView, type ReservationCard as Card } from "@/lib/driver-reservations";
import { ReservationStartButton } from "./start-button";

const STATE_TONE: Record<ReservationState, string> = {
  available: "bg-warning/15 text-warning",
  confirmed: "bg-brand/15 text-brand",
  released: "bg-success/15 text-success",
  late: "bg-destructive/15 text-destructive",
  in_progress: "bg-brand/15 text-brand",
  done: "bg-muted text-muted-foreground",
  cancelled: "bg-muted text-muted-foreground",
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-semibold">{value}</dd>
    </div>
  );
}

export interface ReservationCardProps { card: Card; userId: string; now: number; toleranceMinutes: number }

/** One reservation: scheduled date first, then route, requirements and the start button with its lock. */
export function ReservationCard({ card, userId, now, toleranceMinutes }: ReservationCardProps) {
  const view = reservationView(card, userId, now, toleranceMinutes);
  const countdown = countdownLabel(card.start_release_at, now);
  const delivery = card.delivery_window_end ?? card.delivery_window_start;
  const cargo = card.cargo_product ?? card.cargo_description ?? card.cargo_type;
  const vehicle = [card.required_vehicle_type, card.required_body_type].filter(Boolean).join(" · ");

  return (
    <article aria-label={`Reserva ${card.code ?? ""}`} className="card-soft space-y-4 p-4">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Frete agendado</p>
          <h2 className="truncate font-mono text-base font-bold">{card.code ?? "Frete"}</h2>
        </div>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-xs font-bold", STATE_TONE[view.state])}>
          {RESERVATION_STATE_LABEL[view.state]}
        </span>
      </header>

      <div className="rounded-lg bg-brand/10 p-4">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <CalendarClock className="h-4 w-4" aria-hidden="true" />Coleta programada
        </p>
        <p className="mt-1 text-xl font-black tracking-tight">{brasiliaDateTime(card.pickup_window_start)}</p>
        <p className="mt-1 text-sm text-muted-foreground">Entrega prevista: {brasiliaDateTime(delivery)}</p>
      </div>

      {card.rescheduled_at && (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm font-semibold">
          A operação reagendou esta reserva em {brasiliaDateTime(card.rescheduled_at)}. Confira a nova data da coleta.
        </p>
      )}

      <div className="space-y-1">
        <p className="text-base font-bold">{placeLabel(card.origin_city, card.origin_state)}</p>
        <p className="text-sm text-muted-foreground">{addressLabel(card.origin_address, card.origin_number, card.origin_neighborhood)}</p>
        <ArrowDown className="h-4 w-4 text-muted-foreground" aria-label="até" />
        <p className="text-base font-bold">{placeLabel(card.destination_city, card.destination_state)}</p>
        <p className="text-sm text-muted-foreground">{addressLabel(card.destination_address, card.destination_number, card.destination_neighborhood)}</p>
      </div>

      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4">
        <Fact label="Valor do frete" value={card.value != null ? brl(card.value) : "A combinar"} />
        <Fact label="Distância" value={card.distance_km != null ? `${card.distance_km.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} km` : "Não informado"} />
        <Fact label="Veículo" value={vehicle || "Não informado"} />
        <Fact label="Carga" value={cargo ?? "Não informado"} />
      </dl>

      {view.canStart && (
        <div className="space-y-2">
          <p role="status" className="text-sm font-semibold">
            {view.locked
              ? `Início liberado em ${brasiliaDateTime(card.start_release_at)}${countdown ? ` (faltam ${countdown})` : ""}.`
              : view.state === "late"
                ? "O horário da coleta já passou. Inicie o frete ou fale com a logística."
                : card.early_start_at ? "A operação liberou o início antecipado desta reserva." : "Reserva liberada: você já pode iniciar o frete."}
          </p>
          <ReservationStartButton order={card} userId={userId} locked={view.locked} />
        </div>
      )}

      {card.offer_id && (
        <Button asChild className="h-12 w-full text-base font-bold">
          <Link to="/driver/ofertas/$id" params={{ id: card.offer_id }}>Ver oferta e aceitar reserva</Link>
        </Button>
      )}
      {!card.offer_id && !view.canStart && view.state === "in_progress" && (
        <Button asChild className="h-12 w-full text-base font-bold"><Link to="/driver">Abrir frete em andamento</Link></Button>
      )}
      {!card.offer_id && (
        <Button asChild variant="outline" className="h-12 w-full">
          <Link to="/driver/chat" search={{ orderId: card.id }}><MessageCircle aria-hidden="true" />Falar com a logística</Link>
        </Button>
      )}
    </article>
  );
}
