'use client';

import React from 'react';
import { IconLoader2 } from '@tabler/icons-react';

import { useHaptic } from '@/hooks/useHaptic';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'subtle'
  | 'danger'
  | 'warning'
  | 'success'
  | 'success-solid';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-gradient-to-r from-accent-orange-500 to-accent-orange-600 text-white shadow-orange hover:shadow-orange-lg hover:from-accent-orange-600 hover:to-accent-orange-700',
  secondary:
    'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-800',
  ghost:
    'border border-transparent bg-transparent text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800',
  subtle:
    'bg-neutral-100/80 dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-neutral-800',
  danger:
    'border border-transparent bg-accent-rose-500 text-white hover:bg-accent-rose-600 shadow-rose',
  warning:
    'bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50',
  success:
    'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50',
  'success-solid':
    'border border-transparent bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm min-h-[36px]',
  md: 'px-4 py-2 text-base min-h-[44px]',
  lg: 'px-6 py-2 text-lg min-h-[48px]',
};

/**
 * Helper className tombol agar `<Link>` dapat bergaya identik tanpa nested `<Link><Button>`.
 */
export function getButtonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  disabled = false,
  className = '',
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
} = {}): string {
  return [
    'btn-press focus-visible:ring-brand-500 inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-900',
    variantStyles[variant],
    sizeStyles[size],
    fullWidth && 'w-full',
    disabled && 'cursor-not-allowed opacity-50',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      fullWidth = false,
      disabled,
      leftIcon,
      rightIcon,
      children,
      className = '',
      onClick,
      ...props
    },
    ref,
  ) => {
    const isDisabled = disabled || loading;
    const haptic = useHaptic();

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (isDisabled) return;

      // Berikan efek haptic berdasarkan varian tombol
      if (variant === 'danger') {
        haptic.heavy();
      } else if (variant === 'primary' || variant === 'success-solid') {
        haptic.medium();
      } else {
        haptic.light();
      }

      if (onClick) {
        onClick(e);
      }
    };

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        onClick={handleClick}
        className={getButtonClassName({
          variant,
          size,
          fullWidth,
          disabled: isDisabled,
          className,
        })}
        {...props}
      >
        {loading ? (
          <IconLoader2 className="h-4 w-4 shrink-0 animate-spin" />
        ) : (
          leftIcon && (
            <span className="inline-flex shrink-0 items-center">{leftIcon}</span>
          )
        )}
        {children}
        {!loading && rightIcon && (
          <span className="inline-flex shrink-0 items-center">{rightIcon}</span>
        )}
      </button>
    );
  },
);

Button.displayName = 'Button';

export default Button;
