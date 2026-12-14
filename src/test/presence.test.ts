import { afterEach, describe, expect, it, vi } from "vitest";
import { isOnline, lastSeenLabel, latestShopSeen, watchAccountHeartbeat } from "@/lib/presence";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const now = Date.parse("2026-12-14T20:45:00Z");
describe("Account activity", () => {
  it("is online for less than 60 seconds and expires at 60 without a new event", () => {
    expect(isOnline(new Date(now - 59_999).toISOString(), now)).toBe(true);
    expect(isOnline(new Date(now - 60_000).toISOString(), now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
    expect(isOnline("bad", now)).toBe(false);
  });
  it("uses the newest account in the shop, not another shop's activity", () => {
    const rows = [
      { user_id: "one", branch_id: "shop", last_seen_at: new Date(now - 90_000).toISOString() },
      { user_id: "two", branch_id: "shop", last_seen_at: new Date(now - 20_000).toISOString() },
      { user_id: "three", branch_id: "other", last_seen_at: new Date(now).toISOString() },
    ];
    expect(latestShopSeen(rows, "shop")).toBe(rows[1]?.last_seen_at);
    expect(latestShopSeen(rows, "missing")).toBeNull();
  });
  it("formats relative minutes, East Africa clock time and older dates", () => {
    expect(lastSeenLabel(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 daqiiqo ka hor");
    expect(lastSeenLabel("2026-12-14T19:45:00Z", now)).toBe("10:45 PM");
    expect(lastSeenLabel("2026-12-13T20:45:00Z", now)).toBe("13 Dec 2026, 11:45 PM");
    expect(lastSeenLabel(null, now)).toBe("Weli lama arag");
  });
  it("sends immediately and every 30 seconds; focus sends immediately and hidden apps stop", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const send = vi.fn().mockResolvedValue(undefined);
    const stop = watchAccountHeartbeat(send, document, window);
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(3);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(3);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(4);
    stop();
    await vi.advanceTimersByTimeAsync(30_000);
    window.dispatchEvent(new Event("focus"));
    expect(send).toHaveBeenCalledTimes(4);
  });
  it("does not overlap pending sends and recovers from offline or failed requests", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const send = vi.fn().mockRejectedValue(new Error("offline"));
    const stop = watchAccountHeartbeat(send, document, window);
    expect(send).not.toHaveBeenCalled();
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    let finish: (() => void) | undefined;
    send.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(2);
    finish?.();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(send).toHaveBeenCalledTimes(3);
    stop();
    finish?.();
  });
});
