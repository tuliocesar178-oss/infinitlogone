import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BadgeCheck, UserRound } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { VehiclePhoto } from '@/components/vehicle-photo';
import { vehicleMatchesRequirement, vehicleTitle } from '@/lib/vehicle-photo';

export interface OrderDriverVehicleProps {
  orderId: string;
}

const VEHICLE_COLUMNS = 'id, plate, brand, model, vehicle_type, color, axles, body_type, capacity_kg, photo_path, photo_url';

/**
 * Driver and vehicle recorded on a freight, for the operations team. Flags
 * when the vehicle differs from the type requested or from the vehicle now
 * linked to the driver, so mismatches are spotted before the pickup.
 */
export function OrderDriverVehicle({ orderId }: OrderDriverVehicleProps) {
  const query = useQuery({
    // Shares the order prefix so existing refreshes of the freight also reload it.
    queryKey: ['order', orderId, 'driver-vehicle'],
    queryFn: async () => {
      const { data: order, error } = await supabase.from('orders')
        .select('driver_id, vehicle_id, required_vehicle_type').eq('id', orderId).maybeSingle();
      if (error) throw new Error('Não foi possível carregar o motorista e o veículo.');
      if (!order?.driver_id) return { order, driver: null, profile: null, vehicle: null };
      const [driverResult, profileResult, vehicleResult] = await Promise.all([
        supabase.from('drivers').select('user_id, full_name, photo_url, phone, license_category, current_vehicle_id').eq('user_id', order.driver_id).maybeSingle(),
        supabase.from('profiles').select('full_name, avatar_url, phone').eq('id', order.driver_id).maybeSingle(),
        order.vehicle_id
          ? supabase.from('vehicles').select(VEHICLE_COLUMNS).eq('id', order.vehicle_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (driverResult.error || vehicleResult.error) throw new Error('Não foi possível carregar o motorista e o veículo.');
      return { order, driver: driverResult.data, profile: profileResult.data, vehicle: vehicleResult.data };
    },
  });

  if (query.isPending) return <div className="h-28 animate-pulse rounded-2xl bg-muted" role="status" aria-label="Carregando motorista e veículo" />;
  if (query.isError) return <p className="text-sm text-destructive" role="alert">Não foi possível carregar o motorista e o veículo.</p>;

  const { order, driver, profile, vehicle } = query.data;
  if (!order?.driver_id) return <p className="text-sm text-muted-foreground">Nenhum motorista designado para este frete.</p>;

  const driverName = profile?.full_name ?? driver?.full_name ?? 'Motorista';
  const driverPhoto = profile?.avatar_url ?? driver?.photo_url ?? null;
  const match = vehicleMatchesRequirement(order.required_vehicle_type, vehicle?.vehicle_type);
  const replaced = Boolean(vehicle && driver?.current_vehicle_id && driver.current_vehicle_id !== vehicle.id);
  const facts = vehicle
    ? [vehicle.vehicle_type, vehicle.body_type, vehicle.color, vehicle.axles != null ? `${vehicle.axles} eixos` : null,
        vehicle.capacity_kg != null ? `${Number(vehicle.capacity_kg).toLocaleString('pt-BR')} kg` : null].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex items-center gap-3 rounded-2xl border border-border p-3">
        {driverPhoto ? (
          <img src={driverPhoto} alt={`Foto de ${driverName}`} loading="lazy" className="h-16 w-16 shrink-0 rounded-2xl object-cover" />
        ) : (
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-muted"><UserRound className="h-7 w-7 text-muted-foreground" aria-hidden="true" /></span>
        )}
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase text-muted-foreground">Motorista</div>
          <Link to="/ops/motoristas/$id" params={{ id: order.driver_id }} className="block truncate font-semibold hover:underline">{driverName}</Link>
          <div className="truncate text-xs text-muted-foreground">
            {[profile?.phone ?? driver?.phone, driver?.license_category ? `CNH ${driver.license_category}` : null].filter(Boolean).join(' · ') || 'Contato não informado'}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border p-3">
        <div className="flex items-center gap-3">
          <VehiclePhoto vehicleId={vehicle?.id} path={vehicle?.photo_path} url={vehicle?.photo_url}
            alt={vehicle ? `Foto de ${vehicleTitle(vehicle)}` : 'Veículo'} fit="contain" className="h-16 w-24 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase text-muted-foreground">Veículo do frete</div>
            {vehicle ? (
              <>
                <Link to="/ops/veiculos/$id" params={{ id: vehicle.id }} className="block truncate font-semibold hover:underline">{vehicleTitle(vehicle)}</Link>
                <div className="font-mono text-xs font-semibold text-brand">{vehicle.plate || 'Placa pendente'}</div>
                {facts && <div className="truncate text-xs text-muted-foreground">{facts}</div>}
              </>
            ) : (
              <div className="text-sm text-muted-foreground">Motorista sem veículo vinculado ao cadastro.</div>
            )}
          </div>
        </div>
        {vehicle && !vehicle.photo_path && !vehicle.photo_url && (
          <p className="mt-2 text-xs text-muted-foreground">Foto do veículo não cadastrada.</p>
        )}
        {match === 'match' && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-success"><BadgeCheck className="h-4 w-4" aria-hidden="true" /> Corresponde ao veículo solicitado ({order.required_vehicle_type}).</p>
        )}
        {match === 'mismatch' && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning" role="status"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> Frete solicitou {order.required_vehicle_type}; veículo cadastrado é {vehicle?.vehicle_type}.</p>
        )}
        {replaced && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning" role="status"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" /> O motorista está vinculado a outro veículo no cadastro.</p>
        )}
      </div>
    </div>
  );
}
