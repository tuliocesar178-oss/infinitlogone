import { supabase } from "@/integrations/supabase/client";
import {
  parseEvidence, parseFinancePayments, parseTimeline, type EvidenceStatus, type FinancePayment, type TimelineEntry,
} from "@/lib/finance-flow";
import type { DriverPaymentStatus } from "@/lib/finance";

const RECEIPTS = "payment-receipts";

/** Estas consultas ficam fora do cache offline (dados bancários). */
export const FINANCE_KEYS = {
  board: ["finance-board"] as const,
  history: (from: string, to: string) => ["finance-history", from, to] as const,
  reviews: ["delivery-reviews"] as const,
  timeline: (orderId: string) => ["freight-timeline", orderId] as const,
};

/** Mensagem do banco já vem em português; erros de rede ganham texto próprio. */
function fail(error: { message: string }): never {
  throw new Error(/fetch|network/i.test(error.message) ? "Sem conexão. Tente novamente." : error.message);
}

export async function fetchFinanceBoard(): Promise<FinancePayment[]> {
  const { data, error } = await supabase.rpc("get_finance_payments", { _history: false });
  if (error) fail(error);
  return parseFinancePayments(data);
}

/** Histórico por período (datas AAAA-MM-DD, fim inclusivo). */
export async function fetchPaymentHistory(from: string, to: string): Promise<FinancePayment[]> {
  const end = new Date(`${to}T00:00:00`);
  end.setDate(end.getDate() + 1);
  const { data, error } = await supabase.rpc("get_finance_payments", {
    _history: true, _from: new Date(`${from}T00:00:00`).toISOString(), _to: end.toISOString(),
  });
  if (error) fail(error);
  return parseFinancePayments(data);
}

export async function fetchFreightTimeline(orderId: string): Promise<TimelineEntry[]> {
  const { data, error } = await supabase.rpc("get_freight_timeline", { _order_id: orderId });
  if (error) fail(error);
  return parseTimeline(data);
}

export type ReviewAttachment = { id: string; kind: string; label: string | null; file_path: string; created_at: string };
export type ReviewIncident = { id: string; type: string; description: string | null; severity: string | null; created_at: string; resolved: boolean };
export type DeliveryReview = {
  id: string;
  status: DriverPaymentStatus;
  pending_reason: string | null;
  delivered_at: string | null;
  order_id: string;
  order_code: string;
  client_name: string | null;
  work_name: string | null;
  origin: string | null;
  destination: string | null;
  driver_amount: number | null;
  driver_name: string | null;
  driver_phone: string | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  receiver_name: string | null;
  receiver_document: string | null;
  documents: EvidenceStatus;
  test_mode: boolean;
  attachments: ReviewAttachment[];
  incidents: ReviewIncident[];
};

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object") : [];

export async function fetchDeliveryReviews(): Promise<DeliveryReview[]> {
  const { data, error } = await supabase.rpc("get_delivery_reviews");
  if (error) fail(error);
  return list(data).flatMap((raw) => {
    const id = str(raw["id"]);
    const orderId = str(raw["order_id"]);
    if (!id || !orderId) return [];
    return [{
      id,
      status: (str(raw["status"]) ?? "aguardando_analise") as DriverPaymentStatus,
      pending_reason: str(raw["pending_reason"]),
      delivered_at: str(raw["delivered_at"]),
      order_id: orderId,
      order_code: str(raw["order_code"]) ?? "—",
      client_name: str(raw["client_name"]),
      work_name: str(raw["work_name"]),
      origin: str(raw["origin"]),
      destination: str(raw["destination"]),
      driver_amount: raw["driver_amount"] == null ? null : Number(raw["driver_amount"]),
      driver_name: str(raw["driver_name"]),
      driver_phone: str(raw["driver_phone"]),
      vehicle_type: str(raw["vehicle_type"]),
      vehicle_plate: str(raw["vehicle_plate"]),
      receiver_name: str(raw["receiver_name"]),
      receiver_document: str(raw["receiver_document"]),
      documents: parseEvidence(raw["documents"]),
      test_mode: raw["test_mode"] === true,
      attachments: list(raw["attachments"]).flatMap((a) => {
        const path = str(a["file_path"]);
        const attachmentId = str(a["id"]);
        return path && attachmentId
          ? [{ id: attachmentId, kind: str(a["kind"]) ?? "outro", label: str(a["label"]), file_path: path, created_at: str(a["created_at"]) ?? "" }]
          : [];
      }),
      incidents: list(raw["incidents"]).flatMap((i) => {
        const incidentId = str(i["id"]);
        return incidentId
          ? [{ id: incidentId, type: str(i["type"]) ?? "Ocorrência", description: str(i["description"]), severity: str(i["severity"]), created_at: str(i["created_at"]) ?? "", resolved: i["resolved"] === true }]
          : [];
      }),
    } satisfies DeliveryReview];
  });
}

