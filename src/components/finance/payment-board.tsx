import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FreightTimelineDialog } from "@/components/finance/freight-timeline";
import { PayDialog } from "@/components/finance/pay-dialog";
import { PaymentCard } from "@/components/finance/payment-card";
import { ReasonDialog } from "@/components/finance/reason-dialog";
import { useMyRoles } from "@/hooks/use-my-roles";
import { FINANCE_KEYS, fetchFinanceBoard, managePayment, type PaymentAction } from "@/lib/finance-api";
import { FINANCE_STAGES, filterPayments, financeStage, type FinancePayment, type FinanceStage } from "@/lib/finance-flow";
import { formatBRL } from "@/lib/ops-central";
import { sum } from "@/lib/finance";
import { cn } from "@/lib/utils";

const ACTION_COPY: Record<Exclude<PaymentAction, "processing">, { title: string; description: string; confirm: string; min: number }> = {
  flag: { title: "Apontar pendência", description: "O frete sai da fila de pagamento e volta para a operação corrigir.", confirm: "Registrar pendência", min: 5 },
  reverse: { title: "Registrar estorno", description: "O pagamento original continua no histórico; o estorno é um novo evento.", confirm: "Registrar estorno", min: 10 },
  reopen: { title: "Reabrir para pagamento", description: "O frete estornado volta para a fila de pagamento por decisão do administrador.", confirm: "Reabrir", min: 10 },
};

/** Linha do tempo financeira: fretes agrupados por etapa, atualizada sozinha. */
export function PaymentBoard() {
  const { isFinance, isAdmin } = useMyRoles();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<FinanceStage | "all">("all");
  const [paying, setPaying] = useState<FinancePayment | null>(null);
  const [timeline, setTimeline] = useState<FinancePayment | null>(null);
  const [pending, setPending] = useState<{ payment: FinancePayment; action: Exclude<PaymentAction, "processing"> } | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: FINANCE_KEYS.board,
    queryFn: fetchFinanceBoard,
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  const act = useMutation({
    mutationFn: (input: { id: string; action: PaymentAction; reason?: string }) => managePayment(input.id, input.action, input.reason),
    onSuccess: async () => {
      setPending(null);
      toast.success("Registro atualizado.");
      await queryClient.invalidateQueries({ predicate: (query) => ["finance-board", "finance-history", "freight-timeline", "delivery-reviews"].includes(String(query.queryKey[0])) });
    },
    onError: (failure) => toast.error(failure instanceof Error ? failure.message : "Não foi possível atualizar."),
  });

  const groups = useMemo(() => {
    const rows = filterPayments(data ?? [], { search });
    return FINANCE_STAGES.map((item) => ({ ...item, rows: rows.filter((row) => financeStage(row.status) === item.key) }));
  }, [data, search]);

  function onAction(payment: FinancePayment, action: PaymentAction) {
    if (action === "processing") act.mutate({ id: payment.id, action });
    else setPending({ payment, action });
  }

  const copy = pending ? ACTION_COPY[pending.action] : null;

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input aria-label="Buscar por código do frete ou motorista" placeholder="Buscar por código do frete ou motorista" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por etapa">
          {[{ key: "all" as const, label: "Todas as etapas", rows: groups.flatMap((g) => g.rows) }, ...groups].map((item) => (
            <button key={item.key} type="button" aria-pressed={stage === item.key} onClick={() => setStage(item.key)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                stage === item.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
              {item.label} ({item.rows.length})
            </button>
          ))}
        </div>
      </div>

      {error ? <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Não foi possível carregar os pagamentos: {error.message}</p> : null}
      {isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80 rounded-2xl" />)}</div> : null}

      <ol className="space-y-8 border-l-2 border-border pl-4 sm:pl-6">
        {groups.filter((group) => stage === "all" || stage === group.key).map((group) => (
          <li key={group.key} className="relative">
            <span aria-hidden className="absolute -left-[23px] top-1 h-3 w-3 rounded-full bg-brand ring-4 ring-background sm:-left-[31px]" />
            <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div>
                <h2 className="text-base font-semibold">{group.label} <span className="text-muted-foreground">({group.rows.length})</span></h2>
                <p className="text-xs text-muted-foreground">{group.hint}</p>
              </div>
              <p className="text-sm font-semibold tabular-nums">{formatBRL(sum(group.rows.map((row) => row.status === "pago" ? row.paid_amount : row.net_amount)))}</p>
            </header>
            {group.rows.length === 0 && !isLoading ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Nenhum frete nesta etapa.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {group.rows.map((payment) => (
                  <PaymentCard key={payment.id} payment={payment} isFinance={isFinance} isAdmin={isAdmin} onPay={setPaying} onAction={onAction} onTimeline={setTimeline} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>

      {paying ? <PayDialog payment={paying} isAdmin={isAdmin} onClose={() => setPaying(null)} /> : null}
      <FreightTimelineDialog order={timeline ? { id: timeline.order_id, code: timeline.order_code } : null} onClose={() => setTimeline(null)} />
      {pending && copy ? (
        <ReasonDialog open title={`${copy.title} — ${pending.payment.order_code}`} description={copy.description} confirmLabel={copy.confirm} minLength={copy.min}
          busy={act.isPending} onClose={() => setPending(null)}
          onConfirm={(reason) => act.mutate({ id: pending.payment.id, action: pending.action, reason })} />
      ) : null}
    </div>
  );
}
