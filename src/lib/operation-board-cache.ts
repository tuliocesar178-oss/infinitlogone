import type { DehydratedState } from "@tanstack/react-query";
import { DEFAULT_MONITORING } from "@/lib/operation-board-monitor";
import type { getOperationBoard } from "@/lib/operation-board.functions";

export type OperationBoardData = Awaited<ReturnType<typeof getOperationBoard>>;
export type StoredOperationBoardData = Partial<OperationBoardData>;

/**
 * Completes fields added after a snapshot was saved on the device. Empty
 * collections are safe until the network read replaces the snapshot.
 */
export function normalizeOperationBoard(data: StoredOperationBoardData): OperationBoardData {
  return {
    ...data,
    orders: data.orders ?? [],
    incidents: data.incidents ?? [],
    detected: data.detected ?? [],
    settings: data.settings ?? DEFAULT_MONITORING,
    fleet: data.fleet ?? [],
    pendingOfferOrderIds: data.pendingOfferOrderIds ?? [],
    staff: data.staff ?? [],
    isAdmin: data.isAdmin ?? false,
    updatedAt: data.updatedAt ?? new Date(0).toISOString(),
  };
}

/** Migrates only the operation-board query inside the offline snapshot. */
export function normalizeOperationBoardCache(state: DehydratedState): DehydratedState {
  return {
    ...state,
    queries: state.queries.map((query) => {
      if (query.queryKey.length !== 1 || query.queryKey[0] !== "operation-board") return query;
      const data = query.state.data;
      const stored = data && typeof data === "object" && !Array.isArray(data) ? data as StoredOperationBoardData : {};
      return { ...query, state: { ...query.state, data: normalizeOperationBoard(stored) } };
    }),
  };
}
