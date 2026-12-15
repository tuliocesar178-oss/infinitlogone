import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { VEHICLE_PHOTO_BUCKET, VEHICLE_PHOTO_PLACEHOLDER, isVehiclePhotoPath } from '@/lib/vehicle-photo';
import { cn } from '@/lib/utils';

export interface VehiclePhotoProps {
  vehicleId: string | null | undefined;
  /** Private storage path kept on the vehicle. */
  path: string | null | undefined;
  /** Photos saved before paths existed, or URLs already signed by the server. */
  url?: string | null | undefined;
  alt: string;
  className?: string;
  /** `contain` keeps the whole vehicle visible; `cover` suits small thumbnails. */
  fit?: 'contain' | 'cover';
  /** Shows the "not registered" caption inside the placeholder. */
  caption?: boolean;
}

const SIGNED_SECONDS = 60 * 60;

/**
 * Shows a vehicle photo from private storage. The link is signed for the
 * signed-in staff member or driver and renewed before it expires, so an open
 * screen never ends up with a broken image.
 */
export function VehiclePhoto({ vehicleId, path, url, alt, className, fit = 'cover', caption = false }: VehiclePhotoProps) {
  const queryClient = useQueryClient();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const validPath = vehicleId && isVehiclePhotoPath(vehicleId, path) ? path : null;
  const queryKey = ['vehicle-photo', validPath];
  const signed = useQuery({
    enabled: Boolean(validPath),
    queryKey,
    staleTime: (SIGNED_SECONDS - 10 * 60) * 1000,
    refetchInterval: (SIGNED_SECONDS - 10 * 60) * 1000,
    queryFn: async () => {
      if (!validPath) return null;
      const { data, error } = await supabase.storage.from(VEHICLE_PHOTO_BUCKET).createSignedUrl(validPath, SIGNED_SECONDS);
      if (error) return null;
      return data.signedUrl;
    },
  });
  const src = validPath ? signed.data ?? null : url ?? null;

  if (validPath && signed.isPending) {
    return <div className={cn('animate-pulse bg-muted', className)} role="status" aria-label="Carregando foto do veículo" />;
  }
  if (!src || failedSrc === src) {
    return (
      <div className={cn('grid place-items-center bg-muted text-muted-foreground', className)} role="img" aria-label={VEHICLE_PHOTO_PLACEHOLDER}>
        <div className="flex flex-col items-center gap-1.5 px-2 text-center">
          <Truck className="h-6 w-6" aria-hidden="true" />
          {caption && <span className="text-xs font-medium">{VEHICLE_PHOTO_PLACEHOLDER}</span>}
        </div>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn(fit === 'contain' ? 'object-contain' : 'object-cover', 'bg-muted', className)}
      onError={() => {
        setFailedSrc(src);
        // An expired link is renewed once; a missing file keeps the placeholder.
        if (validPath) void queryClient.invalidateQueries({ queryKey });
      }}
    />
  );
}
