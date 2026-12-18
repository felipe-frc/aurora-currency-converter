import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, description, eyebrow, icon: Icon, children }: { title: string; description: string; eyebrow: string; icon: LucideIcon; children?: ReactNode }) {
  return <header className="page-heading"><div className="page-heading-copy"><p className="page-eyebrow"><Icon size={15} aria-hidden="true" />{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{children && <div className="page-heading-actions">{children}</div>}</header>;
}
