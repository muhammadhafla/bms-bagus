/**
 * Centralized LIFO Back Navigation Manager for mobile/touch overlays.
 *
 * Keeps URLs clean by storing only an opaque token (`__bmsOverlayId`) inside
 * `window.history.state` while preserving Next.js App Router internal keys.
 *
 * Active only on mobile/touch viewports (`max-width: 1023px` or
 * `(pointer: coarse) and (hover: none)`), so desktop browsers and desktop
 * standalone PWAs keep native browser Back/Forward behavior untouched.
 */

export type BackGuardDecision = 'close' | 'keep' | void;

export interface OverlayBackEntry {
  id: string;
  pathnameAtOpen: string;
  closedByPopstate: boolean;
  onBack: () => BackGuardDecision;
}

const OVERLAY_STATE_KEY = '__bmsOverlayId';
const SUPPRESS_RESET_TIMEOUT_MS = 500;

let overlayStack: OverlayBackEntry[] = [];
const deadOverlayIds = new Set<string>();
let globalListenerAttached = false;
let suppressNextPopstate = 0;
let suppressTimerId: ReturnType<typeof setTimeout> | null = null;
let pendingBack: { id: string; pathnameAtOpen: string; scheduled: boolean } | null = null;

function readCurrentOverlayId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const state = window.history.state as Record<string, unknown> | null;
    const raw = state?.[OVERLAY_STATE_KEY];
    return typeof raw === 'string' ? raw : null;
  } catch {
    return null;
  }
}

function readCurrentPathname(): string {
  if (typeof window === 'undefined') return '';
  return window.location.pathname;
}

function safePushOverlayState(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const prev =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...prev, [OVERLAY_STATE_KEY]: id }, '');
  } catch {
    // Restricted WebViews or quota limits must never crash the overlay
  }
}

function safeReplaceOverlayState(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const prev =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.replaceState({ ...prev, [OVERLAY_STATE_KEY]: id }, '');
  } catch {
    // Ignore restricted WebView errors
  }
}

function scheduleSuppressReset(): void {
  if (suppressTimerId !== null) {
    clearTimeout(suppressTimerId);
  }
  suppressTimerId = setTimeout(() => {
    suppressNextPopstate = 0;
    suppressTimerId = null;
  }, SUPPRESS_RESET_TIMEOUT_MS);
}

function clearSuppressReset(): void {
  if (suppressTimerId !== null) {
    clearTimeout(suppressTimerId);
    suppressTimerId = null;
  }
}

function safeHistoryBackSuppressed(): void {
  if (typeof window === 'undefined') return;
  suppressNextPopstate += 1;
  scheduleSuppressReset();
  try {
    window.history.back();
  } catch {
    suppressNextPopstate = Math.max(0, suppressNextPopstate - 1);
    if (suppressNextPopstate === 0) {
      clearSuppressReset();
    }
  }
}

function handleGlobalPopState(): void {
  if (suppressNextPopstate > 0) {
    suppressNextPopstate -= 1;
    if (suppressNextPopstate === 0) {
      clearSuppressReset();
    }
    return;
  }

  // If browser landed on a dead/orphaned overlay slot removed from middle of stack,
  // skip over it automatically so the user does not have to press Back twice.
  const currentStateId = readCurrentOverlayId();
  if (currentStateId && deadOverlayIds.has(currentStateId)) {
    deadOverlayIds.delete(currentStateId);
    safeHistoryBackSuppressed();
    return;
  }

  if (overlayStack.length === 0) return;

  const top = overlayStack[overlayStack.length - 1];
  if (!top) return;

  const decision = top.onBack();
  if (decision === 'keep') {
    safePushOverlayState(top.id);
    return;
  }

  top.closedByPopstate = true;
  const idx = overlayStack.lastIndexOf(top);
  if (idx !== -1) {
    overlayStack.splice(idx, 1);
  }
}

function ensureGlobalListener(): void {
  if (typeof window === 'undefined' || globalListenerAttached) return;
  window.addEventListener('popstate', handleGlobalPopState);
  globalListenerAttached = true;
}

export function shouldEnableBackGuard(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return (
    window.matchMedia('(max-width: 1023px)').matches ||
    window.matchMedia('(pointer: coarse) and (hover: none)').matches
  );
}

export function registerOverlay(
  id: string,
  onBack: () => BackGuardDecision,
): void {
  if (typeof window === 'undefined') return;
  ensureGlobalListener();

  const pathnameAtOpen = readCurrentPathname();
  deadOverlayIds.delete(id);

  // Deduplicate if registered twice with the same id
  const existingIdx = overlayStack.findIndex((item) => item.id === id);
  if (existingIdx !== -1) {
    overlayStack.splice(existingIdx, 1);
  }

  const entry: OverlayBackEntry = {
    id,
    pathnameAtOpen,
    closedByPopstate: false,
    onBack,
  };
  overlayStack.push(entry);

  // Coalesce Strict Mode remounts or B->C overlay swaps occurring in the same tick
  if (pendingBack && pendingBack.pathnameAtOpen === pathnameAtOpen) {
    pendingBack = null;
    safeReplaceOverlayState(id);
    return;
  }

  safePushOverlayState(id);
}

export function unregisterOverlay(id: string): void {
  if (typeof window === 'undefined') return;

  const idx = overlayStack.findIndex((item) => item.id === id);
  if (idx === -1) return;

  const entry = overlayStack[idx];
  const wasTop = idx === overlayStack.length - 1;
  overlayStack.splice(idx, 1);

  if (entry.closedByPopstate) {
    return;
  }

  // If route changed (e.g. clicking a <Link> inside a modal), never undo navigation
  if (readCurrentPathname() !== entry.pathnameAtOpen) {
    return;
  }

  // If removed from the middle of the stack while another live overlay is on top,
  // mark this slot dead so the next popstate skips past it seamlessly.
  if (!wasTop) {
    deadOverlayIds.add(id);
    return;
  }

  const scheduledPending = {
    id,
    pathnameAtOpen: entry.pathnameAtOpen,
    scheduled: true,
  };
  pendingBack = scheduledPending;

  queueMicrotask(() => {
    if (pendingBack !== scheduledPending) {
      return;
    }
    pendingBack = null;

    if (readCurrentPathname() !== scheduledPending.pathnameAtOpen) {
      return;
    }

    const activeStateId = readCurrentOverlayId();
    // Only pop if our own token is still the active history entry, or if the
    // token was overwritten by same-pathname router.replace() while nothing
    // else sits above us on the stack.
    if (activeStateId === scheduledPending.id || activeStateId === null) {
      safeHistoryBackSuppressed();
    }
  });
}

export function clearOverlaysOnRouteChange(nextPathname: string): void {
  if (typeof window === 'undefined') return;

  // Same-pathname query updates (e.g. router.replace('/inventory?filter=1'))
  // must NOT tear down active overlays.
  const remaining: OverlayBackEntry[] = [];
  for (const entry of overlayStack) {
    if (entry.pathnameAtOpen === nextPathname) {
      remaining.push(entry);
    }
  }

  if (remaining.length !== overlayStack.length) {
    overlayStack = remaining;
    pendingBack = null;
    deadOverlayIds.clear();
  }
}

export function getActiveOverlayCount(): number {
  return overlayStack.length;
}

export function resetOverlayBackManagerForTests(): void {
  overlayStack = [];
  deadOverlayIds.clear();
  pendingBack = null;
  suppressNextPopstate = 0;
  clearSuppressReset();
  if (typeof window !== 'undefined' && globalListenerAttached) {
    window.removeEventListener('popstate', handleGlobalPopState);
    globalListenerAttached = false;
  }
}
