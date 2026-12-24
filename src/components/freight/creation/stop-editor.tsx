import { FileText, Upload, X } from 'lucide-react';
import { AddressFields } from '@/components/addresses/address-fields';
import { Button } from '@/components/ui/button';
import { STOP_KINDS, STOP_KIND_LABEL, isStopKind, stopHasCargo, stopIsDelivery, type StopDraft } from '@/lib/freight-stops';
import { FieldGrid, SelectField, TextField } from './fields';

export interface StopEditorClient { id: string; company_name: string; full_name: string; }
export interface StopEditorFiles { items: { id: string; name: string }[]; add: (files: File[]) => void; remove: (id: string) => void; }
export interface StopEditorProps { stop: StopDraft; index: number; onChange: (stop: StopDraft) => void; onClose?: () => void; clients: StopEditorClient[]; files?: StopEditorFiles; }

/** Fields of one stop; only what makes sense for its type is shown. */
export function StopEditor({ stop, index, onChange, onClose, clients, files }: StopEditorProps) {
  const cargo = stopHasCargo(stop.kind), delivery = stopIsDelivery(stop.kind), pickup = stop.kind === 'pickup';
  const set = (patch: Partial<StopDraft>) => onChange({ ...stop, ...patch });
  const verb = pickup ? 'a coletar' : 'a descarregar';
  return <div className="space-y-4 border-t border-border bg-secondary/20 p-4" aria-label={`Dados da parada ${index + 1}`}>
    <FieldGrid>
      <SelectField label="Tipo da parada" required value={stop.kind} onChange={e => { if (isStopKind(e.target.value)) set({ kind: e.target.value }); }}>
        {STOP_KINDS.map(kind => <option key={kind} value={kind}>{STOP_KIND_LABEL[kind]}</option>)}
      </SelectField>
      {delivery && <SelectField label="Cliente desta entrega" value={stop.clientId} onChange={e => set({ clientId: e.target.value })}>
        <option value="">Mesmo cliente do frete</option>
        {clients.map(client => <option key={client.id} value={client.id}>{client.company_name || client.full_name}</option>)}
      </SelectField>}
      <TextField label={cargo ? 'Cliente ou empresa' : 'Empresa / local'} value={stop.company} onChange={company => set({ company })} />
      <TextField label={cargo ? 'Obra ou destino' : 'Motivo da parada (ex.: abastecimento)'} value={stop.place} onChange={place => set({ place })} />
    </FieldGrid>
    <AddressFields label={`Endereço da parada ${index + 1}`} value={stop.address} onChange={address => set({ address })} />
    <FieldGrid>
      {cargo && <TextField label={pickup ? 'Responsável pela coleta' : 'Responsável pelo recebimento'} value={stop.contact} onChange={contact => set({ contact })} />}
      {cargo && <TextField label="Telefone do responsável" type="tel" value={stop.phone} onChange={phone => set({ phone })} />}
      <TextField label="Data prevista" type="date" value={stop.date} onChange={date => set({ date })} />
      <TextField label="Horário previsto" type="time" value={stop.time} onChange={time => set({ time })} />
      {cargo && <TextField label={`Peso ${verb} (kg)`} type="number" min="0" value={stop.weight} onChange={weight => set({ weight })} />}
      {cargo && <TextField label={`Volumes ${verb}`} type="number" min="0" step="1" value={stop.volumes} onChange={volumes => set({ volumes })} />}
      {cargo && <TextField label="Descrição dos materiais" full value={stop.materials} onChange={materials => set({ materials })} />}
      <TextField label="Observações operacionais" full value={stop.notes} onChange={notes => set({ notes })} />
    </FieldGrid>
    {files && <div>
      <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border bg-surface px-4 py-3 text-sm hover:bg-accent">
        <Upload className="h-4 w-4 shrink-0 text-brand" /><span className="min-w-0 flex-1">Fotos ou documentos desta parada</span>
        <input type="file" multiple className="sr-only" aria-label={`Anexar arquivos da parada ${index + 1}`} onChange={e => { files.add(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      </label>
      {files.items.length > 0 && <ul className="mt-2 divide-y divide-border">{files.items.map(item => <li key={item.id} className="flex items-center gap-2 py-2 text-sm">
        <FileText className="h-4 w-4 shrink-0 text-brand" /><span className="min-w-0 flex-1 truncate">{item.name}</span>
        <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${item.name}`} onClick={() => files.remove(item.id)}><X className="h-4 w-4" /></Button>
      </li>)}</ul>}
    </div>}
    {onClose && <div className="flex justify-end"><Button type="button" variant="outline" onClick={onClose}>Concluir edição da parada</Button></div>}
  </div>;
}
