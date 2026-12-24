import { z } from 'zod';
import { addressSchema, addressError, emptyAddress, fullAddress, type FreightAddress } from '@/lib/addresses/model';
import { brasiliaInstant } from '@/lib/reservations';
import type { DriverPhotoCategory } from '@/lib/driver-photo-categories';

/** Multi-stop freights: the freight keeps its initial pickup and final destination; stops sit between them. */
export const STOP_KINDS = ['pickup', 'partial_unload', 'final_delivery', 'operational'] as const;
export type StopKind = (typeof STOP_KINDS)[number];
export type StopStatus = 'pending' | 'en_route' | 'arrived' | 'working' | 'confirmed' | 'done' | 'skipped';
export const MAX_STOPS = 20;

export const STOP_KIND_LABEL: Record<StopKind, string> = {
  pickup: 'Ponto de coleta adicional', partial_unload: 'Ponto de descarga parcial',
  final_delivery: 'Ponto de entrega final', operational: 'Parada operacional',
};
export const STOP_KIND_SHORT: Record<StopKind, string> = {
  pickup: 'Coleta adicional', partial_unload: 'Descarga parcial', final_delivery: 'Entrega final', operational: 'Parada operacional',
};
export const STOP_STATUS_LABEL: Record<StopStatus, string> = {
  pending: 'Pendente', en_route: 'A caminho', arrived: 'No local', working: 'Em andamento',
  confirmed: 'Carga confirmada', done: 'Concluída', skipped: 'Encerrada pela equipe',
};
export function isStopKind(value: unknown): value is StopKind { return typeof value === 'string' && (STOP_KINDS as readonly string[]).includes(value); }
export function stopKindLabel(kind: string): string { return isStopKind(kind) ? STOP_KIND_SHORT[kind] : 'Parada'; }
export function stopStatusLabel(status: string): string { return (STOP_STATUS_LABEL as Record<string, string>)[status] ?? status; }
export const stopHasCargo = (kind: string): boolean => kind !== 'operational';
export const stopIsDelivery = (kind: string): boolean => kind === 'partial_unload' || kind === 'final_delivery';
export const stopClosed = (status: string): boolean => status === 'done' || status === 'skipped';

