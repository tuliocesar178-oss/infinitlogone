import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PanelSectionProps {
  id: string;
  title: string;
  summary?: string | undefined;
  collapsed: boolean;
  onToggle: (id: string) => void;
  actions?: ReactNode;
  children: ReactNode;
}

/** A work area the operator can fold; a folded area renders nothing below its header. */
export function PanelSection({ id, title, summary, collapsed, onToggle, actions, children }: PanelSectionProps) {
  return (
    <section id={`painel-${id}`} aria-labelledby={`painel-${id}-titulo`} className="min-w-0 scroll-mt-4 rounded-lg border border-border bg-card">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2 sm:px-4">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={`painel-${id}-conteudo`}
          onClick={() => onToggle(id)}
          className="flex min-w-0 items-center gap-2 rounded-md py-1 text-left focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", collapsed && "-rotate-90")} aria-hidden />
          <h2 id={`painel-${id}-titulo`} className="truncate text-base font-semibold tracking-tight sm:text-lg">{title}</h2>
          {summary && <span className="hidden truncate text-sm text-muted-foreground sm:inline">· {summary}</span>}
        </button>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      {!collapsed && <div id={`painel-${id}-conteudo`} className="min-w-0 border-t border-border p-3 sm:p-4">{children}</div>}
    </section>
  );
}
