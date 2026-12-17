import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { FinanceIndicators } from "@/components/finance/finance-indicators";
import { PaymentBoard } from "@/components/finance/payment-board";
import { PaymentHistory } from "@/components/finance/payment-history";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = ["linha-do-tempo", "historico", "indicadores"] as const;
type FinanceTab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/ops/financeiro")({
  validateSearch: (search: Record<string, unknown>): { aba?: FinanceTab } => {
    const tab = search["aba"];
    return typeof tab === "string" && (TABS as readonly string[]).includes(tab) ? { aba: tab as FinanceTab } : {};
  },
  head: () => ({
    meta: [
      { title: "Financeiro — Pagamento de Fretes | InfinitLog" },
      { name: "description", content: "Central de pagamentos de fretes: aprovados pela operação, pagamentos, comprovantes e histórico na INFINITLOG VAPT VUPT." },
      { property: "og:title", content: "Financeiro — Pagamento de Fretes | InfinitLog" },
      { property: "og:description", content: "Central de pagamentos de fretes: aprovados pela operação, pagamentos, comprovantes e histórico." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FinanceiroPage,
  errorComponent: ({ error }) => (
    <p role="alert" className="p-6 text-sm text-destructive">Não foi possível abrir o Financeiro: {error instanceof Error ? error.message : "tente novamente."}</p>
  ),
});

function FinanceiroPage() {
  const { aba } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppShell title="Financeiro" subtitle="Pagamento de fretes aprovados pela operação">
      <Tabs value={aba ?? "linha-do-tempo"} onValueChange={(value) => navigate({ to: ".", search: value === "linha-do-tempo" ? {} : { aba: value as FinanceTab } })} className="space-y-6">
        <TabsList className="h-auto flex-wrap justify-start print:hidden">
          <TabsTrigger value="linha-do-tempo">Linha do tempo</TabsTrigger>
          <TabsTrigger value="historico">Histórico de pagamentos</TabsTrigger>
          <TabsTrigger value="indicadores">Indicadores</TabsTrigger>
        </TabsList>
        <TabsContent value="linha-do-tempo"><PaymentBoard /></TabsContent>
        <TabsContent value="historico"><PaymentHistory /></TabsContent>
        <TabsContent value="indicadores"><FinanceIndicators /></TabsContent>
      </Tabs>
    </AppShell>
  );
}
