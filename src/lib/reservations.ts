import { z } from "zod";

/** Official operation timezone: every reservation date shown or compared uses it. */
export const RESERVATION_TIME_ZONE = "America/Sao_Paulo";

export type ScheduleMode = "immediate" | "scheduled";
export type ReleaseMode = "day_start" | "lead" | "at_time";

/** Minimal freight facts every reservation rule needs. */
export interface ReservationFacts {
  schedule_mode?: string | null;
  status: string;
  driver_id?: string | null;
  pickup_window_start?: string | null;
  start_release_at?: string | null;
  early_start_at?: string | null;
  reservation_rescheduled_at?: string | null;
  deleted_at?: string | null;
}

export type ReservationState =
  | "available"   // published, waiting for a driver
  | "confirmed"   // accepted, start still locked
  | "released"    // start allowed, driver has not started yet
  | "late"        // past the limit without starting or without reaching the pickup
  | "in_progress" // driver started
  | "done"
  | "cancelled";

export const RESERVATION_STATE_LABEL: Record<ReservationState, string> = {
  available: "Reserva disponível",
  confirmed: "Reserva confirmada",
  released: "Liberada para iniciar",
  late: "Atraso na reserva",
  in_progress: "Reserva em execução",
  done: "Reserva concluída",
  cancelled: "Reserva cancelada",
};

/** Statuses before the driver starts; mirrors public.reservation_status_started in the database. */
const NOT_STARTED = ["planning", "created", "preparing", "awaiting_driver", "negotiating", "driver_assigned"];
const BEFORE_PICKUP = ["en_route_pickup", "in_transit_to_pickup", "near_pickup", "arriving_pickup"];
const DONE = ["delivered", "finalized", "completed"];

