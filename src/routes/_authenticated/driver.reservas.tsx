import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMyReservations } from "@/hooks/use-my-reservations";
import { ReservationCard } from "@/components/driver/reservations/reservation-card";

type ReservationTab = "aceitas" | "disponiveis";

export const Route = createFileRoute("/_authenticated/driver/reservas")({
  validateSearch: (search: Record<string, unknown>): { aba?: ReservationTab } =>
    search["aba"] === "disponiveis" ? { aba: "disponiveis" } : {},
  head: () => ({ meta: [
    { title: "Minhas Reservas — Motorista INFINITLOG" },
    { name: "description", content: "Fretes agendados aceitos e disponíveis, com a data programada e a liberação do início." },
    { property: "og:title", content: "Minhas Reservas — INFINITLOG" },
    { property: "og:description", content: "Reservas de frete do motorista e início na data programada." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  component: DriverReservations,
});

function DriverReservations() {
  const { user } = Route.useRouteContext();
  const tab: ReservationTab = Route.useSearch().aba ?? "aceitas";
  const { query, now } = useMyReservations(user.id);
  const data = query.data;
  const list = tab === "aceitas" ? data?.accepted : data?.available;
  const tabs: { key: ReservationTab; label: string; count: number | undefined }[] = [
    { key: "aceitas", label: "Reservas aceitas", count: data?.accepted.length },
    { key: "disponiveis", label: "Reservas disponíveis", count: data?.available.length },
  ];

  return (
    <div className="space-y-5 pb-6 pt-4 sm:pt-0">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Minhas Reservas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Fretes agendados. O início só é liberado na data programada. Datas e horários no horário de Brasília.
        </p>
      </div>

      <div role="tablist" aria-label="Reservas" className="grid grid-cols-2 gap-2">
        {tabs.map((item) => (
          <Link
            key={item.key}
            role="tab"
            aria-selected={tab === item.key}
            to="/driver/reservas"
            search={item.key === "disponiveis" ? { aba: "disponiveis" } : {}}
            className={cn(
              "flex min-h-11 items-center justify-center gap-2 rounded-full border px-3 py-2 text-center text-sm font-semibold transition",
              tab === item.key ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface text-muted-foreground hover:border-brand/40",
            )}
          >
            {item.label}
            {item.count != null && <span className="rounded-full bg-background/20 px-1.5 text-xs">{item.count}</span>}
          </Link>
        ))}
      </div>

      {query.isPending ? (
        <p role="status" className="p-6 text-sm text-muted-foreground">Carregando reservas…</p>
      ) : query.isError || !data ? (
        <div role="alert" className="space-y-3 p-6 text-sm">
          <p>{query.error?.message ?? "Não foi possível carregar as reservas."}</p>
          <Button variant="outline" className="h-11" onClick={() => void query.refetch()}>Tentar novamente</Button>
        </div>
      ) : !list?.length ? (
        <div className="card-soft grid place-items-center p-10 text-center">
          <CalendarClock className="h-10 w-10 text-brand" aria-hidden="true" />
          <p className="mt-3 text-sm text-muted-foreground">
            {tab === "aceitas"
              ? "Você ainda não tem reservas aceitas. Os fretes agendados que você aceitar aparecem aqui."
              : "Nenhuma reserva disponível no momento."}
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {list.map((card) => (
            <li key={`${card.id}-${card.offer_id ?? "aceita"}`}>
              <ReservationCard card={card} userId={user.id} now={now} toleranceMinutes={data.late_tolerance_minutes} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
