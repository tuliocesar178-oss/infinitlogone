import { Banknote, CheckCircle2, CircleAlert, History, Phone, Truck } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ReceiptLink } from "@/components/finance/receipt-link";
import { StatusChip } from "@/components/finance/status-chip";
import { formatBRL } from "@/lib/ops-central";
import { bankSummary, canPayFreight, formatDateTime, paymentMethodLabel, type FinancePayment } from "@/lib/finance-flow";
import type { PaymentAction } from "@/lib/finance-api";

export interface PaymentCardProps {
  payment: FinancePayment;
  isFinance: boolean;
  isAdmin: boolean;
  onPay: (payment: FinancePayment) => void;
  onAction: (payment: FinancePayment, action: PaymentAction) => void;
  onTimeline: (payment: FinancePayment) => void;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{value}</dd>
    </div>
  );
}

export function PaymentCard({ payment, isFinance, isAdmin, onPay, onAction, onTimeline }: PaymentCardProps) {
  const paid = payment.status === "pago" || payment.status === "devolvido";
  const canPay = canPayFreight(payment.status, isFinance);
  const method = paid ? payment.payment_method : payment.bank.preferred_payment_method;
  const initials = (payment.driver_name ?? "?").split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const route = [payment.origin ?? payment.origin_address, payment.destination ?? payment.destination_address].map((v) => v ?? "Não informado").join(" → ");

  return (
    <article aria-label={`Frete ${payment.order_code}`} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="space-y-2">
        <StatusChip status={payment.status} />
        <div className="min-w-0">
          <h3 className="break-all font-mono text-base font-semibold">{payment.order_code}</h3>
          <p className="truncate text-xs text-muted-foreground">
            {payment.client_name ?? "Cliente não informado"}{payment.work_name ? ` · ${payment.work_name}` : ""}
          </p>
        </div>
      </header>

      <p className="text-sm">{route}</p>

      <dl className="grid grid-cols-3 gap-3">
        <Fact label="Coleta" value={formatDateTime(payment.pickup_at)} />
        <Fact label="Entrega" value={formatDateTime(payment.delivered_at)} />
        <Fact label="Aprovação" value={formatDateTime(payment.approved_at)} />
      </dl>

      <section aria-label="Motorista" className="rounded-xl bg-surface-2 p-3">
        <div className="flex items-center gap-3">
          <Avatar className="h-10 w-10 shrink-0">
            {payment.driver_photo ? <AvatarImage src={payment.driver_photo} alt="" /> : null}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{payment.driver_name ?? "Motorista não identificado"}</p>
            <p className="truncate text-xs text-muted-foreground">CPF {payment.driver_cpf ?? "não informado"}</p>
          </div>
        </div>
        <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
          <li className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />{payment.driver_phone ?? "Telefone não informado"}</li>
          <li className="flex items-center gap-2">
            <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {payment.vehicle_type ?? "Veículo não informado"} · Placa {payment.vehicle_plate ?? "não informada"}
          </li>
          <li className="flex items-start gap-2">
            <Banknote className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">
              {method ? `${paymentMethodLabel(method)} · ` : ""}{bankSummary(payment.bank)}
              {payment.bank.favored_name ? ` · Favorecido: ${payment.bank.favored_name}` : ""}
            </span>
          </li>
        </ul>
      </section>

      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{paid ? "Valor pago ao motorista" : "Valor a pagar ao motorista"}</p>
          <p className="text-2xl font-bold tabular-nums text-brand">{formatBRL(paid ? payment.paid_amount : payment.net_amount)}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
          {payment.documents.complete
            ? <><CheckCircle2 className="h-4 w-4 text-success" aria-hidden /> Documentos conferidos</>
            : <><CircleAlert className="h-4 w-4 text-warning" aria-hidden /> Documentos pendentes</>}
        </span>
      </div>

      {payment.pending_reason ? (
        <p className="rounded-lg border border-warning/50 bg-warning/15 px-3 py-2 text-xs"><strong>{payment.status === "devolvido" ? "Motivo do estorno:" : "Pendência:"}</strong> {payment.pending_reason}</p>
      ) : null}

      {paid ? (
        <div className="space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <p>Pago em {formatDateTime(payment.paid_at)} por {payment.paid_by_name ?? "usuário não identificado"} · Ref. {payment.payment_reference ?? "—"}</p>
          <ReceiptLink payment={payment} />
        </div>
      ) : null}

      <footer className="mt-auto flex flex-wrap gap-2">
        {canPay ? (
          <Button type="button" size="lg" className="w-full bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => onPay(payment)}>
            PAGAR FRETE
          </Button>
        ) : null}
        {isFinance && payment.status === "aprovado" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction(payment, "processing")}>Marcar em processamento</Button>
        ) : null}
        {canPay ? <Button type="button" size="sm" variant="outline" onClick={() => onAction(payment, "flag")}>Apontar pendência</Button> : null}
        {isFinance && payment.status === "pago" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction(payment, "reverse")}>Registrar estorno</Button>
        ) : null}
        {isAdmin && payment.status === "devolvido" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction(payment, "reopen")}>Reabrir para pagamento</Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={() => onTimeline(payment)}>
          <History className="h-4 w-4" aria-hidden /> Linha do tempo
        </Button>
      </footer>
    </article>
  );
}
