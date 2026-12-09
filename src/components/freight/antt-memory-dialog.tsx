import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brl, type AnttCalculation } from "@/lib/antt";
import type { FreightVehicleConfiguration } from "@/lib/vehicle-antt";

export interface AnttMemoryDialogProps {
  vehicle: FreightVehicleConfiguration | null;
  calculation: AnttCalculation | undefined;
  onClose: () => void;
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex items-baseline justify-between gap-4 border-b border-border py-2 text-sm last:border-0">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-right font-medium tabular-nums">{value}</dd>
  </div>;
}

/** Calculation memory for one card: shows where the displayed floor came from. */
export function AnttMemoryDialog({ vehicle, calculation, onClose }: AnttMemoryDialogProps) {
  const ok = calculation?.status === "ok";
  return <Dialog open={vehicle !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Memória de cálculo · {vehicle?.label}</DialogTitle>
        <DialogDescription>Valor mínimo de referência pela tabela ANTT vigente.</DialogDescription>
      </DialogHeader>
      {!calculation ? <p className="text-sm text-muted-foreground">Ainda não há cálculo para esta configuração. Preencha os dados do frete.</p> : <dl>
        <Line label="Categoria" value={vehicle?.label ?? "—"} />
        <Line label="Eixos considerados" value={`${calculation.axles} eixos`} />
        <Line label="Distância utilizada" value={`${calculation.distance_km.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`} />
        <Line label="Tipo de carga" value={calculation.cargo_class_label} />
        <Line label="Tabela ANTT" value={calculation.table ? `Tabela ${calculation.table}` : "—"} />
        <Line label="Resolução" value={calculation.regulation ?? "—"} />
        <Line label="Vigência desde" value={calculation.effective_from ? new Date(`${calculation.effective_from}T00:00:00`).toLocaleDateString("pt-BR") : "—"} />
        {ok ? <>
          <Line label="Coeficiente de deslocamento (CCD)" value={`R$ ${calculation.ccd?.toFixed(4)}/km`} />
          <Line label="Carga e descarga (CC)" value={brl(calculation.cc)} />
          <Line label="Fórmula" value={calculation.formula ?? "—"} />
          <Line label="Resultado" value={brl(calculation.minimum_freight)} />
        </> : <p role="status" className="pt-3 text-sm text-muted-foreground">{calculation.message}</p>}
      </dl>}
      {vehicle?.standardDefaults && <p className="text-xs text-muted-foreground">Eixos ou capacidade vêm da configuração padrão da categoria, pois não há veículo cadastrado com esses dados.</p>}
    </DialogContent>
  </Dialog>;
}
