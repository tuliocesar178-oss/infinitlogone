import { FileText, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField } from './fields';

function guessKind(name: string): string {
  const extension = name.split('.').pop()?.toLocaleLowerCase() ?? '';
  if (['jpg','jpeg','png','webp','heic'].includes(extension)) return 'foto';
  if (['mp4','mov','avi','webm'].includes(extension)) return 'video';
  return ['xml','pdf'].includes(extension) ? extension : 'outro';
}
export function DocumentsSection() {
  const c = useFreightForm();
  return <FreightSection id="documentos" title="Documentos e informações adicionais" number="09" icon={<FileText className="h-4 w-4" />}>
    <FieldGrid className="xl:grid-cols-3">
      <TextField label="Nº da nota fiscal" value={c.f.invoice_number} onChange={v => c.set('invoice_number', v)} />
      <TextField label="CT-e" value={c.f.cte_number} onChange={v => c.set('cte_number', v)} />
      <TextField label="MDF-e" value={c.f.mdfe_number} onChange={v => c.set('mdfe_number', v)} />
      <TextField label="Ordem de compra (OC)" value={c.f.purchase_order} onChange={v => c.set('purchase_order', v)} />
      <TextField label="Nº do pedido" value={c.f.order_number} onChange={v => c.set('order_number', v)} />
      <TextField label="Exigências especiais" value={c.f.special_requirements} onChange={v => c.set('special_requirements', v)} />
    </FieldGrid>
    <label className="mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-secondary/30 px-4 py-7 text-center hover:bg-accent">
      <Upload className="h-6 w-6 text-brand" /><span className="text-sm font-semibold">Anexar documentos e fotos</span><span className="text-xs text-muted-foreground">NF, CT-e, MDF-e, canhoto, XML, PDF, fotos ou vídeos</span>
      <input type="file" multiple className="sr-only" aria-label="Anexar documentos e fotos" onChange={e => { const selected = Array.from(e.target.files ?? []); c.setFiles(current => [...current, ...selected.map(file => ({ id: crypto.randomUUID(), file, kind: guessKind(file.name) }))]); e.target.value = ''; }} />
    </label>
    <ul className="mt-3 divide-y divide-border">{c.files.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
      <FileText className="h-5 w-5 shrink-0 text-brand" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.file.name}</p><p className="text-xs text-muted-foreground">{Math.round(item.file.size / 1024)} KB</p></div>
      <select aria-label={`Categoria de ${item.file.name}`} value={item.kind} onChange={e => c.setFiles(current => current.map(file => file.id === item.id ? { ...file, kind: e.target.value } : file))} className="h-9 max-w-full rounded-md border border-input bg-surface px-2 text-xs">
        {[['nota_fiscal','Nota fiscal'],['cte','CT-e'],['mdfe','MDF-e'],['canhoto','Comprovante'],['xml','XML'],['foto','Foto'],['pdf','PDF'],['video','Vídeo'],['outro','Outro']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <Button variant="ghost" size="icon" aria-label={`Remover ${item.file.name}`} onClick={() => c.setFiles(current => current.filter(file => file.id !== item.id))}><X className="h-4 w-4" /></Button>
    </li>)}</ul>
    {c.files.length > 0 && <p role="status" className="mt-3 text-xs text-warning-foreground">Arquivos selecionados serão enviados ao salvar. Se recarregar antes de salvar, selecione-os novamente.</p>}
    <FieldGrid className="mt-5">
      <TextField label="Observações do cliente" value={c.f.client_notes} onChange={v => c.set('client_notes', v)} />
      <TextField label="Instruções para coleta" value={c.f.pickup_instructions} onChange={v => c.set('pickup_instructions', v)} />
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={c.f.helpers_required === 'sim'} onCheckedChange={checked => c.set('helpers_required', checked === true ? 'sim' : 'nao')} />Necessita ajudante</label>
      <TextField label="Quantidade de ajudantes" type="number" min="0" disabled={c.f.helpers_required !== 'sim'} value={c.f.helpers_count} onChange={v => c.set('helpers_count', v)} />
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={c.f.tracking_required === 'sim'} onCheckedChange={checked => c.set('tracking_required', checked === true ? 'sim' : 'nao')} />Necessita rastreamento</label>
    </FieldGrid>
  </FreightSection>;
}