// ---- Registration form -------------------------------------------------------------------
export const stopDraftSchema = z.object({
  id: z.string().uuid(), kind: z.enum(STOP_KINDS), clientId: z.string(), company: z.string(), place: z.string(),
  address: addressSchema, contact: z.string(), phone: z.string(), date: z.string(), time: z.string(),
  notes: z.string(), volumes: z.string(), weight: z.string(), materials: z.string(),
});
export type StopDraft = z.infer<typeof stopDraftSchema>;
export function emptyStop(id: string, kind: StopKind = 'partial_unload'): StopDraft {
  return { id, kind, clientId: '', company: '', place: '', address: { ...emptyAddress }, contact: '', phone: '', date: '', time: '', notes: '', volumes: '', weight: '', materials: '' };
}
export function parseAmount(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
export function stopTitle(stop: { place?: string | null; company?: string | null; city?: string | null }): string {
  return stop.place?.trim() || stop.company?.trim() || stop.city?.trim() || 'Local não informado';
}
/** Coordinates are never invented: a stop without a confirmed point blocks the route. */
export function stopDraftError(stop: StopDraft, index: number): string | null {
  const label = `Parada ${index + 1}`;
  const problem = addressError(stop.address);
  if (problem) return `${label}: ${problem}`;
  if (stop.weight.trim() && parseAmount(stop.weight) === null) return `${label}: peso inválido.`;
  if (stop.volumes.trim() && (parseAmount(stop.volumes) === null || !Number.isInteger(parseAmount(stop.volumes)))) return `${label}: quantidade de volumes inválida.`;
  if (stop.date && !/^\d{4}-\d{2}-\d{2}$/.test(stop.date)) return `${label}: data prevista inválida.`;
  if (stop.time && !stop.date) return `${label}: informe a data prevista junto com o horário.`;
  return null;
}
export interface StopsFormFacts { stops: StopDraft[]; sequenceConfirmed: boolean; }
export function stopsFormError(facts: StopsFormFacts): string | null {
  if (!facts.stops.length) return null;
  if (facts.stops.length > MAX_STOPS) return `Limite de ${MAX_STOPS} paradas por frete.`;
  for (const [index, stop] of facts.stops.entries()) { const problem = stopDraftError(stop, index); if (problem) return problem; }
  if (!facts.sequenceConfirmed) return 'Confirme a sequência da rota antes de salvar o frete.';
  return null;
}
/** Item sent to save_order_stops; the array position is the sequence. Times are typed in Brasília time. */
export function stopPayload(stop: StopDraft) {
  const cargo = stopHasCargo(stop.kind);
  const a: FreightAddress = stop.address;
  const confirmed = a.precision !== 'unconfirmed';
  return {
    id: stop.id, kind: stop.kind, client_id: stopIsDelivery(stop.kind) && stop.clientId ? stop.clientId : null,
    company_name: stop.company, place_name: stop.place, zip: a.zip, street: a.street, number: a.noNumber ? 's/n' : a.number,
    complement: a.complement, neighborhood: a.neighborhood, city: a.city, state: a.state, reference: a.reference, address: fullAddress(a),
    lat: confirmed ? a.lat : null, lng: confirmed ? a.lng : null, location_details: a,
    contact_name: stop.contact, contact_phone: stop.phone,
    planned_at: stop.date ? brasiliaInstant(stop.date, stop.time || '00:00') : null, notes: stop.notes,
    planned_volumes: cargo ? parseAmount(stop.volumes) : null, planned_weight_kg: cargo ? parseAmount(stop.weight) : null,
    materials: cargo ? stop.materials : '',
  };
}
export function moveStop<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  if (item === undefined) return list;
  next.splice(target, 0, item);
  return next;
}
export function stopWaypoints(stops: { lat: number | null; lng: number | null }[]): { lat: number; lng: number }[] | null {
  const points: { lat: number; lng: number }[] = [];
  for (const stop of stops) { if (stop.lat == null || stop.lng == null) return null; points.push({ lat: stop.lat, lng: stop.lng }); }
  return points;
}

// ---- Fractioned cargo ----------------------------------------------------------------------
export interface CargoStop { kind: string; weight: number | null; volumes: number | null; }
export interface CargoRow { weightAfter: number | null; volumesAfter: number | null; over: boolean; }
export interface CargoPlan { rows: CargoRow[]; finalWeight: number | null; finalVolumes: number | null; over: boolean; warnings: string[]; }
function step(balance: number | null, kind: string, amount: number | null): number | null {
  if (!stopHasCargo(kind) || amount == null) return balance;
  if (kind === 'pickup') return (balance ?? 0) + amount;
  return balance == null ? null : balance - amount;
}
/** Balance after each stop: pickups add, unloads subtract; what is left goes to the final destination. */
export function cargoPlan(initialWeight: number | null, initialVolumes: number | null, stops: CargoStop[]): CargoPlan {
  let weight = initialWeight, volumes = initialVolumes;
  const warnings: string[] = [];
  const rows = stops.map((stop, index) => {
    weight = step(weight, stop.kind, stop.weight); volumes = step(volumes, stop.kind, stop.volumes);
    const over = (weight != null && weight < 0) || (volumes != null && volumes < 0);
    if (over) warnings.push(`Parada ${index + 1}: a soma das descargas ultrapassa a quantidade carregada.`);
    return { weightAfter: weight, volumesAfter: volumes, over };
  });
  const unloads = stops.filter(stop => stopIsDelivery(stop.kind));
  if (initialWeight == null && unloads.some(stop => stop.weight != null) && !stops.some(stop => stop.kind === 'pickup' && stop.weight != null))
    warnings.push('Informe o peso total da carga para conferir o saldo das descargas.');
  return { rows, finalWeight: weight, finalVolumes: volumes, over: rows.some(row => row.over), warnings };
}

