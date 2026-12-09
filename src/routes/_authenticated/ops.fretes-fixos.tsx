import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Pencil, Plus, Repeat2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { deleteFreightTemplate, listFreightTemplates, type FreightTemplateRow } from '@/lib/freight-templates';

const TEMPLATES_KEY = ['freight-templates'] as const;

export const Route = createFileRoute('/_authenticated/ops/fretes-fixos')({
  head: () => ({ meta: [
    { title: 'Fretes fixos — INFINITLOG VAPT VUPT' },
    { name: 'description', content: 'Configurações de fretes recorrentes da INFINITLOG para criar novos fretes em poucos cliques.' },
    { property: 'og:title', content: 'Fretes fixos — INFINITLOG VAPT VUPT' },
    { property: 'og:description', content: 'Rotas fixas e fretes recorrentes reutilizáveis no cadastro de fretes.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: FixedFreightsPage,
  errorComponent: ({ error, reset }) => <div className="p-8"><h1 className="text-xl font-semibold">Não foi possível abrir os fretes fixos</h1><p className="my-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : 'Tente novamente.'}</p><Button onClick={reset}>Tentar novamente</Button></div>,
});

function FixedFreightsPage() {
  const templates = useQuery({ queryKey: TEMPLATES_KEY, queryFn: listFreightTemplates, staleTime: 30_000 });
  const rows = templates.data ?? [];
  return <AppShell title="Fretes fixos" subtitle="Configurações reutilizáveis de fretes recorrentes"
    actions={<Button asChild size="sm"><Link to="/ops/pedidos/novo"><Plus className="h-4 w-4" />Novo frete</Link></Button>}>
    <div className="mx-auto max-w-5xl">
      <p className="mb-5 text-sm text-muted-foreground">Um frete fixo é um modelo, não um frete ativo. Para criar um, preencha o cadastro de frete e use "Salvar como frete fixo".</p>
      {templates.isLoading && <div role="status" aria-label="Carregando fretes fixos" className="space-y-3">{['a', 'b', 'c'].map((key) => <div key={key} className="h-24 animate-pulse rounded-lg bg-secondary" />)}</div>}
      {templates.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os fretes fixos. <Button variant="link" onClick={() => void templates.refetch()}>Tentar novamente</Button></p>}
      {templates.isSuccess && rows.length === 0 && <div className="grid place-items-center rounded-lg border border-dashed border-border p-12 text-center">
        <Repeat2 className="h-8 w-8 text-brand" />
        <p className="mt-3 text-sm font-medium">Nenhum frete fixo salvo</p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">Abra o cadastro de frete, preencha a rota e salve como frete fixo. Você também pode repetir qualquer frete pela listagem.</p>
      </div>}
      <ul className="space-y-3">{rows.map((row) => <TemplateItem key={row.id} row={row} />)}</ul>
    </div>
  </AppShell>;
}

function TemplateItem({ row }: { row: FreightTemplateRow }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteFreightTemplate(row.id),
    onSuccess: () => { toast.success('Frete fixo excluído. Os fretes já criados não foram alterados.'); return queryClient.invalidateQueries({ queryKey: TEMPLATES_KEY }); },
    onError: (error) => { toast.error(error instanceof Error ? error.message : 'Não foi possível excluir o frete fixo.'); },
  });
  return <li className="grid grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
    <div className="min-w-0">
      <h2 className="truncate text-base font-semibold">{row.name}</h2>
      <p className="mt-1 truncate text-sm text-muted-foreground">{row.client_name ?? 'Cliente não informado'}</p>
      <p className="mt-1 flex min-w-0 items-center gap-2 text-sm"><span className="truncate">{row.origin_label ?? 'Origem pendente'}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{row.destination_label ?? 'Destino pendente'}</span></p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm"><Link to="/ops/pedidos/novo" search={{ fixo: row.id }} aria-label={`Repetir frete fixo ${row.name}`}><Repeat2 className="h-4 w-4" />Repetir frete</Link></Button>
      <Button asChild size="sm" variant="outline"><Link to="/ops/pedidos/novo" search={{ fixo: row.id }} hash="frete-fixo" aria-label={`Editar frete fixo ${row.name}`}><Pencil className="h-4 w-4" />Editar</Link></Button>
      <AlertDialog>
        <AlertDialogTrigger asChild><Button size="sm" variant="ghost" disabled={remove.isPending} aria-label={`Excluir frete fixo ${row.name}`}><Trash2 className="h-4 w-4" />Excluir</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Excluir o frete fixo "{row.name}"?</AlertDialogTitle><AlertDialogDescription>Somente o modelo será excluído. Os fretes já criados a partir dele continuam intactos.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Manter</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate()}>Excluir modelo</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  </li>;
}
