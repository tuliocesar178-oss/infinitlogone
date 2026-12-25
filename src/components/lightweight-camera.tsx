import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export interface LightweightCameraProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
  onGallery: () => void;
}

/** Avoids launching a second camera app; requests a bounded stream, without audio. */
export function LightweightCamera({ open, onClose, onCapture, onGallery }: LightweightCameraProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const captureLock = useRef(false);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(""); setReady(false); setBusy(false); captureLock.current = false;
    const stop = () => {
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
      if (video.current) video.current.srcObject = null;
    };
    const hidden = () => { if (document.hidden) { cancelled = true; stop(); setReady(false); setError("A câmera foi pausada. Feche e abra novamente ou use a galeria."); } };
    document.addEventListener("visibilitychange", hidden);
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Câmera indisponível neste navegador. Use a galeria.");
        const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
          facingMode: { ideal: "environment" }, width: { ideal: 1280, max: 1600 },
          height: { ideal: 960, max: 1600 }, frameRate: { ideal: 15, max: 15 },
        } });
        if (cancelled) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        if (video.current) { video.current.srcObject = media; await video.current.play(); }
      } catch (cause) {
        stop();
        if (!cancelled) setError(cause instanceof Error && cause.name === "NotAllowedError"
          ? "Permita o acesso à câmera no navegador ou escolha uma foto da galeria."
          : "Não foi possível abrir a câmera. Use a galeria ou feche e tente novamente.");
      }
    })();
    return () => { cancelled = true; document.removeEventListener("visibilitychange", hidden); stop(); };
  }, [open]);
  async function capture() {
    const node = video.current;
    if (!node?.videoWidth || !ready || captureLock.current) return;
    captureLock.current = true; setBusy(true);
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(1, 1600 / Math.max(node.videoWidth, node.videoHeight));
      canvas.width = Math.max(1, Math.round(node.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(node.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar a foto.");
      context.drawImage(node, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Não foi possível preparar a foto.")), "image/jpeg", 0.9));
      onCapture(new File([blob], `foto-${Date.now()}.jpg`, { type: "image/jpeg" }));
      onClose();
    } catch { setError("Não foi possível tirar a foto. Tente novamente ou use a galeria."); }
    finally { canvas.width = 0; canvas.height = 0; captureLock.current = false; setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}>
    <DialogContent className="inset-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col rounded-none p-4 data-[state=open]:animate-none sm:rounded-none">
      <DialogTitle className="pr-8">Câmera do aplicativo</DialogTitle>
      <DialogDescription>Enquadre o documento inteiro e confira a legibilidade antes de enviar.</DialogDescription>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-muted">
        <video ref={video} autoPlay playsInline muted aria-label="Imagem da câmera" className="h-full w-full object-contain" onLoadedData={() => setReady(true)} />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : !ready && <p role="status" className="text-sm text-muted-foreground">Abrindo câmera…</p>}
      <div className="grid shrink-0 grid-cols-2 gap-2 pb-[env(safe-area-inset-bottom)]">
        <Button type="button" variant="outline" disabled={busy} onClick={() => { onClose(); onGallery(); }}>Usar galeria</Button>
        <Button type="button" disabled={!ready || busy} onClick={() => void capture()}><Camera className="size-4" />{busy ? "Preparando…" : "Tirar foto"}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}