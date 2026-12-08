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

export async function registerPwa(): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  const eligible = shouldRegisterServiceWorker({
    isProd: import.meta.env.PROD,
    inIframe: isInIframe(),
    hostname: window.location.hostname.toLowerCase(),
    search: window.location.search,
  });

  if (!eligible) {
    await unregisterAppServiceWorkers();
    return;
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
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
  } catch {
    // Ignore registration failures
  }
}
/**
 * Loads the newest version of the app: drops the cached copies of old pages and
 * files, asks the browser for the newest offline worker, then reloads the page.
 * Sign-in lives in browser storage, which is left untouched, so the user stays signed in.
 */
export async function refreshApp(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("caches" in window) {
      const names = await window.caches.keys();
      await Promise.allSettled(names.map((name) => window.caches.delete(name)));
    }
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map((reg) => reg.update()));
    }
  } catch {
    // Reload anyway: the network-first page load still brings the newest version.
  }
  window.location.reload();
}
