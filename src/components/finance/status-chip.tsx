import { cn } from "@/lib/utils";
import { PAYMENT_STATUS_LABEL, paymentStatusChip, type DriverPaymentStatus } from "@/lib/finance";

export interface StatusChipProps {
  status: DriverPaymentStatus;
  className?: string;
}

export function StatusChip({ status, className }: StatusChipProps) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold", paymentStatusChip(status), className)}>
      {PAYMENT_STATUS_LABEL[status]}
    </span>
  );
}
