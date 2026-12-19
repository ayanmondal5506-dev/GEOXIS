import type { ReactNode } from 'react';

type PanelVariant = 'card' | 'drawer' | 'sheet' | 'pill';

interface PanelProps {
  variant?: PanelVariant;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
}

const VARIANT_CLASSES: Record<PanelVariant, string> = {
  card: 'rounded-2xl p-4',
  drawer: 'rounded-2xl p-4',
  sheet: 'rounded-t-2xl p-4 sm:rounded-2xl',
  pill: 'rounded-xl px-3.5 py-2',
};

export function Panel({
  variant = 'card',
  className = '',
  children,
  'aria-label': ariaLabel,
}: PanelProps) {
  return (
    <div
      aria-label={ariaLabel}
      className={`glass-panel ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </div>
  );
}