function time(value?: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isReservation(order: Pick<ReservationFacts, "schedule_mode">): boolean {
  return order.schedule_mode === "scheduled";
}

/** A reservation the driver has not started: never an executing freight, never tracked. */
export function reservationNotStarted(order: ReservationFacts): boolean {
  return isReservation(order) && NOT_STARTED.includes(order.status);
}

/** Start is locked until the release moment; a missing release date stays locked. */
export function reservationLocked(order: ReservationFacts, now: number): boolean {
  if (!reservationNotStarted(order)) return false;
  const release = time(order.start_release_at);
  return release == null || now < release;
}

export function reservationState(order: ReservationFacts, now: number, toleranceMinutes: number): ReservationState | null {
  if (!isReservation(order)) return null;
  if (order.status === "cancelled") return "cancelled";
  if (DONE.includes(order.status)) return "done";
  const pickup = time(order.pickup_window_start);
  const overdue = pickup != null && now > pickup + toleranceMinutes * 60_000;
  if (NOT_STARTED.includes(order.status)) {
    if (!order.driver_id) return "available";
    if (overdue) return "late";
    return reservationLocked(order, now) ? "confirmed" : "released";
  }
  if (BEFORE_PICKUP.includes(order.status) && overdue) return "late";
  return "in_progress";
}

/** Driver assigned, limit passed and the freight was never started. */
export function reservationDriverAbsent(order: ReservationFacts, now: number, toleranceMinutes: number): boolean {
  return reservationState(order, now, toleranceMinutes) === "late" && NOT_STARTED.includes(order.status);
}

function parts(value: string | number | Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: RESERVATION_TIME_ZONE, ...options }).format(new Date(value));
}
/** DD/MM/AAAA in Brasília time, whatever the device timezone is. */
export function brasiliaDate(value?: string | null): string {
  return time(value) == null ? "Não informado" : parts(value as string, { day: "2-digit", month: "2-digit", year: "numeric" });
}
/** HH:MM in Brasília time, whatever the device timezone is. */
export function brasiliaTime(value?: string | null): string {
  return time(value) == null ? "" : parts(value as string, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
export function brasiliaDateTime(value?: string | null): string {
  return time(value) == null ? "Não informado" : `${brasiliaDate(value)} às ${brasiliaTime(value)}`;
}
/** YYYY-MM-DD of the Brasília calendar day. */
export function brasiliaDay(value: string | number | Date): string {
  return new Date(value).toLocaleDateString("en-CA", { timeZone: RESERVATION_TIME_ZONE });
}
/** True when the device clock is not in Brasília time, so the screen must say which time it shows. */
export function deviceOutsideBrasilia(now = new Date()): boolean {
  const local = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
  const zone = new Intl.DateTimeFormat("en-CA", { timeZone: RESERVATION_TIME_ZONE, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(now).reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {});
  return local !== `${Number(zone["year"])}-${Number(zone["month"]) - 1}-${Number(zone["day"])}-${Number(zone["hour"])}-${Number(zone["minute"])}`;
}

/** Exact message required when the driver tries to start before the scheduled date. */
export function reservationLockMessage(pickup?: string | null): string {
  if (time(pickup) == null) return "Este frete está reservado e ainda não tem data de coleta definida. A operação só pode ser iniciada na data programada.";
  return `Este frete está reservado para o dia ${brasiliaDate(pickup)} às ${brasiliaTime(pickup)}. Você poderá iniciar a operação somente na data programada. A reserva já está confirmada e disponível em Minhas Reservas.`;
}
/** Database refusals of the reservation rule already carry the user-facing sentence. */
export function isReservationLockError(message?: string | null): boolean {
  return Boolean(message && message.includes("Este frete está reservado"));
}

/** Combines a date and time typed for the operation as Brasília wall-clock time. */
export function brasiliaInstant(date: string, hour: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(hour)) return null;
  const guess = Date.parse(`${date}T${hour}:00Z`);
  if (!Number.isFinite(guess)) return null;
  // Offset of Brasília at that instant; two passes cover historic daylight-saving changes.
  let instant = guess;
  for (let i = 0; i < 2; i++) {
    const shown = Date.parse(`${brasiliaDay(instant)}T${parts(instant, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}:00Z`);
    instant += guess - shown;
  }
  return new Date(instant).toISOString();
}
/** Date and time inputs (Brasília) for an existing instant. */
export function brasiliaInputs(value?: string | null): { date: string; hour: string } {
  if (time(value) == null) return { date: "", hour: "" };
  return { date: brasiliaDay(value as string), hour: brasiliaTime(value) };
}

export interface ReservationFormFacts {
  scheduleMode: string;
  pickupDate: string; pickupTime: string;
  deliveryDate: string; deliveryTime: string;
  originAddress: string; destinationAddress: string;
}
/** Fields a reservation must have before it is published. */
export function reservationFormError(f: ReservationFormFacts, now?: number): string | null {
  if (f.scheduleMode !== "scheduled") return null;
  if (!f.pickupDate) return "Frete agendado: informe a data da coleta.";
  if (!f.pickupTime) return "Frete agendado: informe o horário previsto da coleta.";
  if (!f.deliveryDate || !f.deliveryTime) return "Frete agendado: informe a data e o horário de entrega previstos.";
  if (!f.originAddress.trim()) return "Frete agendado: informe o endereço de coleta.";
  if (!f.destinationAddress.trim()) return "Frete agendado: informe o destino.";
  if (`${f.deliveryDate}T${f.deliveryTime}` < `${f.pickupDate}T${f.pickupTime}`) return "Frete agendado: a entrega prevista não pode ser anterior à coleta.";
  const pickup = brasiliaInstant(f.pickupDate, f.pickupTime);
  if (!pickup) return "Frete agendado: data ou horário da coleta inválido.";
  if (now != null && Date.parse(pickup) <= now) return "Frete agendado: a coleta precisa estar em data e horário futuros.";
  return null;
}
/** A pickup on a later Brasília day than today is a reservation by nature. */
export function pickupSuggestsReservation(pickupDate: string, now: number): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(pickupDate) && pickupDate > brasiliaDay(now);
}

export const reservationRulesSchema = z.object({
  reminder_minutes: z.array(z.number().int().min(5).max(10080)).max(6).default([1440, 120, 30]),
  notify_at_time: z.boolean().default(true),
  late_tolerance_minutes: z.number().int().min(0).max(720).default(15),
  release_mode: z.enum(["day_start", "lead", "at_time"]).default("day_start"),
  release_lead_minutes: z.number().int().min(15).max(1440).default(120),
});
export type ReservationRules = z.infer<typeof reservationRulesSchema>;
export const DEFAULT_RESERVATION_RULES: ReservationRules = reservationRulesSchema.parse({});
export function parseReservationRules(raw: unknown): ReservationRules {
  const parsed = reservationRulesSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_RESERVATION_RULES;
}
/** Moment the start should unlock, for display only: the server decides the real release. Never before the pickup day. */
export function releasePreview(pickup: string | null | undefined, rules: Pick<ReservationRules, "release_mode" | "release_lead_minutes">): string | null {
  const at = time(pickup);
  if (at == null) return null;
  if (rules.release_mode === "at_time") return new Date(at).toISOString();
  const dayStart = time(brasiliaInstant(brasiliaDay(at), "00:00")) ?? at;
  return new Date(rules.release_mode === "lead" ? Math.max(dayStart, at - rules.release_lead_minutes * 60_000) : dayStart).toISOString();
}
/** Labels of the audited reservation events shown in the freight history. */
export const RESERVATION_EVENT_LABEL: Record<string, string> = {
  reservation_rescheduled: "Reserva reagendada",
  reservation_early_start_allowed: "Início antecipado liberado",
  reservation_reassigned: "Reserva reatribuída",
  reservation_late: "Atraso na reserva",
  reservation_mode_changed: "Tipo de agendamento alterado",
};
export const RELEASE_MODE_LABEL: Record<ReleaseMode, string> = {
  day_start: "Desde a 0h do dia da coleta",
  lead: "Algumas horas antes da coleta",
  at_time: "Só no horário da coleta",
};
export function reminderLabel(minutes: number): string {
  if (minutes % 1440 === 0) return minutes === 1440 ? "24 horas antes" : `${minutes / 1440} dias antes`;
  if (minutes % 60 === 0) return minutes === 60 ? "1 hora antes" : `${minutes / 60} horas antes`;
  return `${minutes} minutos antes`;
}

export type ReservationIndicatorKey = "future" | "today" | "confirmed" | "awaiting_start" | "in_progress" | "late" | "absent" | "rescheduled";
export const RESERVATION_INDICATORS: { key: ReservationIndicatorKey; label: string }[] = [
  { key: "future", label: "Reservas futuras" },
  { key: "today", label: "Reservas para hoje" },
  { key: "confirmed", label: "Reservas confirmadas" },
  { key: "awaiting_start", label: "Aguardando início" },
  { key: "in_progress", label: "Em execução" },
  { key: "late", label: "Reservas atrasadas" },
  { key: "absent", label: "Motorista ausente" },
  { key: "rescheduled", label: "Reagendadas" },
];
/** Open reservations of the operation, grouped for the panel indicators. */
export function reservationGroups<T extends ReservationFacts>(orders: readonly T[], now: number, toleranceMinutes: number): Record<ReservationIndicatorKey, T[]> {
  const groups: Record<ReservationIndicatorKey, T[]> = { future: [], today: [], confirmed: [], awaiting_start: [], in_progress: [], late: [], absent: [], rescheduled: [] };
  const today = brasiliaDay(now);
  for (const order of orders) {
    if (order.deleted_at) continue;
    const state = reservationState(order, now, toleranceMinutes);
    if (!state || state === "done" || state === "cancelled") continue;
    const day = time(order.pickup_window_start) == null ? null : brasiliaDay(order.pickup_window_start as string);
    if (day && day > today) groups.future.push(order);
    if (day === today) groups.today.push(order);
    if (state === "confirmed" || state === "released") groups.confirmed.push(order);
    if (state === "released") groups.awaiting_start.push(order);
    if (state === "in_progress") groups.in_progress.push(order);
    if (state === "late") groups.late.push(order);
    if (reservationDriverAbsent(order, now, toleranceMinutes)) groups.absent.push(order);
    if (order.reservation_rescheduled_at) groups.rescheduled.push(order);
  }
  return groups;
}
