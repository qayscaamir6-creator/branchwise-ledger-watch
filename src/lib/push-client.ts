// Browser-only: call these from effects and event handlers, never during render.
import { PUSH_WORKER_PATH, PUSH_WORKER_SCOPE } from "./push";

export type PushAvailability = "granted" | "default" | "denied" | "needs-install" | "preview" | "unsupported";

type SavedSubscription = { endpoint: string; p256dh: string; auth: string };

function inIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function pushAvailability(): PushAvailability {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    // iPhone and iPad only offer notifications to an app added to the Home Screen.
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ? "needs-install" : "unsupported";
  }
  if (inIframe()) return "preview";
  return Notification.permission;
}

function keyBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(PUSH_WORKER_PATH, { scope: PUSH_WORKER_SCOPE });
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return registration;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("push worker did not start")), 15_000);
    const check = () => {
      if (worker.state === "activated") {
        window.clearTimeout(timer);
        resolve();
      } else if (worker.state === "redundant") {
        window.clearTimeout(timer);
        reject(new Error("push worker failed"));
      }
    };
    worker.addEventListener("statechange", check);
    check();
  });
  return registration;
}

/** Needs notification permission already granted. Links this device to the signed-in account. */
export async function syncPushSubscription(
  getPublicKey: () => Promise<{ publicKey: string | null }>,
  save: (input: { data: SavedSubscription }) => Promise<unknown>,
): Promise<void> {
  const registration = await activeRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const { publicKey } = await getPublicKey();
    if (!publicKey) throw new Error("push is not configured");
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
  }
  const json = subscription.toJSON();
  const p256dh = json.keys?.["p256dh"];
  const auth = json.keys?.["auth"];
  if (!json.endpoint || !p256dh || !auth) throw new Error("incomplete push subscription");
  await save({ data: { endpoint: json.endpoint, p256dh, auth } });
}

/** The address this device receives notifications on, when it has one. */
export async function currentPushEndpoint(): Promise<string | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration(PUSH_WORKER_SCOPE);
    const subscription = await registration?.pushManager.getSubscription();
    return subscription?.endpoint ?? null;
  } catch {
    return null;
  }
}
