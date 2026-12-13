import type { ReactNode } from 'react';
import { cn } from './cn';

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'sim' | 'dark';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-sunken text-muted border-border',
  accent: 'bg-accent-soft text-accent-strong border-[#cdeebb]',
  success: 'bg-success-soft text-success border-[#bbf0cc]',
  warning: 'bg-warning-soft text-warning border-[#f6dd98]',
  danger: 'bg-danger-soft text-danger border-[#f8c4c4]',
  info: 'bg-info-soft text-info border-[#bcd3fb]',
  sim: 'bg-sim-soft text-sim border-[#d9cffc]',
  dark: 'bg-ink text-white border-ink',
};

export function Badge({ tone = 'neutral', icon, children, className, title }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-semibold leading-4', tones[tone], className)}
    >
      {icon}
      {children}
    </span>
  );
}
