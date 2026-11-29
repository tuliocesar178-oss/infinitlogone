import { Truck, Container } from 'lucide-react';
import { VehicleCatalog } from '@/components/freight/vehicle-catalog';
import { Button } from '@/components/ui/button';
import { isBodyCompatible } from '@/lib/vehicle-antt';
import { ANTT_AXLE_OPTIONS } from '@/lib/antt';
import { cn } from '@/lib/utils';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField } from './fields';

export function VehicleSections() {
  const c = useFreightForm();
  const groups = [{ label: 'Abertas', options: ['Caçamba','Grade baixa','Graneleiro','Plataforma','Prancha','Aberta'] }, { label: 'Fechadas', options: ['Baú','Baú frigorífico','Baú refrigerado','Sider','Frigorífica'] }];
  const known = new Set(groups.flatMap(group => group.options));
  const bodyGroups = [...groups, { label: 'Especiais', options: c.bodyTypes.filter(body => !known.has(body)) }];
  return <>
    <FreightSection id="veiculo" title="Seleção do veículo" number="06" icon={<Truck className="h-4 w-4" />}>
      <VehicleCatalog configurations={c.comparisonConfigurations} calculations={c.floors.data ?? {}} selected={c.selectedVehicle} loading={c.vehicleCatalog.isLoading || c.floors.isFetching} error={c.vehicleCatalog.isError || c.floors.isError} distance={c.anttDistance} bodyTypes={[]} bodyType={c.f.req_body_type} onSelect={c.selectVehicle} onBodySelect={body => c.set('req_body_type', body)} />
      <FieldGrid className="mt-6 border-t border-border pt-5">
        <SelectField label="Eixos da configuração efetiva" required={!c.mode.enabled} value={c.f.req_axles} onChange={e => c.set('req_axles', e.target.value)}><option value="">Selecione os eixos</option>{ANTT_AXLE_OPTIONS.map(axles => <option key={axles} value={String(axles)}>{axles} eixos</option>)}</SelectField>
        <TextField label="Capacidade mínima (kg)" type="number" min="0" value={c.f.req_capacity_kg} onChange={v => c.set('req_capacity_kg', v)} />
      </FieldGrid>
      {c.selectedVehicle && <p className="mt-4 text-sm font-semibold text-brand">Configuração efetiva: {c.selectedVehicle.label}{c.anttAxles > 0 ? ` · ${c.anttAxles} eixos` : ' · eixos pendentes'}</p>}
    </FreightSection>
    <FreightSection id="carroceria" title="Selecione o tipo de carroceria" number="07" icon={<Container className="h-4 w-4" />}>
      <Button type="button" variant="outline" size="sm" aria-pressed={!c.f.req_body_type} className={cn('mb-5 rounded-md', !c.f.req_body_type && 'border-brand bg-accent text-brand')} onClick={() => c.set('req_body_type', '')}>Indiferente</Button>
      <div className="grid gap-6 md:grid-cols-3">{bodyGroups.map(group => <div key={group.label}><h3 className="mb-3 text-xs font-semibold uppercase text-muted-foreground">{group.label}</h3><div className="flex flex-wrap gap-2">{group.options.map(body => <Button key={body} type="button" variant="outline" size="sm" disabled={!isBodyCompatible(c.selectedVehicle, body)} aria-pressed={c.f.req_body_type === body} className={cn('rounded-md', c.f.req_body_type === body && 'border-brand bg-accent text-brand')} onClick={() => c.set('req_body_type', body)}>{body}</Button>)}</div></div>)}</div>
      {!isBodyCompatible(c.selectedVehicle, c.f.req_body_type) && <p role="alert" className="mt-4 text-sm text-destructive">A carroceria informada não consta na configuração selecionada. Escolha uma opção compatível.</p>}
    </FreightSection>
  </>;
}