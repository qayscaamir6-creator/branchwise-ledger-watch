import { isOnline, lastSeenLabel } from "@/lib/presence";

export function PresenceBadge({ lastSeen, nowMs, unavailable = false, loading = false }: {
  lastSeen: string | null | undefined; nowMs: number; unavailable?: boolean; loading?: boolean;
}) {
  const online = !unavailable && !loading && isOnline(lastSeen, nowMs);
  const label = unavailable ? "Xaaladda lama xaqiijin" : loading ? "Xaaladda waa la hubinayaa…" : online ? "Online" : `Last seen: ${lastSeenLabel(lastSeen, nowMs)}`;
  return <span className="presence-badge" data-online={online} title={lastSeen && !unavailable ? `${lastSeenLabel(lastSeen, nowMs)} · UTC+3` : undefined}>
    <span className="presence-dot" aria-hidden="true" />{label}
  </span>;
}
