import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useReservationRules } from '@/hooks/use-reservation-rules';
import { DEFAULT_RESERVATION_RULES, RESERVATION_STATE_LABEL, brasiliaDateTime, isReservation, reservationLocked, reservationNotStarted, reservationState, type ReservationFacts } from '@/lib/reservations';
import { ReasonDialog } from './reason-dialog';
import { RescheduleDialog, type RescheduleValues } from './reschedule-dialog';

export interface ReservationPanelOrder extends ReservationFacts {
  id: string;
  pickup_window_end?: string | null;
  delivery_window_start?: string | null;
  delivery_window_end?: string | null;
  early_start_reason?: string | null;
  reservation_reschedule_count?: number | null;
}
export interface ReservationPanelProps { order: ReservationPanelOrder; onChanged: () => void; }

const NOT_STARTED = ['planning', 'created', 'preparing', 'awaiting_driver', 'negotiating', 'driver_assigned'] as const;
/** Keeps the original window length when its start moves. */
function shifted(end: string | null | undefined, oldStart: string | null | undefined, newStart: string): string {
  const a = end ? Date.parse(end) : NaN, b = oldStart ? Date.parse(oldStart) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) && a >= b ? new Date(Date.parse(newStart) + (a - b)).toISOString() : newStart;
}

/** Reservation summary and the audited team actions: reschedule, early start and reassignment. */
export function ReservationPanel({ order, onChanged }: ReservationPanelProps) {
  const rules = useReservationRules();
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<'reschedule' | 'early' | 'reassign' | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  if (!isReservation(order)) return null;

  const state = reservationState(order, now, (rules.data ?? DEFAULT_RESERVATION_RULES).late_tolerance_minutes);
  const open = reservationNotStarted(order);
  const locked = reservationLocked(order, now);
  const canReassign = Boolean(order.driver_id) && order.status === 'driver_assigned';

  async function run(action: () => Promise<string | null>, success: string) {
    setSaving(true);
    try {
      const problem = await action();
      if (problem) { toast.error(problem); return; }
      toast.success(success);
      setDialog(null);
      onChanged();
    } finally { setSaving(false); }
  }
  const reschedule = (values: RescheduleValues) => run(async () => {
    const { data, error } = await supabase.from('orders').update({
      pickup_window_start: values.pickup,
      pickup_window_end: shifted(order.pickup_window_end, order.pickup_window_start, values.pickup),
      delivery_window_start: values.delivery,
      delivery_window_end: shifted(order.delivery_window_end, order.delivery_window_start, values.delivery),
    }).eq('id', order.id).eq('schedule_mode', 'scheduled').in('status', [...NOT_STARTED]).select('id').maybeSingle();
    if (error) return error.message || 'Não foi possível reagendar a reserva.';
    return data ? null : 'Esta reserva já foi iniciada ou encerrada e não pode mais ser reagendada.';
  }, 'Reserva reagendada. O motorista foi avisado.');
  const early = (reason: string) => run(async () => {
    const { error } = await supabase.rpc('allow_reservation_early_start', { _order_id: order.id, _reason: reason });
    return error ? error.message || 'Não foi possível liberar o início.' : null;
  }, 'Início antecipado liberado e registrado no histórico.');
  const reassign = (reason: string) => run(async () => {
    const { error } = await supabase.rpc('reassign_reservation', { _order_id: order.id, _reason: reason });
    return error ? error.message || 'Não foi possível reatribuir a reserva.' : null;
  }, 'Reserva liberada para outro motorista. Envie a oferta novamente.');

  const row = (label: string, value: string) => <div className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-3 py-1.5 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium">{value}</dd></div>;
  return <section className="card-soft p-6" aria-labelledby="reserva-titulo">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="reserva-titulo" className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-muted-foreground"><CalendarClock className="h-4 w-4" />Reserva</h2>
      {state && <span className={state === 'late' ? 'rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive' : 'rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-semibold text-foreground'}>{RESERVATION_STATE_LABEL[state]}</span>}
    </header>
    <dl className="mt-4">
      {row('Coleta programada', brasiliaDateTime(order.pickup_window_start))}
      {row('Entrega prevista', brasiliaDateTime(order.delivery_window_start))}
      {open && row('Início liberado', order.start_release_at ? `${locked ? 'A partir de' : 'Desde'} ${brasiliaDateTime(order.start_release_at)}` : 'Depende da data da coleta')}
      {order.early_start_reason && row('Liberação antecipada', order.early_start_reason)}
      {order.reservation_rescheduled_at && row('Reagendamentos', `${order.reservation_reschedule_count ?? 1} · último em ${brasiliaDateTime(order.reservation_rescheduled_at)}`)}
    </dl>
    <p className="mt-2 text-xs text-muted-foreground">Horário de Brasília. Antes de iniciar, a reserva não rastreia nem conta como frete em execução.</p>
    {open && <div className="mt-4 flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => setDialog('reschedule')}>Reagendar</Button>
      {locked && order.pickup_window_start && <Button type="button" variant="outline" size="sm" onClick={() => setDialog('early')}>Liberar início antecipado</Button>}
      {canReassign && <Button type="button" variant="outline" size="sm" onClick={() => setDialog('reassign')}>Reatribuir reserva</Button>}
    </div>}
    {dialog === 'reschedule' && <RescheduleDialog open pickup={order.pickup_window_start ?? null} delivery={order.delivery_window_start ?? null} saving={saving} onClose={() => setDialog(null)} onConfirm={values => void reschedule(values)} />}
    <ReasonDialog open={dialog === 'early'} title="Liberar início antecipado" description="O motorista poderá iniciar este frete antes da data programada. Ele é avisado na hora." label="Justificativa" confirm="Liberar início" saving={saving} onClose={() => setDialog(null)} onConfirm={reason => void early(reason)} />
    <ReasonDialog open={dialog === 'reassign'} title="Reatribuir reserva" description="A reserva deixa de estar vinculada ao motorista atual, que é avisado, e volta a aguardar motorista. O motorista original fica no histórico." label="Motivo" confirm="Reatribuir" saving={saving} onClose={() => setDialog(null)} onConfirm={reason => void reassign(reason)} />
  </section>;
}
