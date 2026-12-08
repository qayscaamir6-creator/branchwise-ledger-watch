import { Volume2, VolumeX } from "lucide-react";
import { useSiren } from "@/hooks/useSiren";
import { setSirenMuted, stopSirenAlarm } from "@/lib/siren";
import { Switch } from "@/components/ui/switch";

/** Shown only while the alarm rings; silences the sound and leaves every visual warning in place. */
export function StopAlarmButton({ className = "" }: { className?: string }) {
  const { playing } = useSiren();
  if (!playing) return null;
  return (
    <button
      type="button"
      onClick={stopSirenAlarm}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border-2 border-expense-foreground bg-expense px-4 text-base font-extrabold text-expense-foreground shadow-sm ${className}`}
    >
      Dami Qaylada 🔇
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

/** Admin master switch: when off, no alarm sound plays on this device. */
export function AlarmToggle() {
  const { muted } = useSiren();
  const Icon = muted ? VolumeX : Volume2;
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-border px-4 py-1.5 text-sm font-semibold text-foreground">
      <span className="flex min-w-0 items-center gap-2">
        <Icon className={`h-4 w-4 shrink-0 ${muted ? "text-muted-foreground" : "text-primary"}`} aria-hidden="true" />
        <span>
          Codka Digniinta: <span className={muted ? "text-expense" : "text-income"}>{muted ? "Dansan" : "Shidan"}</span>
        </span>
      </span>
      <Switch checked={!muted} onCheckedChange={(on) => setSirenMuted(!on)} aria-label="Codka Digniinta" />
    </label>
  );
}
