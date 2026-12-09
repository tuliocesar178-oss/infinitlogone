import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { AnttCalculation } from "@/lib/antt";
import { suggestedVehicleKeys, vehicleCategory, vehicleCompatibility, type CargoRequirements, type FreightVehicleConfiguration } from "@/lib/vehicle-antt";
import { AnttMemoryDialog } from "./antt-memory-dialog";
import { VehicleCard } from "./vehicle-card";

export interface VehicleCatalogProps {
  configurations: FreightVehicleConfiguration[];
  calculations: Record<string, AnttCalculation>;
  selected: FreightVehicleConfiguration | null;
  loading: boolean;
  error: boolean;
  /** Data still required before floors can be calculated; empty when ready. */
  missing: string[];
  cargo: CargoRequirements;
  onSelect: (configuration: FreightVehicleConfiguration) => void;
}

const CATEGORIES = ["Leves", "Médios", "Pesados", "Outros"] as const;

export function VehicleCatalog(props: VehicleCatalogProps) {
  // Comparison highlight only: it never assigns more than one vehicle to the freight.
  const [compared, setCompared] = useState<string[]>([]);
  const [detailsKey, setDetailsKey] = useState<string | null>(null);
  const suggested = useMemo(() => suggestedVehicleKeys(props.configurations, props.cargo), [props.configurations, props.cargo]);
  const detailsVehicle = props.configurations.find((item) => item.key === detailsKey) ?? null;
  const waitingData = props.missing.length > 0;
  return <div className="space-y-7" aria-label="Comparação de veículos">
    {props.error && <p role="alert" className="text-sm text-destructive">Não foi possível consultar as configurações ou os valores ANTT.</p>}
    {waitingData && <p role="status" className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">Para calcular os valores ANTT de todos os veículos, preencha: {props.missing.join("; ")}.</p>}
    {props.loading && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Atualizando valores…</p>}
    {CATEGORIES.map((category) => {
      const visible = props.configurations.filter((vehicle) => vehicleCategory(vehicle.label) === category);
      if (!visible.length) return null;
      const lower = category.toLocaleLowerCase("pt-BR");
      return <section key={category} aria-label={`Comparação de veículos ${lower}`}>
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{category} <span className="ml-1 text-xs font-normal text-muted-foreground">{visible.length} opções</span></h3>
          <label className="flex items-center gap-2 text-xs font-medium">
            <Checkbox checked={compared.includes(category)} onCheckedChange={(checked) => setCompared((current) => checked === true ? [...current, category] : current.filter((item) => item !== category))} />
            Destacar todos os {lower} para comparar
          </label>
        </header>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visible.map((vehicle) => <VehicleCard key={vehicle.key} vehicle={vehicle}
            calculation={props.calculations[vehicle.key]}
            compatibility={vehicleCompatibility(vehicle, props.cargo)}
            selected={props.selected?.key === vehicle.key}
            suggested={suggested.has(vehicle.key)}
            compared={compared.includes(category)}
            loading={props.loading} waitingData={waitingData}
            onSelect={() => props.onSelect(vehicle)}
            onDetails={() => setDetailsKey(vehicle.key)} />)}
        </div>
      </section>;
    })}
    <AnttMemoryDialog vehicle={detailsVehicle} calculation={detailsVehicle ? props.calculations[detailsVehicle.key] : undefined} onClose={() => setDetailsKey(null)} />
  </div>;
}
