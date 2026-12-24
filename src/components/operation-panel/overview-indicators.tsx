import { memo } from "react";
import { AlertTriangle, CalendarCheck, CalendarClock, CalendarDays, CalendarX, CheckCircle2, Clock3, History, Hourglass, MapPin, Package, PackageOpen, Radio, Truck, UserCheck, UserX, Users, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BoardOrder } from "@/lib/operation-board";
import {
  DRIVER_INDICATORS,
  FREIGHT_INDICATORS,
  driverIndicatorRows,
  freightIndicatorOrders,
  type DriverIndicatorKey,
  type FreightIndicatorKey,
  type PanelDriver,
} from "@/lib/operation-panel";
import { RESERVATION_INDICATORS, reservationGroups, type ReservationIndicatorKey } from "@/lib/reservations";

type IndicatorKey = FreightIndicatorKey | DriverIndicatorKey | `res_${ReservationIndicatorKey}`;
const ICONS: Record<IndicatorKey, React.ComponentType<{ className?: string }>> = {
  res_future: CalendarDays, res_today: CalendarClock, res_confirmed: CalendarCheck, res_awaiting_start: Hourglass, res_in_progress: Truck, res_late: CalendarX, res_absent: UserX, res_rescheduled: History,
  active: Package, awaiting_driver: Clock3, awaiting_pickup: Truck, loading: PackageOpen, transit: Zap, near: MapPin, done: CheckCircle2, incident: AlertTriangle,
  online: Radio, available: UserCheck, operating: Users, offline: UserX,
};

export interface OverviewIndicatorsProps {
  orders: BoardOrder[];
  fleet: PanelDriver[];
  now: number;
  /** Minutes after the pickup time before a reservation counts as late. */
  lateToleranceMinutes: number;
  selected: string | null;
  onSelect: (key: string) => void;
}

function Indicator({ id, label, hint, value, tone, active, onSelect }: { id: IndicatorKey; label: string; hint: string; value: number; tone?: "danger" | "success" | undefined; active: boolean; onSelect: (key: string) => void }) {
  const Icon = ICONS[id];
  return (
    <button
      type="button"
      title={hint}
      aria-pressed={active}
      onClick={() => onSelect(id)}
      className={cn(
        "flex min-w-0 flex-col justify-between gap-2 rounded-md border border-border bg-background p-3 text-left transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-ring",
        active && "border-brand bg-accent",
      )}
    >
      <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className={cn("h-4 w-4 shrink-0", tone === "danger" && value > 0 ? "text-destructive" : tone === "success" ? "text-success" : "text-brand")} />
        <span className="truncate">{label}</span>
      </span>
      <span className={cn("text-3xl font-bold tabular-nums", tone === "danger" && value > 0 && "text-destructive")}>{value}</span>
    </button>
  );
}

export const OverviewIndicators = memo(function OverviewIndicators({ orders, fleet, now, lateToleranceMinutes, selected, onSelect }: OverviewIndicatorsProps) {
  const reservations = reservationGroups(orders, now, lateToleranceMinutes);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-8" role="group" aria-label="Indicadores de fretes">
        {FREIGHT_INDICATORS.map((item) => (
          <Indicator key={item.key} id={item.key} label={item.label} hint={item.hint} value={freightIndicatorOrders(item.key, orders, now).length} tone={item.key === "incident" ? "danger" : item.key === "done" ? "success" : undefined} active={selected === item.key} onSelect={onSelect} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Indicadores de motoristas">
        {DRIVER_INDICATORS.map((item) => (
          <Indicator key={item.key} id={item.key} label={item.label} hint={item.hint} value={driverIndicatorRows(item.key, fleet, orders).length} tone={item.key === "online" || item.key === "available" ? "success" : undefined} active={selected === item.key} onSelect={onSelect} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 2xl:grid-cols-8" role="group" aria-label="Indicadores de reservas">
        {RESERVATION_INDICATORS.map((item) => (
          <Indicator key={item.key} id={`res_${item.key}`} label={item.label} hint="Fretes agendados (reservas)." value={reservations[item.key].length} tone={item.key === "late" || item.key === "absent" ? "danger" : undefined} active={selected === `res_${item.key}`} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
});
