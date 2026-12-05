import { describe, expect, it } from "vitest";
import { isBlockedPwaHostname, shouldRegisterServiceWorker } from "@/lib/pwa";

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