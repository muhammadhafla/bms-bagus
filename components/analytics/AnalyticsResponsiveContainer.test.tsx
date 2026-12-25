import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Area, AreaChart } from 'recharts';
import { AnalyticsResponsiveContainer } from './AnalyticsResponsiveContainer';

type ResizeCallback = (entries: ResizeObserverEntry[], observer: ResizeObserver) => void;

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];

  callback: ResizeCallback;
  observed: Element[] = [];
  disconnect = vi.fn();

  constructor(callback: ResizeCallback) {
    this.callback = callback;
    MockResizeObserver.instances.push(this);
  }

  observe(target: Element) {
    this.observed.push(target);
  }

  unobserve(target: Element) {
    this.observed = this.observed.filter((el) => el !== target);
  }

  trigger(width: number, height: number) {
    const entry = {
      contentRect: { width, height } as DOMRectReadOnly,
      target: this.observed[0],
    } as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }
}

function mockBoundingClientRect(width: number, height: number) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

describe('AnalyticsResponsiveContainer', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    MockResizeObserver.instances = [];
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  it('does not render children or warn when initial container size is 0x0', () => {
    mockBoundingClientRect(0, 0);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={180}>
        <div data-testid="chart-child" />
      </AnalyticsResponsiveContainer>,
    );

    expect(screen.queryByTestId('chart-child')).not.toBeInTheDocument();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('renders inner zero-size wrapper with floored dimensions and shrinks smoothly from 1200x300 to 600x200', () => {
    mockBoundingClientRect(0, 0);
    const sampleData = [
      { label: 'Sen', value: 100 },
      { label: 'Sel', value: 200 },
    ];

    const { container } = render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={180}>
        <AreaChart data={sampleData}>
          <Area dataKey="value" isAnimationActive={false} />
        </AreaChart>
      </AnalyticsResponsiveContainer>,
    );

    const observer = MockResizeObserver.instances[0];
    expect(observer).toBeDefined();

    act(() => {
      observer.trigger(1200.8, 300.9);
    });

    const surface = container.querySelector('.recharts-surface');
    expect(surface).toBeInTheDocument();
    expect(surface).toHaveAttribute('width', '1200');
    expect(surface).toHaveAttribute('height', '300');

    const outerDiv = container.firstElementChild as HTMLElement;
    const innerWrapper = outerDiv.firstElementChild as HTMLElement;
    expect(innerWrapper.style.width).toBe('0px');
    expect(innerWrapper.style.height).toBe('0px');
    expect(innerWrapper.style.overflow).toBe('visible');

    act(() => {
      observer.trigger(600.4, 200.7);
    });

    const shrunkSurface = container.querySelector('.recharts-surface');
    expect(shrunkSurface).toHaveAttribute('width', '600');
    expect(shrunkSurface).toHaveAttribute('height', '200');
  });

  it('unmounts children when collapsed to 0x0 and re-renders when positive again', () => {
    mockBoundingClientRect(400, 220);

    render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={180}>
        <div data-testid="chart-child" />
      </AnalyticsResponsiveContainer>,
    );

    expect(screen.getByTestId('chart-child')).toBeInTheDocument();

    const observer = MockResizeObserver.instances[0];
    act(() => {
      observer.trigger(0, 0);
    });

    expect(screen.queryByTestId('chart-child')).not.toBeInTheDocument();

    act(() => {
      observer.trigger(500, 250);
    });

    expect(screen.getByTestId('chart-child')).toBeInTheDocument();
  });

  it('disconnects ResizeObserver on unmount', () => {
    mockBoundingClientRect(300, 200);

    const { unmount } = render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <div data-testid="chart-child" />
      </AnalyticsResponsiveContainer>,
    );

    const observer = MockResizeObserver.instances[0];
    unmount();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('handles environments where ResizeObserver is undefined without crashing', () => {
    globalThis.ResizeObserver = undefined as unknown as typeof ResizeObserver;
    mockBoundingClientRect(480, 240);

    render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={200}>
        <div data-testid="chart-child" />
      </AnalyticsResponsiveContainer>,
    );

    expect(screen.getByTestId('chart-child')).toBeInTheDocument();
  });

  it('renders a real Recharts AreaChart with zero width(-1)/height(-1) warnings', () => {
    mockBoundingClientRect(0, 0);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const sampleData = [
      { label: 'Sen', value: 100 },
      { label: 'Sel', value: 200 },
    ];

    const { container } = render(
      <AnalyticsResponsiveContainer minWidth={0} minHeight={150}>
        <AreaChart data={sampleData}>
          <Area dataKey="value" isAnimationActive={false} />
        </AreaChart>
      </AnalyticsResponsiveContainer>,
    );

    expect(container.querySelector('.recharts-surface')).not.toBeInTheDocument();

    const observer = MockResizeObserver.instances[0];
    act(() => {
      observer.trigger(640, 240);
    });

    const surface = container.querySelector('.recharts-surface');
    expect(surface).toBeInTheDocument();
    expect(surface).toHaveAttribute('width', '640');
    expect(surface).toHaveAttribute('height', '240');

    const chartDimensionWarnings = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('width(-1) and height(-1)'),
    );
    expect(chartDimensionWarnings).toHaveLength(0);
  });
});
