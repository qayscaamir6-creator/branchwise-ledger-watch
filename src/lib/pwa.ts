const PREVIEW_SUFFIXES = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"] as const;
const BLOCKED_DOMAINS = [
  "lovableproject.com",
  "lovableproject-dev.com",
  "beta.lovable.dev",
] as const;

const PREVIEW_LABEL_RE = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const PROJECT_DEV_LABEL_RE = /^project--[a-z0-9-]+-dev$/;

export interface PwaEligibilityInput {
  isProd: boolean;
  inIframe: boolean;
  hostname: string;
  search: string;
}

export function isBlockedPwaHostname(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase();

  for (const domain of BLOCKED_DOMAINS) {
    if (hostname === domain || hostname.endsWith(`.${domain}`)) {
      return true;
    }
  }

  for (const suffix of PREVIEW_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      const firstLabel = hostname.split(".")[0] ?? "";
      if (PREVIEW_LABEL_RE.test(firstLabel) || PROJECT_DEV_LABEL_RE.test(firstLabel)) {
        return true;
      }
    }
  }

  return false;
}

export function shouldRegisterServiceWorker(input: PwaEligibilityInput): boolean {
  if (!input.isProd) return false;
  if (input.inIframe) return false;
  if (new URLSearchParams(input.search).get("sw") === "off") return false;
  if (isBlockedPwaHostname(input.hostname)) return false;
  return true;
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

async function unregisterAppServiceWorkers(): Promise<void> {
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.allSettled(
      registrations
        .filter((reg) => {
          const scriptUrl =
            reg.active?.scriptURL ?? reg.waiting?.scriptURL ?? reg.installing?.scriptURL;
          if (!scriptUrl) return false;
          try {
            return new URL(scriptUrl).pathname === "/sw.js";
          } catch {
            return false;
          }
        })
        .map((reg) => reg.unregister()),
    );
  } catch {
    // Ignore cleanup failures
  }
}

export async function registerPwa(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return undefined;
  }

  const eligible = shouldRegisterServiceWorker({
    isProd: import.meta.env.PROD,
    inIframe: isInIframe(),
    hostname: window.location.hostname.toLowerCase(),
    search: window.location.search,
  });

  if (!eligible) {
    await unregisterAppServiceWorkers();
    return undefined;
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    if ("caches" in window && !window.location.pathname.startsWith("/~oauth")) {
      try {
        const cache = await window.caches.open(`workbox-runtime-${registration.scope}`);
        const existing = await cache.match(window.location.pathname);
        if (!existing) {
          await cache.add(window.location.pathname);
        }
      } catch {
        // Ignore cache warm-up failures
      }
    }
    return registration;
  } catch {
    // Ignore registration failures
    return undefined;
  }
}

/** Use the browser's generated-worker version detection, not a separate version polling endpoint. */
export function watchAppUpdates(registration: ServiceWorkerRegistration, onUpdate: () => void): () => void {
  const workers = new Map<ServiceWorker, () => void>();
  let checking = false;
  let stopped = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  const inspect = () => {
    if (registration.waiting && hadController) onUpdate();
    const worker = registration.installing;
    if (!worker || workers.has(worker)) return;
    const changed = () => {
      if (!stopped && worker.state === "installed" && hadController) onUpdate();
    };
    workers.set(worker, changed);
    worker.addEventListener("statechange", changed);
    changed();
  };
  const check = async () => {
    if (stopped || checking || !navigator.onLine || document.visibilityState === "hidden") return;
    checking = true;
    try { await registration.update(); inspect(); } catch { /* Offline/server failure is not an update. */ }
    finally { checking = false; }
  };
  registration.addEventListener("updatefound", inspect);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  const interval = window.setInterval(check, 60000);
  inspect();
  void check();
  return () => {
    stopped = true;
    window.clearInterval(interval);
    registration.removeEventListener("updatefound", inspect);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
    for (const [worker, changed] of workers) worker.removeEventListener("statechange", changed);
  };
}

export function isAppCache(name: string, origin: string): boolean {
  return name === "same-origin-hashed-assets" ||
    (name.startsWith("workbox-") && name.endsWith(`${origin}/`));
}

/** Evict only app caches/workers: push workers, auth and theme storage survive. */
export async function forceUpdateApplication(): Promise<void> {
  if (!navigator.onLine) throw new Error("Internet-ka ku xidh si aad app-ka u cusboonaysiiso.");
  if ("caches" in window) {
    const names = await window.caches.keys();
    await Promise.all(names.filter((name) => isAppCache(name, window.location.origin)).map((name) => window.caches.delete(name)));
  }
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.filter((reg) => {
      const worker = reg.active ?? reg.waiting ?? reg.installing;
      return worker ? new URL(worker.scriptURL).pathname === "/sw.js" : false;
    }).map((reg) => reg.unregister()));
  }
  // reload(true) is obsolete; uncached navigation plus app-cache eviction is the supported path.
  window.location.reload();
}

/** Refresh installed app code without removing auth storage or push subscriptions. */
export async function updateApplication(): Promise<void> {
  if (!navigator.onLine) throw new Error("Internet-ka ku xidh si aad app-ka u cusboonaysiiso.");
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.filter((registration) => {
      const worker = registration.active ?? registration.waiting ?? registration.installing;
      return worker ? new URL(worker.scriptURL).pathname === "/sw.js" : false;
    }).map(async (registration) => {
      await registration.update();
      if (registration.waiting) {
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(() => {
            navigator.serviceWorker.removeEventListener("controllerchange", changed);
            reject(new Error("Cusboonaysiintu way daahday. Mar kale isku day."));
          }, 10000);
          const changed = () => {
            window.clearTimeout(timeout);
            navigator.serviceWorker.removeEventListener("controllerchange", changed);
            resolve();
          };
          navigator.serviceWorker.addEventListener("controllerchange", changed);
          registration.waiting?.postMessage({ type: "SKIP_WAITING" });
        });
      }
    }));
  }
  if ("caches" in window) {
    const keys = await window.caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("workbox-runtime-")).map((key) => window.caches.delete(key)));
  }
  window.location.reload();
}