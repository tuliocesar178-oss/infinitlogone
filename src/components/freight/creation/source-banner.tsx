import { CalendarClock, Repeat2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFreightForm } from './use-freight-creation';

/** Tells the team this is a NEW freight prefilled from another one, and what was left out. */
export function SourceBanner() {
  const c = useFreightForm();
  if (c.sourceQuery.isLoading) return <p role="status" className="mb-5 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">Carregando os dados para reutilização…</p>;
  if (c.sourceQuery.isError) return <div role="alert" className="mb-5 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
    {c.sourceQuery.error instanceof Error ? c.sourceQuery.error.message : 'Não foi possível carregar os dados para reutilização.'}
    <Button variant="link" size="sm" onClick={() => void c.sourceQuery.refetch()}>Tentar novamente</Button>
  </div>;
  if (!c.source) return null;
  return <aside aria-label="Origem do preenchimento" className="mb-5 rounded-lg border border-brand/40 bg-brand/5 p-4">
    <p className="flex items-start gap-2 text-sm font-semibold"><Repeat2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
      {c.source.kind === 'repeat'
        ? `Você está criando um novo frete com base no frete #${c.source.label}. Revise as informações antes de continuar.`
        : `Você está criando um novo frete com base no frete fixo "${c.source.label}". Revise as informações antes de continuar.`}
    </p>
    <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0" />
      Datas e horários não foram copiados: informe as novas datas de coleta e entrega. Motorista, documentos, comprovantes e histórico também começam do zero. A referência ANTT é recalculada com a tabela vigente.
    </p>
  </aside>;
}
