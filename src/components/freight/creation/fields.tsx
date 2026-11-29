import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';

export interface FreightSectionProps extends ComponentProps<'details'> {
  title: string;
  number: string;
  icon: ReactNode;
}
export function FreightSection({ title, number, icon, children, className, ...props }: FreightSectionProps) {
  return <details open {...props} className={cn('group/section min-w-0 border-b border-border bg-surface px-4 py-6 sm:px-7', className)}>
    <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent text-brand">{icon}</span>
      <h2 className="min-w-0 flex-1 text-lg font-semibold tracking-normal">{title}</h2>
      <span className="text-xs font-medium text-muted-foreground">{number}</span>
      <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open/section:rotate-180" />
    </summary>
    <div className="mt-6 min-w-0">{children}</div>
  </details>;
}
export function FieldGrid({ children, className }: ComponentProps<'div'>) {
  return <div className={cn('grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2', className)}>{children}</div>;
}
export interface TextFieldProps extends Omit<ComponentProps<'input'>, 'onChange'> {
  label: string;
  onChange: (value: string) => void;
  full?: boolean;
}
export function TextField({ label, full, onChange, className, required, ...props }: TextFieldProps) {
  return <label className={cn('block min-w-0 space-y-1.5', full && 'sm:col-span-2')}>
    <span className="block text-xs font-medium text-muted-foreground">{label}{required && <span className="ml-1 text-destructive">*</span>}</span>
    <Input {...props} required={required} onChange={e => onChange(e.target.value)} className={cn('h-11 rounded-md bg-surface shadow-none', className)} />
  </label>;
}
export interface SelectFieldProps extends ComponentProps<'select'> { label: string; }
export function SelectField({ label, children, className, ...props }: SelectFieldProps) {
  return <label className="block min-w-0 space-y-1.5"><span className="block text-xs font-medium text-muted-foreground">{label}{props.required && <span className="ml-1 text-destructive">*</span>}</span><select {...props} className={cn('h-11 w-full min-w-0 rounded-md border border-input bg-surface px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50', className)}>{children}</select></label>;
}
export function SummaryValue({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value || 'Pendente'}</dd></div>;
}