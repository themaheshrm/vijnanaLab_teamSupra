import React from 'react';
import { cx } from '../../lib/cx';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

/** What is missing, why, and the one thing to do next. */
export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, children, action, compact, className }) => (
  <div className={cx('flex flex-col items-start gap-2 text-left', compact ? 'p-4' : 'p-6', className)}>
    {icon && <div className="text-muted" aria-hidden="true">{icon}</div>}
    <p className="font-medium text-ink">{title}</p>
    {children && <div className="max-w-prose text-sm text-muted">{children}</div>}
    {action && <div className="pt-1">{action}</div>}
  </div>
);

/** Placeholder block while content loads. Pulses unless reduced motion is on. */
export const Skeleton: React.FC<{ className?: string; label?: string }> = ({ className, label }) => (
  <div
    role={label ? 'status' : undefined}
    aria-label={label}
    className={cx('vl-skeleton rounded-sm bg-sunken', className)}
  />
);

export interface NoticeProps {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

const noticeTone = {
  info: 'border-line-strong bg-sunken text-ink',
  warning: 'border-warning bg-warning-soft text-ink',
  danger: 'border-danger bg-danger-soft text-ink',
  success: 'border-success bg-success-soft text-ink',
};

/** Inline message with a left rule. */
export const Notice: React.FC<NoticeProps> = ({ tone = 'info', title, children, icon, className }) => (
  <div className={cx('flex gap-3 rounded-md border-l-4 border-y border-r border-y-line border-r-line px-4 py-3 text-sm', noticeTone[tone], className)}>
    {icon && <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span>}
    <div className="flex flex-col gap-1">
      {title && <p className="font-medium">{title}</p>}
      <div className="text-ink">{children}</div>
    </div>
  </div>
);