// ---- Operation -----------------------------------------------------------------------------
export interface StopState {
  id: string; sequence: number; kind: string; status: string; required: boolean;
  planned_weight_kg: number | null; planned_volumes: number | null; actual_weight_kg: number | null; actual_volumes: number | null;
}
export function sortedStops<T extends { sequence: number }>(stops: T[]): T[] { return [...stops].sort((a, b) => a.sequence - b.sequence); }
export function nextStop<T extends { sequence: number; status: string }>(stops: T[]): T | null { return sortedStops(stops).find(stop => !stopClosed(stop.status)) ?? null; }
export function stopProgress(stops: { status: string }[]) {
  const done = stops.filter(stop => stop.status === 'done').length, skipped = stops.filter(stop => stop.status === 'skipped').length;
  return { total: stops.length, done, skipped, pending: stops.length - done - skipped };
}
/** The final unloading and the delivery wait for every required stop (the database enforces the same rule). */
export function stopsBlockFinal(stops: { required: boolean; status: string }[]): boolean { return stops.some(stop => stop.required && !stopClosed(stop.status)); }
export function stopDivergence(stop: Pick<StopState, 'planned_weight_kg' | 'planned_volumes' | 'actual_weight_kg' | 'actual_volumes'>): boolean {
  return (stop.planned_weight_kg != null && stop.actual_weight_kg != null && Number(stop.planned_weight_kg) !== Number(stop.actual_weight_kg))
    || (stop.planned_volumes != null && stop.actual_volumes != null && stop.planned_volumes !== stop.actual_volumes);
}
/** Load still on the truck: only what was really confirmed at each stop counts. */
export function remainingLoad(initialWeight: number | null, stops: StopState[]): number | null {
  let balance = initialWeight;
  for (const stop of sortedStops(stops)) {
    if (stop.status !== 'done' && stop.status !== 'confirmed') continue;
    balance = step(balance, stop.kind, stop.actual_weight_kg ?? stop.planned_weight_kg);
  }
  return balance;
}
export type StopAction = 'start' | 'arrive' | 'begin' | 'confirm' | 'divergence' | 'finish';
/** Buttons the driver gets at each step; a stop is never finished without passing through its flow. */
export function driverStopActions(stop: { kind: string; status: string }): StopAction[] {
  const cargo = stopHasCargo(stop.kind);
  switch (stop.status) {
    case 'pending': return ['start'];
    case 'en_route': return ['arrive'];
    case 'arrived': return cargo ? ['begin', 'divergence'] : ['finish'];
    case 'working': return ['confirm', 'divergence'];
    case 'confirmed': return ['finish', 'divergence'];
    default: return [];
  }
}
export function stopActionLabel(action: StopAction, kind: string): string {
  const pickup = kind === 'pickup';
  switch (action) {
    case 'start': return 'INICIAR PARADA';
    case 'arrive': return 'Confirmar chegada';
    case 'begin': return pickup ? 'Iniciar coleta' : 'Iniciar descarga';
    case 'confirm': return pickup ? 'Confirmar carga recebida' : 'Confirmar carga entregue';
    case 'divergence': return 'Registrar divergência';
    case 'finish': return 'Finalizar parada';
  }
}
/** Statuses in which the driver can work on the stops: after the initial pickup, with the trip started. */
export const STOPS_OPEN_STATUSES = ['in_transit', 'near_destination', 'arriving_destination', 'at_destination'];
export const isStopsLockError = (message: string): boolean => message.startsWith('Paradas pendentes');

export function stopPhotoCategories(kind: string): DriverPhotoCategory[] {
  const arrival: DriverPhotoCategory = { value: 'parada_chegada', label: 'Fotos da chegada', kind: 'chegada_parada' };
  const invoice: DriverPhotoCategory = { value: 'parada_nota_fiscal', label: 'Nota fiscal', kind: 'foto_nf' };
  if (kind === 'operational') return [arrival];
  if (kind === 'pickup') return [arrival, { value: 'parada_carga_coletada', label: 'Carga coletada', kind: 'foto_carga' }, invoice];
  return [arrival,
    { value: 'parada_carga_antes', label: 'Carga antes da descarga', kind: 'carga_entrega' },
    { value: 'parada_descarga', label: 'Fotos da descarga', kind: 'foto_entrega' },
    { value: 'parada_materiais', label: 'Materiais entregues', kind: 'foto_entrega' },
    invoice,
    { value: 'parada_canhoto', label: 'Canhoto assinado', kind: 'canhoto' },
    { value: 'parada_comprovante', label: 'Comprovante de recebimento', kind: 'comprovante_recebimento' }];
}
export function stopFilePath(orderId: string, stopId: string, fileId: string, fileName: string): string {
  return `${orderId}/stops/${stopId}/${fileId}-${fileName.replace(/[^\w.\-]/g, '_')}`;
}
export function formatKg(value: number | null | undefined): string {
  return value == null ? 'Não informado' : `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`;
}

