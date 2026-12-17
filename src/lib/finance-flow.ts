import type { DriverPaymentStatus } from "@/lib/finance";

/** Dias em que o comprovante aparece na linha do tempo; depois, só pelo Histórico. */
export const RECEIPT_QUICK_VIEW_DAYS = 7;
export const RECEIPT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

export const PAYMENT_METHODS = [
  { value: "pix", label: "PIX" },
  { value: "ted", label: "TED" },
  { value: "transferencia", label: "Transferência" },
  { value: "doc", label: "DOC" },
  { value: "boleto", label: "Boleto" },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

export function paymentMethodLabel(value: string | null | undefined): string {
  return PAYMENT_METHODS.find((method) => method.value === value)?.label ?? "Não informado";
}

export type FinanceStage = "awaiting_ops" | "approved" | "processing" | "issue" | "paid";

export const FINANCE_STAGES: Array<{ key: FinanceStage; label: string; hint: string }> = [
  { key: "awaiting_ops", label: "Aguardando aprovação operacional", hint: "A operação ainda confere a entrega." },
  { key: "approved", label: "Aprovados — pagamento pendente", hint: "Liberados pela operação, prontos para pagar." },
  { key: "processing", label: "Pagamentos em processamento", hint: "Transferência em andamento." },
  { key: "issue", label: "Pagamentos com pendência", hint: "Correção solicitada ou pagamento estornado." },
  { key: "paid", label: "Pagamentos realizados", hint: `Pagos nos últimos ${RECEIPT_QUICK_VIEW_DAYS} dias.` },
];

/** Etapa da linha do tempo financeira; cancelados não aparecem. */
export function financeStage(status: DriverPaymentStatus): FinanceStage | null {
  switch (status) {
    case "aguardando_analise":
    case "em_conferencia":
      return "awaiting_ops";
    case "aprovado":
      return "approved";
    case "agendado":
      return "processing";
    case "pendencia":
    case "devolvido":
      return "issue";
    case "pago":
      return "paid";
    default:
      return null;
  }
}

/** PAGAR FRETE só existe depois da aprovação operacional e antes do pagamento. */
export function canPayFreight(status: DriverPaymentStatus, hasFinanceAccess: boolean): boolean {
  return hasFinanceAccess && (status === "aprovado" || status === "agendado");
}

export type BankData = {
  favored_name?: string | null;
  favored_document?: string | null;
  bank_name?: string | null;
  bank_code?: string | null;
  bank_agency?: string | null;
  bank_account?: string | null;
  bank_account_digit?: string | null;
  bank_account_type?: string | null;
  pix_key?: string | null;
  pix_key_type?: string | null;
  preferred_payment_method?: string | null;
};

export type EvidenceStatus = { receiver: boolean; proof: boolean; fiscal: boolean; photos: number; complete: boolean };

export type FinancePayment = {
  id: string;
  status: DriverPaymentStatus;
  net_amount: number;
  gross_amount: number;
  additions_amount: number;
  discounts_amount: number;
  created_at: string;
  delivered_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  pending_reason: string | null;
  paid_at: string | null;
  paid_amount: number | null;
  payment_method: string | null;
  payment_reference: string | null;
  paid_by: string | null;
  paid_by_name: string | null;
  confirmed_at: string | null;
  has_receipt: boolean;
  receipt_mime: string | null;
  receipt_uploaded_at: string | null;
  receipt_expires_at: string | null;
  receipt_path: string | null;
  receipt_exception_reason: string | null;
  order_id: string;
  order_code: string;
  client_name: string | null;
  work_name: string | null;
  origin: string | null;
  origin_address: string | null;
  destination: string | null;
  destination_address: string | null;
  pickup_at: string | null;
  driver_id: string | null;
  driver_name: string | null;
  driver_photo: string | null;
  driver_cpf: string | null;
  driver_phone: string | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  bank: BankData;
  documents: EvidenceStatus;
};

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);
const amount = (value: unknown): number => Number(value) || 0;

export function parseEvidence(value: unknown): EvidenceStatus {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    receiver: raw["receiver"] === true,
    proof: raw["proof"] === true,
    fiscal: raw["fiscal"] === true,
    photos: amount(raw["photos"]),
    complete: raw["complete"] === true,
  };
}

