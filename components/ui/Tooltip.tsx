'use client';

import { useState, useRef, useCallback, ReactNode } from 'react';
import { Portal } from '@/components/ui/Portal';

interface TooltipProps {
  content: string;
  children: ReactNode;
  position?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
  usePortal?: boolean;
}

const positionClasses = {
  top: {
    panel: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    arrow:
      'top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-neutral-900 dark:border-t-neutral-700',
  },
  right: {
    panel: 'left-full top-1/2 -translate-y-1/2 ml-2',
    arrow:
      'right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-neutral-900 dark:border-r-neutral-700',
  },
  bottom: {
    panel: 'top-full left-1/2 -translate-x-1/2 mt-2',
    arrow:
      'bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-neutral-900 dark:border-b-neutral-700',
  },
  left: {
    panel: 'right-full top-1/2 -translate-y-1/2 mr-2',
    arrow:
      'left-full top-1/2 -translate-y-1/2 border-4 border-transparent border-l-neutral-900 dark:border-l-neutral-700',
  },
};

const portalTransformClasses: Record<'top' | 'right' | 'bottom' | 'left', string> = {
  top: '-translate-x-1/2 -translate-y-full',
  right: '-translate-y-1/2',
  bottom: '-translate-x-1/2',
  left: '-translate-x-full -translate-y-1/2',
};

export default function Tooltip({
  content,
  children,
  position = 'top',
  className,
  usePortal = false,
}: TooltipProps) {
  const [show, setShow] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const classes = positionClasses[position] || positionClasses.top;

  const updateCoords = useCallback(() => {
    if (!usePortal || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const gap = 8;
    if (position === 'right') {
      setCoords({ top: rect.top + rect.height / 2, left: rect.right + gap });
    } else if (position === 'left') {
      setCoords({ top: rect.top + rect.height / 2, left: rect.left - gap });
    } else if (position === 'bottom') {
      setCoords({ top: rect.bottom + gap, left: rect.left + rect.width / 2 });
    } else {
      setCoords({ top: rect.top - gap, left: rect.left + rect.width / 2 });
    }
  }, [usePortal, position]);

  const handleOpen = () => {
    updateCoords();
    setShow(true);
  };

  const handleClose = () => {
    setShow(false);
  };

  return (
    <div
      ref={triggerRef}
      className={`relative inline-block ${className || ''}`.trim()}
      onMouseEnter={handleOpen}
      onMouseLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
    >
      {children}
      {show && !usePortal && (
        <div
          className={`animate-fade-in pointer-events-none absolute z-50 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs whitespace-nowrap text-white dark:bg-neutral-700 ${classes.panel}`}
        >
          {content}
          <div className={`absolute ${classes.arrow}`} />
        </div>
      )}
      {show && usePortal && coords && (
        <Portal>
          <div
            style={{ top: coords.top, left: coords.left }}
            className={`animate-fade-in pointer-events-none fixed z-[60] rounded-lg bg-neutral-900 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow-lg dark:bg-neutral-700 ${portalTransformClasses[position]}`}
          >
            {content}
            <div className={`absolute ${classes.arrow}`} />
          </div>
        </Portal>
      )}
    </div>
  );
}
