import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, Truck } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { FreightCreationContext, useFreightCreation } from '@/components/freight/creation/use-freight-creation';
import { ClientSections } from '@/components/freight/creation/client-sections';
import { RouteSections } from '@/components/freight/creation/route-sections';
import { StopsSection } from '@/components/freight/creation/stops-section';
import { CargoSection } from '@/components/freight/creation/cargo-section';
import { VehicleSections } from '@/components/freight/creation/vehicle-sections';
import { FinancialSection } from '@/components/freight/creation/financial-section';
import { DocumentsSection } from '@/components/freight/creation/documents-section';
import { PublicationSection, PublicationBar } from '@/components/freight/creation/publication-section';
import { SavedFreight } from '@/components/freight/creation/saved-freight';
import { SourceBanner } from '@/components/freight/creation/source-banner';
import { TemplateSection } from '@/components/freight/creation/template-section';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidParam = (value: unknown): string | undefined => (typeof value === 'string' && UUID.test(value) ? value : undefined);

export const Route = createFileRoute('/_authenticated/ops/pedidos/novo')({
  // repetir = source freight id; fixo = fixed-freight model id. Both only prefill the form.
  validateSearch: (search: Record<string, unknown>): { repetir?: string; fixo?: string } => {
    const repetir = uuidParam(search['repetir']);
    const fixo = repetir ? undefined : uuidParam(search['fixo']);
    return { ...(repetir ? { repetir } : {}), ...(fixo ? { fixo } : {}) };
  },
  head: () => ({ meta: [
    { title: 'Novo frete — INFINITLOG VAPT VUPT' },
    { name: 'description', content: 'Cadastre fretes em uma página com cliente, obra, rota rodoviária, veículos, referência ANTT, documentos e distribuição na INFINITLOG.' },
    { property: 'og:title', content: 'Novo frete — INFINITLOG VAPT VUPT' },
    { property: 'og:description', content: 'Cadastro operacional integrado com configurações de veículos, valores ANTT e publicação de fretes.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: NewFreightPage,
  errorComponent: ({ error, reset }) => <div className="p-8"><h1 className="text-xl font-semibold">Não foi possível abrir o cadastro</h1><p className="my-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : 'Tente novamente.'}</p><Button onClick={reset}>Tentar novamente</Button></div>,
});

function NewFreightPage() {
  const search = Route.useSearch();
  const controller = useFreightCreation({ ...(search.repetir ? { repeatOrderId: search.repetir } : {}), ...(search.fixo ? { templateId: search.fixo } : {}) });
  return <FreightCreationContext.Provider value={controller}>
    <AppShell title={controller.result ? 'Frete criado' : 'Novo frete'} subtitle="INFINITLOG VAPT VUPT" actions={<Button asChild variant="outline" size="sm"><Link to="/ops"><ArrowLeft className="h-4 w-4" />Voltar</Link></Button>}>
      {controller.result ? <SavedFreight /> : <div className="mx-auto max-w-6xl pb-28">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div className="flex items-center gap-3"><Truck className="h-7 w-7 text-brand" /><div><p className="text-base font-semibold">Cadastro de frete</p><p className="text-xs text-muted-foreground">{controller.mode.enabled ? 'Modo temporário de testes ativo' : 'Operação · Transporte rodoviário'}</p></div></div>
          <span className="text-xs font-medium text-muted-foreground">{controller.draftSaved ? 'Preenchimento guardado nesta aba' : 'Novo cadastro'}</span>
        </header>
        <SourceBanner />
        <nav aria-label="Seções do cadastro" className="mb-5 flex flex-wrap gap-x-5 gap-y-3 border-b border-border pb-4 text-xs font-medium text-muted-foreground">
          {[['cliente','Cliente'],['obra','Obra'],['rota','Rota'],['paradas','Paradas'],['datas','Datas'],['carga','Carga'],['veiculo','Veículos'],['carroceria','Carrocerias'],['valores','Valores ANTT'],['documentos','Documentos'],['frete-fixo','Frete fixo'],['publicacao','Publicação']].map(([id,label]) => <a key={id} href={`#${id}`} className="hover:text-brand focus-visible:outline-ring">{label}</a>)}
        </nav>
        <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">
          <ClientSections />
          <RouteSections />
          <StopsSection />
          <CargoSection />
          <VehicleSections />
          <FinancialSection />
          <DocumentsSection />
          <TemplateSection />
          <PublicationSection />
        </div>
        <PublicationBar />
      </div>}
    </AppShell>
  </FreightCreationContext.Provider>;
}
