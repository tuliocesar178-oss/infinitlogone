import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Package } from 'lucide-react';
import { getOfferCargoPhotos } from '@/lib/driver-offer.functions';
import { formatWeight, type DriverOfferOrder } from '@/lib/driver-offer';
import { OfferBlock, OfferField, OfferFields } from './offer-block';

function CargoPhotos({ offerId }: { offerId: string }) {
  const load = useServerFn(getOfferCargoPhotos);
  const photos = useQuery({
    queryKey: ['driver-offer-photos', offerId],
    queryFn: () => load({ data: { offerId } }),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  if (photos.isPending) return <p className="mt-4 text-xs text-muted-foreground" role="status">Verificando fotos da carga…</p>;
  if (photos.isError) return <p className="mt-4 text-xs text-muted-foreground">Não foi possível carregar as fotos da carga agora.</p>;
  if (!photos.data.length) return null;
  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Fotos da carga</h3>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {photos.data.map((photo) => (
          <li key={photo.id}>
            <a href={photo.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir foto ${photo.label}`}>
              <img src={photo.url} alt={`Foto da carga: ${photo.label}`} width={160} height={160} loading="lazy" decoding="async"
                className="aspect-square w-full rounded-lg bg-muted object-cover" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OfferCargo({ order, offerId }: { order: DriverOfferOrder; offerId: string }) {
  const product = order.cargo_product || order.cargo_type || null;
  return (
    <OfferBlock open title="O que será transportado" icon={<Package className="h-4 w-4" />}>
      <OfferFields>
        <OfferField label="Produto" essential value={product} className="col-span-2" />
        <OfferField label="Descrição da mercadoria" value={order.cargo_description} className="col-span-2" />
        <OfferField label="Categoria da carga" value={order.cargo_product ? order.cargo_type : null} />
        <OfferField label="Peso total" essential value={formatWeight(order.cargo_weight_kg)} />
        <OfferField label="Volume" essential
          value={order.cargo_volume_m3 ? `${Number(order.cargo_volume_m3).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m³` : null} />
        <OfferField label="Quantidade de volumes" value={order.volumes ? String(order.volumes) : null} />
        <OfferField label="Dimensões da carga" value={order.cargo_dimensions ? `${order.cargo_dimensions} m` : null} />
        <OfferField label="Tipo de embalagem" value={order.cargo_package_type} />
        <OfferField label="Tipo de operação" value={order.operation_type} />
        <OfferField label="Ajudante" essential
          value={order.helpers_required == null ? null
            : order.helpers_required ? `Necessário${order.helpers_count ? ` (${order.helpers_count})` : ''}` : 'Não necessário'} />
        <OfferField label="Observações importantes" value={order.notes} className="col-span-2" />
      </OfferFields>
      <CargoPhotos offerId={offerId} />
    </OfferBlock>
  );
}
