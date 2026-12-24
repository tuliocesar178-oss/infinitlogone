/**
 * Shape and display rules of the freight offer shown to a driver. The database
 * (get_driver_offer / accept_freight_offer) is the authority for compatibility;
 * the helpers here only decide what the screen shows and enables.
 */
export type CheckResult = 'match' | 'mismatch' | 'unknown';
export type RequirementLevel = 'mandatory' | 'preferred';
export type RequirementKey = 'vehicle_type' | 'axles' | 'body_type' | 'capacity';

export interface VehicleCheck {
  key: RequirementKey;
  level: RequirementLevel;
  result: CheckResult;
  required: string;
  actual: string | null;
}

export interface OfferVehicle {
  id: string;
  plate: string | null;
  vehicle_type: string | null;
  brand: string | null;
  model: string | null;
  body_type: string | null;
  axles: number | null;
  capacity_kg: number | null;
  is_current: boolean;
  compatibility: { has_vehicle: boolean; blocked: boolean; checks: VehicleCheck[] };
}

export interface DriverOfferOrder {
  id: string; code: string; client_name: string | null; priority: string | null;
  /** 'scheduled' marks a reservation: accepted now, started only on the scheduled date. */
  schedule_mode?: string | null;
  origin_address: string | null; origin_number: string | null; origin_neighborhood: string | null;
  origin_city: string | null; origin_state: string | null; origin_zip: string | null;
  origin_lat: number | null; origin_lng: number | null;
  destination_address: string | null; destination_number: string | null; destination_neighborhood: string | null;
  destination_city: string | null; destination_state: string | null; destination_zip: string | null;
  destination_lat: number | null; destination_lng: number | null;
  distance_km: number | null; estimated_minutes: number | null; estimated_tolls: number | null;
  pickup_window_start: string | null; pickup_window_end: string | null;
  delivery_window_start: string | null; delivery_window_end: string | null;
  pickup_franchise_minutes: number | null; delivery_franchise_minutes: number | null;
  pickup_reference: string | null; delivery_reference: string | null;
  pickup_dock: string | null; pickup_gate: string | null; delivery_dock: string | null; delivery_gate: string | null;
  pickup_instructions: string | null; delivery_instructions: string | null;
  pickup_contact_name: string | null; pickup_phone: string | null; pickup_whatsapp: string | null;
  delivery_contact_name: string | null; delivery_phone: string | null; delivery_whatsapp: string | null;
  required_vehicle_type: string | null; required_body_type: string | null;
  required_axles: number | null; required_capacity_kg: number | null;
  special_requirements: string | null; helpers_required: boolean | null; helpers_count: number | null;
  tracking_required: boolean | null;
  cargo_product: string | null; cargo_description: string | null; cargo_type: string | null;
  cargo_weight_kg: number | null; cargo_volume_m3: number | null; volumes: number | null;
  cargo_dimensions: string | null; cargo_package_type: string | null; operation_type: string | null;
  notes: string | null; invoice_number: string | null; cte_number: string | null; mdfe_number: string | null;
}

