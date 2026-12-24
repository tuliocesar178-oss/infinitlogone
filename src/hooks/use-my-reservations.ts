import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseMyReservations, serverClockOffset } from "@/lib/driver-reservations";

export const myReservationsKey = (userId: string) => ["driver-reservations", userId] as const;

/** Reservations of the signed-in driver, with a clock that follows the server and never the phone. */
export function useMyReservations(userId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    enabled: Boolean(userId),
    queryKey: myReservationsKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_reservations");
      if (error) throw new Error("Não foi possível carregar as reservas. Verifique a internet e tente de novo.");
      return parseMyReservations(data);
    },
    refetchInterval: 30_000,
    // A copy kept on the phone may be older than a reschedule or a start: always confirm with the server.
    staleTime: 0,
    refetchOnMount: "always",
  });

  // Reschedules, early releases and reassignments by the team must appear without a manual refresh.
  useEffect(() => {
    if (!userId) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: myReservationsKey(userId) });
    const channel = supabase
      .channel(`driver-reservations-${userId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `driver_id=eq.${userId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "freight_offers", filter: `driver_id=eq.${userId}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [userId, queryClient]);

  const offset = query.data ? serverClockOffset(query.data.server_now, query.dataUpdatedAt) : 0;
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  return { query, now: tick + offset };
}
