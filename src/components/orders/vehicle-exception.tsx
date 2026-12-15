import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface VehicleExceptionProps {
  offerId: string;
  status: string;
  reason: string | null;
  onSaved: () => void;
}

/** Lets the team release one offer for a vehicle that fails a mandatory requirement; the database audits it. */
export function VehicleException({ offerId, status, reason, onSaved }: VehicleExceptionProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const valid = text.trim().length >= 10;

  if (reason) {
    return <p className="mt-2 break-words text-xs text-muted-foreground"><span className="font-semibold text-foreground">Exceção de veículo liberada:</span> {reason}</p>;
  }
  if (status !== 'pending' && status !== 'negotiating') return null;

  async function save() {
    if (!valid) return;
    setSaving(true);
    const { error } = await supabase.rpc('allow_offer_vehicle_exception', { _offer_id: offerId, _reason: text.trim() });
    setSaving(false);
    if (error) { toast.error(error.message || 'Não foi possível registrar a exceção.'); return; }
    toast.success('Exceção registrada no histórico do frete.');
    setOpen(false);
    setText('');
    onSaved();
  }

  return (
    <>
      <Button type="button" variant="link" size="sm" className="mt-1 h-auto p-0 text-xs" onClick={() => setOpen(true)}>
        Liberar exceção de veículo
      </Button>
      <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Liberar exceção de veículo</DialogTitle>
            <DialogDescription>
              Este motorista poderá aceitar a oferta mesmo que o veículo cadastrado não atenda a um requisito obrigatório. A justificativa fica no histórico do frete.
            </DialogDescription>
          </DialogHeader>
          <label htmlFor={`exception-${offerId}`} className="text-sm font-medium">Justificativa</label>
          <Textarea id={`exception-${offerId}`} rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)}
            aria-describedby={`exception-help-${offerId}`} />
          <p id={`exception-help-${offerId}`} className="text-xs text-muted-foreground">Mínimo de 10 caracteres.</p>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="button" disabled={saving || !valid} onClick={() => void save()}>{saving ? 'Registrando…' : 'Registrar exceção'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
