export type OnboardingTier = 'required' | 'recommended' | 'optional';

export type OnboardingCheckStatus = 'ready' | 'missing' | 'partial' | 'error';

export interface OnboardingSubItem {
  key: string;
  label: string;
  ready: boolean;
  detail?: string;
  href?: string;
  actionLabel?: string;
}

export interface OnboardingCheckItem {
  id: string;
  tier: OnboardingTier;
  title: string;
  description: string;
  status: OnboardingCheckStatus;
  summary: string;
  href?: string;
  actionLabel?: string;
  subItems?: OnboardingSubItem[];
}

export interface OnboardingSummary {
  requiredCompleted: number;
  requiredTotal: number;
  recommendedCompleted: number;
  recommendedTotal: number;
  optionalCompleted: number;
  optionalTotal: number;
  isReadyForOperations: boolean;
}

export interface OnboardingStatusResponse {
  checkedAt: string;
  summary: OnboardingSummary;
  items: OnboardingCheckItem[];
}

export const ONBOARDING_BANNER_TTL_MS = 24 * 60 * 60 * 1000;
export const ONBOARDING_STATE_CHANGED_EVENT = 'bms:onboarding-state-changed';

function notifyOnboardingStateChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(ONBOARDING_STATE_CHANGED_EVENT));
  } catch {
    // Abaikan error environment non-DOM
  }
}

export function subscribeOnboardingStorage(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(ONBOARDING_STATE_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(ONBOARDING_STATE_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * Mengambil identifier project Supabase dari URL publik untuk mengisolasi cache localStorage
 * antar environment (mis. saat berpindah .env.local di http://localhost:3000).
 */
export function getOnboardingProjectScope(
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string {
  const raw = supabaseUrl?.trim();
  if (!raw) return 'default';
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    return host.split('.')[0] || host || 'default';
  } catch {
    return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
  }
}

export function getOnboardingDismissedStorageKey(scope?: string): string {
  return `onboarding_banner_dismissed_at:${scope ?? getOnboardingProjectScope()}`;
}

export function getOnboardingReadyStorageKey(scope?: string): string {
  return `onboarding_required_ready_at:${scope ?? getOnboardingProjectScope()}`;
}

export function getOnboardingAutoExpandedSessionKey(scope?: string): string {
  return `onboarding_auto_expanded_session:${scope ?? getOnboardingProjectScope()}`;
}

export function hasOnboardingAutoExpandedInSession(scope?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getOnboardingAutoExpandedSessionKey(scope)) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingAutoExpandedInSession(scope?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(getOnboardingAutoExpandedSessionKey(scope), '1');
  } catch {
    // Abaikan error sessionStorage (mis. private mode / quota penuh)
  }
}

function isTimestampWithinTtl(key: string, now: number, ttlMs: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return now - ts < ttlMs;
  } catch {
    return false;
  }
}

export function isOnboardingBannerDismissed(now: number = Date.now(), scope?: string): boolean {
  return isTimestampWithinTtl(
    getOnboardingDismissedStorageKey(scope),
    now,
    ONBOARDING_BANNER_TTL_MS,
  );
}

export function dismissOnboardingBanner(now: number = Date.now(), scope?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getOnboardingDismissedStorageKey(scope), String(now));
    notifyOnboardingStateChanged();
  } catch {
    // Abaikan error storage (mis. private mode atau quota penuh)
  }
}

export function isOnboardingReadyCached(now: number = Date.now(), scope?: string): boolean {
  return isTimestampWithinTtl(
    getOnboardingReadyStorageKey(scope),
    now,
    ONBOARDING_BANNER_TTL_MS,
  );
}

export function setOnboardingReadyCache(
  isReady: boolean,
  now: number = Date.now(),
  scope?: string,
): void {
  if (typeof window === 'undefined') return;
  const key = getOnboardingReadyStorageKey(scope);
  try {
    if (isReady) {
      window.localStorage.setItem(key, String(now));
    } else {
      window.localStorage.removeItem(key);
    }
    notifyOnboardingStateChanged();
  } catch {
    // Abaikan error storage
  }
}
