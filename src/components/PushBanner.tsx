import { usePushNotifications } from "@/hooks/usePushNotifications";

/** Shown at the top of the dashboard until this device has phone notifications switched on. */
export function PushBanner() {
  const { state, busy, enable } = usePushNotifications();
  if (state === "loading" || state === "enabled") return null;

  const hint =
    state === "denied"
      ? "Ogeysiisyada waa laga xannibay taleefankan. Ka fur Settings-ka browser-ka (Notifications), kadibna dib u riix."
      : state === "needs-install"
        ? "iPhone: marka hore app-ka ku dar Home Screen (Share → Add to Home Screen), kadibna halkaas ka fur."
        : null;

  return (
    <section
      data-testid="push-banner"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-gold bg-gold-soft p-3 text-gold-foreground"
    >
      <div className="min-w-0">
        <p className="text-sm font-bold leading-snug">
          Daar Ogeysiisyada 🔔 si aad fariimaha u hesho xataa marka app-ku xidhan yahay
        </p>
        {hint ? <p className="mt-1 text-xs font-medium leading-snug">{hint}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => void enable()}
        disabled={busy}
        className="min-h-11 shrink-0 rounded-lg bg-navy px-4 text-sm font-extrabold text-navy-foreground shadow-sm disabled:opacity-60"
      >
        {busy ? "Sug..." : "Oggolow (Enable)"}
      </button>
    </section>
  );
}
