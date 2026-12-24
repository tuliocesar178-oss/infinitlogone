import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { brasiliaDateTime } from "@/lib/reservations";
import { useMyReservations } from "@/hooks/use-my-reservations";
import { ReservationCard } from "./reservation-card";

/** Shown in place of navigation while a reservation has not been started: no route, no tracking. */
export function ReservationGate({ orderId, userId }: { orderId: string; userId: string }) {
  const { query, now } = useMyReservations(userId);
  const card = query.data?.accepted.find((item) => item.id === orderId);
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-xl font-semibold tracking-tight">Reserva ainda não iniciada</h1>
      <p className="text-sm text-muted-foreground">A navegação e o rastreamento começam quando você iniciar o frete.</p>
      {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Carregando reserva…</p>
        : card && query.data ? <ReservationCard card={card} userId={userId} now={now} toleranceMinutes={query.data.late_tolerance_minutes} />
        : <p role="alert" className="text-sm">Não foi possível carregar esta reserva.</p>}
      <Button asChild variant="outline" className="h-12 w-full"><Link to="/driver/reservas">Voltar para Minhas Reservas</Link></Button>
    </div>
  );
}

export interface NextReservationLinkProps { userId: string }

/** Home shortcut: the next accepted reservations that still wait for their date. */
export function NextReservationLink({ userId }: NextReservationLinkProps) {
  const { query } = useMyReservations(userId);
  const waiting = (query.data?.accepted ?? []).filter((item) => item.status === "driver_assigned");
  const next = waiting[0];
  if (!next) return null;
  return (
    <Link to="/driver/reservas" className="card-soft grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
      <span className="min-w-0">
        <span className="block text-[11px] font-bold uppercase tracking-widest text-brand">
          Minhas Reservas · {waiting.length} {waiting.length === 1 ? "confirmada" : "confirmadas"}
        </span>
        <span className="mt-1 block truncate text-sm font-semibold">
          Próxima coleta: {brasiliaDateTime(next.pickup_window_start)} · {next.origin_city ?? "Coleta"} → {next.destination_city ?? "Entrega"}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-brand">Ver</span>
    </Link>
  );
}
