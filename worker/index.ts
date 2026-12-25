/// <reference lib="webworker" />
import {
  NetworkOnly,
  type PrecacheEntry,
  type RuntimeCaching,
  Serwist,
  type SerwistGlobalConfig,
} from 'serwist';
import { defaultCache } from '@serwist/next/worker';

export {};
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const manifest = self.__SW_MANIFEST || [];
const precacheEntries = [
  ...manifest,
  { url: '/offline', revision: '1' },
];

const STALE_DYNAMIC_CACHE_NAMES = new Set([
  'others',
  'pages',
  'pages-rsc',
  'pages-rsc-prefetch',
  'apis',
  'cross-origin',
]);

function isBypassedRequest(url: URL, request: Request, sameOrigin: boolean): boolean {
  if (url.hostname.endsWith('.supabase.co') || url.hostname.endsWith('.supabase.in')) {
    return true;
  }
  if (sameOrigin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/login'))) {
    return true;
  }
  if (sameOrigin && (request.headers.get('rsc') === '1' || url.searchParams.has('_rsc'))) {
    return true;
  }
  return false;
}

const filteredDefaultCache: RuntimeCaching[] = defaultCache
  .filter((entry) => {
    const handler = entry.handler;
    if (handler && typeof handler === 'object' && 'cacheName' in handler) {
      return !STALE_DYNAMIC_CACHE_NAMES.has(
        String((handler as { cacheName?: unknown }).cacheName),
      );
    }
    // Drop catch-all NetworkOnly rules (/api/auth/.* and /.*/) so unmatched
    // requests go straight to the browser network without Serwist no-response rejections.
    if (entry.matcher instanceof RegExp) {
      const src = entry.matcher.source;
      if (src === '.*' || src.includes('/api/auth/')) {
        return false;
      }
    }
    return true;
  })
  .map((entry) => {
    const originalMatcher = entry.matcher;
    return {
      ...entry,
      matcher: (options) => {
        if (isBypassedRequest(options.url, options.request, options.sameOrigin)) {
          return false;
        }
        if (typeof originalMatcher === 'function') {
          return originalMatcher(options);
        }
        if (originalMatcher instanceof RegExp) {
          return originalMatcher.test(options.url.href);
        }
        return options.url.href.startsWith(originalMatcher);
      },
    };
  });

// Keep NetworkOnly strictly for same-origin HTML/document navigations so the
// /offline fallback still works. Supabase, /api/, /login, and RSC requests are
// left unmatched so the browser handles them natively (no SW `no-response` errors).
const navigationFallbackRules: RuntimeCaching[] = [
  {
    matcher: ({ sameOrigin, request, url }) =>
      sameOrigin &&
      !isBypassedRequest(url, request, sameOrigin) &&
      (request.mode === 'navigate' ||
        request.destination === 'document' ||
        (request.method === 'GET' &&
          Boolean(request.headers.get('accept')?.includes('text/html')))),
    handler: new NetworkOnly(),
  },
];

const serwist = new Serwist({
  precacheEntries,
  skipWaiting: false, // We will handle this manually via postMessage
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [...navigationFallbackRules, ...filteredDefaultCache],
  fallbacks: {
    entries: [
      {
        url: '/offline',
        matcher({ request }: { request: Request }) {
          return request.destination === 'document';
        },
      },
    ],
  },
});

serwist.addEventListeners();

interface SwMessageData {
  type?: unknown;
}

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
}

interface BmsNotificationOptions extends NotificationOptions {
  vibrate?: number[];
  renotify?: boolean;
}

interface NotificationClickData {
  url?: string;
}

// Bersihkan cache HTML/RSC dinamis versi lama & matikan navigationPreload yang mungkin aktif dari SW lama
self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(
    Promise.all([
      Promise.resolve(self.registration.navigationPreload?.disable()).catch(() => undefined),
      ...Array.from(STALE_DYNAMIC_CACHE_NAMES, (name) => caches.delete(name)),
    ]),
  );
});

// Mendengarkan pesan dari aplikasi (client)
self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data = event.data as SwMessageData | null | undefined;
  if (data && data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Push Notification Listener
self.addEventListener('push', (event: PushEvent) => {
  if (event.data) {
    try {
      let data: PushPayload = {};
      try {
        data = event.data.json() as PushPayload;
      } catch {
        data = { body: event.data.text() };
      }

      const title = data.title || 'BMS - Notifikasi';
      const options: BmsNotificationOptions = {
        body: data.body || 'Ada pemberitahuan baru di BMS.',
        icon: '/icon-192x192.png',
        badge: '/icon-192x192.png',
        vibrate: [200, 100, 200],
        tag: data.tag || `bms-${Date.now()}`,
        renotify: true,
        data: {
          url: data.url || '/dashboard',
          timestamp: Date.now(),
        },
      };

      event.waitUntil(self.registration.showNotification(title, options));
    } catch (e) {
      console.error('Error in service worker push event:', e);
    }
  }
});

// Notification Click Listener
self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();

  const notificationData = event.notification.data as NotificationClickData | undefined;
  const targetUrl = notificationData?.url || '/dashboard';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList: readonly WindowClient[]) => {
        // If a window is already open at our domain, focus and navigate
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        // Otherwise open a new window
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      }),
  );
});
