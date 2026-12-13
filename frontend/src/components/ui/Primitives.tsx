import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, RefreshCw, X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'soft' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed select-none';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-emerald-brand text-white hover:bg-emerald-hover shadow-sm',
    secondary: 'bg-saffron text-ink-primary hover:bg-saffron/90 shadow-sm',
    soft: 'bg-mint-soft text-teal-deep border border-mint-border hover:bg-mint-soft/80',
    outline: 'border border-[#CFD6CF] bg-white text-ink-primary hover:border-emerald-brand/50 hover:bg-mint-soft/45 hover:text-teal-deep',
    ghost: 'text-ink-secondary hover:bg-ivory-soft hover:text-ink-primary',
    danger: 'bg-terracotta text-white hover:bg-terracotta-dark shadow-sm',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[36px] px-3.5 py-1.5 text-xs sm:text-sm',
    md: 'min-h-[42px] px-4 py-2.5 text-sm',
    lg: 'min-h-[48px] px-6 py-3 text-sm sm:text-base',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : icon}
      <span className="whitespace-normal text-center leading-snug">{children}</span>
    </button>
  );
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}> = ({ children, className = '', padding = 'md', interactive = false }) => {
  const pads = {
    none: '',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
  };
  return (
    <div
      className={`rounded-2xl border border-[#E3E6E1] bg-white shadow-card ${
        interactive ? 'transition-all duration-150 hover:border-emerald-brand/40 hover:shadow-elevated' : ''
      } ${pads[padding]} ${className}`}
    >
      {children}
    </div>
  );
};

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string | null;
  hint?: string;
  rightElement?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, rightElement, id, className = '', ...rest }, ref) => {
    const generatedId = useId();
    const inputId = id || rest.name || generatedId;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;
    const describedBy = error ? errorId : hint ? hintId : undefined;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-semibold text-ink-primary">
            {label}
          </label>
        )}
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            className={`min-h-[42px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/15 disabled:bg-ivory-soft/60 disabled:text-ink-muted ${
              error ? 'border-terracotta' : 'border-[#CFD6CF]'
            } ${rightElement ? 'pe-11' : ''} ${className}`}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            {...rest}
          />
          {rightElement && (
            <div className="absolute inset-y-0 end-0 flex items-center pe-3">{rightElement}</div>
          )}
        </div>
        {hint && !error && (
          <p id={hintId} className="text-xs text-ink-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="text-xs font-medium text-terracotta" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string | null;
  hint?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, hint, id, className = '', children, ...rest }, ref) => {
    const generatedId = useId();
    const selectId = id || rest.name || generatedId;
    const errorId = `${selectId}-error`;
    const hintId = `${selectId}-hint`;
    const describedBy = error ? errorId : hint ? hintId : undefined;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={selectId} className="block text-sm font-semibold text-ink-primary">
            {label}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          className={`min-h-[42px] w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-medium text-ink-primary transition-colors focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/15 ${
            error ? 'border-terracotta' : 'border-[#CFD6CF]'
          } ${className}`}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          {...rest}
        >
          {children}
        </select>
        {hint && !error && (
          <p id={hintId} className="text-xs text-ink-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="text-xs font-medium text-terracotta" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Select.displayName = 'Select';

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'teal' | 'sage' | 'saffron' | 'terracotta' | 'neutral';
  className?: string;
}> = ({ children, tone = 'teal', className = '' }) => {
  const tones = {
    teal: 'bg-mint-soft text-teal-deep border-mint-border',
    sage: 'bg-[#E5F5EE] text-[#087F5B] border-[#BEE3D3]',
    saffron: 'bg-saffron-soft text-saffron-dark border-saffron/35',
    terracotta: 'bg-terracotta-soft text-terracotta-dark border-terracotta/25',
    neutral: 'bg-ivory-soft text-ink-secondary border-[#DDDAD0]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

export const Alert: React.FC<{
  tone?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, className = '' }) => {
  const styles = {
    info: 'bg-mint-soft/70 border-mint-border text-ink-primary',
    success: 'bg-mint-soft border-emerald-brand/30 text-ink-primary',
    warning: 'bg-saffron-soft border-saffron/45 text-ink-primary',
    error: 'bg-terracotta-soft border-terracotta/35 text-ink-primary',
  };
  const icons = {
    info: <Info className="h-5 w-5 shrink-0 text-teal-deep" aria-hidden="true" />,
    success: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-brand" aria-hidden="true" />,
    warning: <AlertCircle className="h-5 w-5 shrink-0 text-saffron-dark" aria-hidden="true" />,
    error: <AlertCircle className="h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />,
  };
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${styles[tone]} ${className}`}
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
    >
      {icons[tone]}
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-bold text-ink-primary">{title}</p>}
        <div className="text-ink-secondary leading-relaxed">{children}</div>
      </div>
    </div>
  );
};

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export function SegmentedTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  className = '',
}: {
  items: Array<TabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (items.length === 0) return;
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = items.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      onChange(items[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex flex-wrap gap-1.5 rounded-2xl border border-[#E3E6E1] bg-white p-1.5 shadow-card ${className}`}
    >
      {items.map((item, idx) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-1 ${
              active
                ? 'bg-emerald-brand text-white shadow-sm'
                : 'text-ink-secondary hover:bg-ivory-soft/80 hover:text-ink-primary'
            }`}
          >
            {item.icon}
            <span className="whitespace-normal text-center leading-snug">{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-ivory-soft text-ink-muted'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
}> = ({ content, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      {children}
      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full start-1/2 z-40 mb-2 w-max max-w-[220px] -translate-x-1/2 rounded-lg bg-ink-primary px-2.5 py-1.5 text-[11px] font-medium text-white shadow-elevated rtl:translate-x-1/2"
        >
          {content}
        </span>
      )}
    </span>
  );
};

export const Toast: React.FC<{
  message: string;
  tone?: 'success' | 'info' | 'warning' | 'error';
  onDismiss?: () => void;
}> = ({ message, tone = 'success', onDismiss }) => {
  const styles = {
    success: 'border-emerald-brand/30 bg-white text-ink-primary',
    info: 'border-teal-deep/30 bg-white text-ink-primary',
    warning: 'border-saffron/50 bg-saffron-soft text-ink-primary',
    error: 'border-terracotta/40 bg-terracotta-soft text-ink-primary',
  };
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-elevated ${styles[tone]}`}
    >
      <div className="flex items-center gap-2.5">
        {tone === 'success' ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
        ) : (
          <Info className="h-4 w-4 shrink-0 text-teal-deep" aria-hidden="true" />
        )}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-1 text-ink-muted hover:bg-ivory-soft hover:text-ink-primary"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};

export const ProgressBar: React.FC<{
  value: number;
  label?: string;
}> = ({ value, label }) => {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex items-center justify-between text-xs font-semibold text-ink-secondary">
          <span>{label}</span>
          <span className="tabular-nums text-teal-deep">{Math.round(clamped)}%</span>
        </div>
      )}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-mint-soft"
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full bg-emerald-brand transition-all duration-300"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, onClose, title, subtitle, children, maxWidthClass = 'max-w-2xl' }) => {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-primary/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-5 sm:p-6 shadow-elevated`}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#E3E6E1] pb-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg sm:text-xl font-bold text-ink-primary">
              {title}
            </h2>
            {subtitle && <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-xl p-2 text-ink-muted hover:bg-ivory-soft hover:text-ink-primary"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-5 w-full' }) => (
  <div className={`animate-pulse rounded-xl bg-ivory-warm/75 ${className}`} aria-hidden="true" />
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#CFD6CF] bg-ivory-soft/55 px-6 py-12 text-center">
    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
      {icon}
    </div>
    <h3 className="text-lg font-bold text-ink-primary">{title}</h3>
    <p className="mt-2 max-w-md text-sm text-ink-secondary leading-relaxed">{description}</p>
    {action && <div className="mt-6">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ title, message, onRetry, retryLabel = 'Try Again' }) => (
  <div
    role="alert"
    className="flex flex-col items-center justify-center rounded-2xl border border-terracotta/30 bg-terracotta-soft/50 px-6 py-10 text-center"
  >
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta-soft text-terracotta">
      <AlertCircle className="h-6 w-6" aria-hidden="true" />
    </div>
    {title && <h3 className="text-base font-bold text-ink-primary">{title}</h3>}
    <p className="mt-1.5 max-w-md text-sm text-ink-secondary">{message}</p>
    {onRetry && (
      <Button
        variant="outline"
        size="sm"
        icon={<RefreshCw className="h-4 w-4" />}
        onClick={onRetry}
        className="mt-4"
      >
        {retryLabel}
      </Button>
    )}
  </div>
);
