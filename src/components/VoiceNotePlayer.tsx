import { useState } from "react";
import { Volume2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/lib/format";

interface VoiceNotePlayerProps {
  path: string;
  durationSec: number | null;
}

export function VoiceNotePlayer({ path, durationSec }: VoiceNotePlayerProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAudio = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: signErr } = await supabase.storage
        .from("voice-notes")
        .createSignedUrl(path, 300);
      if (signErr || !data?.signedUrl) {
        throw new Error(signErr?.message ?? "Codka lama furin karin.");
      }
      setUrl(data.signedUrl);
    } catch {
      setError("Codka lama soo dejin karin.");
    } finally {
      setLoading(false);
    }
  };

  if (url) {
    return (
      <div className="mt-2 flex items-center gap-2 rounded-lg bg-secondary/60 p-1.5">
        <audio controls autoPlay src={url} className="h-8 w-full min-w-0" />
      </div>
    );
  }

  return (
    <div className="mt-2">
      <Button type="button" variant="outline" size="sm" onClick={loadAudio} disabled={loading} className="gap-1.5 h-8 text-xs">
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5 text-primary" />}
        Dhagayso Codka {durationSec != null ? `(${formatDuration(durationSec)})` : ""}
      </Button>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}