import { Truck, Container } from 'lucide-react';
import { VehicleCatalog } from '@/components/freight/vehicle-catalog';
import { Button } from '@/components/ui/button';
import { isBodyCompatible } from '@/lib/vehicle-antt';
import { ANTT_AXLE_OPTIONS, brl } from '@/lib/antt';
import { cn } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField, SummaryValue } from './fields';

const PREFERENCE_OPTIONS = [['vehicle_type', 'Categoria do veículo'], ['axles', 'Quantidade de eixos'], ['body_type', 'Tipo de carroceria'], ['capacity', 'Capacidade mínima']] as const;

/** Every registered requirement is mandatory for the driver unless marked here. */
function RequirementLevels() {
  const c = useFreightForm();
  const preferred = new Set(c.f.preferred_requirements.split(',').filter(Boolean));
  return <fieldset className="mt-6 border-t border-border pt-5">
    <legend className="text-sm font-semibold">Requisitos apenas preferenciais</legend>
    <p className="mt-1 text-xs text-muted-foreground">O motorista vê os requisitos como OBRIGATÓRIO e só aceita com veículo compatível. Marque os que são apenas PREFERENCIAL.</p>
    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-3">{PREFERENCE_OPTIONS.map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm">
      <Checkbox checked={preferred.has(key)} onCheckedChange={checked => { const next = new Set(preferred); if (checked === true) next.add(key); else next.delete(key); c.set('preferred_requirements', [...next].join(',')); }} />{label}
    </label>)}</div>
  </fieldset>;
}

export function VehicleSections() {
  const c = useFreightForm();
  const groups = [{ label: 'Abertas', options: ['Caçamba','Grade baixa','Graneleiro','Plataforma','Prancha','Aberta'] }, { label: 'Fechadas', options: ['Baú','Baú frigorífico','Baú refrigerado','Sider','Frigorífica'] }];
  const known = new Set(groups.flatMap(group => group.options));
  const bodyGroups = [...groups, { label: 'Especiais', options: c.bodyTypes.filter(body => !known.has(body)) }];
  return <>
    <FreightSection id="veiculo" title="Seleção do veículo" number="06" icon={<Truck className="h-4 w-4" />}>
      <VehicleCatalog configurations={c.comparisonConfigurations} calculations={c.floors.data ?? {}} selected={c.selectedVehicle} loading={c.vehicleCatalog.isLoading || c.floors.isFetching} error={c.vehicleCatalog.isError || c.floors.isError} missing={c.anttMissing} cargo={c.cargoRequirements} onSelect={c.selectVehicle} />
      <FieldGrid className="mt-6 border-t border-border pt-5">
        <SelectField label="Eixos da configuração efetiva" required={!c.mode.enabled} value={c.f.req_axles} onChange={e => c.set('req_axles', e.target.value)}><option value="">Selecione os eixos</option>{ANTT_AXLE_OPTIONS.map(axles => <option key={axles} value={String(axles)}>{axles} eixos</option>)}</SelectField>
        <TextField label="Capacidade mínima (kg)" type="number" min="0" value={c.f.req_capacity_kg} onChange={v => c.set('req_capacity_kg', v)} />
      </FieldGrid>
      {c.selectedVehicle && <dl aria-label="Resumo do veículo selecionado" className="mt-5 grid grid-cols-2 gap-5 rounded-lg border border-brand/40 bg-brand/5 p-4 lg:grid-cols-4">
        <SummaryValue label="Categoria escolhida" value={c.selectedVehicle.label} />
        <SummaryValue label="Eixos" value={c.anttAxles > 0 ? `${c.anttAxles} eixos` : 'Pendente'} />
        <SummaryValue label="Distância calculada" value={c.anttDistance > 0 ? `${c.anttDistance.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : 'Pendente'} />
        <SummaryValue label="Valor mínimo ANTT" value={c.anttLoading ? 'Calculando…' : c.antt?.minimum_freight != null ? brl(c.antt.minimum_freight) : 'Não calculado'} />
        <SummaryValue label="Valor comercial negociado" value={c.f.price ? brl(c.clientFreightValue) : 'Pendente'} />
        <SummaryValue label="Pedágio" value={c.f.toll ? brl(c.tolls) : 'Não informado'} />
        <SummaryValue label="Valor total do frete" value={c.f.price ? brl(c.clientFreightValue) : 'Pendente'} />
      </dl>}
    </FreightSection>
    <FreightSection id="carroceria" title="Selecione o tipo de carroceria" number="07" icon={<Container className="h-4 w-4" />}>
      <Button type="button" variant="outline" size="sm" aria-pressed={!c.f.req_body_type} className={cn('mb-5 rounded-md', !c.f.req_body_type && 'border-brand bg-accent text-brand')} onClick={() => c.set('req_body_type', '')}>Indiferente</Button>
      <div className="grid gap-6 md:grid-cols-3">{bodyGroups.map(group => <div key={group.label}><h3 className="mb-3 text-xs font-semibold uppercase text-muted-foreground">{group.label}</h3><div className="flex flex-wrap gap-2">{group.options.map(body => <Button key={body} type="button" variant="outline" size="sm" disabled={!isBodyCompatible(c.selectedVehicle, body)} aria-pressed={c.f.req_body_type === body} className={cn('rounded-md', c.f.req_body_type === body && 'border-brand bg-accent text-brand')} onClick={() => c.set('req_body_type', body)}>{body}</Button>)}</div></div>)}</div>
      {!isBodyCompatible(c.selectedVehicle, c.f.req_body_type) && <p role="alert" className="mt-4 text-sm text-destructive">A carroceria informada não consta na configuração selecionada. Escolha uma opção compatível.</p>}
      <RequirementLevels />
    </FreightSection>
  </>;
}