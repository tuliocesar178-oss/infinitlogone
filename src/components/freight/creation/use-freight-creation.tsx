import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useTestMode, readTestMode } from '@/lib/test-mode';
import { loadRegisteredClients } from '@/lib/registered-clients';
import { dispatchOrderToEligibleDrivers } from '@/lib/dispatch.functions';
import { EMPTY_FREIGHT_FORM, type FreightForm, type DistributionMode } from '@/lib/freight-form-model';
import { emptyAddress, fullAddress, addressError, addressSchema, type FreightAddress } from '@/lib/addresses/model';
import { fetchDrivingRoute } from '@/lib/tracking.functions';
import { buildFreightConfigurations, calculateConfigurationFloors, isBodyCompatible, type FreightVehicleConfiguration } from '@/lib/vehicle-antt';
import { calculateAnttFloorsByAxles } from '@/lib/antt';
import { calculateANTTMinimumFreight, brl, type AnttCalculation, type AnttContractType, type AnttOperationType } from '@/lib/antt';
import { trackingUrl } from '@/lib/order-status';
import { freightSourceSchema, type FreightSource } from '@/lib/freight-repeat';
import { loadFreightSource, saveFreightTemplate } from '@/lib/freight-templates';
import { freightPublicationError, shouldResumeFreightReadOnly } from '@/lib/freight-form-rules';
import { brasiliaInstant, reservationFormError } from '@/lib/reservations';
import type { Work } from '@/lib/work';
import { cargoPlan, parseAmount, stopDraftSchema, stopFilePath, stopPayload, stopsFormError, stopWaypoints, type StopDraft } from '@/lib/freight-stops';
import QRCode from 'qrcode';
import { toast } from 'sonner';

export interface FreightFile { id: string; file: File; kind: string; /** Stop the file belongs to, when it is not a document of the whole freight. */ stopId?: string; }
const BODY_TYPES = ['Caçamba', 'Grade baixa', 'Graneleiro', 'Plataforma', 'Prancha', 'Baú', 'Baú frigorífico', 'Baú refrigerado', 'Sider', 'Aberta', 'Frigorífica', 'Tanque', 'Basculante', 'Outra'];
const draftSchema = z.object({ form: z.record(z.string()), addresses: z.object({ origin: addressSchema, destination: addressSchema }), clientId: z.string(), workId: z.string(), vehicleKey: z.string().nullable(), orderId: z.string().uuid().nullable(), distribution: z.enum(['automatic','manual']), driverId: z.string(), source: freightSourceSchema.nullable().default(null), stops: z.array(stopDraftSchema).default([]), sequenceConfirmed: z.boolean().default(false) });
export interface FreightCreationOptions { repeatOrderId?: string; templateId?: string }
function num(value: string): number | null { if (!value.trim()) return null; const result = Number(value.replace(',', '.')); return Number.isFinite(result) ? result : null; }
function combineDateTime(date: string, time: string): string | null { if (!date) return null; const result = new Date(`${date}T${time || '00:00'}:00`); return Number.isNaN(result.getTime()) ? null : result.toISOString(); }

