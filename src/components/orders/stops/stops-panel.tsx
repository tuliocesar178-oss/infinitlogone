import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowDown, ArrowUp, FileText, MapPinned, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { fetchDrivingRoute } from '@/lib/tracking.functions';
import { getStopEvidence } from '@/lib/freight-stops.functions';
import { loadRegisteredClients } from '@/lib/registered-clients';
import { orderStopsKey, useOrderStops, type OrderStop } from '@/hooks/use-order-stops';
import { MAX_STOPS, STOPS_BEFORE_START, emptyStop, formatKg, moveStop, nextStop, remainingLoad, stopClosed, stopDivergence, stopDraftFromRow, stopHasCargo, stopKindLabel, stopPayload, stopProgress, stopStatusLabel, stopTitle, stopWaypoints, stopsBlockFinal, type StopDraft } from '@/lib/freight-stops';
import { ReasonDialog } from '@/components/orders/reservation/reason-dialog';
import { StopAdjustDialog, StopEditDialog } from './stop-dialogs';
import { StopHistory, stopHistoryKey } from './stop-history';

export interface StopsPanelOrder { id: string; status: string; cargo_weight_kg: number | null; origin_lat: number | null; origin_lng: number | null; destination_lat: number | null; destination_lng: number | null; }
export interface StopsPanelProps { order: StopsPanelOrder; editable?: boolean; onChanged?: () => void; className?: string; }
type Pending = { type: 'reorder'; list: StopDraft[] } | { type: 'skip'; stop: OrderStop | null } | null;
const time = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

