import { createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { COMMERCIAL_ORDERS } from "@/lib/order-projections";
import { getClientIdentityIds } from "@/lib/client-identity.functions";
import { CLIENT_HISTORY_FILTER, HISTORY_PAGE_SIZE, codeSearchPattern, historyRange, historyStatusRule } from "@/lib/client-history";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { HistoryFilters, type HistoryFilterState } from "@/components/client/history-filters";
import { HistoryRow, type HistoryOrder } from "@/components/client/history-row";

export const Route = createFileRoute("/_authenticated/client/fretes")({
  head: () => ({ meta: [{ title: "Histórico de fretes — INFINITLOG" }, { name: "description", content: "Histórico completo dos fretes do cliente na INFINITLOG VAPT VUPT, com filtros por situação, obra e período." }, { property: "og:title", content: "Histórico de fretes — INFINITLOG" }, { property: "og:description", content: "Fretes em andamento, entregues, concluídos e cancelados do cliente." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: ClientOrdersList,
});

const COLUMNS = "id,code,tracking_code,status,created_at,pickup_window_start,completed_at,delivery_window_end,origin_address,destination_address,cargo_product,cargo_description,recorded_distance_km,distance_km,client_amount,price,deleted_at,work_id,driver:drivers!orders_driver_id_fkey(full_name),vehicle:vehicles(plate,model)";

function ClientOrdersList() {
  const [filters, setFilters] = useState<HistoryFilterState>({ status: "all", from: "", to: "", workId: "", code: "" });
  const deferred = useDeferredValue(filters);
  const ids = useQuery({ queryKey: ["client-identity-ids"], queryFn: () => getClientIdentityIds(), staleTime: 300_000 });
  const works = useQuery({
    queryKey: ["client-history-works", ids.data], enabled: !!ids.data?.length,
    queryFn: async () => {
      const r = await supabase.from("works").select("id,name").in("client_id", ids.data!).order("name");
      if (r.error) throw r.error;
      return r.data ?? [];
    },
  });
  const orders = useInfiniteQuery({
    queryKey: ["client-orders", ids.data, deferred], enabled: !!ids.data, initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      if (!ids.data?.length) return [] as HistoryOrder[];
      // RLS still limits rows to the signed-in client's linked registrations.
      let q = supabase.from(COMMERCIAL_ORDERS).select(COLUMNS).in("client_id", ids.data).or(CLIENT_HISTORY_FILTER);
      const rule = historyStatusRule(deferred.status);
      if (rule?.op === "in") q = q.in("status", rule.values as never);
      if (rule?.op === "not_in") q = q.not("status", "in", `(${rule.values.join(",")})`);
      if (deferred.workId) q = q.eq("work_id", deferred.workId);
      if (deferred.from) q = q.gte("created_at", `${deferred.from}T00:00:00-03:00`);
      if (deferred.to) q = q.lte("created_at", `${deferred.to}T23:59:59-03:00`);
      const pattern = codeSearchPattern(deferred.code);
      if (pattern) q = q.ilike("code", pattern);
      const [start, end] = historyRange(pageParam);
      const r = await q.order("created_at", { ascending: false }).range(start, end);
      if (r.error) throw r.error;
      const names = new Map((works.data ?? []).map(w => [w.id, w.name]));
      return (r.data ?? []).map((o: any) => ({ ...o, work: o.work_id && names.has(o.work_id) ? { name: names.get(o.work_id)! } : null })) as HistoryOrder[];
    },
    getNextPageParam: (last, all) => (last.length === HISTORY_PAGE_SIZE ? all.length : undefined),
  });
  const rows = orders.data?.pages.flat() ?? [];
  const error = ids.error ?? orders.error;

  return (
    <AppShell title="Histórico de fretes" subtitle="Todos os fretes vinculados ao seu cadastro">
      <div className="space-y-6 pb-10">
        <HistoryFilters value={filters} works={works.data ?? []} onChange={setFilters} />
        <div className="card-soft divide-y divide-border px-4">
          {error ? <p role="alert" className="py-10 text-center text-destructive">Não foi possível carregar o histórico: {error instanceof Error ? error.message : "tente novamente"}.</p>
            : ids.isPending || orders.isPending ? <p className="py-10 text-center text-muted-foreground">Carregando fretes…</p>
            : rows.length === 0 ? <p className="py-10 text-center text-muted-foreground">{ids.data?.length ? "Nenhum frete encontrado com estes filtros." : "Nenhum cadastro de cliente vinculado à sua conta."}</p>
            : rows.map(o => <HistoryRow key={o.id} o={o} />)}
        </div>
        {orders.hasNextPage && <div className="text-center"><Button variant="outline" disabled={orders.isFetchingNextPage} onClick={() => orders.fetchNextPage()}>{orders.isFetchingNextPage ? "Carregando…" : "Carregar fretes mais antigos"}</Button></div>}
      </div>
    </AppShell>
  );
}
