import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, Clock, Wallet } from "lucide-react";
import { KpiCard } from "@/components/finance/kpi-card";
import { ChartCard } from "@/components/finance/chart-card";
import { supabase } from "@/integrations/supabase/client";
import { formatBRL } from "@/lib/ops-central";
import { PAYMENT_STATUS_LABEL, PAYMENT_STATUS_ORDER, compactBRL, lastMonths, monthKey, sum, type DriverPaymentStatus } from "@/lib/finance";

type PaymentRow = { status: DriverPaymentStatus; net_amount: number; paid_at: string | null; created_at: string };

const PIE_COLORS = ["var(--brand)", "var(--success)", "var(--warning)", "var(--primary)", "var(--destructive)", "var(--muted-foreground)", "var(--accent-foreground)", "var(--ring)"];

async function fetchPayments(): Promise<PaymentRow[]> {
  const { data, error } = await supabase
    .from("driver_payments")
    .select("status, net_amount, paid_at, created_at")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ ...row, net_amount: Number(row.net_amount) || 0 }));
}

/** Indicadores do caixa operacional (os mesmos da tela anterior). */
export function FinanceIndicators() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["ops-driver-payments"],
    queryFn: fetchPayments,
    staleTime: 30_000,
  });

  const rows = useMemo(() => data ?? [], [data]);

  const kpis = useMemo(() => {
    const paid = rows.filter((r) => r.status === "pago");
    const pending = rows.filter((r) =>
      ["aprovado", "agendado"].includes(r.status),
    );
    const issues = rows.filter((r) => r.status === "pendencia" || r.status === "devolvido");
    const thisMonth = monthKey(new Date().toISOString());
    const paidThisMonth = paid.filter((r) => monthKey(r.paid_at) === thisMonth);
    return {
      pending: sum(pending.map((r) => r.net_amount)),
      pendingCount: pending.length,
      paidMonth: sum(paidThisMonth.map((r) => r.net_amount)),
      paidMonthCount: paidThisMonth.length,
      issues: sum(issues.map((r) => r.net_amount)),
      issuesCount: issues.length,
      total: sum(rows.map((r) => r.net_amount)),
    };
  }, [rows]);

  const monthly = useMemo(() => {
    const buckets = lastMonths(6);
    return buckets.map((b) => {
      const paid = rows.filter((r) => r.status === "pago" && monthKey(r.paid_at) === b.key);
      const opened = rows.filter((r) => r.status !== "pago" && monthKey(r.created_at) === b.key);
      return {
        month: b.label,
        Pago: sum(paid.map((r) => r.net_amount)),
        "A pagar": sum(opened.map((r) => r.net_amount)),
      };
    });
  }, [rows]);

  const byStatus = useMemo(
    () =>
      PAYMENT_STATUS_ORDER.map((s) => ({
        name: PAYMENT_STATUS_LABEL[s],
        value: sum(rows.filter((r) => r.status === s).map((r) => r.net_amount)),
      })).filter((x) => x.value > 0),
    [rows],
  );

  return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="A pagar"
            value={isLoading ? "…" : formatBRL(kpis.pending)}
            hint={`${kpis.pendingCount} frete(s) aprovados pela operação`}
            icon={<Clock className="h-4 w-4" />}
            tone="warning"
          />
          <KpiCard
            label="Pago no mês"
            value={isLoading ? "…" : formatBRL(kpis.paidMonth)}
            hint={`${kpis.paidMonthCount} pagamento(s) liquidado(s)`}
            icon={<CheckCircle2 className="h-4 w-4" />}
            tone="positive"
          />
          <KpiCard
            label="Pendências"
            value={isLoading ? "…" : formatBRL(kpis.issues)}
            hint={`${kpis.issuesCount} caso(s) a resolver`}
            icon={<AlertTriangle className="h-4 w-4" />}
            tone="danger"
          />
          <KpiCard
            label="Volume total"
            value={isLoading ? "…" : formatBRL(kpis.total)}
            hint={`${rows.length} pagamento(s) registrados`}
            icon={<Wallet className="h-4 w-4" />}
          />
        </div>

        {error ? (
          <p className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            Não foi possível carregar os pagamentos: {(error as Error).message}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard
            className="lg:col-span-2"
            title="Pagamentos por mês"
            description="Últimos 6 meses — liquidado x em aberto"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} className="text-xs" />
                <YAxis tickFormatter={(v) => compactBRL(Number(v))} tickLine={false} axisLine={false} width={80} className="text-xs" />
                <Tooltip formatter={(v) => formatBRL(Number(v))} />
                <Legend />
                <Bar dataKey="Pago" fill="var(--success)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="A pagar" fill="var(--brand)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Distribuição por status" description="Valor líquido acumulado">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={byStatus} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85}>
                  {byStatus.map((entry, i) => (
                    <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => formatBRL(Number(v))} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      </div>
  );
}