/** Whole sequence of a multi-stop freight for the team: next stop, done and pending, remaining load and proofs per stop. */
export function StopsPanel({ order, editable = false, onChanged, className }: StopsPanelProps) {
  const queryClient = useQueryClient();
  const route = useServerFn(fetchDrivingRoute), evidenceFn = useServerFn(getStopEvidence);
  const stops = useOrderStops(order.id).data ?? [];
  const evidence = useQuery({ queryKey: ['stop-evidence', order.id], queryFn: () => evidenceFn({ data: { orderId: order.id } }), enabled: stops.length > 0, staleTime: 60_000 });
  const clients = useQuery({ queryKey: ['freight-form-clients'], queryFn: loadRegisteredClients, staleTime: 60_000, enabled: editable });
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<{ draft: StopDraft; index: number; isNew: boolean } | null>(null);
  const [adjust, setAdjust] = useState<OrderStop | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const closedOrder = ['delivered', 'finalized', 'cancelled'].includes(order.status);
  const started = !STOPS_BEFORE_START.includes(order.status);
  const canEdit = editable && !closedOrder;
  if (!stops.length && !canEdit) return null;
  const drafts = stops.map(stopDraftFromRow);
  const progress = stopProgress(stops), next = nextStop(stops), load = remainingLoad(order.cargo_weight_kg, stops);

  async function refresh() {
    await Promise.all([queryClient.invalidateQueries({ queryKey: orderStopsKey(order.id) }), queryClient.invalidateQueries({ queryKey: stopHistoryKey(order.id) })]);
    onChanged?.();
  }
  /** The planned route follows the new sequence; recorded mileage and negotiated values are never touched. */
  async function recalculateRoute(list: StopDraft[]) {
    const via = stopWaypoints(list.map(stop => ({ lat: stop.address.lat, lng: stop.address.lng })));
    if (via === null || order.origin_lat == null || order.origin_lng == null || order.destination_lat == null || order.destination_lng == null) return;
    try {
      const result = await route({ data: { fromLat: order.origin_lat, fromLng: order.origin_lng, toLat: order.destination_lat, toLng: order.destination_lng, ...(via.length ? { via } : {}) } });
      const { error } = await supabase.from('orders').update({ distance_km: result.distance, estimated_minutes: result.duration, route_geometry: JSON.stringify(result.geometry) }).eq('id', order.id);
      if (error) throw error;
    } catch { toast.warning('Paradas salvas, mas a rota no mapa não foi recalculada. Tente salvar novamente.'); }
  }
  async function saveList(list: StopDraft[], reason: string | null, message: string) {
    setSaving(true);
    try {
      const { error } = await supabase.rpc('save_order_stops', { _order: order.id, _stops: list.map(stopPayload), ...(reason ? { _reason: reason } : {}) });
      if (error) throw new Error(error.message);
      await recalculateRoute(list);
      toast.success(message);
      setEdit(null); setPending(null);
      await refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível salvar as paradas.'); }
    finally { setSaving(false); }
  }
  async function call(run: () => PromiseLike<{ error: { message: string } | null }>, message: string) {
    setSaving(true);
    try { const { error } = await run(); if (error) throw new Error(error.message); toast.success(message); setAdjust(null); setPending(null); await refresh(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível concluir.'); }
    finally { setSaving(false); }
  }
  function reorder(index: number, delta: -1 | 1) {
    const list = moveStop(drafts, index, delta);
    if (started) setPending({ type: 'reorder', list }); else void saveList(list, null, 'Sequência atualizada.');
  }
  return <section className={cn('card-soft p-6', className)} aria-label="Rota e paradas">
    <header className="flex flex-wrap items-center gap-2">
      <MapPinned className="h-4 w-4 text-muted-foreground" />
      <h2 className="min-w-0 flex-1 text-sm font-semibold uppercase tracking-widest text-muted-foreground">Rota e paradas</h2>
      {canEdit && <Button type="button" size="sm" variant="outline" disabled={saving || stops.length >= MAX_STOPS} onClick={() => setEdit({ draft: emptyStop(crypto.randomUUID()), index: stops.length, isNew: true })}><Plus className="h-4 w-4" />Adicionar parada</Button>}
    </header>
    {stops.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Frete simples, sem paradas intermediárias.</p> : <>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Concluídas</dt><dd className="font-semibold">{progress.done} de {progress.total}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Pendentes</dt><dd className="font-semibold">{progress.pending}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Próxima parada</dt><dd className="truncate font-semibold">{next ? `${next.sequence} · ${stopTitle({ place: next.place_name, company: next.company_name, city: next.city })}` : 'Destino final'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Carga restante</dt><dd className="font-semibold">{formatKg(load)}</dd></div>
      </dl>
      <ol className="mt-4 space-y-3">{stops.map((stop, index) => {
        const files = (evidence.data ?? []).filter(file => file.stop_id === stop.id), cargo = stopHasCargo(stop.kind), editableStop = canEdit && stop.status === 'pending';
        return <li key={stop.id} className={cn('rounded-xl border p-3', next?.id === stop.id ? 'border-brand' : 'border-border')}>
          <div className="flex flex-wrap items-start gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-brand-foreground">{stop.sequence}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{stopKindLabel(stop.kind)} · {stopTitle({ place: stop.place_name, company: stop.company_name, city: stop.city })}</p>
              <p className="break-words text-xs text-muted-foreground">{stop.address || 'Endereço não informado'}</p>
            </div>
            <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', stop.status === 'done' ? 'bg-success/15 text-success' : stop.status === 'skipped' ? 'bg-warning/15 text-warning' : 'bg-accent text-foreground')}>{stopStatusLabel(stop.status)}</span>
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-4">
            <div><dt className="text-muted-foreground">Previsto</dt><dd>{time(stop.planned_at)}</dd></div>
            <div><dt className="text-muted-foreground">Chegada</dt><dd>{time(stop.arrived_at)}</dd></div>
            <div><dt className="text-muted-foreground">Conclusão</dt><dd>{time(stop.completed_at)}</dd></div>
            <div><dt className="text-muted-foreground">Responsável</dt><dd className="truncate">{stop.contact_name ?? '—'}</dd></div>
            {cargo && <div><dt className="text-muted-foreground">Carga prevista</dt><dd>{formatKg(stop.planned_weight_kg)}{stop.planned_volumes != null ? ` · ${stop.planned_volumes} vol.` : ''}</dd></div>}
            {cargo && <div><dt className="text-muted-foreground">Carga realizada</dt><dd className={cn(stopDivergence(stop) && 'font-semibold text-warning')}>{stop.actual_weight_kg != null || stop.actual_volumes != null ? `${stop.actual_weight_kg != null ? formatKg(stop.actual_weight_kg) : ''}${stop.actual_volumes != null ? ` · ${stop.actual_volumes} vol.` : ''}` : '—'}</dd></div>}
            {stop.receiver_name && <div><dt className="text-muted-foreground">Recebido por</dt><dd className="truncate">{stop.receiver_name}</dd></div>}
          </dl>
          {stopDivergence(stop) && <p className="mt-2 text-xs font-semibold text-warning">Divergência entre a carga prevista e a realizada.</p>}
          {stop.divergence_note && <p className="mt-1 break-words text-xs text-warning">Divergência: {stop.divergence_note}</p>}
          {stop.added_during_trip && <p className="mt-1 break-words text-xs text-muted-foreground">Parada adicional autorizada: {stop.authorization_reason}</p>}
          {stop.skip_reason && <p className="mt-1 break-words text-xs text-muted-foreground">Encerrada pela equipe: {stop.skip_reason}</p>}
          {files.length > 0 && <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Comprovantes da parada ${stop.sequence}`}>{files.map(file => <li key={file.id}>
            <a href={file.url ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-md border border-border px-2 py-1 text-xs hover:bg-accent"><FileText className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{file.label ?? file.kind}</span></a>
          </li>)}</ul>}
          {canEdit && <div className="mt-2 flex flex-wrap justify-end gap-1">
            {editableStop && <Button type="button" variant="ghost" size="icon" aria-label={`Subir parada ${stop.sequence}`} disabled={saving || index === 0} onClick={() => reorder(index, -1)}><ArrowUp className="h-4 w-4" /></Button>}
            {editableStop && <Button type="button" variant="ghost" size="icon" aria-label={`Descer parada ${stop.sequence}`} disabled={saving || index === stops.length - 1} onClick={() => reorder(index, 1)}><ArrowDown className="h-4 w-4" /></Button>}
            {editableStop && <Button type="button" variant="ghost" size="icon" aria-label={`Editar parada ${stop.sequence}`} disabled={saving} onClick={() => { const draft = drafts[index]; if (draft) setEdit({ draft, index, isNew: false }); }}><Pencil className="h-4 w-4" /></Button>}
            {editableStop && !started && <Button type="button" variant="ghost" size="icon" aria-label={`Remover parada ${stop.sequence}`} disabled={saving} onClick={() => void saveList(drafts.filter(item => item.id !== stop.id), null, 'Parada removida.')}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
            {['confirmed', 'done'].includes(stop.status) && cargo && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setAdjust(stop)}>Ajustar quantidades</Button>}
            {started && !stopClosed(stop.status) && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setPending({ type: 'skip', stop })}>Encerrar parada</Button>}
          </div>}
        </li>;
      })}</ol>
      {canEdit && started && stopsBlockFinal(stops) && <Button type="button" variant="outline" className="mt-3 w-full" disabled={saving} onClick={() => setPending({ type: 'skip', stop: null })}>Autorizar encerramento parcial do frete</Button>}
      {editable && <StopHistory orderId={order.id} />}
    </>}
    {edit && <StopEditDialog initial={edit.draft} index={edit.index} isNew={edit.isNew} needsReason={started} saving={saving} clients={clients.data ?? []} onClose={() => setEdit(null)}
      onSave={(stop, reason) => void saveList(edit.isNew ? [...drafts, stop] : drafts.map(item => item.id === stop.id ? stop : item), reason, edit.isNew ? 'Parada adicionada.' : 'Parada atualizada.')} />}
    {adjust && <StopAdjustDialog sequence={adjust.sequence} weight={adjust.actual_weight_kg} volumes={adjust.actual_volumes} saving={saving} onClose={() => setAdjust(null)}
      onSave={(data, reason) => void call(() => supabase.rpc('staff_adjust_stop', { _stop: adjust.id, _data: data, _reason: reason }), 'Ajuste registrado.')} />}
    <ReasonDialog open={pending !== null} saving={saving} onClose={() => setPending(null)}
      title={pending?.type === 'reorder' ? 'Reordenar paradas durante a operação' : pending?.stop ? `Encerrar a parada ${pending.stop.sequence} sem conclusão` : 'Autorizar encerramento parcial'}
      description={pending?.type === 'reorder' ? 'A nova sequência é enviada ao motorista e fica registrada.' : 'As paradas pendentes ficam encerradas pela equipe e o frete pode seguir para a entrega final. O histórico das paradas realizadas é preservado.'}
      label="Motivo" confirm={pending?.type === 'reorder' ? 'Reordenar' : 'Autorizar'}
      onConfirm={reason => { if (pending?.type === 'reorder') void saveList(pending.list, reason, 'Sequência atualizada.'); else if (pending) void call(() => supabase.rpc('authorize_stop_skip', { _order: order.id, _stop: pending.stop?.id ?? null, _reason: reason } as never), 'Encerramento registrado.'); }} />
  </section>;
}
