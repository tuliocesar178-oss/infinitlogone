import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { VehiclePhotoField } from '@/components/vehicle-photo-field';
import { vehicleTitle } from '@/lib/vehicle-photo';

const VEHICLE_COLUMNS = 'id, plate, brand, model, vehicle_type, color, axles, body_type, capacity_kg, photo_path, photo_url';

export interface MyVehicleCardProps {
  userId: string;
  /** Vehicle linked to the driver by the operations team. */
  currentVehicleId: string | null | undefined;
}

/**
 * The driver's vehicle with its photo. The vehicle shown is the one linked to
 * the registration (the same one recorded on accepted freights), so the photo
 * is always stored on the right vehicle.
 */
export function MyVehicleCard({ userId, currentVehicleId }: MyVehicleCardProps) {
  const queryClient = useQueryClient();
  const queryKey = ['driver-my-vehicle', userId, currentVehicleId ?? null];
  const vehicleQuery = useQuery({
    enabled: Boolean(userId),
    queryKey,
    queryFn: async () => {
      const base = supabase.from('vehicles').select(VEHICLE_COLUMNS);
      // The linked vehicle wins; a vehicle owned by the driver is the fallback.
      const { data, error } = currentVehicleId
        ? await base.eq('id', currentVehicleId).maybeSingle()
        : await base.eq('owner_driver_id', userId).order('created_at', { ascending: true }).limit(1).maybeSingle();
      if (error) throw new Error('Não foi possível carregar o veículo.');
      return data;
    },
  });
  const vehicle = vehicleQuery.data;

  if (vehicleQuery.isPending) {
    return <div className="h-40 animate-pulse rounded-2xl bg-muted" role="status" aria-label="Carregando veículo" />;
  }
  if (vehicleQuery.isError) {
    return <p className="text-sm text-destructive" role="alert">Não foi possível carregar o veículo. Tente novamente em instantes.</p>;
  }
  if (!vehicle) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhum veículo vinculado ao seu cadastro. Peça à operação para vincular o veículo; depois disso você poderá enviar a foto aqui.
      </p>
    );
  }

  const label = [vehicleTitle(vehicle), vehicle.plate].filter(Boolean).join(' · ');
  const details: Array<[string, string | null]> = [
    ['Tipo', vehicle.vehicle_type],
    ['Marca e modelo', [vehicle.brand, vehicle.model].filter(Boolean).join(' ') || null],
    ['Placa', vehicle.plate || null],
    ['Cor', vehicle.color],
    ['Eixos', vehicle.axles != null ? String(vehicle.axles) : null],
    ['Carroceria', vehicle.body_type],
    ['Capacidade', vehicle.capacity_kg != null ? `${Number(vehicle.capacity_kg).toLocaleString('pt-BR')} kg` : null],
  ];

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Foto do veículo</h3>
        <VehiclePhotoField
          vehicleId={vehicle.id}
          path={vehicle.photo_path}
          url={vehicle.photo_url}
          vehicleLabel={label}
          onChanged={async () => { await queryClient.invalidateQueries({ queryKey }); }}
        />
      </div>
      <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3">
        {details.filter(([, value]) => value).map(([name, value]) => (
          <div key={name} className="min-w-0">
            <dt className="text-[10px] font-bold uppercase text-muted-foreground">{name}</dt>
            <dd className="mt-0.5 truncate text-sm font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
