export type FreightForm = {
  // 1 Cliente
  client_name: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  company: string;
  purchase_order: string;
  order_number: string;
  client_notes: string;
  // 2 Coleta
  pickup_company: string;
  pickup_contact: string;
  pickup_phone: string;
  pickup_whatsapp: string;
  origin_address: string;
  origin_city: string;
  origin_state: string;
  origin_zip: string;
  origin_neighborhood: string;
  origin_number: string;
  origin_lat: string;
  origin_lng: string;
  pickup_date: string;
  pickup_time: string;
  pickup_end_time: string;
  pickup_franchise_minutes: string;
  pickup_reference: string;
  pickup_dock: string;
  pickup_gate: string;
  pickup_instructions: string;
  // 3 Entrega
  delivery_company: string;
  delivery_contact: string;
  delivery_phone: string;
  delivery_whatsapp: string;
  destination_address: string;
  destination_city: string;
  destination_state: string;
  destination_zip: string;
  destination_neighborhood: string;
  destination_number: string;
  destination_lat: string;
  destination_lng: string;
  delivery_date: string;
  delivery_time: string;
  delivery_end_time: string;
  delivery_franchise_minutes: string;
  delivery_reference: string;
  delivery_dock: string;
  delivery_gate: string;
  /** immediate = starts on acceptance; scheduled = reservation that only starts on the programmed date. */
  schedule_mode: string;
  // 4 Carga
  cargo_weight_kg: string;
  volumes: string;
  cargo_volume_m3: string;
  cargo_type: string;
  cargo_description: string;
  invoice_value: string;
  invoice_number: string;
  cte_number: string;
  mdfe_number: string;
  cargo_notes: string;
  // 5 Custos
  price: string;
  driver_price: string;
  toll: string;
  fuel: string;
  escort: string;
  license: string;
  other_costs: string;
  priority: string;
  // 6 Veículo
  req_vehicle_type: string;
  req_body_type: string;
  req_capacity_kg: string;
  req_axles: string;
  helpers_required: string;
  helpers_count: string;
  tracking_required: string;
  special_requirements: string;
  /** Comma-separated requirement keys that are only preferential. */
  preferred_requirements: string;
  // extras da carga
  cargo_product: string;
  cargo_package_type: string;
  cargo_dimensions: string;
  operation_type: string;
  // ANTT
  antt_cargo_class: string;
  antt_contract_type: string;
  antt_operation_type: string;
  antt_high_performance: string;
  margin_amount: string;
};

export const EMPTY_FREIGHT_FORM: FreightForm = {
  client_name: "", contact_name: "", contact_phone: "", contact_email: "", company: "",
  purchase_order: "", order_number: "", client_notes: "",
  pickup_company: "", pickup_contact: "", pickup_phone: "", pickup_whatsapp: "",
  origin_address: "", origin_city: "", origin_state: "", origin_zip: "",
  origin_neighborhood: "", origin_number: "", origin_lat: "", origin_lng: "",
  pickup_date: "", pickup_time: "", pickup_end_time: "", pickup_franchise_minutes: "",
  pickup_reference: "", pickup_dock: "", pickup_gate: "", pickup_instructions: "",
  delivery_company: "", delivery_contact: "", delivery_phone: "", delivery_whatsapp: "",
  destination_address: "", destination_city: "", destination_state: "", destination_zip: "",
  destination_neighborhood: "", destination_number: "", destination_lat: "", destination_lng: "",
  delivery_date: "", delivery_time: "", delivery_end_time: "", delivery_franchise_minutes: "",
  delivery_reference: "", delivery_dock: "", delivery_gate: "", schedule_mode: "immediate",
  cargo_weight_kg: "", volumes: "", cargo_volume_m3: "", cargo_type: "",
  cargo_description: "", invoice_value: "", invoice_number: "", cte_number: "", mdfe_number: "",
  cargo_notes: "",
  price: "", driver_price: "", toll: "", fuel: "", escort: "", license: "", other_costs: "",
  priority: "normal",
  req_vehicle_type: "", req_body_type: "", req_capacity_kg: "", req_axles: "",
  helpers_required: "nao", helpers_count: "", tracking_required: "sim", special_requirements: "", preferred_requirements: "",
  cargo_product: "", cargo_package_type: "", cargo_dimensions: "", operation_type: "",
  antt_cargo_class: "carga_geral", antt_contract_type: "composicao",
  antt_operation_type: "lotacao", antt_high_performance: "nao", margin_amount: "",
};


export type DistributionMode = "automatic" | "manual";
