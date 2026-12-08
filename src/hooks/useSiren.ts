import { useSyncExternalStore } from "react";
import { isSirenPlaying, subscribeSiren } from "@/lib/siren";

const never = () => false;

/** Live alarm state for the Admin's turn-off button. */
export function useSiren(): { playing: boolean } {
  const playing = useSyncExternalStore(subscribeSiren, isSirenPlaying, never);
  return { playing };
}
