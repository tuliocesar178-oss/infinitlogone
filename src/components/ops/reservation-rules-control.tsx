import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { RESERVATION_RULES_KEY, useReservationRules } from '@/hooks/use-reservation-rules';
import { RELEASE_MODE_LABEL, parseReservationRules, reminderLabel, type ReleaseMode, type ReservationRules } from '@/lib/reservations';

const REMINDER_PRESETS = [2880, 1440, 720, 360, 120, 60, 30, 15];
const MODES: ReleaseMode[] = ['lead', 'day_start', 'at_time'];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? Math.round(value) : min));

/** Admin-only reservation rules; the server validates and applies them to every open reservation. */
export function ReservationRulesControl() {
  const cache = useQueryClient();
  const saved = useReservationRules();
  const [draft, setDraft] = useState<ReservationRules | null>(null);
  useEffect(() => { if (saved.data) setDraft(saved.data); }, [saved.data]);
  const save = useMutation({
    mutationFn: async (rules: ReservationRules) => {
      const { data, error } = await supabase.rpc('save_reservation_rules', { _rules: rules });
      if (error) throw new Error(error.message || 'Não foi possível salvar as regras de reserva.');
      return parseReservationRules(data);
    },
    onSuccess: async rules => { cache.setQueryData(RESERVATION_RULES_KEY, rules); toast.success('Regras de reserva salvas.'); },
    onError: error => toast.error(error.message),
  });
  if (saved.isError) return <section className="mb-8 border-b border-border pb-5"><p role="alert" className="text-sm text-destructive">Não foi possível consultar as regras de reserva. <Button variant="link" onClick={() => void saved.refetch()}>Tentar novamente</Button></p></section>;
  if (!draft) return <section className="mb-8 h-40 animate-pulse rounded-md bg-surface-2" aria-label="Carregando regras de reserva" />;

  const reminders = [...new Set([...REMINDER_PRESETS, ...draft.reminder_minutes])].sort((a, b) => b - a);
  const toggle = (minutes: number, on: boolean) => setDraft({ ...draft, reminder_minutes: on ? [...draft.reminder_minutes, minutes].sort((a, b) => b - a).slice(0, 6) : draft.reminder_minutes.filter(m => m !== minutes) });
  return <section className="mb-8 space-y-5 border-b border-border pb-6" aria-labelledby="regras-reserva">
    <h2 id="regras-reserva" className="flex items-center gap-2 font-semibold"><CalendarClock className="h-5 w-5 text-brand" />Reservas de frete</h2>
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Quando o motorista pode iniciar um frete agendado</legend>
      <RadioGroup value={draft.release_mode} onValueChange={value => setDraft({ ...draft, release_mode: MODES.find(m => m === value) ?? 'lead' })} className="grid gap-2">
        {MODES.map(mode => <label key={mode} className="flex cursor-pointer items-center gap-3 text-sm"><RadioGroupItem value={mode} aria-label={RELEASE_MODE_LABEL[mode]} />{RELEASE_MODE_LABEL[mode]}</label>)}
      </RadioGroup>
      {draft.release_mode === 'lead' && <label className="flex flex-wrap items-center gap-3 text-sm">Horas antes da coleta
        <Input type="number" min={0.25} max={24} step={0.25} className="h-10 w-24" value={draft.release_lead_minutes / 60} onChange={event => setDraft({ ...draft, release_lead_minutes: clamp(Number(event.target.value) * 60, 15, 1440) })} />
        <span className="text-xs text-muted-foreground">Nunca antes do dia da coleta.</span>
      </label>}
    </fieldset>
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Lembretes ao motorista (até 6)</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{reminders.map(minutes => { const on = draft.reminder_minutes.includes(minutes); return <label key={minutes} className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={on} disabled={!on && draft.reminder_minutes.length >= 6} onCheckedChange={value => toggle(minutes, value === true)} aria-label={reminderLabel(minutes)} />{reminderLabel(minutes)}</label>; })}</div>
      <label className="flex items-center gap-3 text-sm"><Switch checked={draft.notify_at_time} onCheckedChange={value => setDraft({ ...draft, notify_at_time: value })} aria-label="Avisar no horário da coleta" />Avisar também no horário da coleta</label>
    </fieldset>
    <label className="flex flex-wrap items-center gap-3 text-sm">Tolerância para o alerta “Atraso na reserva” (minutos)
      <Input type="number" min={0} max={720} className="h-10 w-24" value={draft.late_tolerance_minutes} onChange={event => setDraft({ ...draft, late_tolerance_minutes: clamp(Number(event.target.value), 0, 720) })} />
    </label>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={save.isPending} onClick={() => save.mutate(draft)}>{save.isPending ? 'Salvando…' : 'Salvar regras de reserva'}</Button>
      <p className="text-xs text-muted-foreground">Vale para todas as reservas ainda não iniciadas. A reserva nunca é cancelada automaticamente.</p>
    </div>
  </section>;
}
