import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, CheckCheck, FileText, Loader2, Megaphone, Mic, Paperclip, Receipt, Send, Trash2, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getMessageVoiceUrl, getReceiptUrl, sendInternalMessage } from "@/lib/messages.functions";
import {
  ADMIN_THREAD,
  BROADCAST_THREAD,
  BALANCE_ABOVE_KIND,
  BALANCE_LOW_KIND,
  INTER_BRANCH_THREAD,
  MAX_MESSAGE_LENGTH,
  isSystemAlert,
  checkReceiptFile,
  formatMessageTime,
  isIncoming,
  MAX_VOICE_SECONDS,
  MESSAGE_VOICE_FOLDER,
  messagePreview,
  receiptFolder,
  receiptSummary,
  threadKeyFor,
  tracksReadReceipts,
  unseenMessageIds,
  validateOutgoingMessage,
  type MessageReadRow,
  type MessageRow,
} from "@/lib/messages";
import { ADMIN_NAME, type Messaging } from "@/hooks/useMessaging";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDuration } from "@/lib/format";
import { VoiceRecorder, type RecordedAudio } from "./VoiceRecorder";
import { BranchBadge } from "./BranchBadge";

interface MessagesPanelProps {
  messaging: Messaging;
  /** Set when a tapped phone notification asks for one conversation. */
  openThread?: { key: string; nonce: number } | null;
}

type ThreadItem = { key: string; title: string; hint: string; readOnly: boolean; branchNumber: number | null };

