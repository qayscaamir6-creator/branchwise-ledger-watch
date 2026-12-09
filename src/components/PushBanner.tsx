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
      className="space-y-3 rounded-xl border-2 border-gold bg-gold-soft p-3.5 text-gold-foreground shadow-sm"
    >
      <div className="min-w-0">
        <p className="text-base font-bold leading-snug">
          Si aad u maqasho oo aad shaashadda uga aragto fariimaha iyo xisaabaadka cusub, taabo halkan
        </p>
        {hint ? <p className="mt-1 text-xs font-medium leading-snug">{hint}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => void enable()}
        disabled={busy}
        className="min-h-14 w-full rounded-xl bg-navy px-4 text-lg font-extrabold text-navy-foreground shadow-sm disabled:opacity-60"
      >
        {busy ? "Sug..." : "Daar Ogeysiisyada 🔔"}
      </button>
    </section>
  );
}
