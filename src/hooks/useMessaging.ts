import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { getMessagingDirectory, type DirectoryBranchDto } from "@/lib/messages.functions";
import { playMessageChime } from "@/lib/chime";
import { BALANCE_LOW_KIND, countUnread, isSystemAlert, shouldAlertViewer, threadKeyFor, type MessageRow } from "@/lib/messages";
import { playSirenBurst } from "@/lib/siren";

const MESSAGE_COLUMNS =
  "id, kind, sender_user_id, sender_branch_id, recipient_branch_id, is_broadcast, body, attachment_path, attachment_name, entry_id, created_at";

export const ADMIN_NAME = "Maamulka (Admin)";

export function useMessaging(ctx: UserContextDto) {
  const queryClient = useQueryClient();
  const isAdmin = ctx.role === "admin";
  const viewerBranchId = isAdmin ? null : (ctx.branch?.id ?? null);
  const directoryFn = useServerFn(getMessagingDirectory);

  const { data: directory = [] } = useQuery({
    queryKey: ["messaging-directory", ctx.userId],
    queryFn: () => directoryFn(),
    enabled: !isAdmin,
    staleTime: 5 * 60_000,
  });

  const branches: DirectoryBranchDto[] = useMemo(
    () => (isAdmin ? ctx.branches.map((b) => ({ id: b.id, branch_number: b.branch_number, name: b.name })) : directory),
    [isAdmin, ctx.branches, directory],
  );

  const nameOf = useCallback(
    (branchId: string | null) =>
      branchId === null ? ADMIN_NAME : (branches.find((b) => b.id === branchId)?.name ?? "Meherad"),
    [branches],
  );
  const nameOfRef = useRef(nameOf);
  nameOfRef.current = nameOf;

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

  useEffect(() => {
    let subscribedBefore = false;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["internal-messages"] });
    };
    const channel = supabase
      .channel(`internal-messages-${ctx.userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "internal_messages" },
        (payload) => {
          const row = payload.new as MessageRow;
          refresh();
          if (row.kind === "transaction") {
            void queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
            void queryClient.invalidateQueries({ queryKey: ["branch-entries"] });
          }
          if (isSystemAlert(row)) {
            void queryClient.invalidateQueries({ queryKey: ["my-context"] });
            void queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
            void queryClient.invalidateQueries({ queryKey: ["branch-entries"] });
            if (row.kind === BALANCE_LOW_KIND) {
              playSirenBurst();
              toast.error(row.body, { duration: 10_000 });
            } else {
              playMessageChime();
              toast.success(row.body, { duration: 8000 });
            }
          } else if (shouldAlertViewer(row, viewerBranchId)) {
            playMessageChime();
            const sender = nameOfRef.current(row.sender_branch_id);
            const text = row.body.trim() || (row.attachment_path ? "Rasiid ayaa la soo diray" : "Fariin cusub");
            toast.info(`${sender}: ${text.slice(0, 120)}`);
          }
        },
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "accounting_entries" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["admin-all-entries"] });
        void queryClient.invalidateQueries({ queryKey: ["branch-entries"] });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (subscribedBefore) refresh();
          subscribedBefore = true;
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, ctx.userId, viewerBranchId]);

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
    isAdmin,
    viewerBranchId,
    branches,
    nameOf,
    messages,
    isLoading,
    unreadByThread,
    unreadTotal,
    markThreadRead,
  };
}

export type Messaging = ReturnType<typeof useMessaging>;
