import { z } from "zod";
import { reservationLocked, reservationState, type ReservationState } from "@/lib/reservations";

const text = z.string().nullish().transform((value) => value ?? null);
const amount = z.union([z.number(), z.string()]).nullish()
  .transform((value) => (value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value)));

/** One reservation as public.reservation_card returns it: only fields the driver may see. */
export const reservationCardSchema = z.object({
  id: z.string(),
  code: text,
  status: z.string(),
  offer_id: text,
  offer_status: text,
  value: amount,
  pickup_window_start: text,
  delivery_window_start: text,
  delivery_window_end: text,
  origin_address: text, origin_number: text, origin_neighborhood: text, origin_city: text, origin_state: text,
  destination_address: text, destination_number: text, destination_neighborhood: text, destination_city: text, destination_state: text,
  required_vehicle_type: text, required_body_type: text,
  cargo_product: text, cargo_description: text, cargo_type: text,
  cargo_weight_kg: amount, distance_km: amount,
  start_release_at: text, early_start_at: text, rescheduled_at: text,
});
export type ReservationCard = z.infer<typeof reservationCardSchema>;

const myReservationsSchema = z.object({
  server_now: z.string(),
  late_tolerance_minutes: z.number().int().min(0).default(15),
  accepted: z.array(reservationCardSchema).default([]),
  available: z.array(reservationCardSchema).default([]),
});
export type MyReservations = z.infer<typeof myReservationsSchema>;

/** Validates the answer of get_my_reservations; an unexpected shape is an error, never an empty list. */
export function parseMyReservations(raw: unknown): MyReservations {
  const parsed = myReservationsSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Não foi possível ler as reservas.");
  return parsed.data;
}

/** Difference between the server clock and this device, so the lock never follows the phone's clock. */
export function serverClockOffset(serverNow: string, receivedAt: number): number {
  const server = Date.parse(serverNow);
  return Number.isFinite(server) ? server - receivedAt : 0;
}

export interface ReservationView {
  state: ReservationState;
  /** Accepted by this driver and not started yet: the INICIAR FRETE button applies. */
  canStart: boolean;
  locked: boolean;
}
export function reservationView(card: ReservationCard, driverId: string, now: number, toleranceMinutes: number): ReservationView {
  const accepted = !card.offer_id;
  const facts = { schedule_mode: "scheduled", status: card.status, driver_id: accepted ? driverId : null,
    pickup_window_start: card.pickup_window_start, start_release_at: card.start_release_at };
  const state = reservationState(facts, now, toleranceMinutes) ?? "confirmed";
  const waiting = accepted && (state === "confirmed" || state === "released" || (state === "late" && card.status === "driver_assigned"));
  return { state, canStart: waiting, locked: waiting && reservationLocked(facts, now) };
}

/** "2 dias e 3 h", "3 h 20 min", "12 min"; null once the moment has passed. */
export function countdownLabel(target: string | null, now: number): string | null {
  const at = target ? Date.parse(target) : NaN;
  if (!Number.isFinite(at) || at <= now) return null;
  const minutes = Math.ceil((at - now) / 60_000);
  if (minutes < 60) return minutes <= 1 ? "menos de 1 min" : `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `${days} ${days === 1 ? "dia" : "dias"}${rest ? ` e ${rest} h` : ""}`;
}

export function placeLabel(city: string | null, state: string | null): string {
  return [city, state].filter(Boolean).join("/") || "Não informado";
}
export function addressLabel(address: string | null, number: string | null, neighborhood: string | null): string {
  // Full addresses already carry the number and the neighbourhood; never repeat them.
  const base = address?.trim() ?? "";
  const missing = (part: string | null) => Boolean(part?.trim()) && !base.toLowerCase().includes(part!.trim().toLowerCase());
  const street = [base, missing(number) ? number : null].filter(Boolean).join(", ");
  return [street, missing(neighborhood) ? neighborhood : null].filter(Boolean).join(" · ") || "Endereço não informado";
}
