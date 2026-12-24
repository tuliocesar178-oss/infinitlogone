import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface ReasonDialogProps {
  open: boolean;
  title: string;
  description: string;
  label: string;
  confirm: string;
  saving: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

/** Collects the written justification the server requires and audits (minimum 10 characters). */
export function ReasonDialog({ open, title, description, label, confirm, saving, onClose, onConfirm }: ReasonDialogProps) {
  const id = useId();
  const [text, setText] = useState('');
  const valid = text.trim().length >= 10;
  return <Dialog open={open} onOpenChange={next => { if (!next && !saving) { setText(''); onClose(); } }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <Textarea id={id} rows={3} maxLength={500} value={text} onChange={event => setText(event.target.value)} aria-describedby={`${id}-help`} />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">Mínimo de 10 caracteres. Fica registrado no histórico do frete.</p>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={() => { setText(''); onClose(); }}>Voltar</Button>
        <Button type="button" disabled={saving || !valid} onClick={() => onConfirm(text.trim())}>{saving ? 'Registrando…' : confirm}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
