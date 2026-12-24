import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { brasiliaInputs, brasiliaInstant, reservationFormError } from '@/lib/reservations';

export interface RescheduleValues { pickup: string; delivery: string; }
export interface RescheduleDialogProps {
  open: boolean;
  pickup: string | null;
  delivery: string | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: (values: RescheduleValues) => void;
}

/** New pickup and delivery moments, typed and shown in Brasília time. */
export function RescheduleDialog({ open, pickup, delivery, saving, onClose, onConfirm }: RescheduleDialogProps) {
  const [p, setP] = useState(() => brasiliaInputs(pickup));
  const [d, setD] = useState(() => brasiliaInputs(delivery));
  const [error, setError] = useState<string | null>(null);

  function submit() {
    // The address check belongs to creation; the saved freight already has both addresses.
    const problem = reservationFormError({ scheduleMode: 'scheduled', pickupDate: p.date, pickupTime: p.hour, deliveryDate: d.date, deliveryTime: d.hour, originAddress: 'x', destinationAddress: 'x' }, Date.now());
    const pickupAt = brasiliaInstant(p.date, p.hour);
    const deliveryAt = brasiliaInstant(d.date, d.hour);
    if (problem || !pickupAt || !deliveryAt) { const text = (problem ?? 'Data ou horário inválido.').replace('Frete agendado: ', ''); setError(text.charAt(0).toUpperCase() + text.slice(1)); return; }
    setError(null);
    onConfirm({ pickup: pickupAt, delivery: deliveryAt });
  }
  const field = (label: string, type: 'date' | 'time', value: string, change: (value: string) => void) => <label className="block min-w-0 space-y-1.5">
    <span className="block text-xs font-medium text-muted-foreground">{label}</span>
    <Input type={type} value={value} onChange={event => change(event.target.value)} className="h-11" />
  </label>;

  return <Dialog open={open} onOpenChange={next => { if (!next && !saving) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Reagendar reserva</DialogTitle><DialogDescription>Horário de Brasília. O motorista é avisado e a alteração fica no histórico do frete. Uma liberação antecipada anterior deixa de valer se a nova data for futura.</DialogDescription></DialogHeader>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field('Nova data da coleta', 'date', p.date, date => setP({ ...p, date }))}
        {field('Novo horário da coleta', 'time', p.hour, hour => setP({ ...p, hour }))}
        {field('Data prevista de entrega', 'date', d.date, date => setD({ ...d, date }))}
        {field('Horário previsto de entrega', 'time', d.hour, hour => setD({ ...d, hour }))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Voltar</Button>
        <Button type="button" disabled={saving} onClick={submit}>{saving ? 'Salvando…' : 'Confirmar reagendamento'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
