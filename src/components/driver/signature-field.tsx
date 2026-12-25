import { useCallback, useRef, useState, type PointerEvent } from "react";
import { Expand, Eraser } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface SignatureFieldProps {
  onChange: (value: string | null) => void;
  disabled?: boolean;
}
type Point = { x: number; y: number };
type Stroke = Point[];

/** Normalized strokes survive resizing, rotation and opening the full-screen editor. */
export function SignatureField({ onChange, disabled = false }: SignatureFieldProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasInk, setHasInk] = useState(false);
  const strokes = useRef<Stroke[]>([]);
  const pointer = useRef<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const redraw = useCallback(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, node.width, node.height);
    context.strokeStyle = "#0f172a";
    context.fillStyle = "#0f172a";
    context.lineWidth = 2.5 * window.devicePixelRatio;
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const stroke of strokes.current) {
      const first = stroke[0];
      if (!first) continue;
      context.beginPath();
      context.moveTo(first.x * node.width, first.y * node.height);
      for (const point of stroke) context.lineTo(point.x * node.width, point.y * node.height);
      context.stroke();
      if (stroke.length === 1) {
        context.beginPath();
        context.arc(first.x * node.width, first.y * node.height, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }, []);
  const attachCanvas = useCallback((node: HTMLCanvasElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    canvas.current = node;
    if (!node) return;
    const resize = () => {
      const bounds = node.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      node.width = Math.round(bounds.width * window.devicePixelRatio);
      node.height = Math.round(bounds.height * window.devicePixelRatio);
      redraw();
    };
    observer.current = new ResizeObserver(resize);
    observer.current.observe(node);
    resize();
  }, [redraw]);
  const point = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / bounds.width, y: (event.clientY - bounds.top) / bounds.height };
  };
  const finish = (event: PointerEvent<HTMLCanvasElement>) => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    onChange(event.currentTarget.toDataURL("image/png"));
  };
  const surface = (full: boolean) => <canvas ref={attachCanvas} aria-label="Área para desenhar assinatura" role="img"
    className={cn("block w-full touch-none select-none rounded-xl border border-border", full ? "h-full min-h-0" : "h-44")}
    onPointerDown={(event) => {
      if (disabled || pointer.current !== null) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      pointer.current = event.pointerId;
      strokes.current.push([point(event)]);
      setHasInk(true);
      redraw();
    }}
    onPointerMove={(event) => {
      if (pointer.current !== event.pointerId) return;
      event.preventDefault();
      strokes.current[strokes.current.length - 1]?.push(point(event));
      redraw();
    }} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />;
  const clear = () => { strokes.current = []; pointer.current = null; setHasInk(false); redraw(); onChange(null); };
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Assinatura</span>
      <button type="button" disabled={disabled} onClick={() => setExpanded(true)} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring">
        <Expand className="h-4 w-4" />Tela cheia
      </button>
    </div>
    {!expanded && surface(false)}
    <button type="button" disabled={disabled || !hasInk} onClick={clear} className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground disabled:opacity-50">
      <Eraser className="h-4 w-4" />Limpar assinatura
    </button>
    <Dialog open={expanded} onOpenChange={setExpanded}>
      <DialogContent className="inset-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col rounded-none p-4 data-[state=open]:animate-none data-[state=closed]:animate-none sm:rounded-none" onPointerDownOutside={(event) => event.preventDefault()}>
        <DialogTitle className="pr-8">Assinatura em tela cheia</DialogTitle>
        <DialogDescription>Assine com o dedo na área abaixo. Você pode girar o celular para ter mais espaço.</DialogDescription>
        <div className="min-h-0 flex-1">{expanded && surface(true)}</div>
        <div className="flex shrink-0 gap-3 pb-[env(safe-area-inset-bottom)]">
          <button type="button" disabled={!hasInk} onClick={clear} className="min-h-11 flex-1 rounded-xl border border-border px-3 disabled:opacity-50">Limpar assinatura</button>
          <button type="button" onClick={() => setExpanded(false)} className="min-h-11 flex-1 rounded-xl bg-primary px-3 font-semibold text-primary-foreground">Usar assinatura</button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}