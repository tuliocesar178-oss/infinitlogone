import { WalletCards } from 'lucide-react';
import { ANTT_CARGO_CLASSES, ANTT_CONTRACT_TYPES, ANTT_OPERATION_TYPES, brl } from '@/lib/antt';
import { AnttCard } from '@/components/freight/antt-card';
import { useFreightForm } from './use-freight-creation';
import { FreightSection, FieldGrid, TextField, SelectField, SummaryValue } from './fields';

export function FinancialSection() {
  const c = useFreightForm();
  const floor = c.antt?.minimum_freight;
  return <FreightSection id="valores" title="Sugestão de valor mínimo ANTT" number="08" icon={<WalletCards className="h-4 w-4" />}>
    <FieldGrid className="xl:grid-cols-4">
      <SelectField label="Tipo de operação ANTT" value={c.f.antt_operation_type} onChange={e => c.set('antt_operation_type', e.target.value)}>{ANTT_OPERATION_TYPES.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}</SelectField>
      <SelectField label="Classificação da carga" value={c.f.antt_cargo_class} onChange={e => c.set('antt_cargo_class', e.target.value)}>{ANTT_CARGO_CLASSES.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}</SelectField>
      <SelectField label="Tipo de contratação" value={c.f.antt_contract_type} onChange={e => c.set('antt_contract_type', e.target.value)}>{ANTT_CONTRACT_TYPES.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}</SelectField>
      <SelectField label="Alto desempenho" value={c.f.antt_high_performance} onChange={e => c.set('antt_high_performance', e.target.value)}><option value="nao">Não</option><option value="sim">Sim</option></SelectField>
    </FieldGrid>
    <div className="mt-6 grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5">
        <FieldGrid>
          <TextField label="Valor negociado com cliente (R$)" required={!c.mode.enabled} type="number" min="0" value={c.f.price} onChange={v => c.set('price', v)} />
          <TextField label="Valor do motorista (R$)" required type="number" min="0" value={c.f.driver_price} onChange={v => c.set('driver_price', v)} />
          <TextField label="Pedágio (R$)" type="number" min="0" value={c.f.toll} onChange={v => c.set('toll', v)} />
          <TextField label="Combustível (R$)" type="number" min="0" value={c.f.fuel} onChange={v => c.set('fuel', v)} />
          <TextField label="Escolta (R$)" type="number" min="0" value={c.f.escort} onChange={v => c.set('escort', v)} />
          <TextField label="Licença (R$)" type="number" min="0" value={c.f.license} onChange={v => c.set('license', v)} />
          <TextField label="Outros custos (R$)" type="number" min="0" value={c.f.other_costs} onChange={v => c.set('other_costs', v)} />
          <TextField label="Margem desejada para sugestão (R$)" type="number" min="0" value={c.f.margin_amount} onChange={v => c.set('margin_amount', v)} />
        </FieldGrid>
        <dl className="grid grid-cols-2 gap-5 border-y border-border py-5">
          <SummaryValue label="Valor total comercial" value={c.f.price ? brl(c.clientFreightValue) : 'Pendente'} />
          <SummaryValue label="Valor comercial por km" value={c.anttDistance > 0 && c.f.price ? `${brl(c.clientFreightValue / c.anttDistance)}/km` : 'Não calculado'} />
          <SummaryValue label="Despesas + motorista" value={c.f.driver_price ? brl(c.totalCost) : 'Pendente'} />
          <SummaryValue label="Lucro previsto" value={c.f.price && c.f.driver_price ? `${brl(c.profit)} · ${c.margin.toFixed(1)}%` : 'Pendente'} />
          <SummaryValue label="Comercial − referência ANTT" value={floor != null && c.f.price ? brl(c.clientFreightValue - floor) : 'Não calculado'} />
          <SummaryValue label="Motorista − piso ANTT" value={floor != null && c.f.driver_price ? brl(c.negotiated - floor) : 'Não calculado'} />
        </dl>
        {c.belowFloor && <p role="alert" className="text-sm font-medium text-destructive">O valor do motorista está abaixo do piso ANTT. Ajuste-o antes de publicar.</p>}
      </div>
      <div className="min-w-0">
        <AnttCard calc={c.antt} loading={c.anttLoading} negotiated={c.negotiated} tolls={c.tolls} extraCosts={c.extraCosts} margin={c.marginAmount} onUseSuggested={value => {
          if (c.f.price.trim() && !window.confirm('Substituir o valor comercial pelo valor sugerido?')) return;
          c.set('price', value.toFixed(2));
        }} />
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Referência calculada pela tabela ANTT vigente. A operação deve validar a aplicação das regras. O piso oficial não inclui a margem comercial; o valor do cliente e o pagamento do motorista permanecem separados.</p>
      </div>
    </div>
  </FreightSection>;
}