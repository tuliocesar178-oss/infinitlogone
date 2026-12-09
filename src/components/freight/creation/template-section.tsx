import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Repeat2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, TextField } from './fields';

/** Saves the current configuration as a reusable model; it never creates or changes a freight. */
export function TemplateSection() {
  const c = useFreightForm();
  const editing = c.source?.kind === 'template' ? c.source : null;
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? editing?.label ?? '';
  return <FreightSection id="frete-fixo" title="Frete fixo / recorrente" number="10" icon={<Repeat2 className="h-4 w-4" />}>
    <p className="mb-4 text-sm text-muted-foreground">Guarde esta configuração para reutilizar em fretes frequentes. O modelo não é um frete ativo e não guarda datas, motorista ou documentos.</p>
    <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <TextField label="Nome da rota fixa" placeholder="Ex.: Cliente A — Obra X — Origem até Destino" maxLength={120} value={name} onChange={setTyped} />
      <div className="flex flex-wrap gap-2">
        {editing && <Button type="button" variant="outline" disabled={c.templateSaving || !name.trim()} onClick={() => void c.saveTemplate(name, false)}><Save className="h-4 w-4" />Atualizar frete fixo</Button>}
        <Button type="button" variant={editing ? 'ghost' : 'outline'} disabled={c.templateSaving || !name.trim()} onClick={() => void c.saveTemplate(name, true)}><Save className="h-4 w-4" />{c.templateSaving ? 'Salvando…' : editing ? 'Salvar como novo' : 'Salvar como frete fixo'}</Button>
      </div>
    </div>
    <Button asChild variant="link" size="sm" className="mt-3 h-auto p-0"><Link to="/ops/fretes-fixos">Ver fretes fixos</Link></Button>
  </FreightSection>;
}
