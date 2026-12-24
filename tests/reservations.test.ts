import { describe, expect, it } from "vitest";
import {
  brasiliaDate, brasiliaInstant, brasiliaTime, isReservationLockError, parseReservationRules, pickupSuggestsReservation,
  releasePreview, reservationFormError, reservationGroups, reservationLocked, reservationLockMessage, reservationNotStarted, reservationState,
  type ReservationFacts,
} from "@/lib/reservations";

// Reservation for 10/01/2027 at 14:00 in Brasília, released at 00:00 of that day.
const pickup = "2027-01-10T17:00:00.000Z";
const release = "2027-01-10T03:00:00.000Z";
const at = (iso: string) => Date.parse(iso);
const accepted: ReservationFacts = { schedule_mode: "scheduled", status: "driver_assigned", driver_id: "d1", pickup_window_start: pickup, start_release_at: release };

describe("reservas de frete", () => {
  it("bloqueia o início antes da data agendada e libera no dia", () => {
    expect(reservationLocked(accepted, at("2027-01-09T20:00:00Z"))).toBe(true);
    expect(reservationState(accepted, at("2027-01-09T20:00:00Z"), 15)).toBe("confirmed");
    expect(reservationLocked(accepted, at("2027-01-10T03:00:00Z"))).toBe(false);
    expect(reservationState(accepted, at("2027-01-10T12:00:00Z"), 15)).toBe("released");
  });
  it("mantém bloqueada a reserva sem data de liberação", () => {
    expect(reservationLocked({ ...accepted, start_release_at: null }, at("2030-01-01T00:00:00Z"))).toBe(true);
  });
  it("não trata frete imediato como reserva, mesmo com coleta futura", () => {
    const immediate = { ...accepted, schedule_mode: "immediate", start_release_at: null };
    expect(reservationLocked(immediate, at("2027-01-01T00:00:00Z"))).toBe(false);
    expect(reservationNotStarted(immediate)).toBe(false);
    expect(reservationState(immediate, at("2027-01-01T00:00:00Z"), 15)).toBeNull();
  });
  it("não mostra a reserva aceita como frete em execução antes de o motorista iniciar", () => {
    expect(reservationNotStarted(accepted)).toBe(true);
    expect(reservationNotStarted({ ...accepted, status: "en_route_pickup" })).toBe(false);
    expect(reservationState({ ...accepted, status: "in_transit" }, at("2027-01-10T19:00:00Z"), 15)).toBe("in_progress");
  });
  it("usa a mensagem exigida, com data e hora de Brasília em qualquer fuso do aparelho", () => {
    expect(reservationLockMessage(pickup)).toBe("Este frete está reservado para o dia 10/01/2027 às 14:00. Você poderá iniciar a operação somente na data programada. A reserva já está confirmada e disponível em Minhas Reservas.");
    // 23:30 in Brasília is already the next day in UTC and in Lisbon; the reservation day stays the 10th.
    expect(brasiliaDate("2027-01-11T02:30:00Z")).toBe("10/01/2027");
    expect(brasiliaTime("2027-01-11T02:30:00Z")).toBe("23:30");
    expect(isReservationLockError("Este frete está reservado para o dia 10/01/2027 às 14:00.")).toBe(true);
    expect(isReservationLockError("Erro de rede")).toBe(false);
  });
  it("marca atraso depois da tolerância, sem iniciar ou sem chegar à coleta", () => {
    expect(reservationState(accepted, at("2027-01-10T17:15:00Z"), 15)).toBe("released");
    expect(reservationState(accepted, at("2027-01-10T17:16:00Z"), 15)).toBe("late");
    expect(reservationState({ ...accepted, status: "en_route_pickup" }, at("2027-01-10T17:16:00Z"), 15)).toBe("late");
    expect(reservationState({ ...accepted, status: "at_pickup" }, at("2027-01-10T17:16:00Z"), 15)).toBe("in_progress");
  });
  it("agrupa os indicadores do painel operacional", () => {
    const now = at("2027-01-10T17:30:00Z");
    const groups = reservationGroups([
      { ...accepted, pickup_window_start: "2027-01-12T15:00:00Z", start_release_at: "2027-01-12T03:00:00Z" },
      { ...accepted, pickup_window_start: "2027-01-10T22:00:00Z" },
      accepted,
      { ...accepted, status: "en_route_pickup" },
      { ...accepted, status: "in_transit", reservation_rescheduled_at: "2027-01-09T10:00:00Z" },
      { ...accepted, status: "delivered" },
      { ...accepted, schedule_mode: "immediate" },
      { ...accepted, driver_id: null, status: "awaiting_driver", pickup_window_start: "2027-01-12T15:00:00Z" },
    ], now, 15);
    expect(Object.fromEntries(Object.entries(groups).map(([key, list]) => [key, list.length]))).toEqual({
      future: 2, today: 4, confirmed: 2, awaiting_start: 1, in_progress: 1, late: 2, absent: 1, rescheduled: 1,
    });
  });
  it("exige os campos do frete agendado no cadastro", () => {
    const base = { scheduleMode: "scheduled", pickupDate: "2027-01-10", pickupTime: "14:00", deliveryDate: "2027-01-11", deliveryTime: "09:00", originAddress: "Rua A", destinationAddress: "Rua B" };
    expect(reservationFormError(base)).toBeNull();
    expect(reservationFormError({ ...base, pickupTime: "" })).toContain("horário previsto da coleta");
    expect(reservationFormError({ ...base, deliveryDate: "" })).toContain("entrega previstos");
    expect(reservationFormError({ ...base, deliveryDate: "2027-01-09" })).toContain("anterior à coleta");
    expect(reservationFormError({ ...base, scheduleMode: "immediate", pickupDate: "" })).toBeNull();
  });
  it("identifica como agendado o frete com coleta em outro dia de Brasília", () => {
    const now = at("2027-01-10T02:00:00Z"); // still 09/01 at 23:00 in Brasília
    expect(pickupSuggestsReservation("2027-01-10", now)).toBe(true);
    expect(pickupSuggestsReservation("2027-01-09", now)).toBe(false);
  });
  it("converte data e hora digitadas para o horário de Brasília", () => {
    expect(brasiliaInstant("2027-01-10", "14:00")).toBe("2027-01-10T17:00:00.000Z");
    expect(brasiliaInstant("2027-01-10", "")).toBeNull();
  });
  it("mantém as regras padrão quando a configuração é inválida", () => {
    expect(parseReservationRules({ reminder_minutes: "x" })).toMatchObject({ reminder_minutes: [1440, 120, 30], late_tolerance_minutes: 15, release_mode: "day_start" });
    expect(parseReservationRules({ reminder_minutes: [60], late_tolerance_minutes: 30 })).toMatchObject({ reminder_minutes: [60], late_tolerance_minutes: 30 });
  });
});