/** Converte a resposta do banco, tolerando campos ausentes. */
export function parseFinancePayments(value: unknown): FinancePayment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const id = text(raw["id"]);
    const orderId = text(raw["order_id"]);
    if (!id || !orderId) return [];
    return [{
      id,
      status: (text(raw["status"]) ?? "aguardando_analise") as DriverPaymentStatus,
      net_amount: amount(raw["net_amount"]),
      gross_amount: amount(raw["gross_amount"]),
      additions_amount: amount(raw["additions_amount"]),
      discounts_amount: amount(raw["discounts_amount"]),
      created_at: text(raw["created_at"]) ?? "",
      delivered_at: text(raw["delivered_at"]),
      approved_at: text(raw["approved_at"]),
      approved_by_name: text(raw["approved_by_name"]),
      pending_reason: text(raw["pending_reason"]),
      paid_at: text(raw["paid_at"]),
      paid_amount: raw["paid_amount"] == null ? null : amount(raw["paid_amount"]),
      payment_method: text(raw["payment_method"]),
      payment_reference: text(raw["payment_reference"]),
      paid_by: text(raw["paid_by"]),
      paid_by_name: text(raw["paid_by_name"]),
      confirmed_at: text(raw["confirmed_at"]),
      has_receipt: raw["has_receipt"] === true,
      receipt_mime: text(raw["receipt_mime"]),
      receipt_uploaded_at: text(raw["receipt_uploaded_at"]),
      receipt_expires_at: text(raw["receipt_expires_at"]),
      receipt_path: text(raw["receipt_path"]),
      receipt_exception_reason: text(raw["receipt_exception_reason"]),
      order_id: orderId,
      order_code: text(raw["order_code"]) ?? "—",
      client_name: text(raw["client_name"]),
      work_name: text(raw["work_name"]),
      origin: text(raw["origin"]),
      origin_address: text(raw["origin_address"]),
      destination: text(raw["destination"]),
      destination_address: text(raw["destination_address"]),
      pickup_at: text(raw["pickup_at"]),
      driver_id: text(raw["driver_id"]),
      driver_name: text(raw["driver_name"]),
      driver_photo: text(raw["driver_photo"]),
      driver_cpf: text(raw["driver_cpf"]),
      driver_phone: text(raw["driver_phone"]),
      vehicle_type: text(raw["vehicle_type"]),
      vehicle_plate: text(raw["vehicle_plate"]),
      bank: (raw["bank"] && typeof raw["bank"] === "object" ? raw["bank"] : {}) as BankData,
      documents: parseEvidence(raw["documents"]),
    } satisfies FinancePayment];
  });
}

/** Chave PIX ou conta bancária do motorista, em uma linha. */
export function bankSummary(bank: BankData): string {
  if (bank.pix_key) return `PIX${bank.pix_key_type ? ` (${bank.pix_key_type})` : ""}: ${bank.pix_key}`;
  if (bank.bank_account) {
    const account = `${bank.bank_account}${bank.bank_account_digit ? `-${bank.bank_account_digit}` : ""}`;
    return [bank.bank_name ?? bank.bank_code, bank.bank_agency ? `Ag. ${bank.bank_agency}` : null, `Conta ${account}`]
      .filter(Boolean).join(" · ");
  }
  return "Dados de pagamento não cadastrados";
}

export type ReceiptState =
  | { kind: "none" }
  | { kind: "exception"; reason: string }
  | { kind: "quick"; expiresAt: string; daysLeft: number }
  | { kind: "history" };

/** Onde o comprovante pode ser aberto: na linha do tempo por 7 dias, depois só pelo Histórico. */
export function receiptState(
  payment: Pick<FinancePayment, "has_receipt" | "receipt_expires_at" | "receipt_exception_reason">,
  now: Date = new Date(),
): ReceiptState {
  if (!payment.has_receipt) {
    return payment.receipt_exception_reason ? { kind: "exception", reason: payment.receipt_exception_reason } : { kind: "none" };
  }
  const expires = payment.receipt_expires_at ? new Date(payment.receipt_expires_at).getTime() : Number.NaN;
  if (Number.isNaN(expires) || expires <= now.getTime()) return { kind: "history" };
  return {
    kind: "quick",
    expiresAt: payment.receipt_expires_at ?? "",
    daysLeft: Math.max(1, Math.ceil((expires - now.getTime()) / 86_400_000)),
  };
}

export type PaymentFormInput = {
  amount: number;
  paidAt: string;
  method: string;
  reference: string;
  file: { type: string; size: number } | null;
  withoutReceipt: boolean;
  exceptionReason: string;
};

/** Mesmas regras conferidas no banco; devolve a primeira pendência ou null. */
export function paymentFormError(
  input: PaymentFormInput,
  approvedAmount: number,
  isAdmin: boolean,
  now: Date = new Date(),
): string | null {
  if (!(input.amount > 0)) return "Informe o valor transferido.";
  if (Math.abs(input.amount - approvedAmount) > 0.004) {
    return "O valor transferido deve ser igual ao valor aprovado. Pagamento parcial não está habilitado.";
  }
  const paidAt = new Date(input.paidAt).getTime();
  if (!input.paidAt || Number.isNaN(paidAt)) return "Informe a data e o horário do pagamento.";
  if (paidAt > now.getTime() + 5 * 60_000) return "A data do pagamento não pode estar no futuro.";
  if (!PAYMENT_METHODS.some((method) => method.value === input.method)) return "Selecione a forma de pagamento.";
  if (input.reference.trim().length < 3) return "Informe a referência da transferência.";
  if (input.withoutReceipt) {
    if (!isAdmin) return "Anexe o comprovante para registrar o pagamento.";
    if (input.exceptionReason.trim().length < 10) return "Sem comprovante, a justificativa é obrigatória (mínimo de 10 caracteres).";
    return null;
  }
  if (!input.file) return "Anexe o comprovante para registrar o pagamento.";
  if (!(RECEIPT_MIME_TYPES as readonly string[]).includes(input.file.type)) return "O comprovante deve ser PDF, JPG ou PNG.";
  if (input.file.size > RECEIPT_MAX_BYTES) return "O comprovante deve ter até 10 MB.";
  return null;
}

