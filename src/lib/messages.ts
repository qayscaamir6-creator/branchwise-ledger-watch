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
  /** Set by the database when an Admin opens / plays a message a branch wrote. */
  admin_read_at?: string | null;
  admin_voice_played_at?: string | null;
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
  // The shared room (Madasha Guud) is the same conversation for every branch and the Admin.
  if (message.is_broadcast) return BROADCAST_THREAD;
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

/**
 * Everyone writes in the shared room. Privately, the Admin (senderBranchId null) writes to one branch and a
 * branch writes to the Admin; a branch never writes privately to another branch.
 */
export function validateOutgoingMessage(
  message: OutgoingMessage,
): { ok: true } | { ok: false; reason: string } {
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
  if (message.senderBranchId !== null) {
    if (message.recipientBranchId !== null) {
      return { ok: false, reason: "Meheraddu waxay u qori kartaa Madasha Guud ama Admin-ka oo keliya." };
    }
    return { ok: true };
  }
  if (message.recipientBranchId === null) {
    return { ok: false, reason: "Dooro meheradda aad fariinta u dirayso." };
  }
  return { ok: true };
}

export const MAX_VOICE_SECONDS = 600;

/** Where a sender's chat voice notes live: the Admin folder, or the branch's own folder. */
export function messageVoiceFolder(senderBranchId: string | null): string {
  return senderBranchId === null ? "admin" : `${senderBranchId}/chat`;
}

/** One row per (message, branch): when that branch first opened the message and first played its voice note. */
export type MessageReadRow = {
  message_id: string;
  branch_id: string;
  read_at: string;
  voice_played_at: string | null;
};

/** Read receipts exist for every message a person wrote; automatic alerts and ledger notices have none. */
export function tracksReadReceipts(message: { kind?: string }): boolean {
  return message.kind === "message";
}

type ReceiptMessage = Pick<MessageRow, "id" | "kind" | "sender_branch_id" | "recipient_branch_id" | "is_broadcast"> & {
  admin_read_at?: string | null;
  admin_voice_played_at?: string | null;
};

/** Messages from the other side, addressed to this viewer (null = the Admin), that the viewer has not opened yet. */
export function unseenMessageIds(
  messages: ReadonlyArray<ReceiptMessage>,
  viewerBranchId: string | null,
  reads: ReadonlyArray<Pick<MessageReadRow, "message_id" | "branch_id">>,
): string[] {
  if (viewerBranchId === null) {
    return messages
      .filter((m) => tracksReadReceipts(m) && m.sender_branch_id !== null && !m.admin_read_at)
      .map((m) => m.id);
  }
  const seen = new Set(reads.filter((r) => r.branch_id === viewerBranchId).map((r) => r.message_id));
  return messages
    .filter(
      (m) =>
        tracksReadReceipts(m) &&
        m.sender_branch_id !== viewerBranchId &&
        (m.is_broadcast || (m.sender_branch_id === null && m.recipient_branch_id === viewerBranchId)) &&
        !seen.has(m.id),
    )
    .map((m) => m.id);
}

/** Who opened a message: branch_id null stands for the Admin. */
export type SeenBy = { branch_id: string | null; read_at: string; voice_played_at: string | null };

/** What the sender sees under a sent message: one grey tick until someone opens it, then who saw it and when. */
export function receiptSummary(
  message: Omit<ReceiptMessage, "kind">,
  reads: ReadonlyArray<MessageReadRow>,
): { seen: boolean; seenBy: SeenBy[] } {
  const seenBy: SeenBy[] = reads
    .filter(
      (r) =>
        r.message_id === message.id &&
        r.branch_id !== message.sender_branch_id &&
        (message.is_broadcast || r.branch_id === message.recipient_branch_id),
    )
    .map((r) => ({ branch_id: r.branch_id, read_at: r.read_at, voice_played_at: r.voice_played_at }));
  if (message.sender_branch_id !== null && message.admin_read_at) {
    seenBy.push({ branch_id: null, read_at: message.admin_read_at, voice_played_at: message.admin_voice_played_at ?? null });
  }
  seenBy.sort((a, b) => Date.parse(a.read_at) - Date.parse(b.read_at));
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
