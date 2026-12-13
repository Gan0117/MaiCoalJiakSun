import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from './cn';
import { InfoTip } from './InfoTip';

export const inputClass =
  'h-10 w-full rounded-md border border-border-strong bg-surface px-3 text-sm text-ink placeholder:text-subtle focus:border-accent-strong focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:bg-surface-sunken disabled:text-subtle';

export function FieldShell({
  label,
  htmlFor,
  hint,
  error,
  required,
  trailing,
  children,
}: {
  label: ReactNode;
  htmlFor: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const hasLabelRow = Boolean(label) || Boolean(trailing) || Boolean(hint && !error);
  return (
    <div className="min-w-0 max-w-full">
      {hasLabelRow && <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1">
          <label htmlFor={htmlFor} className="text-[13px] font-medium text-ink">
            {label}
            {required && (
              <span className="ml-0.5 text-danger" aria-hidden="true">
                *
              </span>
            )}
          </label>
          {/* Field help lives behind the (i); the form shows labels only. */}
          {hint && !error && <InfoTip size={13}>{hint}</InfoTip>}
        </span>
        {trailing}
      </div>}
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="sr-only">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function TextInput({ label, hint, error, required, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode; error?: string | null }) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={rest.id ?? id} hint={hint} error={error} required={required}>
      <input
        id={rest.id ?? id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${rest.id ?? id}-error` : hint ? `${rest.id ?? id}-hint` : undefined}
        className={cn(inputClass, error && 'border-danger', className)}
        {...rest}
      />
    </FieldShell>
  );
}

export function SelectInput({
  label,
  hint,
  error,
  required,
  options,
  placeholder,
  className,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { label: ReactNode; hint?: ReactNode; error?: string | null; options: { value: string; label: string }[]; placeholder?: string }) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={rest.id ?? id} hint={hint} error={error} required={required}>
      <select id={rest.id ?? id} aria-invalid={Boolean(error)} className={cn(inputClass, error && 'border-danger', className)} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-border bg-surface-sunken p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-sm font-medium transition-colors',
            size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
            value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
