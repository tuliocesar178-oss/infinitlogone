import { describe, expect, test } from 'bun:test';
import {
  canPayFreight, driverPaymentLabel, filterPayments, financeStage, historyCsv, parseFinancePayments, parseTimeline,
  paymentFormError, receiptState, type PaymentFormInput,
} from '../src/lib/finance-flow';
import { PAYMENT_STATUS_LABEL } from '../src/lib/finance';

const now = new Date('2026-12-17T12:00:00Z');
const form: PaymentFormInput = {
  amount: 1800, paidAt: '2026-12-17T11:00:00Z', method: 'pix', reference: 'E2E123',
  file: { type: 'application/pdf', size: 1000 }, withoutReceipt: false, exceptionReason: '',
};
const rows = parseFinancePayments([
  { id: 'a', order_id: 'o1', order_code: 'PED-1', status: 'pago', driver_id: 'd1', driver_name: 'João Araújo', client_name: 'Obra Sul',
    paid_amount: 1800, payment_method: 'pix', payment_reference: 'REF-777', paid_by: 'u1', paid_by_name: 'Ana', has_receipt: true },
  { id: 'b', order_id: 'o2', order_code: 'PED-2', status: 'devolvido', driver_id: 'd2', driver_name: 'Maria', client_name: 'Outra',
    paid_amount: 900, payment_method: 'ted', payment_reference: 'XYZ', paid_by: 'u2' },
  { id: null },
]);

describe('fluxo oficial de pagamento', () => {
  test('PAGAR FRETE só aparece depois da aprovação operacional, para quem é do financeiro', () => {
    expect(canPayFreight('aguardando_analise', true)).toBe(false);
    expect(canPayFreight('em_conferencia', true)).toBe(false);
    expect(canPayFreight('pendencia', true)).toBe(false);
    expect(canPayFreight('aprovado', true)).toBe(true);
    expect(canPayFreight('agendado', true)).toBe(true);
    expect(canPayFreight('aprovado', false)).toBe(false);
  });
  test('frete pago ou estornado não oferece novo pagamento', () => {
    expect(canPayFreight('pago', true)).toBe(false);
    expect(canPayFreight('devolvido', true)).toBe(false);
  });
  test('cada status fica em uma etapa da linha do tempo', () => {
    expect(financeStage('aguardando_analise')).toBe('awaiting_ops');
    expect(financeStage('aprovado')).toBe('approved');
    expect(financeStage('agendado')).toBe('processing');
    expect(financeStage('pendencia')).toBe('issue');
    expect(financeStage('devolvido')).toBe('issue');
    expect(financeStage('pago')).toBe('paid');
    expect(financeStage('cancelado')).toBeNull();
  });
  test('motorista não lê "liberado" antes da aprovação', () => {
    expect(driverPaymentLabel('aguardando_analise')).toBe('Entrega em conferência');
    expect(driverPaymentLabel('aprovado')).toContain('aprovada');
    expect(PAYMENT_STATUS_LABEL.aguardando_analise).toBe('Aguardando conferência operacional');
  });
});

describe('registro do pagamento', () => {
  test('aceita pagamento completo com comprovante', () => {
    expect(paymentFormError(form, 1800, false, now)).toBeNull();
  });
  test('não registra sem comprovante', () => {
    expect(paymentFormError({ ...form, file: null }, 1800, false, now)).toContain('Anexe o comprovante');
    expect(paymentFormError({ ...form, file: null, withoutReceipt: true, exceptionReason: 'Motivo bem explicado' }, 1800, false, now))
      .toContain('Anexe o comprovante');
  });
  test('exceção sem comprovante exige administrador e justificativa', () => {
    expect(paymentFormError({ ...form, file: null, withoutReceipt: true, exceptionReason: 'curta' }, 1800, true, now)).toContain('justificativa');
    expect(paymentFormError({ ...form, file: null, withoutReceipt: true, exceptionReason: 'Banco fora do ar hoje' }, 1800, true, now)).toBeNull();
  });
  test('valor diferente do aprovado é recusado', () => {
    expect(paymentFormError({ ...form, amount: 1700 }, 1800, false, now)).toContain('igual ao valor aprovado');
    expect(paymentFormError({ ...form, amount: 0 }, 1800, false, now)).toContain('valor transferido');
  });
  test('exige data não futura, forma, referência e arquivo PDF/JPG/PNG', () => {
    expect(paymentFormError({ ...form, paidAt: '2026-12-19T11:00:00Z' }, 1800, false, now)).toContain('futuro');
    expect(paymentFormError({ ...form, method: 'dinheiro' }, 1800, false, now)).toContain('forma de pagamento');
    expect(paymentFormError({ ...form, reference: ' ' }, 1800, false, now)).toContain('referência');
    expect(paymentFormError({ ...form, file: { type: 'image/gif', size: 10 } }, 1800, false, now)).toContain('PDF, JPG ou PNG');
  });
});

describe('comprovante e histórico', () => {
  test('comprovante fica 7 dias na linha do tempo e depois só no histórico', () => {
    const base = { has_receipt: true, receipt_exception_reason: null };
    expect(receiptState({ ...base, receipt_expires_at: '2026-12-20T12:00:00Z' }, now)).toEqual({ kind: 'quick', expiresAt: '2026-12-20T12:00:00Z', daysLeft: 3 });
    expect(receiptState({ ...base, receipt_expires_at: '2026-12-17T11:59:00Z' }, now)).toEqual({ kind: 'history' });
    expect(receiptState({ has_receipt: false, receipt_expires_at: null, receipt_exception_reason: 'Exceção aprovada' }, now).kind).toBe('exception');
  });
  test('busca por código, motorista (sem acento) ou referência', () => {
    expect(filterPayments(rows, { search: 'ped-2' }).map((r) => r.id)).toEqual(['b']);
    expect(filterPayments(rows, { search: 'araujo' }).map((r) => r.id)).toEqual(['a']);
    expect(filterPayments(rows, { search: 'ref-777' }).map((r) => r.id)).toEqual(['a']);
  });
  test('filtros por motorista, forma, status e responsável', () => {
    expect(rows).toHaveLength(2);
    expect(filterPayments(rows, { driver: 'd2' }).map((r) => r.id)).toEqual(['b']);
    expect(filterPayments(rows, { method: 'pix', status: 'pago', paidBy: 'u1' }).map((r) => r.id)).toEqual(['a']);
    expect(filterPayments(rows, { client: 'Outra', method: 'pix' })).toEqual([]);
  });
  test('relatório não leva dados bancários', () => {
    const csv = historyCsv(rows, (s) => PAYMENT_STATUS_LABEL[s]);
    expect(csv.split('\n')).toHaveLength(3);
    expect(csv).toContain('"PED-1";"João Araújo";"Obra Sul";"";"1800,00"');
    expect(csv.toLowerCase()).not.toContain('pix_key');
  });
  test('linha do tempo ignora eventos desconhecidos e mantém responsável', () => {
    const items = parseTimeline([
      { key: 'created', at: '2026-12-01T10:00:00Z', actor: 'Ana' },
      { key: 'payment:payment_registered', at: '2026-12-02T10:00:00Z', actor: 'Bia', detail: null },
      { key: 'status:unloading', at: '2026-12-02T09:00:00Z' },
    ]);
    expect(items.map((i) => i.label)).toEqual(['Frete criado', 'Pagamento registrado']);
    expect(items[1]?.actor).toBe('Bia');
  });
});
