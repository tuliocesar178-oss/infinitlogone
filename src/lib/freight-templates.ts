import { supabase } from '@/integrations/supabase/client';
import { COMMERCIAL_ORDERS } from '@/lib/order-projections';
import { orderToReusableFreight, templateLabels, templateToReusableFreight, toTemplateData, type FreightSource, type ReusableFreight } from '@/lib/freight-repeat';
import type { Json } from '@/integrations/supabase/types';

export interface FreightTemplateRow { id: string; name: string; client_name: string | null; origin_label: string | null; destination_label: string | null; updated_at: string }
export interface LoadedFreightSource { source: FreightSource; freight: ReusableFreight }

/** Reads the source through the same staff-authorized projections used elsewhere; nothing is written. */
export async function loadFreightSource(kind: FreightSource['kind'], id: string): Promise<LoadedFreightSource> {
  if (kind === 'repeat') {
    const { data, error } = await supabase.from(COMMERCIAL_ORDERS).select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Frete de origem não encontrado ou sem permissão de acesso.');
    return { source: { kind, id, label: data.code }, freight: orderToReusableFreight(data) };
  }
  const { data, error } = await supabase.from('freight_templates').select('id,name,data').eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Frete fixo não encontrado. Ele pode ter sido excluído.');
  return { source: { kind, id, label: data.name }, freight: templateToReusableFreight(data.data) };
}

export async function listFreightTemplates(): Promise<FreightTemplateRow[]> {
  const { data, error } = await supabase.from('freight_templates').select('id,name,client_name,origin_label,destination_label,updated_at').is('deleted_at', null).order('updated_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Creates a model, or updates the given one; returns its id so the form can keep editing it. */
export async function saveFreightTemplate(name: string, freight: ReusableFreight, existingId: string | null): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Informe o nome da rota fixa.');
  if (trimmed.length > 120) throw new Error('O nome da rota fixa deve ter até 120 caracteres.');
  const configuration: { [key: string]: Json } = toTemplateData(freight);
  const values = { name: trimmed, ...templateLabels(freight), data: configuration };
  const query = existingId
    ? supabase.from('freight_templates').update(values).eq('id', existingId).is('deleted_at', null).select('id').maybeSingle()
    : supabase.from('freight_templates').insert(values).select('id').maybeSingle();
  const { data, error } = await query;
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar o frete fixo.');
  return data.id;
}

/** Soft delete: created freights never reference a model, so none is affected. */
export async function deleteFreightTemplate(id: string): Promise<void> {
  const { data, error } = await supabase.from('freight_templates').update({ deleted_at: new Date().toISOString() }).eq('id', id).is('deleted_at', null).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Frete fixo não encontrado.');
}
