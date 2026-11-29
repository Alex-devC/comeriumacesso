import type { ComponentProps } from 'react';
import { Icon } from './Icon';

export function EmptyState({ icon, title, description }: { icon: ComponentProps<typeof Icon>['name']; title: string; description: string }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} /></span><h3>{title}</h3><p>{description}</p></div>;
}
