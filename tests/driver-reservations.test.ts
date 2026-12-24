import { describe, expect, it } from "vitest";
import { addressLabel, countdownLabel, parseMyReservations, reservationView, serverClockOffset } from "@/lib/driver-reservations";

// Coleta em 10/01/2027 às 14:00 (Brasília); início liberado 2 horas antes.
const pickup = "2027-01-10T17:00:00.000Z";
const release = "2027-01-10T15:00:00.000Z";
const at = (iso: string) => Date.parse(iso);
const raw = {
  server_now: "2027-01-09T12:00:00.000Z", late_tolerance_minutes: 15,
  accepted: [{ id: "o1", code: "PED-1", status: "driver_assigned", offer_id: null, value: "1800.50", pickup_window_start: pickup, start_release_at: release }],
  available: [{ id: "o2", code: "PED-2", status: "awaiting_driver", offer_id: "f1", offer_status: "pending", value: 900, pickup_window_start: pickup, start_release_at: release }],
};

describe("Minhas Reservas do motorista", () => {
  const data = parseMyReservations(raw);
  const accepted = data.accepted[0]!;
  const available = data.available[0]!;

  it("mantém INICIAR FRETE bloqueado antes da liberação e libera no horário", () => {
    expect(reservationView(accepted, "d1", at("2027-01-09T12:00:00Z"), 15)).toEqual({ state: "confirmed", canStart: true, locked: true });
    expect(reservationView(accepted, "d1", at("2027-01-10T14:59:00Z"), 15).locked).toBe(true);
    expect(reservationView(accepted, "d1", at("2027-01-10T15:00:00Z"), 15)).toEqual({ state: "released", canStart: true, locked: false });
  });
  it("mostra atraso sem bloquear o início depois do limite", () => {
    expect(reservationView(accepted, "d1", at("2027-01-10T17:16:00Z"), 15)).toEqual({ state: "late", canStart: true, locked: false });
  });
  it("não oferece iniciar uma reserva ainda não aceita nem uma já iniciada", () => {
    expect(reservationView(available, "d1", at("2027-01-10T16:00:00Z"), 15)).toMatchObject({ state: "available", canStart: false, locked: false });
    expect(reservationView({ ...accepted, status: "en_route_pickup" }, "d1", at("2027-01-10T16:00:00Z"), 15)).toMatchObject({ state: "in_progress", canStart: false });
  });
  it("segue o relógio do servidor, não o do celular", () => {
    // Celular adiantado em um dia: o horário do servidor continua antes da liberação.
    const phone = at("2027-01-10T16:00:00Z");
    const now = phone + serverClockOffset("2027-01-09T16:00:00.000Z", phone);
    expect(reservationView(accepted, "d1", now, 15).locked).toBe(true);
  });
  it("lê valores e recusa resposta fora do formato", () => {
    expect(accepted.value).toBe(1800.5);
    expect(accepted.origin_city).toBeNull();
    expect(() => parseMyReservations({ accepted: [] })).toThrow();
  });
  it("não repete número e bairro que já estão no endereço", () => {
    expect(addressLabel("Rua A, 135, Centro, Campinas/SP", "135", "Centro")).toBe("Rua A, 135, Centro, Campinas/SP");
    expect(addressLabel("Rua A", "135", "Centro")).toBe("Rua A, 135 · Centro");
    expect(addressLabel(null, null, null)).toBe("Endereço não informado");
  });
  it("mostra quanto falta para a liberação", () => {
    expect(countdownLabel(release, at("2027-01-08T12:00:00Z"))).toBe("2 dias e 3 h");
    expect(countdownLabel(release, at("2027-01-10T11:40:00Z"))).toBe("3 h 20 min");
    expect(countdownLabel(release, at("2027-01-10T14:48:00Z"))).toBe("12 min");
    expect(countdownLabel(release, at("2027-01-10T15:00:00Z"))).toBeNull();
  });
});
