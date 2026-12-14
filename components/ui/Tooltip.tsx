'use client';

import React, {
  useState,
  useRef,
  useCallback,
  useEffect,
  useId,
  useSyncExternalStore,
  ReactNode,
} from 'react';
import { Portal } from '@/components/ui/Portal';
import './overlays.css';

const emptySubscribe = () => () => {};

type TooltipPosition = 'top' | 'right' | 'bottom' | 'left';

interface TooltipProps {
  content: string;
  children: ReactNode;
  position?: TooltipPosition;
  className?: string;
  usePortal?: boolean;
}

const CLOSE_DELAY_MS = 120;

const positionClasses: Record<TooltipPosition, { panel: string; arrow: string }> = {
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

const portalTransformClasses: Record<TooltipPosition, string> = {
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
  const tooltipId = useId();
  const [show, setShow] = useState(false);
  const [effectivePosition, setEffectivePosition] = useState<TooltipPosition>(position);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supportsPopover = useSyncExternalStore(
    emptySubscribe,
    () => typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype,
    () => false,
  );

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      setShow(false);
      closeTimerRef.current = null;
    }, CLOSE_DELAY_MS);
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, [clearCloseTimer]);

  useEffect(() => {
    if (!show) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearCloseTimer();
        setShow(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [show, clearCloseTimer]);

  useEffect(() => {
    if (!show || !usePortal || !coords || !supportsPopover) return;
    const panel = panelRef.current;
    if (!panel || typeof panel.showPopover !== 'function') return;

    try {
      if (!panel.matches(':popover-open')) {
        panel.showPopover();
      }
    } catch {}

    return () => {
      try {
        if (typeof panel.hidePopover === 'function' && panel.matches(':popover-open')) {
          panel.hidePopover();
        }
      } catch {}
    };
  }, [show, usePortal, coords, supportsPopover]);

  const updateCoords = useCallback(() => {
    if (!usePortal || !triggerRef.current) return;

    const rect = triggerRef.current.getBoundingClientRect();
    const panelRect = panelRef.current?.getBoundingClientRect();
    const panelWidth =
      panelRect && panelRect.width > 0
        ? panelRect.width
        : Math.min(320, Math.max(80, content.length * 7 + 24));
    const panelHeight = panelRect && panelRect.height > 0 ? panelRect.height : 36;

    const gap = 8;
    const viewportPadding = 8;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

    let resolvedPosition: TooltipPosition = position;
    if (position === 'top') {
      if (rect.top - gap - panelHeight < viewportPadding && vh - rect.bottom > rect.top) {
        resolvedPosition = 'bottom';
      }
    } else if (position === 'bottom') {
      if (rect.bottom + gap + panelHeight > vh - viewportPadding && rect.top > vh - rect.bottom) {
        resolvedPosition = 'top';
      }
    } else if (position === 'left') {
      if (rect.left - gap - panelWidth < viewportPadding && vw - rect.right > rect.left) {
        resolvedPosition = 'right';
      }
    } else if (position === 'right') {
      if (rect.right + gap + panelWidth > vw - viewportPadding && rect.left > vw - rect.right) {
        resolvedPosition = 'left';
      }
    }

    let top: number;
    let left: number;

    if (resolvedPosition === 'right') {
      top = Math.min(
        Math.max(rect.top + rect.height / 2, viewportPadding + panelHeight / 2),
        Math.max(viewportPadding + panelHeight / 2, vh - viewportPadding - panelHeight / 2),
      );
      left = rect.right + gap;
    } else if (resolvedPosition === 'left') {
      top = Math.min(
        Math.max(rect.top + rect.height / 2, viewportPadding + panelHeight / 2),
        Math.max(viewportPadding + panelHeight / 2, vh - viewportPadding - panelHeight / 2),
      );
      left = rect.left - gap;
    } else if (resolvedPosition === 'bottom') {
      top = rect.bottom + gap;
      left = Math.min(
        Math.max(rect.left + rect.width / 2, viewportPadding + panelWidth / 2),
        Math.max(viewportPadding + panelWidth / 2, vw - viewportPadding - panelWidth / 2),
      );
    } else {
      top = rect.top - gap;
      left = Math.min(
        Math.max(rect.left + rect.width / 2, viewportPadding + panelWidth / 2),
        Math.max(viewportPadding + panelWidth / 2, vw - viewportPadding - panelWidth / 2),
      );
    }

    setEffectivePosition(resolvedPosition);
    setCoords({ top, left });
  }, [usePortal, position, content.length]);

  const handleOpen = () => {
    clearCloseTimer();
    updateCoords();
    setShow(true);
  };

  const handleMouseLeaveTrigger = () => {
    scheduleClose();
  };

  const handleBlurTrigger = () => {
    clearCloseTimer();
    setShow(false);
  };

  const activePosition = usePortal ? effectivePosition : position;
  const classes = positionClasses[activePosition] || positionClasses.top;

  const canCloneChild = React.isValidElement(children) && children.type !== React.Fragment;
  let triggerContent: ReactNode = children;

  if (canCloneChild) {
    const childElement = children as React.ReactElement<Record<string, unknown>>;
    const existingDescribedBy =
      typeof childElement.props['aria-describedby'] === 'string'
        ? childElement.props['aria-describedby']
        : undefined;
    const describedBy = show
      ? existingDescribedBy
        ? existingDescribedBy.split(/\s+/).includes(tooltipId)
          ? existingDescribedBy
          : `${existingDescribedBy} ${tooltipId}`
        : tooltipId
      : existingDescribedBy;

    triggerContent = React.cloneElement(childElement, {
      'aria-describedby': describedBy,
    });
  }

  const isPlainContentChild = typeof children === 'string' || typeof children === 'number';

  return (
    <div
      ref={triggerRef}
      className={`relative inline-block ${className || ''}`.trim()}
      tabIndex={!canCloneChild && isPlainContentChild ? 0 : undefined}
      aria-describedby={!canCloneChild && show ? tooltipId : undefined}
      onMouseEnter={handleOpen}
      onMouseLeave={handleMouseLeaveTrigger}
      onFocus={handleOpen}
      onBlur={handleBlurTrigger}
    >
      {triggerContent}
      {show && !usePortal && (
        <div
          id={tooltipId}
          role="tooltip"
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleClose}
          className={`animate-fade-in absolute z-50 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs whitespace-nowrap text-white dark:bg-neutral-700 ${classes.panel}`}
        >
          {content}
          <div className={`absolute ${classes.arrow}`} aria-hidden="true" />
        </div>
      )}
      {show && usePortal && coords && (
        <Portal>
          <div
            ref={panelRef}
            id={tooltipId}
            role="tooltip"
            popover={supportsPopover ? 'manual' : undefined}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{ top: coords.top, left: coords.left }}
            className={`animate-fade-in fixed z-[60] rounded-lg bg-neutral-900 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow-lg dark:bg-neutral-700 ${
              supportsPopover ? 'mwg-tooltip-popover ' : ''
            }${portalTransformClasses[activePosition]}`}
          >
            {content}
            <div className={`absolute ${classes.arrow}`} aria-hidden="true" />
          </div>
        </Portal>
      )}
    </div>
  );
}
