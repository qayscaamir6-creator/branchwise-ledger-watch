import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getPushPublicKey, savePushSubscription } from "@/lib/push.functions";
import { pushAvailability, syncPushSubscription, type PushAvailability } from "@/lib/push-client";

export type PushState = "loading" | "enabled" | Exclude<PushAvailability, "granted">;

export function usePushNotifications() {
  const getKey = useServerFn(getPushPublicKey);
  const save = useServerFn(savePushSubscription);
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);

  // A device that already allowed notifications is re-linked to whoever signs in, without asking again.
  useEffect(() => {
    let active = true;
    const availability = pushAvailability();
    if (availability !== "granted") {
      setState(availability);
      return;
    }
    syncPushSubscription(getKey, save)
      .then(() => active && setState("enabled"))
      .catch(() => active && setState("default"));
    return () => {
      active = false;
    };
  }, [getKey, save]);

  const enable = useCallback(async () => {
    const availability = pushAvailability();
    if (availability === "preview") {
      toast.info("Ogeysiisyadu waxay ka shaqeeyaan app-ka la daabacay ee taleefanka laga furo, ma aha aragtidan tijaabada ah.");
      return;
    }
    if (availability === "unsupported" || availability === "needs-install") {
      setState(availability);
      toast.error(
        availability === "needs-install"
          ? "iPhone: marka hore app-ka ku dar Home Screen, kadibna halkaas ka fur oo riix Daar Ogeysiisyada."
          : "Browser-kani ma taageero ogeysiisyada. Isticmaal Chrome.",
      );
      return;
    }
    setBusy(true);
    try {
      const permission = availability === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission);
        if (permission === "denied") toast.error("Ogeysiisyada waa la diiday. Ka fur Settings-ka taleefanka.");
        return;
      }
      await syncPushSubscription(getKey, save);
      setState("enabled");
      toast.success("Ogeysiisyada waa la daaray 🔔");
    } catch (error) {
      console.error("Enabling push failed:", error);
      setState("default");
      toast.error("Ogeysiisyada lama dari karin hadda. Mar kale isku day.");
    } finally {
      setBusy(false);
    }
  }, [getKey, save]);

  return { state, busy, enable };
}
