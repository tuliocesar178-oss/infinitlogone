import { AlertTriangle, CheckCircle2, HelpCircle, Truck, XCircle } from 'lucide-react';
import { VehicleIllustration } from '@/components/freight/vehicle-illustration';
import { cn } from '@/lib/utils';
import {
  LEVEL_LABELS, REQUIREMENT_LABELS, requirementValue,
  type AcceptState, type DriverOffer, type OfferVehicle, type VehicleCheck,
} from '@/lib/driver-offer';
import { OfferBlock } from './offer-block';

const RESULT = {
  match: { icon: CheckCircle2, text: 'Seu veículo atende', tone: 'text-success' },
  mismatch: { icon: XCircle, text: 'Seu veículo não atende', tone: 'text-destructive' },
  unknown: { icon: HelpCircle, text: 'Não foi possível conferir', tone: 'text-muted-foreground' },
} as const;

function LevelBadge({ level }: { level: VehicleCheck['level'] }) {
  return (
    <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black tracking-wide',
      level === 'mandatory' ? 'bg-destructive text-destructive-foreground' : 'bg-muted text-muted-foreground')}>
      {LEVEL_LABELS[level]}
    </span>
  );
}

function RequirementRow({ check, vehicle }: { check: VehicleCheck; vehicle: OfferVehicle | null }) {
  const own = vehicle?.compatibility.checks.find((item) => item.key === check.key);
  const result = own ? RESULT[own.result] : null;
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{REQUIREMENT_LABELS[check.key]}</p>
          <p className="break-words text-base font-bold">{requirementValue(check.key, check.required)}</p>
        </div>
        <LevelBadge level={check.level} />
      </div>
      {own && result && (
        <p className={cn('mt-1 flex items-center gap-1.5 text-xs font-semibold', result.tone)}>
          <result.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {result.text}{own.actual ? ` (cadastrado: ${requirementValue(check.key, own.actual)})` : ''}
        </p>
      )}
    </li>
  );
}

const NOTICE: Record<string, string> = {
  incompatible: 'Esta oferta não pode ser aceita com o veículo cadastrado: ele não atende a um requisito obrigatório. Fale com a operação se o cadastro estiver desatualizado.',
  no_vehicle: 'Você não tem veículo cadastrado, então não foi possível conferir os requisitos. Aceite somente se o seu veículo atender a todos os itens obrigatórios.',
  unverified: 'Alguns dados do seu veículo não estão cadastrados e não puderam ser conferidos. Confirme você mesmo antes de aceitar.',
  exception: 'A operação liberou este frete para o seu veículo como exceção.',
};

export interface OfferVehicleProps {
  data: DriverOffer;
  vehicleId: string | null;
  onVehicleChange: (id: string) => void;
  state: AcceptState;
}

export function OfferVehicleRequirements({ data, vehicleId, onVehicleChange, state }: OfferVehicleProps) {
  const { order, requirements, vehicles } = data;
  const vehicle = vehicles.find((item) => item.id === vehicleId) ?? null;
  const notice = state.block === 'incompatible' ? 'incompatible' : state.warning;
  return (
    <OfferBlock open title="Requisitos do veículo" icon={<Truck className="h-4 w-4" />}>
      {order.required_vehicle_type && <div className="mb-2 flex justify-center"><VehicleIllustration name={order.required_vehicle_type} /></div>}
      {requirements.length > 0
        ? <ul className="divide-y divide-border">{requirements.map((check) => <RequirementRow key={check.key} check={check} vehicle={vehicle} />)}</ul>
        : <p className="text-sm text-muted-foreground">A operação não cadastrou exigências de veículo para este frete.</p>}
      {order.special_requirements && (
        <div className="border-t border-border py-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-muted-foreground">Exigências especiais</p>
            <LevelBadge level="mandatory" />
          </div>
          <p className="mt-1 whitespace-pre-line break-words text-sm font-semibold">{order.special_requirements}</p>
        </div>
      )}

      {vehicles.length > 1 && (
        <fieldset className="mt-4 border-t border-border pt-4">
          <legend className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Veículo que você vai usar</legend>
          <div className="mt-2 space-y-2">
            {vehicles.map((item) => (
              <label key={item.id} className={cn('flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2',
                item.id === vehicleId && 'border-brand bg-brand/10')}>
                <input type="radio" name="offer-vehicle" className="h-5 w-5 accent-[var(--brand)]" checked={item.id === vehicleId}
                  onChange={() => onVehicleChange(item.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{[item.vehicle_type, item.plate].filter(Boolean).join(' · ') || 'Veículo'}</span>
                  <span className={cn('block text-xs', item.compatibility.blocked ? 'text-destructive' : 'text-muted-foreground')}>
                    {item.compatibility.blocked ? 'Não atende aos requisitos obrigatórios' : 'Pode ser usado neste frete'}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {vehicles.length === 1 && vehicle && (
        <p className="mt-4 border-t border-border pt-4 text-sm">
          <span className="text-muted-foreground">Seu veículo cadastrado: </span>
          <span className="font-semibold">{[vehicle.vehicle_type, vehicle.plate].filter(Boolean).join(' · ') || 'Veículo'}</span>
        </p>
      )}

      {notice && (
        <p role={notice === 'incompatible' ? 'alert' : 'status'}
          className={cn('mt-4 flex gap-2 rounded-lg border p-3 text-sm',
            notice === 'incompatible' ? 'border-destructive/50 bg-destructive/10 text-destructive' : 'border-warning/50 bg-warning/10')}>
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{NOTICE[notice]}</span>
        </p>
      )}
    </OfferBlock>
  );
}
