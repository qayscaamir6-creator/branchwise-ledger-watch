import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forceUpdateApplication, isAppCache, watchAppUpdates } from "@/lib/pwa";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("forced app updates", () => {
  it("clears app assets and root Workbox caches but never push caches", async () => {
    const remove = vi.fn().mockResolvedValue(true), unregister = vi.fn().mockResolvedValue(true), push = vi.fn(), reload = vi.fn();
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { getRegistrations: async () => [
      { active: { scriptURL: "https://app.test/sw.js" }, unregister },
      { active: { scriptURL: "https://app.test/push-sw.js" }, unregister: push },
    ] } });
    vi.stubGlobal("window", { location: { origin: "https://app.test", reload }, caches: { keys: async () => ["same-origin-hashed-assets", "workbox-precache-v2-https://app.test/", "workbox-runtime-https://app.test/push/", "other"], delete: remove } });
    await forceUpdateApplication();
    expect(remove.mock.calls.map(([name]) => name)).toEqual(["same-origin-hashed-assets", "workbox-precache-v2-https://app.test/"]);
    expect(unregister).toHaveBeenCalledOnce(); expect(push).not.toHaveBeenCalled(); expect(reload).toHaveBeenCalledOnce();
    expect(isAppCache("workbox-runtime-https://other.test/", "https://app.test")).toBe(false);
  });
  it("checks on open, focus and each 60 seconds; stops on cleanup", async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue(undefined), required = vi.fn();
    const reg = Object.assign(new EventTarget(), { update, waiting: null, installing: null });
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { controller: {} } });
    const stop = watchAppUpdates(reg as unknown as ServiceWorkerRegistration, required);
    await vi.advanceTimersByTimeAsync(0); expect(update).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("focus")); await vi.advanceTimersByTimeAsync(0); expect(update).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60000); expect(update).toHaveBeenCalledTimes(3);
    expect(required).not.toHaveBeenCalled(); stop();
    await vi.advanceTimersByTimeAsync(60000); expect(update).toHaveBeenCalledTimes(3);
  });
  it("does not block an initial install but detects an installed replacement", () => {
    const required = vi.fn(), worker = Object.assign(new EventTarget(), { state: "installed" });
    const reg = Object.assign(new EventTarget(), { update: vi.fn().mockResolvedValue(undefined), waiting: null, installing: worker });
    vi.stubGlobal("navigator", { onLine: false, serviceWorker: { controller: null } });
    const firstStop = watchAppUpdates(reg as unknown as ServiceWorkerRegistration, required); expect(required).not.toHaveBeenCalled(); firstStop();
    vi.stubGlobal("navigator", { onLine: false, serviceWorker: { controller: {} } });
    const stop = watchAppUpdates(reg as unknown as ServiceWorkerRegistration, required); expect(required).toHaveBeenCalledOnce(); stop();
  });
});