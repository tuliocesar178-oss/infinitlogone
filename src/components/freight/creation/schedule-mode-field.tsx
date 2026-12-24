import { CalendarClock, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useReservationRules } from '@/hooks/use-reservation-rules';
import { DEFAULT_RESERVATION_RULES, brasiliaDateTime, brasiliaInstant, pickupSuggestsReservation, releasePreview } from '@/lib/reservations';
import { useFreightForm } from './use-freight-creation';

const OPTIONS = [
  { value: 'immediate', label: 'Imediato', hint: 'O motorista inicia assim que aceitar.', icon: Zap },
  { value: 'scheduled', label: 'Agendado (reserva)', hint: 'O motorista aceita agora e só inicia na data programada.', icon: CalendarClock },
] as const;

/** Imediato or Agendado: a reservation only starts on the programmed date, enforced by the server. */
export function ScheduleModeField() {
  const c = useFreightForm();
  const rules = useReservationRules();
  const scheduled = c.f.schedule_mode === 'scheduled';
  const pickup = brasiliaInstant(c.f.pickup_date, c.f.pickup_time);
  const release = scheduled ? releasePreview(pickup, rules.data ?? DEFAULT_RESERVATION_RULES) : null;
  return <div className="mb-6 space-y-3">
    <RadioGroup aria-label="Tipo de agendamento" value={scheduled ? 'scheduled' : 'immediate'} onValueChange={value => c.set('schedule_mode', value === 'scheduled' ? 'scheduled' : 'immediate')} className="grid gap-4 sm:grid-cols-2">
      {OPTIONS.map(option => <label key={option.value} className={cn('flex cursor-pointer items-start gap-3 rounded-md border border-border p-4', (option.value === 'scheduled') === scheduled && 'border-brand bg-accent/40')}>
        <RadioGroupItem value={option.value} aria-label={option.label} className="mt-0.5" />
        <option.icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
        <span className="min-w-0"><span className="block text-sm font-semibold">{option.label}</span><span className="block text-xs text-muted-foreground">{option.hint}</span></span>
      </label>)}
    </RadioGroup>
    {scheduled && <p role="status" className="rounded-md border border-brand/40 bg-brand/5 p-3 text-sm">
      {release ? <>Reserva para <b>{brasiliaDateTime(pickup)}</b> (horário de Brasília). Início liberado para o motorista a partir de <b>{brasiliaDateTime(release)}</b>.</> : 'Informe a data e o horário da coleta e da entrega: são obrigatórios em um frete agendado.'}
    </p>}
    {!scheduled && pickupSuggestsReservation(c.f.pickup_date, Date.now()) && <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
      <span className="min-w-0 flex-1">A coleta está em outro dia. Como Imediato, o motorista poderá iniciar antes da data.</span>
      <Button type="button" variant="outline" size="sm" onClick={() => c.set('schedule_mode', 'scheduled')}>Marcar como Agendado</Button>
    </p>}
  </div>;
}