export function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} fariimo cusub`}
      className="inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-destructive-foreground"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function MessagesPanel({ messaging, openThread }: MessagesPanelProps) {
  const { isAdmin, viewerBranchId, branches, messages, isLoading, unreadByThread, markThreadRead } = messaging;
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (openThread) setSelected(openThread.key);
  }, [openThread]);

  const byThread = useMemo(() => {
    const map = new Map<string, MessageRow[]>();
    for (const message of messages) {
      const key = threadKeyFor(message, viewerBranchId);
      const list = map.get(key) ?? [];
      list.push(message);
      map.set(key, list);
    }
    return map;
  }, [messages, viewerBranchId]);

  const threads = useMemo<ThreadItem[]>(() => {
    if (isAdmin) {
      const list: ThreadItem[] = [
        { key: BROADCAST_THREAD, title: "Dhammaan Meheradaha", hint: "Ogeysiis guud oo wada gaara", readOnly: false, branchNumber: null },
        ...branches.map((b) => ({ key: b.id, title: b.name, hint: "Weli fariin ma jirto", readOnly: false, branchNumber: b.branch_number })),
      ];
      if (byThread.has(INTER_BRANCH_THREAD)) {
        list.push({
          key: INTER_BRANCH_THREAD,
          title: "Meheradaha dhexdooda",
          hint: "Fariimaha ay meheraduhu isu diraan",
          readOnly: true,
          branchNumber: null,
        });
      }
      return list;
    }
    return [{ key: ADMIN_THREAD, title: ADMIN_NAME, hint: "Weli fariin ma jirto", readOnly: false, branchNumber: null }];
  }, [isAdmin, branches, byThread]);

  // A branch has one conversation: what the Admin sends. It opens straight away.
  const selectedKey = isAdmin ? selected : ADMIN_THREAD;
  const active = selectedKey ? (threads.find((t) => t.key === selectedKey) ?? null) : null;
  const activeUnread = active ? (unreadByThread[active.key] ?? 0) : 0;

  useEffect(() => {
    if (active && activeUnread > 0) void markThreadRead(active.key);
  }, [active, activeUnread, markThreadRead]);

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Fariimaha waa la soo dejinayaa...</p>;
  }

  if (active) {
    return (
      <ThreadView
        thread={active}
        messages={byThread.get(active.key) ?? []}
        messaging={messaging}
        onBack={isAdmin ? () => setSelected(null) : null}
      />
    );
  }

  return (
    <section className="space-y-2.5">
      <h2 className="text-base font-semibold text-foreground">Fariimaha</h2>
      <ul className="space-y-2">
        {threads.map((thread) => {
          const list = byThread.get(thread.key) ?? [];
          const last = list[list.length - 1];
          const preview = last ? messagePreview(last) : thread.hint;
          return (
            <li key={thread.key}>
              <button
                type="button"
                onClick={() => setSelected(thread.key)}
                className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/40"
              >
                {thread.branchNumber !== null ? (
                  <BranchBadge branchNumber={thread.branchNumber} name={thread.title} />
                ) : (
                  <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft text-gold-foreground">
                    <Megaphone className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                    <span className="truncate">{thread.title}</span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{preview}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {last && <span className="text-[11px] tabular-nums text-muted-foreground">{formatMessageTime(last.created_at)}</span>}
                  <UnreadBadge count={unreadByThread[thread.key] ?? 0} />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ThreadView({
  thread,
  messages,
  messaging,
  onBack,
}: {
  thread: ThreadItem;
  messages: MessageRow[];
  messaging: Messaging;
  onBack: (() => void) | null;
}) {
  const { isAdmin, userId, viewerBranchId, nameOf, readReceipts, receiptsLoaded, branches } = messaging;
  const queryClient = useQueryClient();
  const sendFn = useServerFn(sendInternalMessage);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [audio, setAudio] = useState<RecordedAudio | null>(null);
  const [pageVisible, setPageVisible] = useState(true);
  const requestedSeenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // A branch that has this conversation open on screen has seen the Admin's messages in it.
  useEffect(() => {
    if (isAdmin || !viewerBranchId || !receiptsLoaded || !pageVisible) return;
    const ids = unseenMessageIds(messages, viewerBranchId, readReceipts).filter((id) => !requestedSeenRef.current.has(id));
    if (ids.length === 0) return;
    for (const id of ids) requestedSeenRef.current.add(id);
    void supabase.rpc("mark_messages_read", { _message_ids: ids }).then(({ error }) => {
      if (error) {
        console.error("Failed to save read receipts:", error.message);
        for (const id of ids) requestedSeenRef.current.delete(id);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["message-read-receipts"] });
    });
  }, [isAdmin, viewerBranchId, receiptsLoaded, pageVisible, messages, readReceipts, queryClient]);

  const clearAudio = () => {
    if (audio?.previewUrl) URL.revokeObjectURL(audio.previewUrl);
    setAudio(null);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const isBroadcast = isAdmin && thread.key === BROADCAST_THREAD;
  const recipientBranchId = isBroadcast || thread.key === ADMIN_THREAD ? null : thread.key;

  const handlePickFile = (picked: File | undefined) => {
    if (!picked) return;
    const check = checkReceiptFile(picked);
    if (!check.ok) {
      toast.error(check.reason);
      return;
    }
    setFile(picked);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const check = validateOutgoingMessage({
      senderBranchId: viewerBranchId,
      recipientBranchId,
      isBroadcast,
      body,
      hasAttachment: Boolean(file),
      hasVoice: Boolean(audio),
    });
    if (!check.ok) {
      toast.error(check.reason);
      return;
    }

    setSending(true);
    try {
      let attachmentPath: string | null = null;
      if (file) {
        const ext = file.type === "application/pdf" ? "pdf" : (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${receiptFolder(viewerBranchId)}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("receipts")
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadErr) throw new Error(`Kaydinta rasiidka way fashilantay: ${uploadErr.message}`);
        attachmentPath = path;
      }

      let voicePath: string | null = null;
      if (audio) {
        const ext = audio.mimeType.includes("mp4") ? "m4a" : audio.mimeType.includes("ogg") ? "ogg" : "webm";
        const path = `${MESSAGE_VOICE_FOLDER}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from("voice-notes")
          .upload(path, audio.blob, { contentType: audio.mimeType, upsert: false });
        if (uploadErr) throw new Error(`Kaydinta codka way fashilantay: ${uploadErr.message}`);
        voicePath = path;
      }

      await sendFn({
        data: {
          recipientBranchId,
          isBroadcast,
          body,
          attachmentPath,
          attachmentName: file ? file.name.slice(0, 200) : null,
          voicePath,
          voiceDurationSec: audio ? Math.min(MAX_VOICE_SECONDS, Math.max(1, audio.durationSec)) : null,
        },
      });
      setBody("");
      setFile(null);
      clearAudio();
      if (fileInputRef.current) fileInputRef.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["internal-messages"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dirista fariinta way fashilantay.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={`grid items-center gap-2 border-b border-border px-3 py-2.5 ${onBack ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-1"}`}>
        {onBack && (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onBack} aria-label="Ku noqo liiska fariimaha">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-foreground">{thread.title}</h2>
          {isBroadcast && <p className="truncate text-xs text-muted-foreground">Fariintani waxay gaaraysaa dhammaan meheradaha</p>}
          {thread.readOnly && <p className="truncate text-xs text-muted-foreground">Akhris keliya</p>}
          {!isAdmin && (
            <p className="truncate text-xs text-muted-foreground">Akhris keliya — fariimaha Admin-ka ayaa dira</p>
          )}
        </div>
      </div>

      <div className="max-h-[55vh] min-h-48 space-y-2.5 overflow-y-auto chat-wallpaper px-3 py-3" aria-live="polite">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Weli fariin kuma jirto wada-hadalkan.</p>
        ) : (
          messages.map((message) => {
            const incoming = thread.readOnly || isIncoming(message, viewerBranchId);
            const isSystem = isSystemAlert(message);
            const isTransaction = message.kind === "transaction" || message.kind === "attendance_late" || isSystem;
            // What the Admin wrote is always navy, on the Admin's screen and on the branch's.
            const navy = tracksReadReceipts(message);
            const baseLabel = isSystem
              ? "Ogeysiis toos ah"
              : thread.readOnly
              ? `${nameOf(message.sender_branch_id)} → ${nameOf(message.recipient_branch_id)}`
              : incoming
                ? nameOf(message.sender_branch_id)
                : "Adiga";
            // Which Admin wrote it (Admin Guud / Maamulaha Shaqada) comes from the database, not from the viewer.
            const adminTag = isSystem ? null : (message.sender_label ?? null);
            const label = !adminTag
              ? baseLabel
              : navy
                ? isAdmin && message.sender_user_id === userId
                  ? `Adiga • ${adminTag}`
                  : adminTag
                : `${baseLabel} • ${adminTag}`;
            return (
              <div key={message.id} className={`flex flex-col ${incoming ? "items-start" : "items-end"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                    message.kind === BALANCE_LOW_KIND
                      ? "border-2 border-expense bg-expense-soft text-foreground"
                      : message.kind === BALANCE_ABOVE_KIND
                        ? "border-2 border-income bg-income-soft text-foreground"
                        : isTransaction
                          ? "border border-gold bg-gold-soft text-gold-foreground shadow-xs"
                          : navy
                            ? "bg-navy text-navy-foreground shadow-sm"
                            : "border border-border bg-card text-foreground shadow-xs"
                  }`}
                >
                  <p className={`mb-0.5 flex items-center gap-1 text-[11px] font-semibold ${isSystem ? "text-muted-foreground" : isTransaction ? "text-gold-foreground/80" : navy ? "text-navy-foreground/80" : "text-muted-foreground"}`}>
                    {isTransaction && !isSystem && <Receipt className="h-3 w-3 shrink-0" />}
                    {message.is_broadcast && <Megaphone className="h-3 w-3 shrink-0" />}
                    <span>{label}{message.is_broadcast ? " • Ogeysiis guud" : ""}</span>
                  </p>
                  {message.body && <p className="whitespace-pre-line break-words">{message.body}</p>}
                  {message.voice_note_path && (
                    <MessageVoiceNote
                      messageId={message.id}
                      durationSec={message.voice_note_duration_sec}
                      onDark={navy}
                      trackPlay={!isAdmin && tracksReadReceipts(message)}
                    />
                  )}
                  {message.attachment_path && (
                    <ReceiptAttachment messageId={message.id} name={message.attachment_name ?? "Rasiid"} onDark={navy} />
                  )}
                  <p className={`mt-1 text-right text-[10px] tabular-nums ${isSystem ? "text-muted-foreground" : isTransaction ? "text-gold-foreground/70" : navy ? "text-navy-foreground/70" : "text-muted-foreground"}`}>
                    {formatMessageTime(message.created_at)}
                  </p>
                </div>
                {isAdmin && tracksReadReceipts(message) && (
                  <ReadReceiptLine message={message} reads={readReceipts} nameOf={nameOf} branchCount={branches.length} />
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {isAdmin && !thread.readOnly && (
        <form onSubmit={handleSend} className="space-y-2 border-t border-border p-3">
          {file && (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg bg-accent px-2.5 py-1.5 text-xs text-accent-foreground">
              <span className="flex min-w-0 items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{file.name}</span>
              </span>
              <button type="button" onClick={() => { setFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }} aria-label="Ka saar rasiidka">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {audio && (
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg bg-accent px-2.5 py-1.5 text-xs text-accent-foreground">
              <Mic className="h-3.5 w-3.5 shrink-0" />
              <audio controls src={audio.previewUrl} className="h-8 w-full min-w-0" aria-label="Codka la duubay" />
              <span className="font-medium tabular-nums">{formatDuration(audio.durationSec)}</span>
              <button type="button" onClick={clearAudio} disabled={sending} aria-label="Tirtir codka">
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </button>
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <Textarea
              rows={2}
              value={body}
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Qor fariintaada..."
              aria-label="Fariinta"
            />
            <VoiceRecorder compact value={audio} onChange={setAudio} disabled={sending} />
          </div>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              aria-label="Dooro rasiid"
              onChange={(e) => handlePickFile(e.target.files?.[0])}
            />
            <Button type="button" variant="outline" className="gap-1.5" disabled={sending} onClick={() => fileInputRef.current?.click()}>
              <Paperclip className="h-4 w-4" />
              Rasiid
            </Button>
            <Button type="submit" className="gap-1.5" disabled={sending}>
              <Send className="h-4 w-4" />
              {sending ? "Waa la dirayaa..." : "Dir Fariinta"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function ReceiptAttachment({ messageId, name, onDark }: { messageId: string; name: string; onDark: boolean }) {
  const getUrlFn = useServerFn(getReceiptUrl);
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<{ url: string; isPdf: boolean } | null>(null);

  const open = async () => {
    setLoading(true);
    try {
      setReceipt(await getUrlFn({ data: { messageId } }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rasiidka lama furi karo.");
    } finally {
      setLoading(false);
    }
  };

  const linkClass = `mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium underline-offset-2 hover:underline ${
    onDark ? "bg-navy-foreground/15 text-navy-foreground" : "bg-accent text-accent-foreground"
  }`;

  if (receipt && !receipt.isPdf) {
    return (
      <a href={receipt.url} target="_blank" rel="noreferrer" className="mt-1.5 block">
        <img src={receipt.url} alt={`Rasiid: ${name}`} className="max-h-64 w-full rounded-lg object-contain" />
      </a>
    );
  }
  if (receipt) {
    return (
      <a href={receipt.url} target="_blank" rel="noreferrer" className={linkClass}>
        <FileText className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">Fur rasiidka (PDF)</span>
      </a>
    );
  }
  return (
    <button type="button" onClick={open} disabled={loading} className={linkClass}>
      <Paperclip className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{loading ? "Waa la furayaa..." : `Eeg rasiidka: ${name}`}</span>
    </button>
  );
}

function ReadReceiptLine({
  message,
  reads,
  nameOf,
  branchCount,
}: {
  message: MessageRow;
  reads: MessageReadRow[];
  nameOf: (branchId: string | null) => string;
  branchCount: number;
}) {
  const { seen, seenBy } = receiptSummary(message, reads);
  if (!seen) {
    return (
      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground" data-testid="read-receipt">
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>La diray</span>
      </p>
    );
  }
  return (
    <div className="mt-0.5 max-w-[85%] text-right text-[11px] text-seen" data-testid="read-receipt">
      <p className="flex items-center justify-end gap-1 font-semibold">
        <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          La arkay
          {message.is_broadcast
            ? ` ${seenBy.length}/${branchCount}`
            : seenBy[0]
              ? ` • ${formatMessageTime(seenBy[0].read_at)}`
              : ""}
        </span>
      </p>
      {message.is_broadcast &&
        seenBy.map((row) => (
          <p key={row.branch_id} className="tabular-nums">
            {nameOf(row.branch_id)} • {formatMessageTime(row.read_at)}
            {row.voice_played_at ? ` • 🎧 ${formatMessageTime(row.voice_played_at)}` : ""}
          </p>
        ))}
      {!message.is_broadcast && seenBy[0]?.voice_played_at && (
        <p className="tabular-nums">Codka waa la dhagaystay • {formatMessageTime(seenBy[0].voice_played_at)}</p>
      )}
    </div>
  );
}

function MessageVoiceNote({
  messageId,
  durationSec,
  onDark,
  trackPlay,
}: {
  messageId: string;
  durationSec: number | null;
  onDark: boolean;
  trackPlay: boolean;
}) {
  const getUrlFn = useServerFn(getMessageVoiceUrl);
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const reportedRef = useRef(false);

  const load = async () => {
    setLoading(true);
    try {
      const result = await getUrlFn({ data: { messageId } });
      setUrl(result.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Codka lama furi karo.");
    } finally {
      setLoading(false);
    }
  };

  const reportPlayed = () => {
    if (!trackPlay || reportedRef.current) return;
    reportedRef.current = true;
    void supabase.rpc("mark_voice_played", { _message_id: messageId }).then(({ error }) => {
      if (error) {
        reportedRef.current = false;
        console.error("Failed to save voice-played receipt:", error.message);
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["message-read-receipts"] });
    });
  };

  if (url) {
    return <audio controls autoPlay src={url} onPlay={reportPlayed} className="mt-1.5 h-9 w-56 max-w-full" aria-label="Codka fariinta" />;
  }
  return (
    <button
      type="button"
      onClick={load}
      disabled={loading}
      className={`mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
        onDark ? "bg-navy-foreground/15 text-navy-foreground" : "bg-accent text-accent-foreground"
      }`}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <Volume2 className="h-3.5 w-3.5 shrink-0" />}
      <span className="truncate">Dhagayso Codka ({formatDuration(durationSec)})</span>
    </button>
  );
}
