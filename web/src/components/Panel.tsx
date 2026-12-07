import type { ReactNode } from "react";

interface Props {
  id?: string;
  title?: ReactNode;
  /** Shown before the title, e.g. a status icon. */
  icon?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  busy?: boolean;
  children: ReactNode;
}

/** A frosted-glass panel with an optional header: title and subtitle on the left, actions on the right. */
export function Panel({ id, title, icon, subtitle, actions, className, busy, children }: Props) {
  const hasHead = Boolean(title || subtitle || actions);
  return (
    <section
      id={id}
      className={["panel", className].filter(Boolean).join(" ")}
      aria-busy={busy || undefined}
      aria-label={typeof title === "string" ? title : undefined}
    >
      {hasHead && (
        <header className="panel-head">
          {icon && <span className="panel-icon">{icon}</span>}
          {title && <h2 className="panel-title">{title}</h2>}
          {subtitle && <span className="panel-sub">{subtitle}</span>}
          {actions && <div className="panel-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
