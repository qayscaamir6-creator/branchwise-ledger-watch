import { afterEach, describe, expect, it, vi } from "vitest";
import { isBlockedPwaHostname, shouldRegisterServiceWorker, updateApplication } from "@/lib/pwa";

describe("manual app updates", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("updates only the app worker, clears navigation cache, and keeps push and auth intact", async () => {
    const appUpdate = vi.fn().mockResolvedValue(undefined);
    const pushUpdate = vi.fn();
    const reload = vi.fn();
    const remove = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { getRegistrations: async () => [
      { active: { scriptURL: "https://example.com/sw.js" }, update: appUpdate },
      { active: { scriptURL: "https://example.com/push-sw.js" }, update: pushUpdate },
    ] } });
    vi.stubGlobal("window", { location: { reload }, caches: { keys: async () => ["workbox-runtime-app", "workbox-precache-v2", "other"], delete: remove } });
    await updateApplication();
    expect(appUpdate).toHaveBeenCalledOnce();
    expect(pushUpdate).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledExactlyOnceWith("workbox-runtime-app");
    expect(reload).toHaveBeenCalledOnce();
  });
  it("does not reload an offline phone", async () => {
    const reload = vi.fn();
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("window", { location: { reload } });
    await expect(updateApplication()).rejects.toThrow("Internet-ka");
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("PWA registration guards", () => {
  it("allows published lovable.app and custom domains in production", () => {
    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        inIframe: false,
        hostname: "branchwise-ledger-watch.lovable.app",
        search: "",
      }),
    ).toBe(true);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        inIframe: false,
        hostname: "preview-v2--shop.example.com",
        search: "",
      }),
    ).toBe(true);
  });

  it("refuses registration in dev, iframes, or when ?sw=off is present", () => {
    expect(
      shouldRegisterServiceWorker({
        isProd: false,
        inIframe: false,
        hostname: "branchwise-ledger-watch.lovable.app",
        search: "",
      }),
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        inIframe: true,
        hostname: "branchwise-ledger-watch.lovable.app",
        search: "",
      }),
    ).toBe(false);

    expect(
      shouldRegisterServiceWorker({
        isProd: true,
        inIframe: false,
        hostname: "branchwise-ledger-watch.lovable.app",
        search: "?sw=off",
      }),
    ).toBe(false);
  });

  it("blocks Lovable preview and sandbox hostnames", () => {
    expect(isBlockedPwaHostname("id-preview--5081a6ac-099b-4655-9516-ff70446a8253.lovable.app")).toBe(true);
    expect(isBlockedPwaHostname("preview-12--my-app.lovable.app")).toBe(true);
    expect(isBlockedPwaHostname("project--abc123-dev.lovable.app")).toBe(true);
    expect(isBlockedPwaHostname("foo.lovableproject.com")).toBe(true);
    expect(isBlockedPwaHostname("foo.lovableproject-dev.com")).toBe(true);
    expect(isBlockedPwaHostname("beta.lovable.dev")).toBe(true);
    expect(isBlockedPwaHostname("app.beta.lovable.dev")).toBe(true);
  });
});