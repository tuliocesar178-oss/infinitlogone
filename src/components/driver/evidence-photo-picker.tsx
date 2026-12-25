import { useRef, useState, useEffect } from "react";
import { Camera, ImagePlus, X, RefreshCw, CheckCircle2, FileImage } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { driverPhotoCategories, appendDriverPhotos, selectDriverPhotos, type DriverPhotoCategory, type DriverPhotoSelection } from "@/lib/driver-photo-categories";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { LightweightCamera } from "@/components/lightweight-camera";

export interface EvidencePhotoPickerProps { stage: "pickup" | "delivery"; orderId: string; items: DriverPhotoSelection[]; onChange: (items: DriverPhotoSelection[]) => void; disabled?: boolean;
  /** Proofs of one stop of a multi-stop freight: its own categories and only its own files. */
  stop?: { id: string; categories: DriverPhotoCategory[] }; }
export function EvidencePhotoPicker({ stage, orderId, items, onChange, disabled, stop }: EvidencePhotoPickerProps) {
  const categories: DriverPhotoCategory[] = stop?.categories.length ? stop.categories : driverPhotoCategories(stage);
  const first = categories[0] ?? { value: "foto", kind: "foto", label: "Foto" };
  const [category, setCategory] = useState(first.value);
  const [preview, setPreview] = useState<File | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>();
  useEffect(() => {
    if (!preview) { setPreviewUrl(undefined); return; }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);
  // Capture the destination synchronously before opening the native picker.
  const destination = useRef<{ category: DriverPhotoCategory; replace: string | null }>({ category: first, replace: null });
  const gallery = useRef<HTMLInputElement>(null);
  const selected = categories.find(c => c.value === category) ?? first;
  const history = useQuery({ queryKey: ["driver-evidence-history", orderId, stop?.id ?? "frete"], queryFn: async () => {
    const base = supabase.from("order_attachments").select("id,kind,label,file_path,mime_type,metadata").eq("order_id", orderId);
    const r = await (stop ? base.eq("stop_id", stop.id) : base.is("stop_id", null)).order("created_at", { ascending: false });
    if (r.error) throw r.error;
    return Promise.all((r.data ?? []).map(async item => { const signed = await supabase.storage.from("order-files").createSignedUrl(item.file_path, 300); return { ...item, url: signed.data?.signedUrl }; }));
  } });
  function add(files: File[]) {
    const target = destination.current;
    if (!files.length) return;
    const incoming = selectDriverPhotos(files, target.category);
    onChange(appendDriverPhotos(target.replace ? items.filter(i => i.id !== target.replace) : items, incoming));
    destination.current = { category: target.category, replace: null };
  }
  function open(target: DriverPhotoCategory, source: "camera" | "gallery", replace: string | null = null) {
    if (disabled) return;
    setPreview(null);
    destination.current = { category: target, replace };
    setCategory(target.value);
    if (source === "camera") setCameraOpen(true);
    else gallery.current?.click();
  }
  return <div className="space-y-3">
    <p className="text-sm text-muted-foreground">Toque no cartão para tirar a foto. Ela ficará na categoria escolhida.</p>
    <div className="grid grid-cols-2 gap-2" aria-label="Categorias de fotos">{categories.map(c => {
      const count = items.filter(item => item.category === c.value).length;
      return <div key={c.value} className={cn("min-w-0 overflow-hidden rounded-xl border bg-card text-card-foreground", category === c.value ? "border-primary/60" : "border-border")}>
        <button type="button" aria-label={`Tirar foto: ${c.label}`} disabled={disabled} onClick={() => open(c, "camera")} className="flex min-h-32 w-full flex-col items-start gap-2 p-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50">
          <span className="flex w-full items-center justify-between gap-2"><Camera aria-hidden className="size-5 text-primary" />{count > 0 && <CheckCircle2 aria-hidden className="size-4 text-success" />}</span>
          <span className="break-words text-sm font-semibold leading-snug">{c.label}</span>
          <span className={cn("mt-auto text-xs", count ? "text-success" : "text-muted-foreground")}>{count ? `${count} foto(s) selecionada(s)` : "Tirar foto"}</span>
        </button>
        <button type="button" aria-label={`Galeria: ${c.label}`} disabled={disabled} onClick={() => open(c, "gallery")} className="flex min-h-10 w-full items-center justify-center gap-1 border-t border-border px-2 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"><ImagePlus aria-hidden className="size-3.5 shrink-0" />Galeria / arquivo</button>
      </div>;
    })}</div>
    {selected.kind === "canhoto" && <p className="text-sm text-warning">Confira se a data, a assinatura e todas as informações estão legíveis antes de enviar</p>}
    <LightweightCamera open={cameraOpen} onClose={() => setCameraOpen(false)} onCapture={file => add([file])} onGallery={() => gallery.current?.click()} />
    <input ref={gallery} aria-label="Selecionar imagens" type="file" hidden accept="image/*,application/pdf" multiple onChange={e => { add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    <p className="text-xs text-muted-foreground">As fotos só são abertas ao tocar em Visualizar, para economizar memória do celular.</p>
    <div className="space-y-2">{items.map(item => <div key={item.id} className="flex min-w-0 items-center gap-2 border-b border-border py-2"><Button type="button" aria-label={`Visualizar ${item.file.name}`} variant="ghost" size="icon" disabled={disabled || !item.file.type.startsWith("image/")} onClick={() => setPreview(item.file)}><FileImage className="size-5 text-primary" /></Button><div className="min-w-0 flex-1"><p className="text-sm">{item.label}</p><p className="truncate text-xs text-muted-foreground">{item.file.name}</p></div><Button type="button" aria-label={`Substituir ${item.file.name}`} variant="ghost" size="icon" disabled={disabled} onClick={() => open({ value: item.category, kind: item.kind, label: item.label }, "gallery", item.id)}><RefreshCw /></Button><Button type="button" aria-label={`Remover ${item.file.name}`} variant="ghost" size="icon" disabled={disabled} onClick={() => onChange(items.filter(i => i.id !== item.id))}><X /></Button></div>)}</div>
    {history.error && <p role="alert" className="text-sm text-destructive">Não foi possível consultar as fotos enviadas.</p>}
    {(history.data ?? []).map(item => <Button key={item.id} variant="ghost" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => item.url ? window.open(item.url, "_blank", "noopener,noreferrer") : toast.error("Não foi possível abrir o arquivo.")}><FileImage className="size-5 shrink-0 text-primary" /><span className="min-w-0 break-all">{item.label ?? item.kind} · Enviado</span></Button>)}
    <Dialog open={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>Visualizar foto</DialogTitle>
        <DialogDescription className="break-all">{preview?.name}</DialogDescription>
        {preview && previewUrl && <img src={previewUrl} alt={preview.name} decoding="async" className="max-h-[65dvh] w-full object-contain" />}
      </DialogContent>
    </Dialog>
  </div>;
}