export interface DriverOffer {
  offer: {
    id: string; status: string; offered_price: number; created_at: string;
    vehicle_id: string | null; exception_reason: string | null; exception_at: string | null;
  };
  available: boolean;
  order: DriverOfferOrder;
  payment: { pf_code: string | null; method: string | null; term: string | null; notes: string | null } | null;
  requirements: VehicleCheck[];
  vehicles: OfferVehicle[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The RPC returns null for offers that are not the driver's; anything malformed is treated the same. */
export function parseDriverOffer(value: unknown): DriverOffer | null {
  if (!isRecord(value) || !isRecord(value['offer']) || !isRecord(value['order'])) return null;
  if (typeof value['offer']['id'] !== 'string' || typeof value['order']['id'] !== 'string') return null;
  return {
    ...(value as unknown as DriverOffer),
    available: value['available'] === true,
    requirements: Array.isArray(value['requirements']) ? (value['requirements'] as VehicleCheck[]) : [],
    vehicles: Array.isArray(value['vehicles']) ? (value['vehicles'] as OfferVehicle[]) : [],
    payment: isRecord(value['payment']) ? (value['payment'] as DriverOffer['payment']) : null,
  };
}

export const REQUIREMENT_LABELS: Record<RequirementKey, string> = {
  vehicle_type: 'Categoria do veículo',
  axles: 'Quantidade de eixos',
  body_type: 'Tipo de carroceria',
  capacity: 'Capacidade mínima de carga',
};
export const LEVEL_LABELS: Record<RequirementLevel, string> = { mandatory: 'OBRIGATÓRIO', preferred: 'PREFERENCIAL' };

export function formatWeight(kg: number | null | undefined): string | null {
  const value = Number(kg);
  if (kg == null || !Number.isFinite(value) || value <= 0) return null;
  const kilos = `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`;
  return value >= 1000 ? `${(value / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} t (${kilos})` : kilos;
}

export function formatMinutes(minutes: number | null | undefined): string | null {
  const value = Math.round(Number(minutes));
  if (minutes == null || !Number.isFinite(value) || value <= 0) return null;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  if (hours === 0) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

export function requirementValue(key: RequirementKey, raw: string | null): string {
  if (raw == null || raw === '') return 'Não informado';
  if (key === 'axles') return `${raw} eixos`;
  if (key === 'capacity') return formatWeight(Number(raw)) ?? raw;
  return raw;
}

/** Value per kilometre of the registered route only; never estimated when the distance is missing. */
export function pricePerKm(price: number, distanceKm: number | null | undefined): number | null {
  const km = Number(distanceKm);
  if (!Number.isFinite(price) || price <= 0 || distanceKm == null || !Number.isFinite(km) || km <= 0) return null;
  return Math.round((price / km) * 100) / 100;
}

export function fullAddress(parts: {
  address: string | null; number: string | null; neighborhood: string | null; city: string | null; state: string | null;
}): string | null {
  const street = (parts.address ?? '').trim();
  const number = (parts.number ?? '').trim();
  const withNumber = number && street && !street.includes(number) ? `${street}, ${number}` : street;
  const cityState = [parts.city, parts.state].map((item) => (item ?? '').trim()).filter(Boolean).join('/');
  const extra = [parts.neighborhood, cityState].map((item) => (item ?? '').trim())
    .filter((item) => item && !withNumber.includes(item));
  return [withNumber, ...extra].filter(Boolean).join(' · ') || null;
}

/** Prefers the vehicle already chosen, then the driver's current one, then the first that is not blocked. */
export function defaultVehicleId(vehicles: OfferVehicle[], chosen: string | null): string | null {
  if (chosen && vehicles.some((vehicle) => vehicle.id === chosen)) return chosen;
  const usable = vehicles.filter((vehicle) => !vehicle.compatibility.blocked);
  return (usable.find((vehicle) => vehicle.is_current) ?? usable[0] ?? vehicles[0])?.id ?? null;
}

export type AcceptBlock = 'unavailable' | 'negotiating' | 'incompatible' | 'unconfirmed';
export type AcceptWarning = 'no_vehicle' | 'unverified' | 'exception';

export interface AcceptState { canAccept: boolean; block: AcceptBlock | null; warning: AcceptWarning | null }

export function acceptState(input: {
  available: boolean; status: string; vehicles: OfferVehicle[]; vehicleId: string | null;
  acknowledged: boolean; hasException: boolean;
}): AcceptState {
  const vehicle = input.vehicles.find((item) => item.id === input.vehicleId) ?? null;
  const blocked = vehicle?.compatibility.blocked === true;
  const warning: AcceptWarning | null = blocked && input.hasException ? 'exception'
    : !vehicle ? 'no_vehicle'
    : vehicle.compatibility.checks.some((check) => check.result === 'unknown') ? 'unverified' : null;
  const block: AcceptBlock | null = !input.available ? 'unavailable'
    : input.status === 'negotiating' ? 'negotiating'
    : blocked && !input.hasException ? 'incompatible'
    : !input.acknowledged ? 'unconfirmed' : null;
  return { canAccept: block === null, block, warning };
}

export function acceptFailureMessage(reason: string | undefined): string {
  if (reason === 'already_assigned') return 'Este frete já foi aceito por outro motorista.';
  if (reason === 'vehicle_incompatible') return 'O veículo não atende a um requisito obrigatório deste frete.';
  if (reason === 'vehicle_not_allowed') return 'Este veículo não está vinculado ao seu cadastro.';
  return 'Esta oferta não está mais disponível.';
}

/** Essentials the driver would see as "Não informado"; shown to the team before publishing. */
export function offerEssentialsMissing(form: {
  cargo_product: string; cargo_description: string; cargo_type: string; cargo_weight_kg: string;
  pickup_date: string; delivery_date: string; req_vehicle_type: string;
}): string[] {
  const missing: string[] = [];
  if (!form.req_vehicle_type.trim()) missing.push('tipo de veículo');
  if (![form.cargo_product, form.cargo_description, form.cargo_type].some((value) => value.trim())) missing.push('produto transportado');
  if (!(Number(form.cargo_weight_kg) > 0)) missing.push('peso da carga');
  if (!form.pickup_date.trim()) missing.push('data de coleta');
  if (!form.delivery_date.trim()) missing.push('data de entrega');
  return missing;
}
