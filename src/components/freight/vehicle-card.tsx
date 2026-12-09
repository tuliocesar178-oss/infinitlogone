import { AlertTriangle, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { brl, type AnttCalculation } from "@/lib/antt";
import type { FreightVehicleConfiguration, VehicleCompatibility } from "@/lib/vehicle-antt";
import { VehicleIllustration } from "./vehicle-illustration";

export interface VehicleCardProps {
  vehicle: FreightVehicleConfiguration;
  calculation: AnttCalculation | undefined;
  compatibility: VehicleCompatibility;
  selected: boolean;
  suggested: boolean;
  compared: boolean;
  loading: boolean;
  waitingData: boolean;
  onSelect: () => void;
  onDetails: () => void;
}

function priceStatus(props: VehicleCardProps): string {
  if (props.loading) return "Calculando…";
  if (props.waitingData) return "Aguardando dados do frete";
  if (!props.vehicle.axles) return "Eixos não configurados";
  if (props.calculation?.status === "not_applicable") return "Piso ANTT não se aplica";
  if (props.calculation?.status === "missing_rate") return "Sem coeficiente vigente";
  return "Aguardando dados do frete";
}

export function VehicleCard(props: VehicleCardProps) {
  const { vehicle, calculation, compatibility, selected } = props;
  const price = !props.loading && calculation?.status === "ok" ? calculation.minimum_freight : null;
  const capacity = vehicle.capacity ? `até ${(vehicle.capacity / 1000).toLocaleString("pt-BR")} t` : "capacidade não configurada";
  return <div className={cn("flex min-w-0 flex-col rounded-lg border transition-colors",
    selected ? "border-brand bg-brand/10 ring-1 ring-brand/40" : !compatibility.compatible ? "border-destructive/40 bg-destructive/5" : props.compared ? "border-brand/40 bg-accent/30" : "border-border bg-surface hover:border-brand/50")}>
    <button type="button" aria-pressed={selected} onClick={props.onSelect}
      aria-label={`${vehicle.label}, ${vehicle.axles ? `${vehicle.axles} eixos` : "eixos não configurados"}, ${capacity}`}
      className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-t-lg p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <VehicleIllustration name={vehicle.label} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{vehicle.label}</span>
          {props.suggested && <Badge className="bg-brand text-[10px] text-primary-foreground">SUGERIDO</Badge>}
          {selected && <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand"><Check className="h-3.5 w-3.5" />Selecionado</span>}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">{vehicle.axles ? `${vehicle.axles} eixos` : "Eixos não configurados"} — {capacity}</span>
      </span>
      <span className="col-span-2 min-w-0 sm:col-span-1 sm:text-right">
        <span className="block text-[11px] text-muted-foreground">Valor ANTT</span>
        <span className={cn("block tabular-nums", price != null ? "text-base font-bold" : "text-xs text-muted-foreground")}>{price != null ? brl(price) : priceStatus(props)}</span>
      </span>
    </button>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2">
      {compatibility.reason
        ? <p role="note" className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-destructive"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{compatibility.reason}</p>
        : <span className="text-xs text-muted-foreground">{vehicle.standardDefaults ? "Configuração padrão da categoria" : "Configuração cadastrada"}</span>}
      <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={props.onDetails}>Ver cálculo</Button>
    </div>
  </div>;
}
