import React, { useId } from 'react';
import { ChevronDown, AlertCircle } from 'lucide-react';
import { cx } from '../../lib/cx';

interface FieldShellProps {
  id: string;
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}

/** Label, control, then hint or error. Error replaces hint and is announced. */
const FieldShell: React.FC<FieldShellProps> = ({ id, label, hideLabel, hint, error, children, className }) => (
  <div className={cx('flex flex-col gap-1.5', className)}>
    <label htmlFor={id} className={cx('text-sm font-medium text-ink', hideLabel && 'sr-only')}>
      {label}
    </label>
    {children}
    {error ? (
      <p id={`${id}-msg`} role="alert" className="flex items-start gap-1.5 text-sm text-danger">
        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {error}
      </p>
    ) : hint ? (
      <p id={`${id}-msg`} className="text-sm text-muted">
        {hint}
      </p>
    ) : null}
  </div>
);

const controlBase = cx(
  'w-full min-h-11 rounded-md border bg-surface px-3 text-base text-ink',
  'placeholder:text-muted transition-colors duration-150',
  'hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus',
  'disabled:bg-sunken disabled:text-muted disabled:cursor-not-allowed disabled:hover:border-line-strong'
);

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  /** Text or icon after the value, e.g. a unit. */
  suffix?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hideLabel, hint, error, suffix, className, containerClassName, ...rest },
  ref
) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} className={containerClassName}>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={cx(controlBase, error ? 'border-danger' : 'border-line-strong', suffix ? 'pr-12' : '', className)}
          {...rest}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted">{suffix}</span>
        )}
      </div>
    </FieldShell>
  );
});

export interface TextareaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hideLabel, hint, error, className, ...rest },
  ref
) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} hint={hint} error={error}>
      <textarea
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={cx(controlBase, 'py-2.5 min-h-28', error ? 'border-danger' : 'border-line-strong', className)}
        {...rest}
      />
    </FieldShell>
  );
});

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  options: { value: string; label: string; disabled?: boolean }[];
  containerClassName?: string;
}

/** Native select: correct on every phone, fully keyboard accessible. */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel, hint, error, options, className, containerClassName, ...rest },
  ref
) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} hint={hint} error={error} className={containerClassName}>
      <div className="relative">
        <select
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={cx(controlBase, 'appearance-none pr-10', error ? 'border-danger' : 'border-line-strong', className)}
          {...rest}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
        />
      </div>
    </FieldShell>
  );
});
