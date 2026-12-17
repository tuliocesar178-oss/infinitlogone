import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { DeliveryReviewCard } from "@/components/finance/delivery-review-card";
import { ReasonDialog } from "@/components/finance/reason-dialog";
import { FINANCE_KEYS, fetchDeliveryReviews, reviewDelivery, type DeliveryReview } from "@/lib/finance-api";

type Pending = { review: DeliveryReview; action: "approve" | "reject" };

/** Fila da operação: entregas que aguardam conferência antes de ir ao financeiro. */
export function DeliveryReviews() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Pending | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: FINANCE_KEYS.reviews,
    queryFn: fetchDeliveryReviews,
    staleTime: 10_000,
    refetchInterval: 20_000,
  });

  const act = useMutation({
    mutationFn: (input: { id: string; action: "start" | "approve" | "reject"; reason?: string }) => reviewDelivery(input.id, input.action, input.reason),
    onSuccess: async (_result, input) => {
      setPending(null);
      toast.success(input.action === "approve" ? "Entrega aprovada e enviada ao financeiro." : input.action === "reject" ? "Correção solicitada. O motorista foi avisado." : "Conferência iniciada.");
      await queryClient.invalidateQueries({ predicate: (query) => ["delivery-reviews", "finance-board", "freight-timeline"].includes(String(query.queryKey[0])) });
    },
    onError: (failure) => toast.error(failure instanceof Error ? failure.message : "Não foi possível concluir a conferência."),
  });

  const rows = data ?? [];
  const waiting = rows.filter((row) => row.status !== "pendencia");
  const issues = rows.filter((row) => row.status === "pendencia");
  const card = (review: DeliveryReview) => (
    <DeliveryReviewCard key={review.id} review={review} busy={act.isPending}
      onStart={(item) => act.mutate({ id: item.id, action: "start" })}
      onApprove={(item) => setPending({ review: item, action: "approve" })}
      onReject={(item) => setPending({ review: item, action: "reject" })} />
  );

  return (
    <div className="space-y-8">
      {error ? <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Não foi possível carregar as entregas: {error.message}</p> : null}
      {isLoading ? <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div> : null}

      <section aria-labelledby="reviews-waiting" className="space-y-3">
        <h2 id="reviews-waiting" className="text-base font-semibold">Aguardando conferência operacional ({waiting.length})</h2>
        {!isLoading && waiting.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Nenhuma entrega aguardando conferência.</p> : null}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{waiting.map(card)}</div>
      </section>

      <section aria-labelledby="reviews-issues" className="space-y-3">
        <h2 id="reviews-issues" className="text-base font-semibold">Com pendência — fora da fila de pagamento ({issues.length})</h2>
        {!isLoading && issues.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Nenhuma entrega com pendência.</p> : null}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{issues.map(card)}</div>
      </section>

      {pending ? (
        <ReasonDialog open busy={act.isPending} onClose={() => setPending(null)}
          title={pending.action === "approve" ? `Aprovar entrega — ${pending.review.order_code}` : `Solicitar correção — ${pending.review.order_code}`}
          description={pending.action === "approve"
            ? "O frete será liberado para pagamento e aparecerá no Financeiro. Sua aprovação fica registrada com data e horário."
            : "O frete fica fora da fila de pagamento e o motorista é avisado do motivo."}
          reasonLabel={pending.action === "approve" ? "Observação" : "Motivo da pendência ou documento que falta"}
          minLength={pending.action === "approve" ? 0 : 5}
          confirmLabel={pending.action === "approve" ? "Aprovar entrega" : "Solicitar correção"}
          onConfirm={(reason) => act.mutate({ id: pending.review.id, action: pending.action, ...(reason ? { reason } : {}) })} />
      ) : null}
    </div>
  );
}
