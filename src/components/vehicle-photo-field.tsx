import { useEffect, useId, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { VehiclePhoto } from '@/components/vehicle-photo';
import { removeVehiclePhoto, uploadVehiclePhoto } from '@/lib/vehicle-photo-upload';
import { VEHICLE_PHOTO_ACCEPT, VEHICLE_PHOTO_MAX_SOURCE_BYTES, vehiclePhotoProblem } from '@/lib/vehicle-photo';

export interface VehiclePhotoFieldProps {
  vehicleId: string;
  /** Photo currently linked to the vehicle. */
  path: string | null | undefined;
  url?: string | null | undefined;
  /** Used in the image description, e.g. "Volkswagen Saveiro · ABC1D23". */
  vehicleLabel: string;
  /** Called after the photo was saved or removed so the caller can reload. */
  onChanged: () => void | Promise<void>;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Camera or gallery selection with a preview that is only stored after the
 * user confirms. Used by the driver profile and by the staff vehicle screens.
 */
export function VehiclePhotoField({ vehicleId, path, url, vehicleLabel, onChanged }: VehiclePhotoFieldProps) {
  const cameraId = useId();
  const galleryId = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const hasPhoto = Boolean(path || url);

  // The preview URL belongs to the selected file and is released with it.
  useEffect(() => {
    if (!selected) { setPreview(null); return; }
    const objectUrl = URL.createObjectURL(selected);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selected]);

  function choose(files: FileList | null) {
    const file = files?.[0] ?? null;
    // Allow picking the same file again after cancelling.
    if (cameraRef.current) cameraRef.current.value = '';
    if (galleryRef.current) galleryRef.current.value = '';
    if (!file) return;
    const problem = vehiclePhotoProblem(file, VEHICLE_PHOTO_MAX_SOURCE_BYTES);
    if (problem) { toast.error(problem); return; }
    setSelected(file);
  }

  async function save() {
    if (!selected || busy) return;
    setBusy('save');
    try {
      await uploadVehiclePhoto(vehicleId, selected);
      await onChanged();
      setSelected(null);
      toast.success('Foto do veículo salva.');
    } catch (error) {
      toast.error(message(error, 'Não foi possível salvar a foto.'));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy('remove');
    try {
      await removeVehiclePhoto(vehicleId);
      await onChanged();
      toast.success('Foto do veículo removida.');
    } catch (error) {
      toast.error(message(error, 'Não foi possível remover a foto.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-muted">
        {preview ? (
          <img src={preview} alt={`Prévia da nova foto de ${vehicleLabel}`} className="h-full w-full object-contain" />
        ) : (
          <VehiclePhoto vehicleId={vehicleId} path={path} url={url} alt={`Foto de ${vehicleLabel}`} fit="contain" caption className="h-full w-full" />
        )}
      </div>

      <input ref={cameraRef} id={cameraId} type="file" accept={VEHICLE_PHOTO_ACCEPT} capture="environment" className="sr-only" tabIndex={-1}
        aria-label="Tirar foto do veículo" onChange={(event) => choose(event.target.files)} />
      <input ref={galleryRef} id={galleryId} type="file" accept={VEHICLE_PHOTO_ACCEPT} className="sr-only" tabIndex={-1}
        aria-label="Escolher foto do veículo na galeria" onChange={(event) => choose(event.target.files)} />

      {selected ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground" role="status">Confira a prévia. A foto só é enviada depois de salvar.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setSelected(null)}>
              <X className="h-4 w-4" aria-hidden="true" /> Cancelar
            </Button>
            <Button type="button" disabled={busy !== null} onClick={save}>
              {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {busy === 'save' ? 'Enviando…' : 'Salvar foto'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => cameraRef.current?.click()}>
              <Camera className="h-4 w-4" aria-hidden="true" /> Tirar foto
            </Button>
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => galleryRef.current?.click()}>
              <ImagePlus className="h-4 w-4" aria-hidden="true" /> Galeria
            </Button>
          </div>
          {hasPhoto && (
            <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={remove} className="w-full text-destructive hover:text-destructive">
              {busy === 'remove' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Remover foto
            </Button>
          )}
          <p className="text-[11px] text-muted-foreground">JPG, PNG ou WEBP. A foto é reduzida automaticamente para carregar rápido no celular.</p>
        </div>
      )}
    </div>
  );
}
