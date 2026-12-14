export const HEARTBEAT_MS = 30_000;
export const ONLINE_MS = 60_000;
export type PresenceRow = { user_id: string; branch_id: string; last_seen_at: string };

export function isOnline(lastSeen: string | null | undefined, nowMs: number): boolean {
  if (!lastSeen) return false;
  const age = nowMs - Date.parse(lastSeen);
  return Number.isFinite(age) && age >= -5000 && age < ONLINE_MS;
}

export function latestShopSeen(rows: readonly PresenceRow[], branchId: string): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    if (row.branch_id === branchId && Number.isFinite(Date.parse(row.last_seen_at)) &&
      (latest === null || Date.parse(row.last_seen_at) > Date.parse(latest))) latest = row.last_seen_at;
  }
  return latest;
}

export function lastSeenLabel(lastSeen: string | null | undefined, nowMs: number): string {
  if (!lastSeen || !Number.isFinite(Date.parse(lastSeen))) return "Weli lama arag";
  const minutes = Math.floor(Math.max(0, nowMs - Date.parse(lastSeen)) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} daqiiqo ka hor`;
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Mogadishu", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(lastSeen));
  const localDay = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Mogadishu", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  if (localDay(Date.parse(lastSeen)) === localDay(nowMs)) return time;
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Mogadishu", day: "numeric", month: "short", year: "numeric" }).format(new Date(lastSeen));
  return `${date}, ${time}`;
}

/** A hidden/background app must not keep a shared shop artificially online. */
export function watchAccountHeartbeat(send: () => Promise<unknown>, doc: Document, win: Window): () => void {
  let inFlight = false;
  let stopped = false;
  const beat = () => {
    if (stopped || inFlight || doc.visibilityState !== "visible" || !win.navigator.onLine) return;
    inFlight = true;
    void send().catch(() => undefined).finally(() => { inFlight = false; });
  };
  beat();
  const timer = win.setInterval(beat, HEARTBEAT_MS);
  win.addEventListener("focus", beat);
  win.addEventListener("online", beat);
  doc.addEventListener("visibilitychange", beat);
  return () => {
    stopped = true;
    win.clearInterval(timer);
    win.removeEventListener("focus", beat);
    win.removeEventListener("online", beat);
    doc.removeEventListener("visibilitychange", beat);
  };
}
