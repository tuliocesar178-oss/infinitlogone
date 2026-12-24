import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { parseReservationRules } from '@/lib/reservations';

export const RESERVATION_RULES_KEY = ['reservation-rules'] as const;

/** Reservation rules as the server applies them; malformed values fall back to the defaults. */
export function useReservationRules() {
  return useQuery({
    queryKey: RESERVATION_RULES_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('reservation_rules');
      if (error) throw new Error('Não foi possível consultar as regras de reserva.');
      return parseReservationRules(data);
    },
    staleTime: 60_000,
  });
}
