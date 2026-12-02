export interface GpsDiagnostic { id: string; capturedAt: string; sentAt: string | null; serverAt: string | null; mapAt: string; renderMs: number | null; receiveClock: number }
let rows: GpsDiagnostic[] = [];
let serverOffset = 0;
const listeners = new Set<() => void>();
export function calibrateMapClock(serverAt: string, before: number, after: number) { const time = Date.parse(serverAt); if (Number.isFinite(time)) serverOffset = time - (before + after) / 2; }
export function receiveGpsDiagnostic(id: string, capturedAt: string, sentAt: string | null, serverAt: string | null) {
  if (rows.some(row => row.id === id)) return;
  rows = [{ id, capturedAt, sentAt, serverAt, mapAt: new Date(Date.now() + serverOffset).toISOString(), renderMs: null, receiveClock: performance.now() }, ...rows].slice(0, 100);
  for (const listener of listeners) listener();
}
export function renderedGpsDiagnostic(id: string) {
  if (!rows.some(row => row.id === id && row.renderMs === null)) return;
  rows = rows.map(row => row.id === id && row.renderMs === null ? { ...row, renderMs: Math.max(0, performance.now() - row.receiveClock) } : row);
  for (const listener of listeners) listener();
}
export const diagnosticSnapshot = () => rows;
const empty: GpsDiagnostic[] = [];
export const diagnosticServerSnapshot = () => empty;
export function subscribeDiagnostics(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }