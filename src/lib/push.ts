/** Browser-safe rules for phone (push) notifications, shared by the server dispatcher and the UI. */
import { CASH_KIND } from "./cash";
import { BALANCE_LOW_KIND, messagePreview, shouldAlertViewer, threadKeyFor, type MessageRow } from "./messages";

export const TRANSACTION_KIND = "transaction";
/** Chat messages, new transactions, cash top-up notices and the low-balance alarm reach the phone's notification tray. */
export const PUSH_KINDS: readonly string[] = ["message", TRANSACTION_KIND, BALANCE_LOW_KIND, CASH_KIND];
/** Phone vibration for an ordinary notification; the alarm uses its own longer pattern in the worker. */
export const PUSH_VIBRATION: readonly number[] = [300, 100, 300];
export const PUSH_OPEN_PARAM = "open";
export const PUSH_THREAD_PARAM = "thread";
export const PUSH_OPEN_MESSAGE = "push-open";
export const PUSH_WORKER_PATH = "/push-sw.js";
export const PUSH_WORKER_SCOPE = "/push/";

const MAX_PUSH_BODY = 300;
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
] as const;

export type PushViewer = { userId: string; isAdmin: boolean; branchId: string | null };
export type PushPayload = { title: string; body: string; url: string; tag: string; alarm: boolean };

/** The server posts to this address, so it must be a real push service and nothing else. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

export function pushOpenUrl(threadKey: string): string {
  return `/?${PUSH_OPEN_PARAM}=messages&${PUSH_THREAD_PARAM}=${encodeURIComponent(threadKey)}`;
}

/** Reads the conversation a tapped notification points at, from a URL or its query string. */
export function parsePushOpen(urlOrSearch: string): string | null {
  const query = urlOrSearch.includes("?") ? urlOrSearch.slice(urlOrSearch.indexOf("?")) : urlOrSearch;
  const params = new URLSearchParams(query);
  if (params.get(PUSH_OPEN_PARAM) !== "messages") return null;
  const thread = params.get(PUSH_THREAD_PARAM);
  return thread && thread.length <= 80 ? thread : null;
}

function branchCanSee(
  message: Pick<MessageRow, "sender_branch_id" | "recipient_branch_id" | "is_broadcast">,
  branchId: string,
): boolean {
  return message.is_broadcast || message.sender_branch_id === branchId || message.recipient_branch_id === branchId;
}

/** What one account's phone shows for a new message, or null when that account must not be notified. */
export function pushPayloadFor(
  message: MessageRow,
  viewer: PushViewer,
  branchName: (branchId: string) => string | undefined,
): PushPayload | null {
  if (!PUSH_KINDS.includes(message.kind)) return null;
  if (!viewer.isAdmin && viewer.branchId === null) return null;
  const viewerBranchId = viewer.isAdmin ? null : viewer.branchId;
  if (viewerBranchId !== null && !branchCanSee(message, viewerBranchId)) return null;

  const url = pushOpenUrl(threadKeyFor(message, viewerBranchId));
  const tag = `suldaan-${message.id}`;

  if (message.kind === BALANCE_LOW_KIND) {
    return {
      title: "🚨 DIGNIIN: Haraaga ayaa ka hooseeya xadka",
      body: message.body.slice(0, MAX_PUSH_BODY),
      url,
      tag,
      alarm: true,
    };
  }

  if (message.sender_user_id === viewer.userId) return null;

  // A branch's new or corrected figures go to the Admins, who review them; other branches see them in the app.
  if (message.kind === TRANSACTION_KIND) {
    if (!viewer.isAdmin || !message.sender_branch_id) return null;
    return {
      title: `💰 ${branchName(message.sender_branch_id) ?? "Meherad"} • Xisaab cusub`,
      body: (message.body.trim() || "Xisaab cusub ayaa la soo diray").slice(0, MAX_PUSH_BODY),
      url,
      tag,
      alarm: false,
    };
  }
  if (!shouldAlertViewer(message, viewerBranchId)) return null;

  const sender = message.sender_branch_id
    ? (branchName(message.sender_branch_id) ?? "Meherad")
    : message.sender_label?.trim() || "Maamulka (Admin)";
  return {
    title: message.kind === CASH_KIND ? `📩 ${sender} • Dalabka Hadhaaga` : message.is_broadcast ? `📢 ${sender} • Madasha Guud` : `💬 ${sender}`,
    body: (messagePreview(message) || "Fariin cusub").slice(0, MAX_PUSH_BODY),
    url,
    tag,
    alarm: false,
  };
}
