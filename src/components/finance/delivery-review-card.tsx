import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, CircleAlert, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/finance/status-chip";
import { evidenceUrl, type DeliveryReview } from "@/lib/finance-api";
import { formatDateTime } from "@/lib/finance-flow";
import { formatBRL } from "@/lib/ops-central";

const KIND_LABEL: Record<string, string> = {
  canhoto: "Canhoto assinado", foto_entrega: "Foto da entrega", assinatura: "Assinatura", foto_nf: "Nota fiscal (foto)",
  nota_fiscal: "Nota fiscal", cte: "CT-e", mdfe: "MDF-e", foto_carga: "Foto da carga", chegada_coleta: "Chegada na coleta",
  chegada_entrega: "Chegada na entrega", foto: "Foto", pdf: "PDF", outro: "Outro",
};

export interface DeliveryReviewCardProps {
  review: DeliveryReview;
  busy: boolean;
  onStart: (review: DeliveryReview) => void;
  onApprove: (review: DeliveryReview) => void;
  onReject: (review: DeliveryReview) => void;
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden /> : <CircleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden />}
      <span>{label}: <strong>{ok ? "recebido" : "pendente"}</strong></span>
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{value}</dd>
    </div>
  );
}

async function openFile(path: string) {
  try {
    window.open(await evidenceUrl(path), "_blank", "noopener");
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Arquivo indisponível.");
  }
}

export function DeliveryReviewCard({ review, busy, onStart, onApprove, onReject }: DeliveryReviewCardProps) {
  const docs = review.documents;
  const blocked = !docs.complete && !review.test_mode;
  const noValue = review.driver_amount == null || review.driver_amount <= 0;

  return (
    <article aria-label={`Entrega do frete ${review.order_code}`} className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <header className="space-y-2">
        <StatusChip status={review.status} />
        <div className="min-w-0">
          <Link to="/ops/pedidos/$id" params={{ id: review.order_id }} search={{ tab: "op" }} className="font-mono text-sm font-semibold text-brand hover:underline">{review.order_code}</Link>
          <p className="truncate text-xs text-muted-foreground">{review.client_name ?? "Cliente não informado"}{review.work_name ? ` · ${review.work_name}` : ""}</p>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Fact label="Motorista" value={review.driver_name ?? "Não identificado"} />
        <Fact label="Veículo e placa" value={`${review.vehicle_type ?? "Não informado"} · ${review.vehicle_plate ?? "sem placa"}`} />
        <Fact label="Entrega" value={formatDateTime(review.delivered_at)} />
        <Fact label="Rota" value={`${review.origin ?? "—"} → ${review.destination ?? "—"}`} />
        <Fact label="Recebedor" value={review.receiver_name ? `${review.receiver_name}${review.receiver_document ? ` · ${review.receiver_document}` : ""}` : "Não informado"} />
        <Fact label="Valor do motorista" value={noValue ? "Não registrado" : formatBRL(review.driver_amount)} />
      </dl>

      {review.pending_reason ? (
        <p className="rounded-lg border border-warning/50 bg-warning/15 px-3 py-2 text-sm"><strong>Pendência registrada:</strong> {review.pending_reason}</p>
      ) : null}

      <section aria-label="Documentos obrigatórios">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Documentos da entrega</h3>
        <ul className="space-y-1">
          <Check ok={docs.receiver} label="Nome do recebedor (obrigatório)" />
          <Check ok={docs.proof} label="Comprovante de entrega — canhoto ou foto (obrigatório)" />
          <Check ok={docs.fiscal} label="Documento fiscal" />
        </ul>
      </section>

      <section aria-label="Arquivos enviados">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Arquivos enviados ({review.attachments.length})</h3>
        {review.attachments.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum arquivo enviado.</p> : (
          <ul className="flex flex-wrap gap-2">
            {review.attachments.map((file) => (
              <li key={file.id}>
                <Button type="button" size="sm" variant="outline" onClick={() => openFile(file.file_path)} title={formatDateTime(file.created_at)}>
                  <FileText className="h-4 w-4" aria-hidden /> {KIND_LABEL[file.kind] ?? file.kind}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {review.incidents.length > 0 ? (
        <section aria-label="Ocorrências">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ocorrências registradas ({review.incidents.length})</h3>
          <ul className="space-y-1 text-sm">
            {review.incidents.map((incident) => (
              <li key={incident.id} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
                <span>{incident.type}{incident.description ? ` — ${incident.description}` : ""} <span className="text-muted-foreground">({incident.resolved ? "resolvida" : "em aberto"})</span></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {blocked || noValue ? (
        <p role="status" className="text-xs text-muted-foreground">
          {blocked ? "A aprovação fica bloqueada até os documentos obrigatórios serem recebidos. " : ""}
          {noValue ? "Registre o valor do motorista no frete antes de aprovar." : ""}
        </p>
      ) : null}

      <footer className="flex flex-wrap gap-2">
        {review.status === "aguardando_analise" ? <Button type="button" variant="outline" disabled={busy} onClick={() => onStart(review)}>Iniciar conferência</Button> : null}
        <Button type="button" disabled={busy || blocked || noValue} onClick={() => onApprove(review)} className="bg-brand text-brand-foreground hover:bg-brand/90">Aprovar entrega</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => onReject(review)}>Reprovar / solicitar correção</Button>
      </footer>
    </article>
  );
}
