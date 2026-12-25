'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ResponsiveContainer } from 'recharts';

export interface AnalyticsResponsiveContainerProps {
  children: React.ReactElement;
  minWidth?: number | string;
  minHeight?: number | string;
  className?: string;
  style?: React.CSSProperties;
}

interface ContainerSize {
  width: number;
  height: number;
}

const INNER_WRAPPER_STYLE: React.CSSProperties = {
  width: 0,
  height: 0,
  overflow: 'visible',
};

export function AnalyticsResponsiveContainer({
  children,
  minWidth = 0,
  minHeight,
  className,
  style,
}: AnalyticsResponsiveContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<ContainerSize | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = (rawWidth: number, rawHeight: number) => {
      const width = Math.floor(rawWidth);
      const height = Math.floor(rawHeight);
      if (width > 0 && height > 0) {
        setSize((prev) =>
          prev && prev.width === width && prev.height === height ? prev : { width, height },
        );
      } else {
        setSize(null);
      }
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateSize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={className ? `h-full w-full min-w-0 ${className}` : 'h-full w-full min-w-0'}
      style={{ minWidth, minHeight, ...style }}
    >
      {size ? (
        <div style={INNER_WRAPPER_STYLE}>
          <ResponsiveContainer width={size.width} height={size.height}>
            {children}
          </ResponsiveContainer>
        </div>
      ) : null}
    </div>
  );
}
