import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';

export type OrderStop = Tables<'order_stops'>;
export const orderStopsKey = (orderId: string) => ['order-stops', orderId] as const;

/** Stops the signed-in person may see (the database decides), kept current by live updates. */
export function useOrderStops(orderId: string | null | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: orderStopsKey(orderId ?? ''),
    enabled: Boolean(orderId),
    queryFn: async (): Promise<OrderStop[]> => {
      const { data, error } = await supabase.from('order_stops').select('*').eq('order_id', orderId ?? '').order('sequence');
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!orderId) return;
    const channel = supabase.channel(`order-stops-${orderId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_stops', filter: `order_id=eq.${orderId}` },
        () => void queryClient.invalidateQueries({ queryKey: orderStopsKey(orderId) }))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [orderId, queryClient]);
  return query;
}
