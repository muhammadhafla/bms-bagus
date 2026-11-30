import { useCallback, useSyncExternalStore } from 'react';

const defaultSidebarState = {
  operasionalExpanded: false,
  inventoryExpanded: false,
  financeExpanded: false,
  settingsExpanded: false,
  autoHideEnabled: false,
  sidebarCollapsed: false,
};

type SidebarState = typeof defaultSidebarState;

const STORAGE_KEY = 'bms-sidebar-state-v2';
const sidebarListeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedSnapshot: SidebarState = defaultSidebarState;

function subscribeSidebarState(listener: () => void) {
  sidebarListeners.add(listener);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

function getSidebarSnapshot(): SidebarState {
  if (typeof window === 'undefined') return defaultSidebarState;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = raw ? { ...defaultSidebarState, ...JSON.parse(raw) } : defaultSidebarState;
    return cachedSnapshot;
  } catch {
    return defaultSidebarState;
  }
}

function getServerSidebarSnapshot(): SidebarState {
  return defaultSidebarState;
}

export function useSidebarState() {
  const state = useSyncExternalStore(
    subscribeSidebarState,
    getSidebarSnapshot,
    getServerSidebarSnapshot,
  );

  const setField = useCallback(
    <K extends keyof SidebarState>(
      key: K,
      value: SidebarState[K] | ((p: SidebarState[K]) => SidebarState[K]),
    ) => {
      const current = getSidebarSnapshot();
      const nextValue =
        typeof value === 'function'
          ? (value as (p: SidebarState[K]) => SidebarState[K])(current[key])
          : value;
      if (Object.is(current[key], nextValue)) return;

      const nextState: SidebarState = { ...current, [key]: nextValue };
      const serialized = JSON.stringify(nextState);
      cachedRaw = serialized;
      cachedSnapshot = nextState;
      try {
        localStorage.setItem(STORAGE_KEY, serialized);
      } catch {}
      sidebarListeners.forEach((listener) => listener());
    },
    [],
  );

  const setSidebarCollapsed = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('sidebarCollapsed', v),
    [setField],
  );
  const setOperasionalExpanded = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('operasionalExpanded', v),
    [setField],
  );
  const setInventoryExpanded = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('inventoryExpanded', v),
    [setField],
  );
  const setFinanceExpanded = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('financeExpanded', v),
    [setField],
  );
  const setSettingsExpanded = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('settingsExpanded', v),
    [setField],
  );
  const setAutoHideEnabled = useCallback(
    (v: boolean | ((p: boolean) => boolean)) => setField('autoHideEnabled', v),
    [setField],
  );

  return {
    ...state,
    setSidebarCollapsed,
    setOperasionalExpanded,
    setInventoryExpanded,
    setFinanceExpanded,
    setSettingsExpanded,
    setAutoHideEnabled,
  };
}
