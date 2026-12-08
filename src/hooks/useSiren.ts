import { useSyncExternalStore } from "react";
import { isSirenMuted, isSirenPlaying, subscribeSiren } from "@/lib/siren";

const never = () => false;

/** Live alarm state for the stop button and the Admin master switch. */
export function useSiren(): { playing: boolean; muted: boolean } {
  const playing = useSyncExternalStore(subscribeSiren, isSirenPlaying, never);
  const muted = useSyncExternalStore(subscribeSiren, isSirenMuted, never);
  return { playing, muted };
}
