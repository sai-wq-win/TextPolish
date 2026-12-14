export interface SwLifecycleOptions {
  entryUrl: string;
  baseUrl: string;
  isIdle: () => boolean;
  onOfflineReady?: () => void;
  onUpdateNotice?: (applyUpdate: () => void) => void;
  onPreloadBlocked?: () => void;
}

const LEASE_TIMEOUT_MS = 1500;

function sendSwMessage(
  controller: ServiceWorker,
  payload: Record<string, unknown>,
  timeoutMs = LEASE_TIMEOUT_MS
): Promise<{ ok: boolean; physicalCache?: string; reason?: string }> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, reason: 'timeout' });
    }, timeoutMs);

    channel.port1.onmessage = event => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const data = event.data;
      if (data && typeof data === 'object') {
        resolve(data as { ok: boolean; physicalCache?: string; reason?: string });
      } else {
        resolve({ ok: false, reason: 'invalid-response' });
      }
    };

    try {
      controller.postMessage(payload, [channel.port2]);
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve({ ok: false, reason: 'post-failed' });
      }
    }
  });
}

/**
 * Register the service worker and coordinate client-generation leases,
 * idle-gated update evaluation, visibility renewal, and vite:preloadError recovery.
 */
export function initServiceWorkerLifecycle(opts: SwLifecycleOptions): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  let hadController = Boolean(navigator.serviceWorker.controller);
  let updatePending = false;
  let updateNotified = false;

  const pinOrRenew = async (type: 'LEASE_PIN' | 'LEASE_RENEW') => {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return;
    await sendSwMessage(controller, { type, entryUrl: opts.entryUrl });
  };

  const evaluateUpdateState = () => {
    if (!updatePending || updateNotified) return;
    updateNotified = true;
    opts.onUpdateNotice?.(() => {
      if (opts.isIdle()) window.location.reload();
    });
  };

  window.addEventListener('vite:preloadError', event => {
    event.preventDefault();
    if (opts.isIdle()) {
      window.location.reload();
    } else {
      opts.onPreloadBlocked?.();
    }
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${opts.baseUrl}sw.js`)
      .then(reg => {
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              updatePending = true;
              updateNotified = false;
              evaluateUpdateState();
            }
          });
        });

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void pinOrRenew('LEASE_RENEW');
            reg.update().catch(() => {});
            evaluateUpdateState();
          }
        });

        return navigator.serviceWorker.ready;
      })
      .then(() => {
        if (navigator.serviceWorker.controller) {
          hadController = true;
          void pinOrRenew('LEASE_PIN');
          opts.onOfflineReady?.();
        }
      })
      .catch(() => {
        // Ignore service worker registration errors
      });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const wasControlled = hadController;
      hadController = Boolean(navigator.serviceWorker.controller);
      void pinOrRenew('LEASE_PIN');
      if (wasControlled) {
        updatePending = true;
        updateNotified = false;
        // Never auto-reload or navigate on controllerchange; reevaluate update state only
        evaluateUpdateState();
      }
    });

    navigator.serviceWorker.addEventListener('message', event => {
      if (event.data && event.data.type === 'OFFLINE_READY') {
        hadController = Boolean(navigator.serviceWorker.controller) || hadController;
        void pinOrRenew('LEASE_PIN');
        opts.onOfflineReady?.();
      }
    });

    window.addEventListener('pagehide', () => {
      const controller = navigator.serviceWorker.controller;
      if (controller) {
        const channel = new MessageChannel();
        try {
          controller.postMessage({ type: 'LEASE_RELEASE' }, [channel.port2]);
        } catch {
          // Best-effort release
        }
      }
    });
  });
}