export function useFreightCreation(options: FreightCreationOptions = {}) {
  const mode = useTestMode();
  const [f, setF] = useState<FreightForm>(EMPTY_FREIGHT_FORM);
  const [files, setFiles] = useState<FreightFile[]>([]);
  const [distribution, setDistribution] = useState<DistributionMode>("automatic");
  const [driverId, setDriverId] = useState("");
  const savingRef = useRef(false);
  const orderIdRef = useRef<string | null>(null);
  const dispatch = useServerFn(dispatchOrderToEligibleDrivers);
  const [draftKey, setDraftKey] = useState("");
  const [source, setSource] = useState<FreightSource | null>(null);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [selectedVehicleKey, setSelectedVehicleKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedWorkId, setSelectedWorkId] = useState("");
  // Intermediate stops between the initial pickup and the final destination; a simple freight has none.
  const [stops, setStopList] = useState<StopDraft[]>([]);
  const [sequenceConfirmed, setSequenceConfirmed] = useState(false);
  /** Any change to the stops asks the team to confirm the sequence again. */
  function setStops(next: StopDraft[]) { setStopList(next); setSequenceConfirmed(false); }
  const clientsQuery = useQuery({ queryKey: ["freight-form-clients"], queryFn: loadRegisteredClients, staleTime: 60_000 });
  const clients = clientsQuery.data ?? [];
  const worksQuery = useQuery({
    queryKey: ["freight-form-works", selectedClientId],
    enabled: Boolean(selectedClientId),
    queryFn: async () => {
      const result = await supabase.from('works').select('*').eq('client_id', selectedClientId).in('status', ['active', 'paused']).order('name');
      if (result.error) throw result.error;
      return (result.data ?? []) as Work[];
    },
  });
  const works = worksQuery.data ?? [];
  const loadingWorks = worksQuery.isFetching;
  // ---- Reuse ("Repetir frete" / "Frete fixo"): prefill only; nothing is written until save ----
  const requested = options.repeatOrderId ? { kind: 'repeat' as const, id: options.repeatOrderId } : options.templateId ? { kind: 'template' as const, id: options.templateId } : null;
  const sourceQuery = useQuery({
    queryKey: ['freight-form-source', requested?.kind ?? 'none', requested?.id ?? ''],
    enabled: requested !== null,
    queryFn: () => { if (!requested) throw new Error('Origem não informada.'); return loadFreightSource(requested.kind, requested.id); },
    staleTime: Infinity, retry: 1,
  });
  // Each source is applied at most once per visit, so later edits or a saved model never get overwritten.
  const handledSourcesRef = useRef<Set<string>>(new Set());
  const navigate = useNavigate();
  const loadedSource = sourceQuery.data;
  useEffect(() => {
    // Wait for the tab draft restore (draftKey) so a reload keeps the team's edits of the same reuse.
    if (!draftKey || !loadedSource) return;
    const identity = `${loadedSource.source.kind}:${loadedSource.source.id}`;
    if (handledSourcesRef.current.has(identity)) return;
    handledSourcesRef.current.add(identity);
    if (source && `${source.kind}:${source.id}` === identity) return;
    orderIdRef.current = null; // the new freight is independent: never reuse a previous order id
    setF(loadedSource.freight.form);
    setAddressDetails(loadedSource.freight.addresses);
    setSelectedClientId(loadedSource.freight.clientId);
    setSelectedWorkId(loadedSource.freight.workId);
    setSelectedVehicleKey(null);
    setFiles([]);
    setStopList([]); setSequenceConfirmed(false); // stops are not copied from another freight or model
    setDistribution('automatic');
    setDriverId('');
    setSource(loadedSource.source);
  }, [draftKey, loadedSource, source]);

  async function saveTemplate(name: string, asNew: boolean) {
    if (templateSaving) return;
    setTemplateSaving(true);
    try {
      const existingId = !asNew && source?.kind === 'template' ? source.id : null;
      const id = await saveFreightTemplate(name, { form: f, addresses: { origin: addressValue('origin'), destination: addressValue('destination') }, clientId: selectedClientId, workId: selectedWorkId }, existingId);
      handledSourcesRef.current.add(`template:${id}`);
      setSource({ kind: 'template', id, label: name.trim() });
      // Keep the address in step with the model being edited, so a reload reopens the same one.
      void navigate({ to: '/ops/pedidos/novo', search: { fixo: id }, replace: true });
      toast.success(existingId ? 'Frete fixo atualizado.' : 'Frete fixo salvo.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível salvar o frete fixo.');
    } finally { setTemplateSaving(false); }
  }

  const [result, setResult] = useState<{
    id: string;
    code: string;
    tracking_code: string;
    qr: string;
  } | null>(null);

  useEffect(() => {
    if (!files.length || result) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [files.length, result]);

  const [addressDetails, setAddressDetails] = useState<{origin: FreightAddress; destination: FreightAddress}>({ origin: {...emptyAddress}, destination: {...emptyAddress} });
  function addressValue(type: 'origin'|'destination'): FreightAddress {
    const d=addressDetails[type];
    return {...d,street:f[`${type}_address`],number:f[`${type}_number`],city:f[`${type}_city`],state:f[`${type}_state`],zip:f[`${type}_zip`],neighborhood:f[`${type}_neighborhood`],reference:type==='origin'?f.pickup_reference:f.delivery_reference,lat:d.precision==='unconfirmed'?null:num(f[`${type}_lat`]),lng:d.precision==='unconfirmed'?null:num(f[`${type}_lng`])};
  }
  function updateAddress(type:'origin'|'destination', a:FreightAddress) {
    setAddressDetails(s=>({...s,[type]:a}));
    setF(s=>({...s,[`${type}_address`]:a.street,[`${type}_number`]:a.number,[`${type}_city`]:a.city,[`${type}_state`]:a.state,[`${type}_zip`]:a.zip,[`${type}_neighborhood`]:a.neighborhood,[`${type}_lat`]:a.lat==null?'':String(a.lat),[`${type}_lng`]:a.lng==null?'':String(a.lng),[type==='origin'?'pickup_reference':'delivery_reference']:a.reference}));
  }
  function set<K extends keyof FreightForm>(k: K, v: string) {
    if (k === "req_vehicle_type") setSelectedVehicleKey(null);
    setF((s) => ({ ...s, [k]: v }));
  }

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user) return;
      const key = `infinitlog:freight-form:v1:${data.user.id}`;
      try {
        const raw = sessionStorage.getItem(key);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          const draft = draftSchema.safeParse(parsed);
          if (draft.success) {
            const restored = { ...EMPTY_FREIGHT_FORM };
            for (const field of Object.keys(restored) as (keyof FreightForm)[]) {
              const value = draft.data.form[field];
              if (typeof value === 'string') restored[field] = value;
            }
            setF(restored);
            setAddressDetails(draft.data.addresses);
            setSelectedClientId(draft.data.clientId);
            setSelectedWorkId(draft.data.workId);
            setSelectedVehicleKey(draft.data.vehicleKey);
            orderIdRef.current = draft.data.orderId;
            setDistribution(draft.data.distribution);
            setDriverId(draft.data.driverId);
            setSource(draft.data.source);
            setStopList(draft.data.stops); setSequenceConfirmed(draft.data.sequenceConfirmed);
            setDraftSaved(true);
          }
        }
      } catch { /* Storage can be disabled; in-memory form remains available. */ }
      setDraftKey(key);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!draftKey || result) return;
    setDraftSaved(false);
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(draftKey, JSON.stringify({ form: f, addresses: addressDetails, clientId: selectedClientId, workId: selectedWorkId, vehicleKey: selectedVehicleKey, orderId: orderIdRef.current, distribution, driverId, source, stops, sequenceConfirmed }));
        setDraftSaved(true);
      } catch { setDraftSaved(false); }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [draftKey, f, addressDetails, selectedClientId, selectedWorkId, selectedVehicleKey, distribution, driverId, source, result, saving, stops, sequenceConfirmed]);

  function selectWork(workId: string) {
    setSelectedWorkId(workId);
    const work = works.find(item => item.id === workId);
    if (!work) return;
    const address: FreightAddress = { ...emptyAddress, street: work.address ?? '', number: work.number ?? '', complement: work.complement ?? '', neighborhood: work.neighborhood ?? '', city: work.city ?? '', state: work.state ?? '', zip: work.zip_code ?? '' };
    updateAddress('destination', address);
    setF(current => ({ ...current, delivery_contact: work.responsible_name ?? current.delivery_contact, delivery_phone: work.responsible_phone ?? current.delivery_phone, delivery_whatsapp: work.responsible_whatsapp ?? current.delivery_whatsapp }));
  }

  function handleClientSelect(clientId: string) {
    setSelectedClientId(clientId);
    setSelectedWorkId("");
    const client = clients.find(c => c.id === clientId);
    if (client) {
      setF(s => ({
        ...s,
        client_name: client.full_name || s.client_name,
        company: client.company_name || s.company,
        contact_name: client.full_name || s.contact_name,
        contact_phone: client.phone || s.contact_phone,
        contact_email: client.email || s.contact_email,
        client_notes: `CNPJ: ${client.cnpj || ""}\nWhatsApp: ${client.whatsapp || ""}`,
        origin_city: client.city || s.origin_city,
        origin_state: client.state || s.origin_state,
        origin_zip: client.zip_code || s.origin_zip,
        origin_neighborhood: client.neighborhood || s.origin_neighborhood,
        origin_number: client.address_number || s.origin_number,
      }));
    } else if (!clientId) {
      // Reset logic if needed, but usually we just leave it or clear if it was an explicit "unselect"
      setSelectedClientId("");
    }
  }

  const totalCost = ["driver_price", "toll", "fuel", "escort", "license", "other_costs"]
    .reduce((s, k) => s + (num(f[k as keyof FreightForm] as string) ?? 0), 0);
  const revenue = num(f.price) ?? 0;
  const profit = revenue - totalCost;
  const margin = revenue > 0 ? (profit / revenue) * 100 : 0;

  const origin = addressValue('origin');
  const destination = addressValue('destination');
  // The route follows the sequence of the stops; a stop without a confirmed point leaves the route pending.
  const via = stopWaypoints(stops.map(stop => stop.address.precision === 'unconfirmed' ? { lat: null, lng: null } : { lat: stop.address.lat, lng: stop.address.lng }));
  const routeReady = !addressError(origin) && !addressError(destination) && via !== null;
  const routeQuery = useQuery({
    queryKey: ['freight-confirmed-route', origin.lat, origin.lng, destination.lat, destination.lng, (via ?? []).map(point => `${point.lat},${point.lng}`).join(';')],
    enabled: routeReady,
    queryFn: () => fetchDrivingRoute({ data: { fromLat: Number(origin.lat), fromLng: Number(origin.lng), toLat: Number(destination.lat), toLng: Number(destination.lng), ...(via?.length ? { via } : {}) } }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const routeInfo = routeReady && routeQuery.data?.geometry && routeQuery.data.distance != null && routeQuery.data.duration != null
    ? { distance_km: routeQuery.data.distance, duration_minutes: routeQuery.data.duration, geometry: JSON.stringify(routeQuery.data.geometry) } : null;

  // ---- Cálculo do piso mínimo ANTT (coeficientes vindos da tabela vigente) ----
  const vehicleCatalog = useQuery({
    queryKey: ["freight-vehicle-configurations"],
    queryFn: async () => {
      const [vehicles, types] = await Promise.all([
        supabase.from("vehicles").select("id,vehicle_type,axles,capacity_kg,body_type").eq("active", true),
        supabase.from("vehicle_types").select("name").eq("active", true).order("name"),
      ]);
      if (vehicles.error) throw vehicles.error;
      if (types.error) throw types.error;
      const registered = vehicles.data ?? [];
      const names = types.data ?? [];
      // Type names have no axle metadata and cannot provide a price by themselves.
      return buildFreightConfigurations([...registered, ...names
        .filter((type) => !registered.some((vehicle) => vehicle.vehicle_type === type.name))
        .map((type) => ({ id: `type:${type.name}`, vehicle_type: type.name, axles: null, capacity_kg: null, body_type: null }))], true);
    },
    staleTime: 60_000,
  });
  const configurations = useMemo(() => vehicleCatalog.data ?? buildFreightConfigurations([], true), [vehicleCatalog.data]);
  // A reused freight carries the vehicle by name and axles; match it back to its card.
  const selectedBase = configurations.find((item) => item.key === selectedVehicleKey)
    ?? (selectedVehicleKey === null && f.req_vehicle_type ? configurations.find((item) => item.value === f.req_vehicle_type && item.axles === (Number(f.req_axles) || null)) : undefined);
  const selectedVehicle: FreightVehicleConfiguration | null = selectedBase && selectedBase.value === f.req_vehicle_type
    ? { ...selectedBase, axles: Number(f.req_axles) || null }
    : f.req_vehicle_type ? { key: "manual", label: f.req_vehicle_type, value: f.req_vehicle_type, axles: Number(f.req_axles) || null, capacity: num(f.req_capacity_kg), bodyTypes: [], registered: false, standardDefaults: false } : null;
  const anttDistance = routeInfo?.distance_km ?? 0;
  const anttAxles = Number(f.req_axles) || 0;
  const calculationInput = {
    distance_km: anttDistance, cargo_class: f.antt_cargo_class,
    contract_type: f.antt_contract_type as AnttContractType,
    high_performance: f.antt_high_performance === "sim",
    operation_type: f.antt_operation_type as AnttOperationType,
  };
  const comparisonConfigurations = useMemo(() => configurations.map((item) => item.key === selectedBase?.key && anttAxles
    ? { ...item, axles: anttAxles } : item), [configurations, selectedBase?.key, anttAxles]);
  const floors = useQuery({
    // Keyed by parameters only: a change yields a new key, so stale prices are never shown as current.
    queryKey: ["freight-configuration-floors", comparisonConfigurations.map((item) => `${item.key}:${item.axles ?? ""}`).join("|"), calculationInput],
    queryFn: () => calculateConfigurationFloors(comparisonConfigurations, calculationInput, calculateAnttFloorsByAxles),
    enabled: anttDistance > 0 && !!f.antt_cargo_class,
    staleTime: 30_000,
  });
  const selectedCalculation = useQuery({
    queryKey: ["freight-selected-antt", calculationInput, anttAxles],
    queryFn: () => calculateANTTMinimumFreight({ ...calculationInput, axles: anttAxles }),
    enabled: anttDistance > 0 && anttAxles > 0,
    staleTime: 30_000,
  });
  const cargoRequirements = { weightKg: num(f.cargo_weight_kg), bodyType: f.req_body_type };
  const anttMissing = [
    ...(anttDistance > 0 ? [] : ["origem e destino confirmados, com rota rodoviária válida"]),
    ...(f.antt_cargo_class ? [] : ["classificação da carga"]),
    ...(f.antt_operation_type ? [] : ["tipo de operação"]),
  ];
  const antt: AnttCalculation | null = anttDistance > 0 && anttAxles > 0 ? selectedCalculation.data ?? null : null;
  const anttLoading = selectedCalculation.isFetching;
  const bodyTypes = [...new Set([...BODY_TYPES, ...configurations.flatMap((item) => item.bodyTypes)])];
  function hasEffectiveConfiguration() { return !!selectedVehicle && Number.isInteger(anttAxles) && anttAxles > 0; }
  function selectVehicle(vehicle: FreightVehicleConfiguration) {
    setSelectedVehicleKey(vehicle.key);
    setF((current) => ({ ...current, req_vehicle_type: vehicle.value,
      req_axles: vehicle.axles ? String(vehicle.axles) : "",
      req_capacity_kg: vehicle.capacity ? String(vehicle.capacity) : current.req_capacity_kg,
    }));
  }

  const tolls = num(f.toll) ?? 0;
  const extraCosts = (num(f.fuel) ?? 0) + (num(f.escort) ?? 0) + (num(f.license) ?? 0) + (num(f.other_costs) ?? 0);
  const marginAmount = num(f.margin_amount) ?? 0;
  const negotiated = num(f.driver_price) ?? 0;
  const clientFreightValue = num(f.price) ?? 0;
  const suggestedValue = (antt?.minimum_freight ?? 0) + tolls + extraCosts + marginAmount;
  const belowFloor =
    !!antt?.applicable &&
    antt.minimum_freight !== null &&
    negotiated > 0 &&
    negotiated < antt.minimum_freight;

  const stopsCargo = cargoPlan(num(f.cargo_weight_kg), num(f.volumes), stops.map(stop => ({ kind: stop.kind, weight: parseAmount(stop.weight), volumes: parseAmount(stop.volumes) })));
  const selectedClient = clients.find(client => client.id === selectedClientId);
  const selectedWork = works.find(work => work.id === selectedWorkId);
  const driversQuery = useQuery({
    queryKey: ['dispatch-eligible-drivers'],
    queryFn: async () => {
      const response = await supabase.from('drivers').select('user_id,full_name,phone,availability').eq('approval_status', 'active').is('deleted_at', null).in('availability', ['disponivel', 'em_frete']);
      if (response.error) throw response.error;
      return response.data ?? [];
    },
    staleTime: 15_000,
  });

  async function save(publish: boolean) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const testMode = await readTestMode();
      const stopsProblem = stopsFormError({ stops, sequenceConfirmed });
      if (stopsProblem) throw new Error(stopsProblem);
      if (publish) {
        const problem = freightPublicationError({ testMode, clientName: f.client_name, workRequired: works.length > 0, workId: selectedWorkId, originError: addressError(origin), destinationError: addressError(destination), routeReady: Boolean(routeInfo), configurationReady: hasEffectiveConfiguration(), bodyCompatible: isBodyCompatible(selectedVehicle, f.req_body_type), calculationPending: selectedCalculation.isFetching, clientAmount: clientFreightValue, driverAmount: negotiated, applicableFloor: antt?.applicable ? antt.minimum_freight : null, mode: distribution, driverId, reservationError: reservationFormError({ scheduleMode: f.schedule_mode, pickupDate: f.pickup_date, pickupTime: f.pickup_time, deliveryDate: f.delivery_date, deliveryTime: f.delivery_time, originAddress: f.origin_address, destinationAddress: f.destination_address }, Date.now()) });
        if (problem) throw new Error(problem);
      } else if (!testMode) {
        for (const type of ['origin','destination'] as const) {
          const problem = addressError(addressValue(type));
          if (problem) throw new Error(`${type === 'origin' ? 'Coleta' : 'Entrega'}: ${problem}`);
        }
        if (!isBodyCompatible(selectedVehicle, f.req_body_type)) throw new Error('Escolha uma carroceria compatível.');
      }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const canOffer = publish && routeInfo !== null && negotiated > 0;
      const scheduled = f.schedule_mode === 'scheduled';
      // A reservation is typed in Brasília time whatever the computer timezone is.
      const when = (date: string, hour: string) => scheduled && date ? brasiliaInstant(date, hour || '00:00') : combineDateTime(date, hour);
      const payload = {
        schedule_mode: scheduled ? 'scheduled' : 'immediate',
        client_id: selectedClientId || null,
        work_id: selectedWorkId || null,
        recorded_distance_km: null,
        antt_applicable: antt?.applicable ?? null,
        antt_not_applicable_reason: antt?.not_applicable_reason ?? null,
        antt_cargo_class: f.antt_cargo_class || null,
        antt_axles: Number(f.req_axles) || null,
        antt_contract_type: f.antt_contract_type || null,
        antt_high_performance: f.antt_high_performance === "sim",
        antt_table: antt?.table ?? null,
        antt_ccd: antt?.ccd ?? null,
        antt_cc: antt?.cc ?? null,
        antt_distance_km: antt?.distance_km ?? routeInfo?.distance_km ?? null,
        antt_minimum_value: antt?.minimum_freight ?? null,
        antt_resolution: antt?.regulation ?? null,
        antt_effective_date: antt?.effective_from ?? null,
        antt_calculated_at: antt?.status === "ok" ? antt.calculation_date : null,
        antt_rate_table_id: antt?.rate_table_id ?? null,
        suggested_value: antt?.minimum_freight != null && suggestedValue > 0 ? suggestedValue : null,
        margin_amount: num(f.price) != null && num(f.driver_price) != null ? Math.round(((num(f.price) ?? 0) - (num(f.driver_price) ?? 0)) * 100) / 100 : null,
        client_name: f.client_name || null,
        contact_name: f.contact_name || null,
        contact_phone: f.contact_phone || null,
        origin_address: fullAddress(addressValue("origin")),
        origin_location_details: addressValue("origin"),
        origin_city: f.origin_city || null,
        origin_state: f.origin_state || null,
        origin_zip: f.origin_zip || null,
        origin_neighborhood: f.origin_neighborhood || null,
        origin_number: f.origin_number || null,
        origin_lat: num(f.origin_lat),
        origin_lng: num(f.origin_lng),
        destination_address: fullAddress(addressValue("destination")),
        destination_location_details: addressValue("destination"),
        destination_city: f.destination_city || null,
        destination_state: f.destination_state || null,
        destination_zip: f.destination_zip || null,
        destination_neighborhood: f.destination_neighborhood || null,
        destination_number: f.destination_number || null,
        destination_lat: num(f.destination_lat),
        destination_lng: num(f.destination_lng),
        pickup_reference: f.pickup_reference || null,
        pickup_dock: f.pickup_dock || null,
        pickup_gate: f.pickup_gate || null,
        pickup_instructions: f.pickup_instructions || null,
        delivery_reference: f.delivery_reference || null,
        delivery_dock: f.delivery_dock || null,
        delivery_gate: f.delivery_gate || null,
        cargo_description: f.cargo_description || null,
        cargo_weight_kg: num(f.cargo_weight_kg),
        cargo_volume_m3: num(f.cargo_volume_m3),
        cargo_value: num(f.invoice_value),
        cargo_value_declared: num(f.invoice_value),
        invoice_value: num(f.invoice_value),
        invoice_number: f.invoice_number || null,
        cte_number: f.cte_number || null,
        mdfe_number: f.mdfe_number || null,
        volumes: f.volumes ? Number(f.volumes) : null,
        cargo_type: f.cargo_type || null,
        price: num(f.price),
        pickup_window_start: when(f.pickup_date, f.pickup_time),
        pickup_window_end: when(f.pickup_date, f.pickup_end_time || f.pickup_time),
        delivery_window_start: when(f.delivery_date, f.delivery_time),
        delivery_window_end: when(f.delivery_date, f.delivery_end_time || f.delivery_time),
        pickup_franchise_minutes: f.pickup_franchise_minutes ? Number(f.pickup_franchise_minutes) : null,
        delivery_franchise_minutes: f.delivery_franchise_minutes ? Number(f.delivery_franchise_minutes) : null,
        priority: f.priority,
        notes: [f.client_notes, f.cargo_notes].filter(Boolean).join("\n\n") || null,
        status: (canOffer ? "awaiting_driver" : "planning") as never,
        published_at: canOffer ? new Date().toISOString() : null,
        created_by: u.user?.id ?? null,
        distance_km: routeInfo?.distance_km ?? null,
        estimated_minutes: routeInfo?.duration_minutes ?? null,
        route_geometry: routeInfo?.geometry ?? null,
        estimated_tolls: num(f.toll),
        // Carga complementar
        cargo_product: f.cargo_product || null,
        cargo_package_type: f.cargo_package_type || null,
        cargo_dimensions: f.cargo_dimensions || null,
        purchase_order: f.purchase_order || null,
        operation_type: f.operation_type || null,
        // Veículo exigido
        required_vehicle_type: f.req_vehicle_type || null,
        required_body_type: f.req_body_type || null,
        required_capacity_kg: num(f.req_capacity_kg),
        required_axles: f.req_axles ? Number(f.req_axles) : null,
        helpers_required: f.helpers_required === "sim",
        helpers_count: f.helpers_count ? Number(f.helpers_count) : null,
        tracking_required: f.tracking_required !== "nao",
        special_requirements: f.special_requirements || null,
        preferred_requirements: f.preferred_requirements ? f.preferred_requirements.split(",").filter(Boolean) : [],
        // Financeiro
        fuel_cost: num(f.fuel),
        other_costs: num(f.other_costs),
        driver_amount: num(f.driver_price),
        client_amount: num(f.price),
        // Contatos
        pickup_contact_name: f.pickup_contact || null,
        pickup_phone: f.pickup_phone || f.pickup_whatsapp || null,
        pickup_whatsapp: f.pickup_whatsapp || null,
        delivery_contact_name: f.delivery_contact || null,
        delivery_phone: f.delivery_phone || f.delivery_whatsapp || null,
        delivery_whatsapp: f.delivery_whatsapp || null,
      };
      if (!orderIdRef.current) orderIdRef.current = crypto.randomUUID();
      const existing = await supabase.from('orders').select('id,code,tracking_code,status,driver_id,published_at').eq('id', orderIdRef.current).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) {
        const offers = await supabase.from('freight_offers').select('id').eq('order_id', existing.data.id).limit(1);
        if (offers.error) throw offers.error;
        if (shouldResumeFreightReadOnly(existing.data.status, existing.data.driver_id, offers.data?.length ?? 0)) {
          const qr = await QRCode.toDataURL(trackingUrl(existing.data.tracking_code), { margin: 1, width: 220 });
          setResult({ id: existing.data.id, code: existing.data.code, tracking_code: existing.data.tracking_code, qr });
          if (draftKey) sessionStorage.removeItem(draftKey);
          toast.info('Este frete já foi publicado. Abra o registro salvo para acompanhar. Nenhuma oferta foi reenviada.');
          return;
        }
        payload.status = existing.data.published_at ? 'awaiting_driver' as never : payload.status;
        payload.published_at = existing.data.published_at ?? payload.published_at;
      }
      const created = existing.data ? { data: existing.data, error: null } : await supabase.from('orders').insert({ ...payload, id: orderIdRef.current }).select('id,code,tracking_code').single();
      if (created.error) throw created.error;
      let order = created.data;
      if (existing.data) {
        const updated = await supabase.from('orders').update(payload).eq('id', existing.data.id).is('driver_id', null).in('status', ['planning','created','preparing','awaiting_driver']).select('id,code,tracking_code').maybeSingle();
        if (updated.error) throw updated.error;
        if (!updated.data) throw new Error('O frete salvo já foi alterado ou aceito. Abra o frete antes de continuar.');
        order = updated.data;
      }
      if (!order) throw new Error('Não foi possível confirmar a gravação do frete.');
      // Stops are saved as one sequence; a retry sends the same stop ids, so nothing is duplicated.
      if (stops.length || existing.data) {
        const savedStops = await supabase.rpc('save_order_stops', { _order: order.id, _stops: stops.map(stopPayload) });
        if (savedStops.error) throw new Error(`Frete salvo, mas as paradas não foram gravadas: ${savedStops.error.message}`);
      }
      // Retry resumes the same saved order instead of inserting a duplicate.
      // Create chat room for oxygenated operation
      try {
        await supabase.from('chat_rooms').upsert({ order_id: order.id }, { onConflict: 'order_id' });
      } catch (ce) {
        console.error("Error creating chat room:", ce);
      }

      // Espera a PF ser criada pelo trigger e grava custos
      // Usamos uma pequena espera ou retry pois triggers podem levar milissegundos
      let programData = null;
      for (let i = 0; i < 5; i++) {
        const { data: p, error: programError } = await supabase
          .from("freight_programs").select("id").eq("order_id", order.id).maybeSingle();
        if (programError) throw programError;
        if (p) {
          programData = p;
          break;
        }
        await new Promise(r => setTimeout(r, 500));
      }

      if (!programData) throw new Error('Frete salvo; a programação ainda está pendente. Tente novamente sem criar outro frete.');
      if (programData) {
        const programId = programData.id;
        const costs = ([
          { kind: "frete", amount: num(f.driver_price) },
          { kind: "pedagio", amount: num(f.toll) },
          { kind: "combustivel", amount: num(f.fuel) },
          { kind: "batedor", amount: num(f.escort) },
          { kind: "licenca", amount: num(f.license) },
          { kind: "outros", amount: num(f.other_costs) },
        ] as const).flatMap(c => c.amount != null && c.amount > 0
          ? [{ program_id: programId, kind: c.kind, amount: c.amount }]
          : []);
        
        const existingCosts = await supabase.from('freight_costs').select('id,kind').eq('program_id', programId);
        if (existingCosts.error) throw existingCosts.error;
        for (const cost of costs) {
          const previous = existingCosts.data?.find(item => item.kind === cost.kind);
          const saved = previous ? await supabase.from('freight_costs').update({ amount: cost.amount }).eq('id', previous.id) : await supabase.from('freight_costs').insert(cost);
          if (saved.error) throw saved.error;
        }

        if (num(f.driver_price)) {
          const { error: progUpdateError } = await supabase.from("freight_programs")
            .update({ freight_value: num(f.driver_price) })
            .eq("id", programData.id);
          if (progUpdateError) throw progUpdateError;
        }
      }

      // Upload de anexos
      for (const it of files) {
        const stopId = it.stopId && stops.some(stop => stop.id === it.stopId) ? it.stopId : null;
        const path = stopId ? stopFilePath(order.id, stopId, it.id, it.file.name) : `${order.id}/${it.id}-${it.file.name.replace(/[^\w.\-]/g, "_")}`;
        const linked = await supabase.from('order_attachments').select('id').eq('id', it.id).maybeSingle();
        if (linked.error) throw linked.error;
        if (linked.data) continue;
        const up = await supabase.storage.from("order-files").upload(path, it.file, {
          upsert: false, contentType: it.file.type,
        });
        if (up.error && up.error.statusCode !== "409") throw new Error(`Frete salvo; envie novamente o anexo: ${it.file.name}`);
        const attachment = await supabase.from("order_attachments").insert({
          id: it.id, order_id: order.id, kind: it.kind, label: it.file.name,
          file_path: path, mime_type: it.file.type, size_bytes: it.file.size,
          uploaded_by: u.user.id, stop_id: stopId,
        });
        if (attachment.error) throw attachment.error;
      }

      if (!existing.data) await supabase.from("order_events").insert({
        order_id: order.id, event_type: "order_created",
        to_status: (canOffer ? "awaiting_driver" : "planning") as never, actor_id: u.user?.id ?? null,
        payload: { vehicle_configuration: selectedVehicle ? { name: selectedVehicle.label, axles: anttAxles, capacity_kg: num(f.req_capacity_kg), body_type: f.req_body_type || null } : null,
          antt_calculation: antt, suggested_value: suggestedValue, negotiated_value: num(f.price),
          registration_details: { company: f.company, contact_email: f.contact_email, order_number: f.order_number, pickup_company: f.pickup_company, delivery_company: f.delivery_company } },
      });

      if (source?.kind === 'repeat') {
        // Internal link to the source freight; a retry never writes it twice.
        const linked = await supabase.from('order_events').select('id').eq('order_id', order.id).eq('event_type', 'order_repeated').limit(1);
        const link = linked.error || linked.data?.length ? linked : await supabase.from('order_events').insert({
          order_id: order.id, event_type: 'order_repeated', actor_id: u.user.id,
          payload: { source_order_id: source.id, source_code: source.label },
        });
        if (link.error) toast.warning('Frete salvo, mas o vínculo com o frete de origem não foi registrado.');
      }

      let offersSent = 0;
      if (canOffer) {
        const sent = await dispatch({ data: { order_id: order.id, price: negotiated, mode: distribution, ...(distribution === 'manual' ? { driver_id: driverId } : {}) } });
        offersSent = sent.count;
        await supabase.from("order_events").insert({
          order_id: order.id, event_type: "order_published",
          to_status: "awaiting_driver" as const, actor_id: u.user?.id ?? null,
          payload: { offers: offersSent, dispatch_mode: distribution },
        });
      }

      const qr = await QRCode.toDataURL(trackingUrl(order.tracking_code), { margin: 1, width: 220 });
      setResult({ id: order.id, code: order.code, tracking_code: order.tracking_code, qr });
      if (draftKey) { try { sessionStorage.removeItem(draftKey); } catch { /* Optional local draft. */ } }
      toast.success(
        canOffer
          ? `Frete ${order.code} publicado — ${offersSent} motorista(s) notificado(s)`
          : `Rascunho do frete ${order.code} salvo`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : 'Não foi possível concluir. Seus dados continuam nesta página.';
      toast.error(message);
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  }

  return { f, set, files, setFiles, saving, clients, clientsQuery, selectedClient, selectedClientId, handleClientSelect, works, worksQuery, selectedWork, selectedWorkId, selectWork, loadingWorks, origin, destination, updateAddress, mode, routeInfo, routeQuery, selectedVehicle, selectVehicle, comparisonConfigurations, floors, cargoRequirements, anttMissing, vehicleCatalog, bodyTypes, antt, anttLoading, anttDistance, anttAxles, clientFreightValue, negotiated, totalCost, profit, margin, tolls, extraCosts, marginAmount, suggestedValue, belowFloor, distribution, setDistribution, driverId, setDriverId, driversQuery, draftSaved, save, result, source, sourceQuery, saveTemplate, templateSaving, stops, setStops, sequenceConfirmed, setSequenceConfirmed, stopsCargo };
}
export type FreightCreation = ReturnType<typeof useFreightCreation>;
export const FreightCreationContext = createContext<FreightCreation | null>(null);
export function useFreightForm(): FreightCreation {
  const context = useContext(FreightCreationContext);
  if (!context) throw new Error('Freight creation provider is required.');
  return context;
}
