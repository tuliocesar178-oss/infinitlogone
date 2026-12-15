import type { ReactNode } from "react";
import { useState } from "react";
import { BadgeCheck, Camera, CircleUserRound, X, Truck } from "lucide-react";
import type { TrackingDriver, TrackingVehicle } from "@/lib/client-tracking";
import { driverStatusLabel, vehicleName } from "@/lib/client-tracking";
import { VEHICLE_PHOTO_PLACEHOLDER } from "@/lib/vehicle-photo";

interface DriverDetailsProps {
  driver: TrackingDriver | null;
}

export interface DriverVehicleSectionProps {
  driver: TrackingDriver | null;
  vehicle: TrackingVehicle | null;
}

/** Who is carrying the freight and in which vehicle: side by side on wide screens, stacked on phones. */
export function DriverVehicleSection({ driver, vehicle }: DriverVehicleSectionProps) {
  return (
    <section aria-labelledby="driver-vehicle-heading" className="@container space-y-3">
      <h2 id="driver-vehicle-heading" className="text-base font-bold uppercase tracking-wide text-foreground">Seu motorista e veículo</h2>
      <div className="grid items-start gap-4 @lg:grid-cols-2">
        <DriverDetails driver={driver} />
        <VehicleDetails vehicle={vehicle} waitingDriver={!driver} />
      </div>
    </section>
  );
}

export function DriverDetails({ driver }: DriverDetailsProps) {
  const [photoFailed, setPhotoFailed] = useState<string | null>(null);
  return (
    <section className="card-soft p-5 sm:p-6" aria-labelledby="driver-heading">
      <div className="flex items-center gap-2">
        <CircleUserRound className="h-5 w-5 text-brand" />
        <h3 id="driver-heading" className="text-sm font-bold uppercase text-muted-foreground">Motorista</h3>
      </div>
      {!driver ? (
        <EmptyAssignment icon={<CircleUserRound className="h-7 w-7" />} text="Aguardando definição do motorista" />
      ) : (
        <div className="mt-5 flex flex-wrap items-center gap-4">
          {driver.photo_url && photoFailed !== driver.photo_url ? (
            <img src={driver.photo_url} alt={`Foto de ${driver.name ?? "motorista"}`} loading="lazy" decoding="async" onError={() => setPhotoFailed(driver.photo_url)} className="h-24 w-24 shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" />
          ) : (
            <div className="grid h-24 w-24 shrink-0 place-items-center rounded-2xl bg-secondary text-2xl font-semibold text-primary sm:h-28 sm:w-28">
              {(driver.name ?? "M").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{driver.name ?? "Motorista responsável"}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">Motorista responsável pelo frete</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success">
                <span className="h-2 w-2 rounded-full bg-success" /> {driverStatusLabel(driver)}
              </span>
              {driver.license_category && (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs text-secondary-foreground">CNH {driver.license_category}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

interface VehicleDetailsProps {
  vehicle: TrackingVehicle | null;
  /** No driver yet, so there is no vehicle to expect either. */
  waitingDriver?: boolean;
}

export function VehicleDetails({ vehicle, waitingDriver = true }: VehicleDetailsProps) {
  const [photoFailed, setPhotoFailed] = useState<string | null>(null);
  const mainPhoto = vehicle?.photo_url && photoFailed !== vehicle.photo_url ? vehicle.photo_url : null;
  const [openPhoto, setOpenPhoto] = useState<{ url: string; label: string | null } | null>(null);
  const details = vehicle
    ? [
        ["Tipo", vehicle.vehicle_type], ["Marca", vehicle.brand], ["Modelo", vehicle.model],
        ["Ano", vehicle.year], ["Placa", vehicle.plate], ["Cor", vehicle.color],
        ["Capacidade", vehicle.capacity_kg != null ? `${vehicle.capacity_kg.toLocaleString("pt-BR")} kg` : null],
        ["Eixos", vehicle.axles != null ? `${vehicle.axles}` : null], ["Carroceria", vehicle.body_type],
      ].filter((item) => item[1] !== null && item[1] !== "")
    : [];

  return (
    <section className="card-soft overflow-hidden" aria-labelledby="vehicle-heading">
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Truck className="h-5 w-5 text-brand" />
          <h3 id="vehicle-heading" className="text-sm font-bold uppercase text-muted-foreground">Veículo</h3>
        </div>
        {!vehicle ? (
          <EmptyAssignment icon={<Truck className="h-7 w-7" />} text={waitingDriver ? "Aguardando definição do veículo" : "Veículo ainda não informado para este frete"} />
        ) : (
          <>
            <div className="mt-5 space-y-4">
              <button
                type="button"
                disabled={!mainPhoto}
                onClick={() => mainPhoto && setOpenPhoto({ url: mainPhoto, label: vehicleName(vehicle) })}
                className="block aspect-[16/10] w-full overflow-hidden rounded-lg bg-secondary text-left disabled:cursor-default"
                aria-label={mainPhoto ? "Ampliar foto do veículo" : VEHICLE_PHOTO_PLACEHOLDER}
              >
                {mainPhoto ? (
                  <img src={mainPhoto} alt={`Foto do veículo ${vehicleName(vehicle)}`} loading="lazy" decoding="async" onError={() => setPhotoFailed(mainPhoto)} className="h-full w-full object-contain" />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-muted-foreground">
                    <Camera className="h-7 w-7" aria-hidden="true" />
                    <span className="text-xs font-medium">{VEHICLE_PHOTO_PLACEHOLDER}</span>
                  </div>
                )}
              </button>
              <div className="min-w-0">
                <p className="break-words text-xl font-semibold">{vehicleName(vehicle)}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-brand">{vehicle.plate || "Placa não informada"}</p>
                {vehicle.vehicle_type && <p className="mt-2 text-sm text-muted-foreground">{vehicle.vehicle_type}</p>}
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <BadgeCheck className="h-4 w-4 text-success" /> Veículo vinculado ao frete
                </div>
              </div>
            </div>
            {details.length > 0 && (
              <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 border-t pt-5">
                {details.map(([label, value]) => (
                  <div key={String(label)} className="min-w-0">
                    <dt className="text-[10px] font-bold uppercase text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {vehicle.photos.length > 1 && (
              <div className="mt-5 flex gap-2 overflow-x-auto border-t pt-5" aria-label="Galeria do veículo">
                {vehicle.photos.map((photo) => (
                  <button key={photo.url} type="button" onClick={() => setOpenPhoto(photo)} className="h-16 w-24 shrink-0 overflow-hidden rounded-md border">
                    <img src={photo.url} alt={photo.label ?? "Foto do veículo"} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {openPhoto && vehicle && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" role="dialog" aria-modal="true" onClick={() => setOpenPhoto(null)}>
          <button type="button" onClick={() => setOpenPhoto(null)} className="absolute right-5 top-5 rounded-full bg-background p-2" aria-label="Fechar foto"><X className="h-5 w-5" /></button>
          <img src={openPhoto.url} alt={openPhoto.label ?? vehicleName(vehicle)} className="max-h-[85vh] max-w-full rounded-lg object-contain" onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </section>
  );
}

function EmptyAssignment({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="mt-5 flex items-center gap-3 rounded-lg border border-dashed bg-secondary/50 p-4 text-muted-foreground">
      {icon}<span className="text-sm font-medium">{text}</span>
    </div>
  );
}