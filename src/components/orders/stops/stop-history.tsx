import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { STOP_EVENT_LABEL } from '@/lib/freight-stops';

export const stopHistoryKey = (orderId: string) => ['order-stop-history', orderId] as const;
const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;

/** Audit of the stops: who created, edited, reordered, authorized, adjusted or closed each one. Team only. */
export function StopHistory({ orderId }: { orderId: string }) {
  const query = useQuery({ queryKey: stopHistoryKey(orderId), queryFn: async () => {
    const { data, error } = await supabase.from('order_stop_events').select('id,event_type,actor_id,payload,created_at').eq('order_id', orderId).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    const ids = [...new Set((data ?? []).map(event => event.actor_id).filter((id): id is string => Boolean(id)))];
    const profiles = ids.length ? await supabase.from('profiles').select('id,full_name').in('id', ids) : { data: [], error: null };
    const names = new Map((profiles.data ?? []).map(profile => [profile.id, profile.full_name]));
    return (data ?? []).map(event => ({ ...event, actor: event.actor_id ? names.get(event.actor_id) ?? 'Usuário' : 'Sistema' }));
  }, staleTime: 0 });
  if (query.error) return <p role="alert" className="text-sm text-destructive">Não foi possível carregar o histórico das paradas.</p>;
  if (!query.data?.length) return null;
  return <details className="mt-4 border-t border-border pt-3">
    <summary className="cursor-pointer text-xs font-semibold uppercase tracking-widest text-muted-foreground">Histórico das paradas ({query.data.length})</summary>
    <ul className="mt-3 space-y-2">{query.data.map(event => {
      const payload = event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload) ? event.payload : {};
      const sequence = typeof payload['sequence'] === 'number' ? ` · Parada ${payload['sequence']}` : '';
      const detail = text(payload['reason']) ?? text(payload['divergence_note']);
      return <li key={event.id} className="text-sm">
        <p className="font-medium">{STOP_EVENT_LABEL[event.event_type] ?? event.event_type}{sequence}</p>
        <p className="text-xs text-muted-foreground">{event.actor} · {new Date(event.created_at).toLocaleString('pt-BR')}</p>
        {detail && <p className="break-words text-xs text-muted-foreground">Motivo: {detail}</p>}
      </li>;
    })}</ul>
  </details>;
}
