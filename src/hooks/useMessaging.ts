import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { playMessageChime } from "@/lib/chime";
import { BALANCE_LOW_KIND, countUnread, isSystemAlert, messagePreview, shouldAlertViewer, threadKeyFor, type MessageReadRow, type MessageRow } from "@/lib/messages";
import { PUSH_KINDS, TRANSACTION_KIND } from "@/lib/push";
import { CASH_KIND } from "@/lib/cash";
import { dispatchPushes } from "@/lib/push.functions";
import { playSirenBurst } from "@/lib/siren";

import { usePresence, presenceKey } from "./usePresence";

const ADMIN_ALARM_MS = 60_000;
const BRANCH_ALARM_MS = 6000;

const MESSAGE_COLUMNS =
  "id, kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, attachment_path, attachment_name, entry_id, created_at, voice_note_path, voice_note_duration_sec, sender_label, admin_read_at, admin_voice_played_at";

export const ADMIN_NAME = "Maamulka (Admin)";

export function useMessaging(ctx: UserContextDto) {
  const queryClient = useQueryClient();
  const presence = usePresence(ctx);
  const isAdmin = ctx.role === "admin";
  const viewerBranchId = isAdmin ? null : (ctx.branch?.id ?? null);
  const branches = useMemo(
    () => ctx.chatBranches.map((b) => ({ id: b.id, branch_number: b.branch_number, name: b.name })),
    [ctx.chatBranches],
  );

  const nameOf = useCallback(
    (branchId: string | null) =>
      branchId === null ? ADMIN_NAME : (branches.find((b) => b.id === branchId)?.name ?? "Meherad"),
    [branches],
  );
  const nameOfRef = useRef(nameOf);
  nameOfRef.current = nameOf;
  const dispatchPushesFn = useServerFn(dispatchPushes);
  const dispatchRef = useRef(dispatchPushesFn);
  dispatchRef.current = dispatchPushesFn;

  const { data: messages = [], isLoading } = useQuery({
    queryKey: ["internal-messages", ctx.userId],
    queryFn: async (): Promise<MessageRow[]> => {
      const { data, error } = await supabase
        .from("internal_messages")
        .select(MESSAGE_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []).slice().reverse();
    },
  });

  const readsKey = useMemo(() => ["message-reads", ctx.userId] as const, [ctx.userId]);
  const { data: reads = {} } = useQuery({
    queryKey: readsKey,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase
        .from("message_thread_reads")
        .select("thread_key, last_read_at")
        .eq("user_id", ctx.userId);
      if (error) throw error;
      const out: Record<string, string> = {};
      for (const row of data ?? []) out[row.thread_key] = row.last_read_at;
      return out;
    },
  });

  const { data: readReceipts = [], isSuccess: receiptsLoaded } = useQuery({
    queryKey: ["message-read-receipts", ctx.userId],
    queryFn: async (): Promise<MessageReadRow[]> => {
      const { data, error } = await supabase
        .from("message_reads")
        .select("message_id, branch_id, read_at, voice_played_at")
        .order("read_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    let subscribedBefore = false;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["internal-messages"] });
    };
    const refreshReceipts = () => {
      void queryClient.invalidateQueries({ queryKey: ["message-read-receipts"] });
    };
    const refreshAudit = () => {
      void queryClient.invalidateQueries({ queryKey: ["audit-log"] });
    };
    const refreshLedgers = () => {
      refreshAudit();
      void queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
      void queryClient.invalidateQueries({ queryKey: ["branch-entries"] });
    };
    const refreshFeatures = () => {
      void queryClient.invalidateQueries({ queryKey: ["features"] });
      void queryClient.invalidateQueries({ queryKey: ["my-file"] });
    };
    const refreshCash = () => {
      void queryClient.invalidateQueries({ queryKey: ["cash"] });
    };
    let presenceTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshPresence = () => {
      if (!ctx.isMainAdmin || presenceTimer) return;
      presenceTimer = setTimeout(() => {
        presenceTimer = undefined;
        void queryClient.invalidateQueries({ queryKey: presenceKey(ctx.userId) });
      }, 200);
    };
    const channel = supabase
      .channel(`internal-messages-${ctx.userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "internal_messages" },
        (payload) => {
          const row = payload.new as MessageRow;
          refresh();
          refreshAudit();
          // Alerts written by database triggers have no server function behind them, so a live device asks for their phone notifications; the server sends each once.
          if (PUSH_KINDS.includes(row.kind)) void dispatchRef.current().catch(() => undefined);
          if (row.kind === CASH_KIND) void queryClient.invalidateQueries({ queryKey: ["cash"] });
          if (row.kind === "transaction") {
            refreshLedgers();
            void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
          }
          if (isSystemAlert(row)) {
            void queryClient.invalidateQueries({ queryKey: ["my-context"] });
            refreshLedgers();
            if (row.kind === BALANCE_LOW_KIND) {
              // The Admin has a turn-off button, so the alarm rings long enough to be noticed; a branch has none.
              playSirenBurst(isAdmin ? ADMIN_ALARM_MS : BRANCH_ALARM_MS);
              toast.error(row.body, { duration: 10_000 });
            } else {
              playMessageChime();
              toast.success(row.body, { duration: 8000 });
            }
          } else if (row.sender_user_id !== ctx.userId && shouldAlertViewer(row, viewerBranchId)) {
            playMessageChime();
            const isTransaction = row.kind === TRANSACTION_KIND;
            // A figure an Admin entered for a branch is announced under the branch it belongs to.
            const sender = isTransaction ? nameOfRef.current(row.sender_branch_id) : (row.sender_label ?? nameOfRef.current(row.sender_branch_id));
            const text = messagePreview(row) || "Fariin cusub";
            toast(isTransaction ? `💰 ${sender} • Xisaab cusub` : row.kind === CASH_KIND ? `📩 ${sender} • Dalabka Hadhaaga` : `💬 ${sender}${row.is_broadcast ? " • Madasha Guud" : ""}`, {
              description: text.slice(0, 140),
              duration: 7000,
              className: "incoming-toast",
            });
          }
        },
      )
      // An Admin opening a branch's message stamps the row, which is that message's read receipt.
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "internal_messages" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_closings" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
        refreshAudit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "daily_reports" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["daily-report"] });
      })
      // The database only delivers rows the account may read: every branch for admins, its own for a branch.
      .on("postgres_changes", { event: "*", schema: "public", table: "accounting_entries" }, refreshLedgers)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reads" }, refreshReceipts)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "message_reads" }, refreshReceipts)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_records" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["attendance"] });
        refreshAudit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "staff_members" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["staff"] });
        void queryClient.invalidateQueries({ queryKey: ["staff-files"] });
        refreshAudit();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "staff_account_assignments" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["staff"] });
        void queryClient.invalidateQueries({ queryKey: ["staff-files"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance_settings" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["attendance-settings"] });
      })
      // Permission switches and custom sections change what every dashboard shows, without a reload.
      .on("postgres_changes", { event: "*", schema: "public", table: "feature_permissions" }, refreshFeatures)
      .on("postgres_changes", { event: "*", schema: "public", table: "feature_registry" }, refreshFeatures)
      .on("postgres_changes", { event: "*", schema: "public", table: "module_items" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["module-items"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "staff_document_submissions" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["staff-files"] });
      })
      // Live cashier balances, top-up requests and recorded deposits (also re-runs the duplicate Reference ID check).
      .on("postgres_changes", { event: "*", schema: "public", table: "slsh_transfers" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["slsh-ledger"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "cash_requests" }, refreshCash)
      .on("postgres_changes", { event: "*", schema: "public", table: "cashier_balances" }, refreshCash)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "cashier_transactions" }, refreshCash)
      .on("postgres_changes", { event: "*", schema: "public", table: "branches" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["my-context"] });
        void queryClient.invalidateQueries({ queryKey: ["shops"] });
        refreshCash();
        refreshAudit();
      });
    if (ctx.isMainAdmin) {
      channel
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "account_presence" }, refreshPresence)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "account_presence" }, refreshPresence);
    }
    channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (subscribedBefore) {
            refresh();
            refreshReceipts();
            refreshPresence();
          }
          subscribedBefore = true;
        }
      });

    return () => {
      if (presenceTimer) clearTimeout(presenceTimer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, ctx.userId, viewerBranchId, ctx.isMainAdmin]);

  const unreadByThread = useMemo(
    () => countUnread(messages, viewerBranchId, reads),
    [messages, viewerBranchId, reads],
  );
  const unreadTotal = useMemo(
    () => Object.values(unreadByThread).reduce((sum, n) => sum + n, 0),
    [unreadByThread],
  );

  const markThreadRead = useCallback(
    async (threadKey: string) => {
      let newest: MessageRow | undefined;
      for (const message of messages) {
        if (threadKeyFor(message, viewerBranchId) === threadKey) newest = message;
      }
      if (!newest) return;
      const lastReadAt = newest.created_at;
      queryClient.setQueryData<Record<string, string>>(readsKey, (prev) => ({
        ...(prev ?? {}),
        [threadKey]: lastReadAt,
      }));
      const { error } = await supabase
        .from("message_thread_reads")
        .upsert(
          { user_id: ctx.userId, thread_key: threadKey, last_read_at: lastReadAt },
          { onConflict: "user_id,thread_key" },
        );
      if (error) console.error("Failed to save read marker:", error.message);
    },
    [messages, viewerBranchId, queryClient, readsKey, ctx.userId],
  );

  return {
    presence,
    isAdmin,
    userId: ctx.userId,
    viewerBranchId,
    branches,
    nameOf,
    messages,
    isLoading,
    unreadByThread,
    unreadTotal,
    markThreadRead,
    readReceipts,
    receiptsLoaded,
  };
}

export type Messaging = ReturnType<typeof useMessaging>;