export type HistoryFilters = {
  search: string;
  driver: string;
  client: string;
  work: string;
  method: string;
  status: string;
  paidBy: string;
};
export const EMPTY_HISTORY_FILTERS: HistoryFilters = { search: "", driver: "", client: "", work: "", method: "", status: "", paidBy: "" };

const fold = (value: string | null | undefined) =>
  (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Busca rápida por código, motorista ou referência, mais os filtros do histórico. */
export function filterPayments(rows: FinancePayment[], filters: Partial<HistoryFilters>): FinancePayment[] {
  const search = fold(filters.search);
  return rows.filter((row) => {
    if (search && ![row.order_code, row.driver_name, row.payment_reference].some((value) => fold(value).includes(search))) return false;
    if (filters.driver && row.driver_id !== filters.driver) return false;
    if (filters.client && row.client_name !== filters.client) return false;
    if (filters.work && row.work_name !== filters.work) return false;
    if (filters.method && row.payment_method !== filters.method) return false;
    if (filters.status && row.status !== filters.status) return false;
    if (filters.paidBy && row.paid_by !== filters.paidBy) return false;
    return true;
  });
}

export function distinctOptions(rows: FinancePayment[], value: keyof FinancePayment, label: keyof FinancePayment) {
  const map = new Map<string, string>();
  for (const row of rows) {
    const key = row[value];
    if (typeof key === "string" && key) map.set(key, String(row[label] ?? key));
  }
  return [...map].map(([key, name]) => ({ value: key, label: name })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Relatório do histórico em CSV (abre no Excel), sem dados bancários. */
export function historyCsv(rows: FinancePayment[], statusLabel: (status: DriverPaymentStatus) => string): string {
  const header = ["Frete", "Motorista", "Cliente", "Obra", "Valor pago", "Data do pagamento", "Forma", "Pago por", "Referência", "Status", "Comprovante"];
  const body = rows.map((row) => [
    row.order_code,
    row.driver_name ?? "",
    row.client_name ?? "",
    row.work_name ?? "",
    (row.paid_amount ?? 0).toFixed(2).replace(".", ","),
    formatDateTime(row.paid_at),
    paymentMethodLabel(row.payment_method),
    row.paid_by_name ?? "",
    row.payment_reference ?? "",
    statusLabel(row.status),
    row.has_receipt ? "Anexado" : row.receipt_exception_reason ? "Exceção justificada" : "Sem comprovante",
  ]);
  return [header, ...body]
    .map((line) => line.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";"))
    .join("\n");
}

const TIMELINE_LABEL: Record<string, string> = {
  created: "Frete criado",
  driver_assigned: "Motorista designado",
  "status:driver_assigned": "Motorista designado",
  "status:loaded": "Coleta iniciada",
  "status:picked_up": "Coleta concluída",
  "status:in_transit": "Em viagem",
  "status:delivered": "Entrega realizada",
  "status:finalized": "Frete finalizado",
  "status:cancelled": "Frete cancelado",
  proof: "Comprovante de entrega enviado",
  "payment:created": "Aguardando conferência operacional",
  "payment:review_started": "Conferência operacional iniciada",
  "payment:review_rejected": "Correção solicitada pela operação",
  "payment:review_approved": "Entrega aprovada — frete liberado para pagamento",
  "payment:processing_started": "Pagamento em processamento",
  "payment:finance_flagged": "Pendência apontada pelo financeiro",
  "payment:payment_registered": "Pagamento registrado",
  "payment:receipt_attached": "Comprovante financeiro anexado",
  "payment:receipt_exception": "Pagamento sem comprovante (exceção justificada)",
  "payment:receipt_replaced": "Comprovante financeiro substituído",
  "payment:payment_completed": "Pagamento concluído",
  "payment:payment_reversed": "Pagamento estornado",
  "payment:payment_reopened": "Pagamento reaberto pelo administrador",
};

export type TimelineEntry = { key: string; label: string; at: string; actor: string | null; detail: string | null };

export function parseTimeline(value: unknown): TimelineEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const raw = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const key = text(raw["key"]);
    const at = text(raw["at"]);
    const label = key ? TIMELINE_LABEL[key] : undefined;
    if (!key || !at || !label) return [];
    return [{ key, label, at, actor: text(raw["actor"]), detail: text(raw["detail"]) }];
  });
}

/** O que o motorista lê sobre a conferência e o pagamento do próprio frete. */
export function driverPaymentLabel(status: DriverPaymentStatus): string {
  switch (status) {
    case "aguardando_analise":
    case "em_conferencia":
      return "Entrega em conferência";
    case "pendencia":
      return "Correção solicitada";
    case "aprovado":
      return "Entrega aprovada — aguardando pagamento";
    case "agendado":
      return "Pagamento em processamento";
    case "pago":
      return "Pago";
    case "devolvido":
      return "Pagamento em revisão";
    default:
      return "Cancelado";
  }
}
