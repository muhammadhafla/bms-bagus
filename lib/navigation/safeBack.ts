/**
 * Internal navigation tracker & safe back-navigation helper.
 *
 * Stores a lightweight list of `{ key, pathname }` entries in `sessionStorage`
 * correlated with `__bmsNavKey` inside `window.history.state`, so sub-page UI
 * Back buttons accurately distinguish:
 * - true in-app navigation -> `router.back()`
 * - cold entry / reload / direct URL / previous entry was `/login` -> `router.push(fallback)`
 */

export interface SafeBackRouter {
  back: () => void;
  push: (href: string) => void;
}

interface NavEntry {
  key: string;
  pathname: string;
}

interface StoredNavState {
  entries: NavEntry[];
  index: number;
}

const STORAGE_KEY = 'bms_nav_stack_v1';
const NAV_STATE_KEY = '__bmsNavKey';
const OVERLAY_STATE_KEY = '__bmsOverlayId';
const MAX_ENTRIES = 50;

let fallbackCounter = 0;
let memoryState: StoredNavState = { entries: [], index: -1 };

function generateNavKey(): string {
  fallbackCounter += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `nav-${Date.now()}-${fallbackCounter}`;
}

function readStoredState(): StoredNavState {
  if (typeof window === 'undefined') return { entries: [], index: -1 };
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return memoryState;
    const parsed = JSON.parse(raw) as Partial<StoredNavState>;
    if (!Array.isArray(parsed.entries) || typeof parsed.index !== 'number') {
      return memoryState;
    }
    memoryState = {
      entries: parsed.entries.filter(
        (e): e is NavEntry =>
          Boolean(e) && typeof e.key === 'string' && typeof e.pathname === 'string',
      ),
      index: parsed.index,
    };
    return memoryState;
  } catch {
    return memoryState;
  }
}

function writeStoredState(state: StoredNavState): void {
  memoryState = state;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

function readHistoryStateObject(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  try {
    return window.history.state && typeof window.history.state === 'object'
      ? (window.history.state as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function stampNavKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readHistoryStateObject();
    // Never disturb an active overlay token if one happens to sit on top
    if (typeof current[OVERLAY_STATE_KEY] === 'string') return;
    window.history.replaceState({ ...current, [NAV_STATE_KEY]: key }, '');
  } catch {
    // Ignore restricted WebView errors
  }
}

export function recordInternalNavigation(pathname: string): void {
  if (typeof window === 'undefined' || !pathname) return;

  const historyState = readHistoryStateObject();
  const existingKey =
    typeof historyState[NAV_STATE_KEY] === 'string'
      ? (historyState[NAV_STATE_KEY] as string)
      : null;

  const stored = readStoredState();

  // If this history entry already has a tracked key (Back/Forward or reload),
  // restore the exact index without pushing a duplicate.
  if (existingKey) {
    const existingIdx = stored.entries.findIndex((e) => e.key === existingKey);
    if (existingIdx !== -1) {
      writeStoredState({ entries: stored.entries, index: existingIdx });
      return;
    }
  }

  // Same-pathname updates (e.g. router.replace with query params) do not add a step.
  const currentEntry = stored.index >= 0 ? stored.entries[stored.index] : null;
  if (currentEntry && currentEntry.pathname === pathname) {
    if (!existingKey) {
      stampNavKey(currentEntry.key);
    }
    return;
  }

  const nextKey = existingKey ?? generateNavKey();
  const baseEntries =
    stored.index >= 0 ? stored.entries.slice(0, stored.index + 1) : [];
  let nextEntries = [...baseEntries, { key: nextKey, pathname }];
  if (nextEntries.length > MAX_ENTRIES) {
    nextEntries = nextEntries.slice(nextEntries.length - MAX_ENTRIES);
  }
  const nextIndex = nextEntries.length - 1;

  if (!existingKey) {
    stampNavKey(nextKey);
  }
  writeStoredState({ entries: nextEntries, index: nextIndex });
}

export function canNavigateBackInternally(): boolean {
  const stored = readStoredState();
  if (stored.index <= 0) return false;
  const previous = stored.entries[stored.index - 1];
  if (!previous) return false;
  // Never bounce an authenticated user back to /login
  if (previous.pathname === '/login') return false;
  return true;
}

export function navigateBackOrDashboard(
  router: SafeBackRouter,
  fallback = '/dashboard',
): void {
  if (canNavigateBackInternally()) {
    router.back();
    return;
  }
  router.push(fallback);
}

export function resetSafeBackForTests(): void {
  memoryState = { entries: [], index: -1 };
  fallbackCounter = 0;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}
