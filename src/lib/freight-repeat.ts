import { z } from 'zod';
import { addressSchema, emptyAddress, type FreightAddress } from '@/lib/addresses/model';
import { EMPTY_FREIGHT_FORM, type FreightForm } from '@/lib/freight-form-model';
import type { Tables } from '@/integrations/supabase/types';

/**
 * Reuse rules for "Repetir frete" and "Fretes fixos".
 * A reused freight is only a prefilled form: nothing is written until the team saves,
 * and operational data of the source (driver, status, dates, documents, history) never travels.
 */

/** Dates and windows must always be typed again for the new freight. */
export const DATE_FIELDS = ['pickup_date', 'pickup_time', 'pickup_end_time', 'delivery_date', 'delivery_time', 'delivery_end_time'] as const satisfies readonly (keyof FreightForm)[];
/** Fiscal and order identifiers belong to the previous operation. */
export const OPERATION_DOCUMENT_FIELDS = ['invoice_number', 'cte_number', 'mdfe_number', 'order_number'] as const satisfies readonly (keyof FreightForm)[];
const NEVER_REUSED: ReadonlySet<string> = new Set([...DATE_FIELDS, ...OPERATION_DOCUMENT_FIELDS]);

export interface FreightSource { kind: 'repeat' | 'template'; id: string; label: string }
export const freightSourceSchema = z.object({ kind: z.enum(['repeat', 'template']), id: z.string().uuid(), label: z.string().max(200) });

export interface ReusableFreight {
  form: FreightForm;
  addresses: { origin: FreightAddress; destination: FreightAddress };
  clientId: string;
  workId: string;
}
export const templateDataSchema = z.object({
  form: z.record(z.string()),
  addresses: z.object({ origin: addressSchema, destination: addressSchema }),
  clientId: z.string(),
  workId: z.string(),
});
export type FreightTemplateData = z.infer<typeof templateDataSchema>;

export type RepeatSourceOrder = Partial<Tables<'orders'>>;

const text = (value: unknown): string => (value == null ? '' : String(value));

/** Drops every field that must not survive a reuse, whatever the caller passed in. */
export function stripNonReusable(form: Record<string, string>): FreightForm {
  const result = { ...EMPTY_FREIGHT_FORM };
  for (const field of Object.keys(result) as (keyof FreightForm)[]) {
    const value = form[field];
    if (typeof value === 'string' && !NEVER_REUSED.has(field)) result[field] = value;
  }
  return result;
}

function endpointAddress(order: RepeatSourceOrder, type: 'origin' | 'destination'): FreightAddress {
  const details = addressSchema.safeParse(order[`${type}_location_details`]);
  if (details.success) return details.data;
  // Legacy freights have no structured address: coordinates are kept only as an approximate
  // point, so the team must confirm the location again before a route is accepted.
  const lat = order[`${type}_lat`] ?? null;
  const lng = order[`${type}_lng`] ?? null;
  return {
    ...emptyAddress,
    street: text(order[`${type}_address`]),
    number: text(order[`${type}_number`]),
    neighborhood: text(order[`${type}_neighborhood`]),
    city: text(order[`${type}_city`]),
    state: text(order[`${type}_state`]),
    zip: text(order[`${type}_zip`]),
    reference: text(type === 'origin' ? order.pickup_reference : order.delivery_reference),
    lat, lng,
    precision: lat != null && lng != null ? 'approximate' : 'unconfirmed',
  };
}

