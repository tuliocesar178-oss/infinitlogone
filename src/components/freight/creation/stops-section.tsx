import { useState } from 'react';
import { ArrowDown, ArrowUp, Flag, MapPinned, Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { MAX_STOPS, STOP_KIND_SHORT, emptyStop, formatKg, moveStop, parseAmount, stopDraftError, stopHasCargo, stopTitle, type StopDraft } from '@/lib/freight-stops';
import { useFreightForm } from './use-freight-creation';
import { FreightSection } from './fields';
import { StopEditor } from './stop-editor';

/** "ROTA E PARADAS DO FRETE": the existing pickup and delivery stay; stops are added between them. */
export function StopsSection() {
  const c = useFreightForm();
  const [editing, setEditing] = useState<string | null>(null);
  const { stops } = c;
  function add() {
    const stop = emptyStop(crypto.randomUUID());
    c.setStops([...stops, stop]);
    setEditing(stop.id);
  }
  function remove(stop: StopDraft) {
    c.setStops(stops.filter(item => item.id !== stop.id));
    c.setFiles(current => current.filter(file => file.stopId !== stop.id));
    if (editing === stop.id) setEditing(null);
  }
  const initialWeight = parseAmount(c.f.cargo_weight_kg);
  return <FreightSection id="paradas" title="Rota e paradas do frete" number="03b" icon={<MapPinned className="h-4 w-4" />}>
    <p className="mb-4 text-sm text-muted-foreground">A coleta e a entrega acima continuam valendo. Adicione aqui as paradas intermediárias da mesma viagem: coletas adicionais, descargas parciais, entregas e paradas operacionais. Sem paradas, o frete segue como um frete simples.</p>
    <ol className="space-y-3" aria-label="Sequência da rota">
      <Endpoint icon={<Truck className="h-4 w-4" />} title="Coleta inicial" place={[c.origin.city, c.origin.state].filter(Boolean).join(' / ') || 'Endereço de coleta pendente'} detail={initialWeight != null ? `Carga: ${formatKg(initialWeight)}` : 'Peso total não informado'} />
      {stops.map((stop, index) => {
        const problem = stopDraftError(stop, index), row = c.stopsCargo.rows[index];
        const weight = parseAmount(stop.weight), volumes = parseAmount(stop.volumes);
        return <li key={stop.id} className={cn('overflow-hidden rounded-md border bg-surface', row?.over || problem ? 'border-warning' : 'border-border')}>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 p-4 sm:flex sm:items-center">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-brand-foreground">{index + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">Parada {index + 1} · {STOP_KIND_SHORT[stop.kind]}</p>
              <p className="truncate text-sm text-muted-foreground">{stopTitle({ place: stop.place, company: stop.company, city: stop.address.city })}{stop.address.city ? ` — ${[stop.address.city, stop.address.state].filter(Boolean).join(' / ')}` : ''}</p>
              {stopHasCargo(stop.kind) && <p className="mt-1 text-xs text-muted-foreground">{stop.kind === 'pickup' ? 'Coletar' : 'Descarregar'}: {weight != null ? formatKg(weight) : 'peso não informado'}{volumes != null ? ` · ${volumes} volume(s)` : ''}{row?.weightAfter != null ? ` · Saldo após a parada: ${formatKg(row.weightAfter)}` : ''}</p>}
              {problem && <p role="alert" className="mt-1 text-xs font-medium text-warning">{problem}</p>}
            </div>
            <div className="col-span-2 flex flex-wrap justify-end gap-1 sm:col-span-1">
              <Button type="button" variant="ghost" size="icon" aria-label={`Subir parada ${index + 1}`} disabled={index === 0} onClick={() => c.setStops(moveStop(stops, index, -1))}><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Descer parada ${index + 1}`} disabled={index === stops.length - 1} onClick={() => c.setStops(moveStop(stops, index, 1))}><ArrowDown className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Editar parada ${index + 1}`} aria-expanded={editing === stop.id} onClick={() => setEditing(editing === stop.id ? null : stop.id)}><Pencil className="h-4 w-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remover parada ${index + 1}`} onClick={() => remove(stop)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          </div>
          {editing === stop.id && <StopEditor stop={stop} index={index} onChange={next => c.setStops(stops.map(item => item.id === next.id ? next : item))} onClose={() => setEditing(null)} clients={c.clients}
            files={{ items: c.files.filter(file => file.stopId === stop.id).map(file => ({ id: file.id, name: file.file.name })), add: selected => c.setFiles(current => [...current, ...selected.map(file => ({ id: crypto.randomUUID(), file, kind: file.type.startsWith('image/') ? 'foto' : 'outro', stopId: stop.id }))]), remove: fileId => c.setFiles(current => current.filter(file => file.id !== fileId)) }} />}
        </li>;
      })}
      <Endpoint icon={<Flag className="h-4 w-4" />} title="Destino final" place={[c.destination.city, c.destination.state].filter(Boolean).join(' / ') || 'Endereço de entrega pendente'} detail={stops.length && c.stopsCargo.finalWeight != null ? `Saldo para o destino final: ${formatKg(c.stopsCargo.finalWeight)}` : ''} />
    </ol>
    {c.stopsCargo.warnings.map(warning => <p key={warning} role="alert" className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">{warning}</p>)}
    <Button type="button" className="mt-4 h-12 w-full text-sm font-bold uppercase tracking-wide sm:w-auto" disabled={stops.length >= MAX_STOPS} onClick={add}><Plus className="h-4 w-4" />Adicionar parada</Button>
    {stops.length > 0 && <label className="mt-4 flex items-start gap-3 rounded-md border border-border bg-secondary/30 p-3 text-sm">
      <Checkbox className="mt-0.5" checked={c.sequenceConfirmed} onCheckedChange={checked => c.setSequenceConfirmed(checked === true)} aria-label="Confirmo a sequência da rota" />
      <span>Confirmo a sequência da rota: coleta inicial, {stops.length} parada{stops.length > 1 ? 's' : ''} na ordem acima e destino final. O motorista seguirá esta ordem.</span>
    </label>}
  </FreightSection>;
}
function Endpoint({ icon, title, place, detail }: { icon: React.ReactNode; title: string; place: string; detail: string }) {
  return <li className="flex items-center gap-3 rounded-md border border-dashed border-border bg-secondary/20 p-4">
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-brand">{icon}</span>
    <div className="min-w-0"><p className="text-sm font-semibold">{title}</p><p className="truncate text-sm text-muted-foreground">{place}</p>{detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}</div>
  </li>;
}
