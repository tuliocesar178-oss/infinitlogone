import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StopEditor, type StopEditorClient } from '@/components/freight/creation/stop-editor';
import { stopDraftError, type StopDraft } from '@/lib/freight-stops';

export interface StopEditDialogProps { initial: StopDraft; index: number; isNew: boolean; needsReason: boolean; saving: boolean; clients: StopEditorClient[]; onClose: () => void; onSave: (stop: StopDraft, reason: string | null) => void; }
/** Adds or edits one stop. During the operation the change is an authorization and needs its reason. */
export function StopEditDialog({ initial, index, isNew, needsReason, saving, clients, onClose, onSave }: StopEditDialogProps) {
  const id = useId();
  const [stop, setStop] = useState(initial);
  const [reason, setReason] = useState('');
  const problem = stopDraftError(stop, index);
  const reasonOk = !needsReason || reason.trim().length >= 10;
  return <Dialog open onOpenChange={next => { if (!next && !saving) onClose(); }}>
    <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>{isNew ? 'Adicionar parada' : `Editar parada ${index + 1}`}</DialogTitle>
        <DialogDescription>{needsReason ? 'A viagem já começou: a alteração fica registrada como autorização da equipe e a rota do motorista é atualizada.' : 'A parada entra na sequência da rota deste frete.'}</DialogDescription></DialogHeader>
      <StopEditor stop={stop} index={index} onChange={setStop} clients={clients} />
      {problem && <p role="alert" className="text-sm text-warning">{problem}</p>}
      {needsReason && <div className="space-y-1.5"><label htmlFor={id} className="text-sm font-medium">Motivo da autorização</label>
        <Textarea id={id} rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /><p className="text-xs text-muted-foreground">Mínimo de 10 caracteres. Fica no histórico da parada.</p></div>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Voltar</Button>
        <Button type="button" disabled={saving || Boolean(problem) || !reasonOk} onClick={() => onSave(stop, needsReason ? reason.trim() : null)}>{saving ? 'Salvando…' : isNew ? 'Adicionar parada' : 'Salvar parada'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export interface StopAdjustDialogProps { sequence: number; weight: number | null; volumes: number | null; saving: boolean; onClose: () => void; onSave: (data: { actual_weight_kg: string; actual_volumes: string }, reason: string) => void; }
/** Authorized adjustment of what was really delivered or collected; the previous values stay in the history. */
export function StopAdjustDialog({ sequence, weight, volumes, saving, onClose, onSave }: StopAdjustDialogProps) {
  const id = useId();
  const [w, setW] = useState(weight != null ? String(weight) : '');
  const [v, setV] = useState(volumes != null ? String(volumes) : '');
  const [reason, setReason] = useState('');
  return <Dialog open onOpenChange={next => { if (!next && !saving) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Ajustar quantidades da parada {sequence}</DialogTitle><DialogDescription>O ajuste fica registrado com quem fez, quando e os valores anteriores.</DialogDescription></DialogHeader>
      <label className="space-y-1.5 text-sm font-medium" htmlFor={`${id}-w`}>Peso efetivo (kg)<Input id={`${id}-w`} type="number" min="0" value={w} onChange={e => setW(e.target.value)} /></label>
      <label className="space-y-1.5 text-sm font-medium" htmlFor={`${id}-v`}>Volumes efetivos<Input id={`${id}-v`} type="number" min="0" step="1" value={v} onChange={e => setV(e.target.value)} /></label>
      <label className="space-y-1.5 text-sm font-medium" htmlFor={`${id}-r`}>Motivo do ajuste<Textarea id={`${id}-r`} rows={2} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Voltar</Button>
        <Button type="button" disabled={saving || reason.trim().length < 10} onClick={() => onSave({ actual_weight_kg: w, actual_volumes: v }, reason.trim())}>{saving ? 'Registrando…' : 'Registrar ajuste'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
