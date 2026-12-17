import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { registerPayment } from "@/lib/finance-api";
import { formatBRL } from "@/lib/ops-central";
import {
  PAYMENT_METHODS, RECEIPT_MIME_TYPES, bankSummary, formatDateTime, paymentFormError, type FinancePayment,
} from "@/lib/finance-flow";

export interface PayDialogProps {
  payment: FinancePayment;
  isAdmin: boolean;
  onClose: () => void;
}

const localNow = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-medium">{value}</dd>
    </div>
  );
}

export function PayDialog({ payment, isAdmin, onClose }: PayDialogProps) {
  const queryClient = useQueryClient();
  const preferred = payment.bank.preferred_payment_method;
  const [amount, setAmount] = useState(payment.net_amount.toFixed(2));
  const [paidAt, setPaidAt] = useState(localNow);
  const [method, setMethod] = useState(PAYMENT_METHODS.some((m) => m.value === preferred) ? String(preferred) : "pix");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [withoutReceipt, setWithoutReceipt] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: registerPayment,
    onSuccess: async () => {
      toast.success(`Pagamento do frete ${payment.order_code} registrado.`);
      await queryClient.invalidateQueries({ predicate: (query) => ["finance-board", "finance-history", "freight-timeline", "ops-driver-payments"].includes(String(query.queryKey[0])) });
      onClose();
    },
    onError: (failure) => setError(failure instanceof Error ? failure.message : "Não foi possível registrar o pagamento."),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount.replace(",", "."));
    const problem = paymentFormError({ amount: value, paidAt, method, reference, file, withoutReceipt, exceptionReason }, payment.net_amount, isAdmin);
    setError(problem);
    if (problem) return;
    save.mutate({ paymentId: payment.id, amount: value, paidAt, method, reference, notes, file: withoutReceipt ? null : file, exceptionReason });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>Pagar frete {payment.order_code}</DialogTitle>
            <DialogDescription>
              Faça a transferência no banco e registre aqui. O sistema não movimenta dinheiro.
            </DialogDescription>
          </DialogHeader>

          <dl className="rounded-xl bg-surface-2 p-3">
            <Row label="Motorista" value={`${payment.driver_name ?? "Não identificado"} · CPF ${payment.driver_cpf ?? "não informado"}`} />
            <Row label="Dados para pagar" value={`${bankSummary(payment.bank)}${payment.bank.favored_name ? ` · Favorecido: ${payment.bank.favored_name}` : ""}`} />
            <Row label="Valor aprovado" value={formatBRL(payment.net_amount)} />
            <Row label="Entrega" value={formatDateTime(payment.delivered_at)} />
            <Row label="Aprovação" value={`${formatDateTime(payment.approved_at)}${payment.approved_by_name ? ` · ${payment.approved_by_name}` : ""}`} />
            <Row label="Operação" value={`${payment.client_name ?? "Cliente não informado"}${payment.work_name ? ` · ${payment.work_name}` : ""} · ${payment.origin ?? "—"} → ${payment.destination ?? "—"}`} />
          </dl>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-amount">Valor transferido (R$)</Label>
              <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-date">Data e horário do pagamento</Label>
              <Input id="pay-date" type="datetime-local" value={paidAt} max={localNow()} onChange={(e) => setPaidAt(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-method">Forma de pagamento</Label>
              <select id="pay-method" className={fieldClass} value={method} onChange={(e) => setMethod(e.target.value)}>
                {PAYMENT_METHODS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-reference">Referência da transferência</Label>
              <Input id="pay-reference" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} placeholder="Ex.: ID da transação" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-notes">Observação financeira (opcional)</Label>
            <Textarea id="pay-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {!withoutReceipt ? (
            <div className="space-y-1.5">
              <Label htmlFor="pay-receipt">Comprovante (PDF, JPG ou PNG, até 10 MB)</Label>
              <Input id="pay-receipt" type="file" accept={RECEIPT_MIME_TYPES.join(",")} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
          ) : null}

          {isAdmin ? (
            <div className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center gap-2">
                <Checkbox id="pay-exception" checked={withoutReceipt} onCheckedChange={(checked) => setWithoutReceipt(checked === true)} />
                <Label htmlFor="pay-exception">Registrar sem comprovante (exceção do administrador)</Label>
              </div>
              {withoutReceipt ? (
                <div className="space-y-1.5">
                  <Label htmlFor="pay-exception-reason">Justificativa</Label>
                  <Textarea id="pay-exception-reason" rows={2} value={exceptionReason} onChange={(e) => setExceptionReason(e.target.value)} />
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending} className="bg-brand text-brand-foreground hover:bg-brand/90">
              {save.isPending ? "Registrando…" : "Confirmar pagamento"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
