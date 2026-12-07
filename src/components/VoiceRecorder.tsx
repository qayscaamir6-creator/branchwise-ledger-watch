import { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";

export type RecordedAudio = {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  previewUrl: string;
};

interface VoiceRecorderProps {
  value: RecordedAudio | null;
  onChange: (audio: RecordedAudio | null) => void;
  disabled?: boolean;
  /** Icon-only microphone for tight rows; the parent shows the recorded preview itself. */
  compact?: boolean;
}

export function VoiceRecorder({ value, onChange, disabled, compact }: VoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Qalabkan ma taageerayo duubista codka.");
      if (compact) toast.error("Qalabkan ma taageerayo duubista codka.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
      const chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
      const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      setElapsed(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const rawType = (recorder.mimeType || chosenType || "audio/webm").split(";")[0] || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: rawType });
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        if (value?.previewUrl) URL.revokeObjectURL(value.previewUrl);
        onChange({ blob, mimeType: rawType, durationSec, previewUrl: URL.createObjectURL(blob) });
      };

      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 500);
    } catch {
      setError("Fadlan u oggolow makarafoonka si aad cod u duubto.");
      if (compact) toast.error("Fadlan u oggolow makarafoonka si aad cod u duubto.");
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current?.stop();
    setRecording(false);
  };

  const clearAudio = () => {
    if (value?.previewUrl) URL.revokeObjectURL(value.previewUrl);
    onChange(null);
    setElapsed(0);
  };

  if (compact) {
    return (
      <div className="shrink-0">
        {recording ? (
          <Button type="button" variant="destructive" onClick={stopRecording} className="gap-1.5 px-3 tabular-nums" aria-label="Jooji duubista">
            <Square className="h-3.5 w-3.5 fill-current" />
            {formatDuration(elapsed)}
          </Button>
        ) : (
          <Button type="button" variant="outline" size="icon" onClick={startRecording} disabled={disabled || Boolean(value)} aria-label="Duub cod">
            <Mic className="h-4 w-4 text-primary" />
          </Button>
        )}
        {error && <p role="alert" className="sr-only">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!recording && !value && (
          <Button type="button" variant="outline" onClick={startRecording} disabled={disabled} className="gap-2">
            <Mic className="h-4 w-4 text-primary" />
            Duub Cod (Voice Note)
          </Button>
        )}
        {recording && (
          <Button type="button" variant="destructive" onClick={stopRecording} className="gap-2">
            <Square className="h-3.5 w-3.5 fill-current" />
            Jooji duubista ({formatDuration(elapsed)})
          </Button>
        )}
        {value && !recording && (
          <div className="flex w-full items-center gap-2 rounded-lg border border-border bg-secondary/50 p-2">
            <audio controls src={value.previewUrl} className="h-9 flex-1 min-w-0" />
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {formatDuration(value.durationSec)}
            </span>
            <Button type="button" variant="ghost" size="icon" onClick={clearAudio} disabled={disabled} aria-label="Tirtir codka">
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        )}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}