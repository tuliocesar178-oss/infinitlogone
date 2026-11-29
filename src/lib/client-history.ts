/** Completed records remain historical even after operational soft deletion. */
export const CLIENT_HISTORY_FILTER = "deleted_at.is.null,status.in.(delivered,finalized)";

export function isClientHistoryOrder(order: { status: string }): boolean {
  return order.status === "delivered" || order.status === "finalized";
}

export type HistoryStatusFilter = 'all' | 'active' | 'finalized' | 'delivered' | 'cancelled';
export const HISTORY_PAGE_SIZE = 25;
const CLOSED = ['delivered', 'finalized', 'cancelled'];

/** Status restriction for each history tab; "all" never restricts to active freights. */
export function historyStatusRule(filter: HistoryStatusFilter): { op: 'in' | 'not_in'; values: string[] } | null {
  if (filter === 'all') return null;
  if (filter === 'active') return { op: 'not_in', values: CLOSED };
  return { op: 'in', values: [filter] };
}

/** Inclusive page range for progressive loading, newest first. */
export function historyRange(page: number, size = HISTORY_PAGE_SIZE): [number, number] {
  return [page * size, page * size + size - 1];
}

/** Escapes PostgREST ilike wildcards in a typed freight code. */
export function codeSearchPattern(term: string): string | null {
  const clean = term.trim().replace(/[%_,()*\\]/g, '');
  return clean ? `%${clean}%` : null;
}