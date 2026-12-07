import { describe, expect, it } from "vitest";
import {
  ADMIN_THREAD,
  BROADCAST_THREAD,
  INTER_BRANCH_THREAD,
  checkReceiptFile,
  countUnread,
  receiptSummary,
  tracksReadReceipts,
  unseenMessageIds,
  shouldAlertViewer,
  threadKeyFor,
  validateOutgoingMessage,
} from "@/lib/messages";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const msg = (sender: string | null, recipient: string | null, broadcast = false, created_at = "2026-12-07T10:00:00+00:00") => ({
  sender_branch_id: sender,
  recipient_branch_id: recipient,
  is_broadcast: broadcast,
  created_at,
});

describe("Built-in messaging rules", () => {
  it("only the Admin can send: to one branch or to all branches", () => {
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: A, isBroadcast: false, body: "hi", hasAttachment: false }).ok).toBe(true);
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: null, isBroadcast: true, body: "hi", hasAttachment: false }).ok).toBe(true);
  });

  it("a branch account cannot send any message", () => {
    expect(validateOutgoingMessage({ senderBranchId: A, recipientBranchId: null, isBroadcast: false, body: "hi", hasAttachment: false }).ok).toBe(false);
    expect(validateOutgoingMessage({ senderBranchId: A, recipientBranchId: B, isBroadcast: false, body: "hi", hasAttachment: false }).ok).toBe(false);
    expect(validateOutgoingMessage({ senderBranchId: A, recipientBranchId: null, isBroadcast: true, body: "hi", hasAttachment: false }).ok).toBe(false);
    expect(validateOutgoingMessage({ senderBranchId: A, recipientBranchId: null, isBroadcast: false, body: "", hasAttachment: true }).ok).toBe(false);
  });

  it("an Admin message needs text or a receipt, and a recipient unless it goes to all", () => {
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: A, isBroadcast: false, body: "   ", hasAttachment: false }).ok).toBe(false);
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: A, isBroadcast: false, body: "", hasAttachment: true }).ok).toBe(true);
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: null, isBroadcast: false, body: "hi", hasAttachment: false }).ok).toBe(false);
  });

  it("groups messages into the right conversation for a branch and for Admin", () => {
    expect(threadKeyFor(msg(null, A), A)).toBe(ADMIN_THREAD);
    expect(threadKeyFor(msg(null, null, true), A)).toBe(ADMIN_THREAD);
    expect(threadKeyFor(msg(B, A), A)).toBe(B);
    expect(threadKeyFor(msg(A, B), A)).toBe(B);
    expect(threadKeyFor(msg(A, null), null)).toBe(A);
    expect(threadKeyFor(msg(null, null, true), null)).toBe(BROADCAST_THREAD);
    expect(threadKeyFor(msg(A, B), null)).toBe(INTER_BRANCH_THREAD);
  });

  it("alerts only the receiving side, and never alerts Admin for branch-to-branch messages", () => {
    expect(shouldAlertViewer(msg(A, null), null)).toBe(true);
    expect(shouldAlertViewer(msg(A, null), A)).toBe(false);
    expect(shouldAlertViewer(msg(A, B), B)).toBe(true);
    expect(shouldAlertViewer(msg(A, B), null)).toBe(false);
  });

  it("counts unread messages only after the last time the conversation was opened", () => {
    const messages = [
      msg(A, null, false, "2026-12-07T10:00:00+00:00"),
      msg(A, null, false, "2026-12-07T11:00:00+00:00"),
      msg(null, A, false, "2026-12-07T12:00:00+00:00"),
      msg(B, null, false, "2026-12-07T09:00:00+00:00"),
    ];
    expect(countUnread(messages, null, { [A]: "2026-12-07T10:00:00+00:00" })).toEqual({ [A]: 1, [B]: 1 });
    expect(countUnread(messages, null, { [A]: "2026-12-07T11:00:00+00:00", [B]: "2026-12-07T09:00:00+00:00" })).toEqual({});
  });

  it("automatic balance alerts reach both the branch and Admin, in their shared conversation", () => {
    const low = { ...msg(null, A), kind: "balance_low" };
    const congrats = { ...msg(null, A), kind: "balance_above" };
    expect(shouldAlertViewer(low, A)).toBe(true);
    expect(shouldAlertViewer(low, null)).toBe(true);
    expect(shouldAlertViewer(congrats, null)).toBe(true);
    expect(threadKeyFor(low, null)).toBe(A);
    expect(threadKeyFor(low, A)).toBe(ADMIN_THREAD);
    // an ordinary Admin message is not incoming for Admin
    expect(shouldAlertViewer(msg(null, A), null)).toBe(false);
  });

  it("accepts image or PDF receipts up to 10MB only", () => {
    expect(checkReceiptFile({ type: "image/jpeg", size: 1000 }).ok).toBe(true);
    expect(checkReceiptFile({ type: "application/pdf", size: 10 * 1024 * 1024 }).ok).toBe(true);
    expect(checkReceiptFile({ type: "application/zip", size: 1000 }).ok).toBe(false);
    expect(checkReceiptFile({ type: "image/png", size: 10 * 1024 * 1024 + 1 }).ok).toBe(false);
  });

  it("the Admin can send a voice note with no text", () => {
    expect(validateOutgoingMessage({ senderBranchId: null, recipientBranchId: A, isBroadcast: false, body: "", hasAttachment: false, hasVoice: true }).ok).toBe(true);
    expect(validateOutgoingMessage({ senderBranchId: A, recipientBranchId: null, isBroadcast: false, body: "", hasAttachment: false, hasVoice: true }).ok).toBe(false);
  });

  it("read receipts apply only to messages the Admin wrote", () => {
    expect(tracksReadReceipts({ kind: "message", sender_branch_id: null })).toBe(true);
    expect(tracksReadReceipts({ kind: "balance_low", sender_branch_id: null })).toBe(false);
    expect(tracksReadReceipts({ kind: "transaction", sender_branch_id: A })).toBe(false);
  });

  it("a branch marks as seen only Admin messages addressed to it that it has not opened", () => {
    const rows = [
      { id: "m1", kind: "message", ...msg(null, A) },
      { id: "m2", kind: "message", ...msg(null, null, true) },
      { id: "m3", kind: "message", ...msg(null, B) },
      { id: "m4", kind: "balance_low", ...msg(null, A) },
    ];
    expect(unseenMessageIds(rows, A, [])).toEqual(["m1", "m2"]);
    expect(unseenMessageIds(rows, A, [{ message_id: "m1", branch_id: A }, { message_id: "m2", branch_id: B }])).toEqual(["m2"]);
  });

  it("shows one grey tick until the branch opens the message, then who saw it and when", () => {
    const direct = { id: "m1", ...msg(null, A) };
    const all = { id: "m2", ...msg(null, null, true) };
    const reads = [
      { message_id: "m2", branch_id: B, read_at: "2026-12-07T12:00:00+00:00", voice_played_at: null },
      { message_id: "m2", branch_id: A, read_at: "2026-12-07T11:00:00+00:00", voice_played_at: "2026-12-07T11:01:00+00:00" },
    ];
    expect(receiptSummary(direct, reads).seen).toBe(false);
    expect(receiptSummary(all, reads).seenBy.map((r) => r.branch_id)).toEqual([A, B]);
    const seenDirect = receiptSummary(direct, [{ message_id: "m1", branch_id: A, read_at: "2026-12-07T10:30:00+00:00", voice_played_at: null }]);
    expect(seenDirect.seen).toBe(true);
    expect(seenDirect.seenBy[0]?.read_at).toBe("2026-12-07T10:30:00+00:00");
  });
});
