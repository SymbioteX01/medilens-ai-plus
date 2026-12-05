import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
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
    'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep focus-visible:ring-offset-2 disabled:opacity-55 disabled:cursor-not-allowed';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-teal-deep text-white hover:bg-teal-hover shadow-sm',
    secondary: 'bg-saffron text-ink-primary hover:bg-saffron/90 shadow-sm',
    outline: 'border border-teal-deep/30 bg-white text-teal-deep hover:bg-teal-tint/60',
    ghost: 'text-ink-secondary hover:bg-ivory-warm/50 hover:text-ink-primary',
    danger: 'bg-terracotta text-white hover:bg-terracotta-dark shadow-sm',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3.5 text-base',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}> = ({ children, className = '', padding = 'md' }) => {
  const pads = {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8',
  };
  return (
    <div
      className={`rounded-2xl border border-[#E5DFD2] bg-white shadow-card ${pads[padding]} ${className}`}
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
    const inputId = id || rest.name || label?.toLowerCase().replace(/\s+/g, '-');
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
            className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors focus:border-teal-deep focus:outline-none focus:ring-2 focus:ring-teal-deep/15 ${
              error ? 'border-terracotta' : 'border-[#D7D0C0]'
            } ${rightElement ? 'pe-11' : ''} ${className}`}
            aria-invalid={Boolean(error)}
            {...rest}
          />
          {rightElement && (
            <div className="absolute inset-y-0 end-0 flex items-center pe-3">{rightElement}</div>
          )}
        </div>
        {hint && !error && <p className="text-xs text-ink-muted">{hint}</p>}
        {error && (
          <p className="text-xs font-medium text-terracotta" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'teal' | 'sage' | 'saffron' | 'terracotta' | 'neutral';
  className?: string;
}> = ({ children, tone = 'teal', className = '' }) => {
  const tones = {
    teal: 'bg-teal-tint text-teal-deep border-teal-deep/20',
    sage: 'bg-sage-soft/50 text-sage-deep border-sage-deep/20',
    saffron: 'bg-saffron-soft text-saffron-dark border-saffron/30',
    terracotta: 'bg-terracotta-soft text-terracotta-dark border-terracotta/25',
    neutral: 'bg-ivory-soft text-ink-secondary border-[#DFD8C8]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${tones[tone]} ${className}`}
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
    info: 'bg-teal-tint/70 border-teal-deep/25 text-ink-primary',
    success: 'bg-sage-soft/45 border-sage-deep/30 text-ink-primary',
    warning: 'bg-saffron-soft border-saffron/45 text-ink-primary',
    error: 'bg-terracotta-soft border-terracotta/35 text-ink-primary',
  };
  const icons = {
    info: <Info className="h-5 w-5 shrink-0 text-teal-deep" aria-hidden="true" />,
    success: <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-deep" aria-hidden="true" />,
    warning: <AlertCircle className="h-5 w-5 shrink-0 text-saffron-dark" aria-hidden="true" />,
    error: <AlertCircle className="h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />,
  };
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${styles[tone]} ${className}`}
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
    >
      {icons[tone]}
      <div className="space-y-1">
        {title && <p className="font-bold">{title}</p>}
        <div className="text-ink-secondary leading-relaxed">{children}</div>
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
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl border border-[#E5DFD2] bg-ivory-paper p-6 shadow-elevated`}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#E5DFD2] pb-4">
          <div>
            <h2 id="modal-title" className="text-xl font-bold text-ink-primary">
              {title}
            </h2>
            {subtitle && <p className="mt-1 text-sm text-ink-secondary">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-muted hover:bg-ivory-warm/60 hover:text-ink-primary"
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
  <div className={`animate-pulse rounded-lg bg-ivory-warm/70 ${className}`} aria-hidden="true" />
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D7D0C0] bg-ivory-soft/50 px-6 py-12 text-center">
    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-tint text-teal-deep">
      {icon}
    </div>
    <h3 className="text-lg font-bold text-ink-primary">{title}</h3>
    <p className="mt-2 max-w-md text-sm text-ink-secondary leading-relaxed">{description}</p>
    {action && <div className="mt-6">{action}</div>}
  </div>
);