/** During the trip the navigation goes to the next open stop; the final destination comes after the last one. */
export function withNextStopTarget<T extends { status: string; destination_lat: number | null; destination_lng: number | null; destination_address: string }>(
  order: T, stops: { sequence: number; status: string; lat: number | null; lng: number | null; address: string | null; place_name: string | null }[]): T {
  if (!STOPS_OPEN_STATUSES.includes(order.status)) return order;
  const next = nextStop(stops);
  if (!next) return order;
  return { ...order, destination_lat: next.lat, destination_lng: next.lng, destination_address: next.address ?? next.place_name ?? `Parada ${next.sequence}` };
}

/** Brasília date and time of a stored instant, for the date/time inputs. */
function brasiliaParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}
export interface StopRow {
  id: string; kind: string; client_id: string | null; company_name: string | null; place_name: string | null; location_details: unknown;
  street: string | null; number: string | null; complement: string | null; neighborhood: string | null; city: string | null; state: string | null; zip: string | null; reference: string | null;
  lat: number | null; lng: number | null; contact_name: string | null; contact_phone: string | null; planned_at: string | null; notes: string | null;
  planned_volumes: number | null; planned_weight_kg: number | null; materials: string | null;
}
/** A saved stop back in the form shape, so the team edits and resends the whole sequence without losing data. */
export function stopDraftFromRow(row: StopRow): StopDraft {
  const stored = addressSchema.safeParse(row.location_details);
  const address: FreightAddress = stored.success ? stored.data : {
    ...emptyAddress, street: row.street ?? '', number: row.number === 's/n' ? '' : row.number ?? '', noNumber: row.number === 's/n', complement: row.complement ?? '',
    neighborhood: row.neighborhood ?? '', city: row.city ?? '', state: row.state ?? '', zip: row.zip ?? '', reference: row.reference ?? '',
    lat: row.lat, lng: row.lng, precision: row.lat != null && row.lng != null ? 'manual' : 'unconfirmed',
  };
  const { date, time } = brasiliaParts(row.planned_at);
  return {
    id: row.id, kind: isStopKind(row.kind) ? row.kind : 'operational', clientId: row.client_id ?? '', company: row.company_name ?? '', place: row.place_name ?? '',
    address, contact: row.contact_name ?? '', phone: row.contact_phone ?? '', date, time, notes: row.notes ?? '',
    volumes: row.planned_volumes != null ? String(row.planned_volumes) : '', weight: row.planned_weight_kg != null ? String(row.planned_weight_kg) : '', materials: row.materials ?? '',
  };
}
export const STOP_EVENT_LABEL: Record<string, string> = {
  stop_added: 'Parada criada', stop_authorized: 'Parada adicional autorizada', stop_edited: 'Parada editada', stop_address_changed: 'Endereço da parada alterado',
  stop_removed: 'Parada removida', sequence_changed: 'Sequência alterada', stop_start: 'Motorista iniciou a parada', stop_arrive: 'Chegada confirmada',
  stop_begin: 'Coleta ou descarga iniciada', stop_confirm: 'Carga confirmada', stop_divergence: 'Divergência registrada', stop_finish: 'Parada concluída',
  stop_adjusted: 'Quantidades ajustadas pela equipe', stop_skipped: 'Encerramento parcial autorizado',
};
/** Freight statuses in which a stop can still be removed: before the trip starts. */
export const STOPS_BEFORE_START = ['planning', 'created', 'preparing', 'awaiting_driver', 'negotiating', 'driver_assigned'];
