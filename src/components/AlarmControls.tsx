import { useSiren } from "@/hooks/useSiren";
import { stopSirenAlarm } from "@/lib/siren";

/** Admin only, shown only while the alarm rings; silences the sound and leaves every visual warning in place. */
export function StopAlarmButton({ className = "" }: { className?: string }) {
  const { playing } = useSiren();
  if (!playing) return null;
  return (
    <button
      type="button"
      onClick={stopSirenAlarm}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border-2 border-expense-foreground bg-expense px-4 text-base font-extrabold text-expense-foreground shadow-sm ${className}`}
    >
      Bakhtii Qaylada 🔇
    </button>
  );
}

/** Header strip that appears under the title while the alarm rings. */
export function StopAlarmBar() {
  const { playing } = useSiren();
  if (!playing) return null;
  return (
    <div className="border-t border-expense bg-expense-soft px-4 py-2">
      <StopAlarmButton className="w-full" />
    </div>
  );
}
