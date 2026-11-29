import { Package } from 'lucide-react';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField } from './fields';

export function CargoSection() {
  const c = useFreightForm();
  const dimensions = c.f.cargo_dimensions.split(' x ');
  function setDimension(index: number, value: string) {
    const values = [dimensions[0] ?? '', dimensions[1] ?? '', dimensions[2] ?? ''];
    values[index] = value;
    c.set('cargo_dimensions', values.some(Boolean) ? values.join(' x ') : '');
  }
  return <FreightSection id="carga" title="Informações da carga" number="05" icon={<Package className="h-4 w-4" />}>
    <FieldGrid className="xl:grid-cols-3">
      <TextField label="Produto transportado" value={c.f.cargo_product} onChange={v => c.set('cargo_product', v)} />
      <TextField label="Tipo de carga" value={c.f.cargo_type} onChange={v => c.set('cargo_type', v)} />
      <TextField label="Peso total (kg)" type="number" min="0" value={c.f.cargo_weight_kg} onChange={v => c.set('cargo_weight_kg', v)} />
      <TextField label="Volume / cubagem (m³)" type="number" min="0" value={c.f.cargo_volume_m3} onChange={v => c.set('cargo_volume_m3', v)} />
      <TextField label="Quantidade de unidades" type="number" min="0" value={c.f.volumes} onChange={v => c.set('volumes', v)} />
      <TextField label="Tipo de volume" value={c.f.cargo_package_type} onChange={v => c.set('cargo_package_type', v)} />
      {['Comprimento', 'Largura', 'Altura'].map((label, index) => <TextField key={label} label={`${label} (m)`} type="number" min="0" value={dimensions[index] ?? ''} onChange={v => setDimension(index, v)} />)}
      <TextField label="Valor da nota fiscal (R$)" type="number" min="0" value={c.f.invoice_value} onChange={v => c.set('invoice_value', v)} />
      <SelectField label="Urgência / prioridade" value={c.f.priority} onChange={e => c.set('priority', e.target.value)}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></SelectField>
      <TextField label="Tipo de operação da carga" value={c.f.operation_type} onChange={v => c.set('operation_type', v)} />
    </FieldGrid>
    <FieldGrid className="mt-4">
      <TextField label="Descrição da carga" value={c.f.cargo_description} onChange={v => c.set('cargo_description', v)} />
      <TextField label="Observações operacionais" value={c.f.cargo_notes} onChange={v => c.set('cargo_notes', v)} />
    </FieldGrid>
  </FreightSection>;
}