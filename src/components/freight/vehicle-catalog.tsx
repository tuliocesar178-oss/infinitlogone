import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { brl, type AnttCalculation } from "@/lib/antt";
import { isBodyCompatible, vehicleCategory, type FreightVehicleConfiguration } from "@/lib/vehicle-antt";
import { VehicleIllustration } from './vehicle-illustration';

export interface VehicleCatalogProps {
  configurations: FreightVehicleConfiguration[];
  calculations: Record<string, AnttCalculation>;
  selected: FreightVehicleConfiguration | null;
  loading: boolean;
  error: boolean;
  distance: number;
  bodyTypes: string[];
  bodyType: string;
  onSelect: (configuration: FreightVehicleConfiguration) => void;
  onBodySelect: (body: string) => void;
}

export function VehicleCatalog(props: VehicleCatalogProps) {
  const [comparisonCategories, setComparisonCategories] = useState<string[]>([]);
  return <div className="space-y-7" aria-label="Comparação de veículos">
    {props.error && <p role="alert" className="mb-3 text-sm text-destructive">Não foi possível consultar as configurações ou os valores ANTT.</p>}
    {(['Leves', 'Médios', 'Pesados', 'Outros'] as const).map(category => {
      const visible = props.configurations.filter(vehicle => vehicleCategory(vehicle.label) === category);
      if (!visible.length) return null;
      return <section key={category} aria-label={`Comparação de veículos ${category.toLocaleLowerCase('pt-BR')}`}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{category} <span className="ml-1 text-xs font-normal text-muted-foreground">{visible.length} opções</span></h3>
        <label className="flex items-center gap-2 text-xs font-medium"><Checkbox checked={comparisonCategories.includes(category)} onCheckedChange={checked => setComparisonCategories(current => checked === true ? [...current, category] : current.filter(item => item !== category))} />Selecionar todos {category.toLocaleLowerCase('pt-BR')}</label>
      </header>
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {visible.map((vehicle) => {
        const calculation = props.calculations[vehicle.key];
        const price = calculation?.status === "ok" ? calculation.minimum_freight : null;
        const status = props.loading ? "Calculando…" : !props.distance ? "Preencha os dados da rota" : !vehicle.axles ? "Eixos não cadastrados" : calculation?.status === "not_applicable" ? "Não aplicável" : calculation?.status === "missing_rate" ? "Sem coeficiente vigente" : "Aguardando dados do frete";
        const selected = props.selected?.key === vehicle.key;
        return <Button key={vehicle.key} type="button" variant="outline" aria-pressed={selected}
          onClick={() => props.onSelect(vehicle)}
          className={cn("grid h-auto min-h-36 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 whitespace-normal rounded-lg p-4 text-left shadow-none [&_svg]:h-14 [&_svg]:w-28", selected ? "border-brand bg-brand/5 ring-1 ring-brand/30 hover:bg-brand/10" : comparisonCategories.includes(category) ? "border-brand/40 bg-accent/30" : "border-border bg-surface hover:border-brand/50")}>
          <VehicleIllustration name={vehicle.label} />
          <span className={cn('text-xs font-semibold', selected ? 'text-brand' : 'text-muted-foreground')}>{selected ? '✓ Contratado' : 'Selecionar'}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{vehicle.label}</span>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{vehicle.axles ? `${vehicle.axles} eixos` : "Configuração pendente"}</span>
            <span className="block text-xs font-normal text-muted-foreground">{vehicle.capacity ? `até ${(vehicle.capacity / 1000).toLocaleString('pt-BR')} t` : 'Capacidade não cadastrada'}</span>
          </span>
          <span className="min-w-0 text-right">
            <span className="block text-[11px] font-normal text-muted-foreground">Valor ANTT</span>
            <span className={cn("mt-1 block tabular-nums", price != null ? "text-sm font-bold sm:text-base" : "text-[11px] font-normal text-muted-foreground")}>{price != null ? brl(price) : status}</span>
          </span>
        </Button>;
      })}
    </div>
    </section>;
    })}
    {props.bodyTypes.length > 0 && <div className="mt-7 border-t border-border pt-5">
      <h3 className="mb-3 text-sm font-semibold">Selecione o tipo de carroceria</h3>
      <div className="flex flex-wrap gap-2">
        {props.bodyTypes.map((body) => <Button key={body} type="button" variant="outline" size="sm"
          disabled={!isBodyCompatible(props.selected, body)} aria-pressed={props.bodyType === body}
          className={cn("rounded-lg", props.bodyType === body && "border-brand bg-brand/5 text-brand")}
          onClick={() => props.onBodySelect(body)}>{body}</Button>)}
      </div>
      {!isBodyCompatible(props.selected, props.bodyType) && <p className="mt-2 text-sm text-destructive">Escolha uma carroceria compatível com a configuração selecionada.</p>}
    </div>}
  </div>;
}