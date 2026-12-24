import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { EvidencePhotoPicker } from '@/components/driver/evidence-photo-picker';
import type { DriverPhotoSelection } from '@/lib/driver-photo-categories';
import { uploadStopPhotos } from '@/lib/stop-evidence';
import { orderStopsKey, type OrderStop } from '@/hooks/use-order-stops';
import { driverStopActions, formatKg, stopActionLabel, stopHasCargo, stopIsDelivery, stopPhotoCategories, type StopAction } from '@/lib/freight-stops';

export interface StopFlowProps { stop: OrderStop; userId: string; position: [number, number] | null; }

/** Steps of the current stop. The database refuses any step out of order, so the buttons only follow it. */
export function StopFlow({ stop, userId, position }: StopFlowProps) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<'confirm' | 'divergence' | null>(null);
  const [photos, setPhotos] = useState<DriverPhotoSelection[]>([]);
  const [weight, setWeight] = useState(stop.actual_weight_kg != null ? String(stop.actual_weight_kg) : '');
  const [volumes, setVolumes] = useState(stop.actual_volumes != null ? String(stop.actual_volumes) : '');
  const [receiver, setReceiver] = useState(stop.receiver_name ?? '');
  const [document, setDocument] = useState(stop.receiver_document ?? '');
  const [note, setNote] = useState('');
  const actions = driverStopActions(stop);
  const delivery = stopIsDelivery(stop.kind);
  const atPlace = ['arrived', 'working', 'confirmed'].includes(stop.status);
  const differs = (stop.planned_weight_kg != null && weight !== '' && Number(weight) !== Number(stop.planned_weight_kg))
    || (stop.planned_volumes != null && volumes !== '' && Number(volumes) !== stop.planned_volumes);

  async function sendPhotos(): Promise<void> {
    if (!photos.length) return;
    await uploadStopPhotos(photos, stop.order_id, stop.id, userId, position);
    setPhotos([]);
    await queryClient.invalidateQueries({ queryKey: ['driver-evidence-history', stop.order_id, stop.id] });
  }
  async function run(action: StopAction, data: Record<string, string | number | null> = {}) {
    setBusy(true);
    try {
      if (action === 'finish') await sendPhotos();
      const { error } = await supabase.rpc('driver_stop_action', { _stop: stop.id, _action: action, _data: { ...data, lat: position?.[1] ?? null, lng: position?.[0] ?? null } });
      if (error) throw new Error(error.message);
      toast.success(action === 'finish' ? `Parada ${stop.sequence} concluída.` : action === 'divergence' ? 'Divergência registrada.' : stopActionLabel(action, stop.kind));
      setForm(null); setNote('');
      await queryClient.invalidateQueries({ queryKey: orderStopsKey(stop.order_id) });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar a parada.');
    } finally { setBusy(false); }
  }
  function press(action: StopAction) {
    if (action === 'confirm' || action === 'divergence') setForm(form === action ? null : action);
    else void run(action);
  }
  const big = 'h-12 w-full text-sm font-black uppercase tracking-wide';
  return <div className="space-y-3">
    {actions.map(action => <Button key={action} type="button" className={big} variant={action === 'divergence' ? 'outline' : 'default'} disabled={busy} onClick={() => press(action)}>{stopActionLabel(action, stop.kind)}</Button>)}
    {form === 'confirm' && <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
      <p className="text-sm font-semibold">{stop.kind === 'pickup' ? 'Carga recebida nesta parada' : 'Carga entregue nesta parada'}</p>
      <p className="text-xs text-muted-foreground">Previsto: {formatKg(stop.planned_weight_kg)}{stop.planned_volumes != null ? ` · ${stop.planned_volumes} volume(s)` : ''}</p>
      <Input aria-label="Peso efetivo (kg)" placeholder="Peso efetivo (kg)" type="number" min="0" inputMode="decimal" value={weight} onChange={e => setWeight(e.target.value)} />
      <Input aria-label="Volumes efetivos" placeholder="Quantidade de volumes" type="number" min="0" step="1" inputMode="numeric" value={volumes} onChange={e => setVolumes(e.target.value)} />
      {delivery && <Input aria-label="Nome de quem recebeu" placeholder="Nome de quem recebeu" value={receiver} onChange={e => setReceiver(e.target.value)} />}
      {delivery && <Input aria-label="Documento de quem recebeu" placeholder="Documento de quem recebeu (opcional)" value={document} onChange={e => setDocument(e.target.value)} />}
      {differs && <Textarea aria-label="Divergência" placeholder="A quantidade difere do previsto. Descreva a divergência." rows={2} value={note} onChange={e => setNote(e.target.value)} />}
      <Button type="button" className="w-full" disabled={busy} onClick={() => void run('confirm', { actual_weight_kg: weight || null, actual_volumes: volumes || null, receiver_name: receiver, receiver_document: document, divergence_note: note })}>Confirmar quantidades</Button>
    </div>}
    {form === 'divergence' && <div className="space-y-3 rounded-xl border border-border bg-surface-2 p-3">
      <Textarea aria-label="Descrição da divergência" placeholder="Descreva a divergência encontrada nesta parada" rows={3} value={note} onChange={e => setNote(e.target.value)} />
      <Button type="button" className="w-full" disabled={busy} onClick={() => void run('divergence', { divergence_note: note })}>Registrar divergência</Button>
    </div>}
    {atPlace && <div className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-sm font-semibold">Comprovantes da parada {stop.sequence}</p>
      <EvidencePhotoPicker stage={delivery ? 'delivery' : 'pickup'} orderId={stop.order_id} items={photos} onChange={setPhotos} disabled={busy} stop={{ id: stop.id, categories: stopPhotoCategories(stop.kind) }} />
      {photos.length > 0 && <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => { setBusy(true); void sendPhotos().then(() => toast.success('Comprovantes enviados.')).catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Não foi possível enviar.')).finally(() => setBusy(false)); }}>Enviar {photos.length} comprovante(s)</Button>}
      {stopHasCargo(stop.kind) && <p className="text-xs text-muted-foreground">Os comprovantes ficam guardados nesta parada e não substituem os anteriores.</p>}
    </div>}
  </div>;
}
