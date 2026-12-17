import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ReceiptLink } from "@/components/finance/receipt-link";
import { StatusChip } from "@/components/finance/status-chip";
import { PAYMENT_STATUS_LABEL, sum } from "@/lib/finance";
import { FINANCE_KEYS, fetchPaymentHistory } from "@/lib/finance-api";
import {
  EMPTY_HISTORY_FILTERS, PAYMENT_METHODS, distinctOptions, filterPayments, formatDateTime, historyCsv, paymentMethodLabel,
  type FinancePayment, type HistoryFilters,
} from "@/lib/finance-flow";
import { formatBRL } from "@/lib/ops-central";

const day = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

function FilterSelect({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Todos</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
}

function HistoryItem({ row }: { row: FinancePayment }) {
  return (
    <li className="grid gap-3 rounded-xl border border-border bg-card p-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-center">
      <div className="min-w-0">
        <p className="font-mono text-sm font-semibold">{row.order_code}</p>
        <p className="truncate text-sm">{row.driver_name ?? "Motorista não identificado"}</p>
        <p className="truncate text-xs text-muted-foreground">{row.client_name ?? "Cliente não informado"}{row.work_name ? ` · ${row.work_name}` : ""}</p>
      </div>
      <div>
        <p className="text-lg font-bold tabular-nums">{formatBRL(row.paid_amount)}</p>
        <p className="text-xs text-muted-foreground">{formatDateTime(row.paid_at)} · {paymentMethodLabel(row.payment_method)}</p>
      </div>
      <div className="min-w-0 text-xs text-muted-foreground">
        <p className="truncate">Pago por {row.paid_by_name ?? "usuário não identificado"}</p>
        <p className="truncate">Ref. {row.payment_reference ?? "—"}</p>
        <StatusChip status={row.status} className="mt-1" />
      </div>
      <ReceiptLink payment={row} inHistory />
    </li>
  );
}

/** Histórico de pagamentos: tudo que já foi pago, com filtros, busca e exportação. */
export function PaymentHistory() {
  const [from, setFrom] = useState(() => day(-30));
  const [to, setTo] = useState(() => day(0));
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS);
  const set = (key: keyof HistoryFilters) => (value: string) => setFilters((current) => ({ ...current, [key]: value }));

  const { data, isLoading, error } = useQuery({
    queryKey: FINANCE_KEYS.history(from, to),
    queryFn: () => fetchPaymentHistory(from, to),
    enabled: !!from && !!to,
    staleTime: 30_000,
  });
  const all = useMemo(() => data ?? [], [data]);
  const rows = useMemo(() => filterPayments(all, filters), [all, filters]);
  const names = (key: "client_name" | "work_name") => distinctOptions(all, key, key);

  function exportCsv() {
    const blob = new Blob([`\uFEFF${historyCsv(rows, (status) => PAYMENT_STATUS_LABEL[status])}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `historico-pagamentos-${from}-a-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Relatório exportado.");
  }

  return (
    <section aria-labelledby="history-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="history-title" className="text-base font-semibold">Histórico de pagamentos</h2>
          <p className="text-xs text-muted-foreground">{rows.length} pagamento(s) · {formatBRL(sum(rows.filter((r) => r.status === "pago").map((r) => r.paid_amount)))} pagos no período</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button type="button" variant="outline" onClick={() => window.print()} disabled={!rows.length}><Printer className="h-4 w-4" aria-hidden /> Imprimir / PDF</Button>
          <Button type="button" variant="outline" onClick={exportCsv} disabled={!rows.length}><Download className="h-4 w-4" aria-hidden /> Excel</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="history-search" className="text-xs">Busca rápida</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input id="history-search" className="pl-9" placeholder="Código do frete, motorista ou referência" value={filters.search} onChange={(e) => set("search")(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1"><Label htmlFor="history-from" className="text-xs">De</Label><Input id="history-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="history-to" className="text-xs">Até</Label><Input id="history-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
        <FilterSelect id="history-driver" label="Motorista" value={filters.driver} options={distinctOptions(all, "driver_id", "driver_name")} onChange={set("driver")} />
        <FilterSelect id="history-client" label="Cliente" value={filters.client} options={names("client_name")} onChange={set("client")} />
        <FilterSelect id="history-work" label="Obra" value={filters.work} options={names("work_name")} onChange={set("work")} />
        <FilterSelect id="history-method" label="Forma de pagamento" value={filters.method} options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))} onChange={set("method")} />
        <FilterSelect id="history-status" label="Status" value={filters.status} options={[{ value: "pago", label: PAYMENT_STATUS_LABEL.pago }, { value: "devolvido", label: PAYMENT_STATUS_LABEL.devolvido }]} onChange={set("status")} />
        <FilterSelect id="history-user" label="Usuário responsável" value={filters.paidBy} options={distinctOptions(all, "paid_by", "paid_by_name")} onChange={set("paidBy")} />
      </div>

      {error ? <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">Não foi possível carregar o histórico: {error.message}</p> : null}
      {isLoading ? <Skeleton className="h-40 rounded-xl" /> : null}
      {!isLoading && !error && rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhum pagamento encontrado para o período e os filtros escolhidos.</p>
      ) : null}
      <ul className="space-y-3">{rows.map((row) => <HistoryItem key={row.id} row={row} />)}</ul>
    </section>
  );
}
