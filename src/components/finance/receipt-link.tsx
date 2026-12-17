import { useState } from "react";
import { Download, FileCheck2, FileWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { receiptUrl } from "@/lib/finance-api";
import { formatDateTime, receiptState, type FinancePayment } from "@/lib/finance-flow";

export interface ReceiptLinkProps {
  payment: FinancePayment;
  /** No histórico o arquivo continua disponível depois dos 7 dias. */
  inHistory?: boolean;
}

export function ReceiptLink({ payment, inHistory = false }: ReceiptLinkProps) {
  const [busy, setBusy] = useState(false);
  const state = receiptState(payment);

  async function open(download: boolean) {
    if (!payment.receipt_path) return;
    setBusy(true);
    try {
      const url = await receiptUrl(payment.receipt_path, download);
      window.open(url, "_blank", "noopener");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Comprovante indisponível.");
    } finally {
      setBusy(false);
    }
  }

  if (state.kind === "none") return <span className="text-xs text-muted-foreground">Sem comprovante</span>;
  if (state.kind === "exception") {
    return (
      <span className="inline-flex items-start gap-1.5 text-xs text-muted-foreground" title={state.reason}>
        <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Sem comprovante — exceção justificada
      </span>
    );
  }
  if (!payment.receipt_path) {
    return <span className="text-xs text-muted-foreground">Comprovante disponível no Histórico de pagamentos</span>;
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => open(false)}>
          <FileCheck2 className="h-4 w-4" aria-hidden /> Ver comprovante
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => open(true)} aria-label={`Baixar comprovante do frete ${payment.order_code}`}>
          <Download className="h-4 w-4" aria-hidden /> Baixar
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Anexado em {formatDateTime(payment.receipt_uploaded_at)}
        {state.kind === "quick" && !inHistory ? ` · na linha do tempo até ${formatDateTime(state.expiresAt)}` : ""}
      </p>
    </div>
  );
}