/** Maps a saved freight onto the creation form, copying only reusable registration data. */
export function orderToReusableFreight(order: RepeatSourceOrder): ReusableFreight {
  const origin = endpointAddress(order, 'origin');
  const destination = endpointAddress(order, 'destination');
  const coordinate = (value: number | null) => (value == null ? '' : String(value));
  const form = stripNonReusable({
    client_name: text(order.client_name), contact_name: text(order.contact_name), contact_phone: text(order.contact_phone),
    purchase_order: text(order.purchase_order),
    pickup_contact: text(order.pickup_contact_name), pickup_phone: text(order.pickup_phone), pickup_whatsapp: text(order.pickup_whatsapp),
    origin_address: origin.street, origin_number: origin.number, origin_neighborhood: origin.neighborhood,
    origin_city: origin.city, origin_state: origin.state, origin_zip: origin.zip,
    origin_lat: coordinate(origin.lat), origin_lng: coordinate(origin.lng),
    pickup_reference: origin.reference || text(order.pickup_reference), pickup_dock: text(order.pickup_dock), pickup_gate: text(order.pickup_gate),
    pickup_instructions: text(order.pickup_instructions), pickup_franchise_minutes: text(order.pickup_franchise_minutes),
    delivery_contact: text(order.delivery_contact_name), delivery_phone: text(order.delivery_phone), delivery_whatsapp: text(order.delivery_whatsapp),
    destination_address: destination.street, destination_number: destination.number, destination_neighborhood: destination.neighborhood,
    destination_city: destination.city, destination_state: destination.state, destination_zip: destination.zip,
    destination_lat: coordinate(destination.lat), destination_lng: coordinate(destination.lng),
    delivery_reference: destination.reference || text(order.delivery_reference), delivery_dock: text(order.delivery_dock), delivery_gate: text(order.delivery_gate),
    delivery_franchise_minutes: text(order.delivery_franchise_minutes),
    cargo_weight_kg: text(order.cargo_weight_kg), volumes: text(order.volumes), cargo_volume_m3: text(order.cargo_volume_m3),
    cargo_type: text(order.cargo_type), cargo_description: text(order.cargo_description), invoice_value: text(order.invoice_value),
    cargo_notes: text(order.notes), cargo_product: text(order.cargo_product), cargo_package_type: text(order.cargo_package_type),
    cargo_dimensions: text(order.cargo_dimensions), operation_type: text(order.operation_type),
    // Previous amounts are editable suggestions; the ANTT floor is always recalculated from current data.
    price: text(order.client_amount ?? order.price), driver_price: text(order.driver_amount),
    toll: text(order.estimated_tolls), fuel: text(order.fuel_cost), other_costs: text(order.other_costs),
    priority: text(order.priority) || EMPTY_FREIGHT_FORM.priority,
    req_vehicle_type: text(order.required_vehicle_type), req_body_type: text(order.required_body_type),
    req_capacity_kg: text(order.required_capacity_kg), req_axles: text(order.required_axles ?? order.antt_axles),
    helpers_required: order.helpers_required ? 'sim' : 'nao', helpers_count: text(order.helpers_count),
    tracking_required: order.tracking_required === false ? 'nao' : 'sim', special_requirements: text(order.special_requirements),
    preferred_requirements: Array.isArray(order.preferred_requirements) ? order.preferred_requirements.join(',') : '',
    antt_cargo_class: text(order.antt_cargo_class) || EMPTY_FREIGHT_FORM.antt_cargo_class,
    antt_contract_type: text(order.antt_contract_type) || EMPTY_FREIGHT_FORM.antt_contract_type,
    antt_high_performance: order.antt_high_performance ? 'sim' : 'nao',
  });
  return { form, addresses: { origin, destination }, clientId: text(order.client_id), workId: text(order.work_id) };
}

/** A fixed-freight model is a reusable configuration: same stripping rules as a repeat. */
export function toTemplateData(freight: { form: FreightForm; addresses: ReusableFreight['addresses']; clientId: string; workId: string }): FreightTemplateData {
  return { form: stripNonReusable(freight.form), addresses: freight.addresses, clientId: freight.clientId, workId: freight.workId };
}
export function templateToReusableFreight(data: unknown): ReusableFreight {
  const parsed = templateDataSchema.parse(data);
  return { form: stripNonReusable(parsed.form), addresses: parsed.addresses, clientId: parsed.clientId, workId: parsed.workId };
}
export function templateLabels(freight: Pick<ReusableFreight, 'form'>): { client_name: string | null; origin_label: string | null; destination_label: string | null } {
  const place = (city: string, state: string) => [city, state].filter(Boolean).join(' / ') || null;
  return {
    client_name: freight.form.client_name.trim() || null,
    origin_label: place(freight.form.origin_city, freight.form.origin_state),
    destination_label: place(freight.form.destination_city, freight.form.destination_state),
  };
}

const repeatedPayloadSchema = z.object({ source_order_id: z.string().uuid(), source_code: z.string().min(1) });
/** Reads the internal "created from" link written when a repeated freight is saved. */
export function repeatedFrom(events: ReadonlyArray<{ event_type: string; payload: unknown }>): { id: string; code: string } | null {
  for (const event of events) {
    if (event.event_type !== 'order_repeated') continue;
    const payload = repeatedPayloadSchema.safeParse(event.payload);
    if (payload.success) return { id: payload.data.source_order_id, code: payload.data.source_code };
  }
  return null;
}
