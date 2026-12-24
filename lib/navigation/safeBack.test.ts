import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canNavigateBackInternally,
  navigateBackOrDashboard,
  recordInternalNavigation,
  resetSafeBackForTests,
} from './safeBack';

describe('safeBack', () => {
  beforeEach(() => {
    resetSafeBackForTests();
    window.history.replaceState({}, '', '/');
  });

  it('falls back to /dashboard on cold entry', () => {
    const router = { back: vi.fn(), push: vi.fn() };
    recordInternalNavigation('/purchasing');

    expect(canNavigateBackInternally()).toBe(false);
    navigateBackOrDashboard(router, '/dashboard');
    expect(router.push).toHaveBeenCalledWith('/dashboard');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('calls router.back() after internal navigation from /dashboard to /purchasing', () => {
    const router = { back: vi.fn(), push: vi.fn() };

    window.history.replaceState({}, '', '/dashboard');
    recordInternalNavigation('/dashboard');

    window.history.pushState({}, '', '/purchasing');
    recordInternalNavigation('/purchasing');

    expect(canNavigateBackInternally()).toBe(true);
    navigateBackOrDashboard(router, '/dashboard');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('never sends an authenticated user back to /login', () => {
    const router = { back: vi.fn(), push: vi.fn() };

    window.history.replaceState({}, '', '/login');
    recordInternalNavigation('/login');

    window.history.pushState({}, '', '/dashboard');
    recordInternalNavigation('/dashboard');

    expect(canNavigateBackInternally()).toBe(false);
    navigateBackOrDashboard(router, '/dashboard');
    expect(router.push).toHaveBeenCalledWith('/dashboard');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('does not increment stack on same-pathname query updates or existing navKey restore', () => {
    window.history.replaceState({}, '', '/dashboard');
    recordInternalNavigation('/dashboard');
    const dashboardState = window.history.state;

    window.history.pushState({}, '', '/inventory');
    recordInternalNavigation('/inventory');
    expect(canNavigateBackInternally()).toBe(true);

    // Same-pathname query update (router.replace)
    window.history.replaceState({}, '', '/inventory?search=kopi');
    recordInternalNavigation('/inventory');
    expect(canNavigateBackInternally()).toBe(true);

    // Simulate going back to /dashboard with its original history state key
    window.history.replaceState(dashboardState, '', '/dashboard');
    recordInternalNavigation('/dashboard');
    expect(canNavigateBackInternally()).toBe(false);
  });
});
