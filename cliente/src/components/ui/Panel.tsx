import type { ComponentProps, ReactNode } from 'react';
import { Icon } from './Icon';

export function Panel({ title, icon, children, badge, className = '', id, institutional = false }: { title: string; icon?: ComponentProps<typeof Icon>['name']; children: ReactNode; badge?: ReactNode; className?: string; id?: string; institutional?: boolean }) {
  return <section id={id} aria-label={title} className={`ui-panel ui-card ${institutional ? 'institutional-panel-header' : ''} ${className}`}>
    <header className="panel-heading"><h2>{icon && <Icon name={icon} solid />}{title}</h2>{badge}</header>
    {children}
  </section>;
}