export async function reviewDelivery(paymentId: string, action: "start" | "approve" | "reject", reason?: string): Promise<void> {
  const { error } = await supabase.rpc("review_delivery_for_payment", {
    _payment_id: paymentId, _action: action, ...(reason ? { _reason: reason } : {}),
  });
  if (error) fail(error);
}

export type PaymentAction = "processing" | "flag" | "reverse" | "reopen";

export async function managePayment(paymentId: string, action: PaymentAction, reason?: string): Promise<void> {
  const { error } = await supabase.rpc("manage_driver_payment", {
    _payment_id: paymentId, _action: action, ...(reason ? { _reason: reason } : {}),
  });
  if (error) fail(error);
}

const EXTENSION: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

async function uploadReceipt(paymentId: string, file: File): Promise<string> {
  const path = `${paymentId}/${crypto.randomUUID()}.${EXTENSION[file.type] ?? "bin"}`;
  const { error } = await supabase.storage.from(RECEIPTS).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error("Não foi possível enviar o comprovante. Tente novamente.");
  return path;
}

/** Arquivo que não chegou a ser vinculado é removido para não ficar solto. */
async function discardReceipt(path: string): Promise<void> {
  await supabase.storage.from(RECEIPTS).remove([path]).catch(() => undefined);
}

export type RegisterPaymentInput = {
  paymentId: string;
  amount: number;
  paidAt: string;
  method: string;
  reference: string;
  notes: string;
  file: File | null;
  exceptionReason: string;
};

export async function registerPayment(input: RegisterPaymentInput): Promise<void> {
  const path = input.file ? await uploadReceipt(input.paymentId, input.file) : null;
  const { error } = await supabase.rpc("register_driver_payment", {
    _payment_id: input.paymentId,
    _paid_amount: input.amount,
    _paid_at: new Date(input.paidAt).toISOString(),
    _method: input.method,
    _reference: input.reference.trim(),
    ...(path && input.file ? { _receipt_path: path, _receipt_mime: input.file.type } : {}),
    ...(input.notes.trim() ? { _notes: input.notes.trim() } : {}),
    ...(!path && input.exceptionReason.trim() ? { _exception_reason: input.exceptionReason.trim() } : {}),
  });
  if (error) {
    if (path) await discardReceipt(path);
    fail(error);
  }
}

export async function replaceReceipt(paymentId: string, file: File, reason: string): Promise<void> {
  const path = await uploadReceipt(paymentId, file);
  const { error } = await supabase.rpc("replace_payment_receipt", {
    _payment_id: paymentId, _path: path, _mime: file.type, _reason: reason,
  });
  if (error) {
    await discardReceipt(path);
    fail(error);
  }
}

/** Link temporário (5 min) para ver ou baixar o comprovante. */
export async function receiptUrl(path: string, download = false): Promise<string> {
  const { data, error } = await supabase.storage.from(RECEIPTS).createSignedUrl(path, 300, download ? { download: true } : undefined);
  if (error || !data?.signedUrl) throw new Error("Comprovante indisponível.");
  return data.signedUrl;
}

export async function evidenceUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("order-files").createSignedUrl(path, 120);
  if (error || !data?.signedUrl) throw new Error("Arquivo indisponível.");
  return data.signedUrl;
}