describe("cadastro e operação de reservas", () => {
  const form = { scheduleMode: "scheduled", pickupDate: "2027-01-10", pickupTime: "08:00", deliveryDate: "2027-01-10", deliveryTime: "18:00", originAddress: "Rua A", destinationAddress: "Rua B" };
  it("recusa reserva com coleta no passado e aceita coleta futura", () => {
    expect(reservationFormError(form, Date.parse("2027-01-10T10:59:59Z"))).toBeNull(); // coleta às 08:00 de Brasília
    expect(reservationFormError(form, Date.parse("2027-01-10T11:00:00Z"))).toContain("futuros");
  });
  it("libera 2 horas antes da coleta, nunca antes do dia da coleta", () => {
    const lead = { release_mode: "lead" as const, release_lead_minutes: 120 };
    expect(releasePreview("2027-01-10T11:00:00Z", lead)).toBe("2027-01-10T09:00:00.000Z");
    expect(releasePreview("2027-01-10T04:00:00Z", lead)).toBe("2027-01-10T03:00:00.000Z"); // coleta 01:00 → 00:00 do dia
    expect(releasePreview("2027-01-10T11:00:00Z", { release_mode: "at_time", release_lead_minutes: 120 })).toBe("2027-01-10T11:00:00.000Z");
    expect(releasePreview(null, lead)).toBeNull();
  });
});
