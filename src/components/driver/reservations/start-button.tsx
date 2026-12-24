import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { performDriverAction } from "@/lib/driver-action";
import { isReservationLockError, reservationLockMessage } from "@/lib/reservations";

export interface ReservationStartButtonProps {
  order: { id: string; status: string; pickup_window_start: string | null };
  userId: string;
  /** Lock as the server clock sees it; the database refuses the start again on its own. */
  locked: boolean;
  className?: string;
}

/** INICIAR FRETE: explains the lock before the scheduled date and starts the freight once it is released. */
export function ReservationStartButton({ order, userId, locked, className }: ReservationStartButtonProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function start() {
    if (locked) { setRefusal(reservationLockMessage(order.pickup_window_start)); return; }
    setBusy(true);
    try {
      await performDriverAction(order, "start_pickup", userId, null);
      toast.success("Frete iniciado. Siga para a coleta.");
      await Promise.all(["driver-reservations", "driver-active", "driver-tracked-orders", "driver-freights", "driver-nav-order"]
        .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      void navigate({ to: "/driver" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível iniciar o frete.";
      if (isReservationLockError(message)) {
        setRefusal(message);
        void queryClient.invalidateQueries({ queryKey: ["driver-reservations"] });
      } else toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        data-locked={locked}
        disabled={busy}
        onClick={() => void start()}
        variant={locked ? "outline" : "default"}
        className={cn("h-14 w-full text-base font-black uppercase tracking-wide", locked && "text-muted-foreground", className)}
      >
        {locked ? <Lock aria-hidden="true" /> : <Play aria-hidden="true" />}
        {busy ? "Iniciando…" : "Iniciar frete"}
      </Button>
      <AlertDialog open={refusal !== null} onOpenChange={(open) => { if (!open) setRefusal(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reserva ainda não liberada</AlertDialogTitle>
            <AlertDialogDescription>{refusal}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>Entendi</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
