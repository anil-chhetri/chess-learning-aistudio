import type { MasteryStatus } from '../lib/mastery.ts';

interface StatusBadgeProps {
  status: MasteryStatus;
}

const STATUS_CONFIG: Record<
  MasteryStatus,
  { label: string; textClass: string }
> = {
  new: {
    label: 'New',
    textClass: 'text-neutral-500',
  },
  learning: {
    label: 'Learning',
    textClass: 'text-amber-800 font-semibold',
  },
  mastered: {
    label: 'Mastered',
    textClass: 'text-success font-semibold',
  },
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const cfg = STATUS_CONFIG[status];

  return (
    <span className={`ds-text-meta whitespace-nowrap shrink-0 ${cfg.textClass}`}>
      {cfg.label}
    </span>
  );
}
