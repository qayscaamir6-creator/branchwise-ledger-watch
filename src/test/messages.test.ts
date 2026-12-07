import { describe, expect, it } from "vitest";
import {
  ADMIN_THREAD,
  BROADCAST_THREAD,
  INTER_BRANCH_THREAD,
  checkReceiptFile,
  countUnread,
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
});
