import { useEffect, useRef, useState } from "react";
import { PUSH_OPEN_MESSAGE, parsePushOpen } from "@/lib/push";

export type OpenThreadRequest = { key: string; nonce: number };

/** Opens the Fariimaha tab on the conversation a tapped phone notification points at. */
export function useMessagesDeepLink(defaultTab: string) {
  const [tab, setTab] = useState(defaultTab);
  const [openThread, setOpenThread] = useState<OpenThreadRequest | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const open = (urlOrSearch: string) => {
      const thread = parsePushOpen(urlOrSearch);
      if (!thread) return;
      setTab("messages");
      setOpenThread({ key: thread, nonce: Date.now() });
      window.requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start" }));
    };

    if (parsePushOpen(window.location.search)) {
      open(window.location.search);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }

    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (data?.type === PUSH_OPEN_MESSAGE && typeof data.url === "string") open(data.url);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  return { tab, setTab, openThread, tabsRef };
}
