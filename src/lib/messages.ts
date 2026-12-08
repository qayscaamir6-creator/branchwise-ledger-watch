/** Browser-safe rules for built-in messaging, shared by the server function and the UI. */

export const ADMIN_THREAD = "admin";
export const BROADCAST_THREAD = "broadcast";
export const INTER_BRANCH_THREAD = "inter";
export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export type MessageRow = {
  id: string;
  kind: string;
  sender_user_id: string;
  sender_branch_id: string | null;
  recipient_branch_id: string | null;
  is_broadcast: boolean;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  entry_id: string | null;
  created_at: string;
  voice_note_path: string | null;
  voice_note_duration_sec: number | null;
  /** Set by the database: "Admin Guud" or "Maamulaha Shaqada • name" when an Admin wrote or caused the row. */
  sender_label?: string | null;
};

type Routing = Pick<MessageRow, "sender_branch_id" | "recipient_branch_id" | "is_broadcast"> & { kind?: string };

export const BALANCE_LOW_KIND = "balance_low";
export const BALANCE_ABOVE_KIND = "balance_above";

/** Automatic balance alerts are written by the system and are incoming for the branch and the Admin alike. */
export function isSystemAlert(message: { kind?: string }): boolean {
  return message.kind === BALANCE_LOW_KIND || message.kind === BALANCE_ABOVE_KIND;
}

/** viewerBranchId is null for the Admin (head office). */
export function threadKeyFor(message: Routing, viewerBranchId: string | null): string {
  if (viewerBranchId === null) {
    if (message.is_broadcast) return BROADCAST_THREAD;
    if (message.sender_branch_id === null) return message.recipient_branch_id ?? BROADCAST_THREAD;
    if (message.recipient_branch_id === null) return message.sender_branch_id;
    return INTER_BRANCH_THREAD;
  }
  if (message.is_broadcast) return ADMIN_THREAD;
  const other =
    message.sender_branch_id === viewerBranchId ? message.recipient_branch_id : message.sender_branch_id;
  return other ?? ADMIN_THREAD;
}

export function isIncoming(message: Routing, viewerBranchId: string | null): boolean {
  if (isSystemAlert(message)) return true;
  return message.sender_branch_id !== viewerBranchId;
}

/** Branch-to-branch messages are visible to the Admin but never alert the Admin. */
export function shouldAlertViewer(message: Routing, viewerBranchId: string | null): boolean {
  return isIncoming(message, viewerBranchId) && threadKeyFor(message, viewerBranchId) !== INTER_BRANCH_THREAD;
}

export function countUnread(
  messages: ReadonlyArray<Routing & { created_at: string }>,
  viewerBranchId: string | null,
  lastReadByThread: Readonly<Record<string, string>>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const message of messages) {
    if (!shouldAlertViewer(message, viewerBranchId)) continue;
    const key = threadKeyFor(message, viewerBranchId);
    const lastRead = lastReadByThread[key];
    const lastReadMs = lastRead ? Date.parse(lastRead) : 0;
    if (Date.parse(message.created_at) > lastReadMs) {
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

export type OutgoingMessage = {
  senderBranchId: string | null;
  recipientBranchId: string | null;
  isBroadcast: boolean;
  body: string;
  hasAttachment: boolean;
  hasVoice?: boolean;
};

/** Only the Admin (senderBranchId null) composes messages; branch accounts read them. */
export function validateOutgoingMessage(
  message: OutgoingMessage,
): { ok: true } | { ok: false; reason: string } {
  if (message.senderBranchId !== null) {
    return { ok: false, reason: "Kaliya Admin-ka ayaa fariimo diri kara." };
  }
  const body = message.body.trim();
  if (body.length === 0 && !message.hasAttachment && !message.hasVoice) {
    return { ok: false, reason: "Qor fariin, duub cod, ama ku lifaaq rasiid." };
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    return { ok: false, reason: `Fariintu waa inaysan ka badnaan ${MAX_MESSAGE_LENGTH} xaraf.` };
  }
  if (message.isBroadcast) {
    if (message.recipientBranchId !== null) {
      return { ok: false, reason: "Ogeysiiska guud ma yeelan karo hal meherad oo gaar ah." };
    }
    return { ok: true };
  }
  if (message.recipientBranchId === null) {
    return { ok: false, reason: "Dooro meheradda aad fariinta u dirayso." };
  }
  return { ok: true };
}

export const MAX_VOICE_SECONDS = 600;
export const MESSAGE_VOICE_FOLDER = "admin";

/** One row per (message, branch): when that branch first opened the message and first played its voice note. */
export type MessageReadRow = {
  message_id: string;
  branch_id: string;
  read_at: string;
  voice_played_at: string | null;
};

/** Read receipts exist only for messages the Admin wrote; automatic alerts and ledger notices have none. */
export function tracksReadReceipts(message: { kind?: string; sender_branch_id: string | null }): boolean {
  return message.kind === "message" && message.sender_branch_id === null;
}

/** Admin messages addressed to this branch that it has not opened yet. */
export function unseenMessageIds(
  messages: ReadonlyArray<Pick<MessageRow, "id" | "kind" | "sender_branch_id" | "recipient_branch_id" | "is_broadcast">>,
  branchId: string,
  reads: ReadonlyArray<Pick<MessageReadRow, "message_id" | "branch_id">>,
): string[] {
  const seen = new Set(reads.filter((r) => r.branch_id === branchId).map((r) => r.message_id));
  return messages
    .filter((m) => tracksReadReceipts(m) && (m.is_broadcast || m.recipient_branch_id === branchId) && !seen.has(m.id))
    .map((m) => m.id);
}

/** What the Admin sees under a sent message: one grey tick until a branch opens it, then who saw it and when. */
export function receiptSummary(
  message: Pick<MessageRow, "id" | "recipient_branch_id" | "is_broadcast">,
  reads: ReadonlyArray<MessageReadRow>,
): { seen: boolean; seenBy: MessageReadRow[] } {
  const seenBy = reads
    .filter((r) => r.message_id === message.id && (message.is_broadcast || r.branch_id === message.recipient_branch_id))
    .sort((a, b) => Date.parse(a.read_at) - Date.parse(b.read_at));
  return { seen: seenBy.length > 0, seenBy };
}

export function messagePreview(message: Pick<MessageRow, "body" | "attachment_path" | "voice_note_path">): string {
  return message.body.trim() || (message.voice_note_path ? "🎤 Cod la duubay" : message.attachment_path ? "Rasiid" : "");
}

export function receiptFolder(senderBranchId: string | null): string {
  return senderBranchId ?? "admin";
}

export function checkReceiptFile(file: { type: string; size: number }): { ok: true } | { ok: false; reason: string } {
  if (!(file.type.startsWith("image/") || file.type === "application/pdf")) {
    return { ok: false, reason: "Rasiidku waa inuu noqdaa sawir ama PDF." };
  }
  if (file.size > MAX_RECEIPT_BYTES) {
    return { ok: false, reason: "Rasiidku waa inuusan ka weynaan 10MB." };
  }
  return { ok: true };
}

export function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
