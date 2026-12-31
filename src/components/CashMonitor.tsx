import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Loader2, Paperclip, Pencil, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { markCashSent } from "@/lib/cash.functions";
import { useCash, type Cashier, type CashRequest } from "@/hooks/useCash";
import { CASH_HEALTH_LABEL, CASH_STATUS_LABEL, canSetupCashier, cashHealth, formatCashTime, isOpenRequest, mobcashTag, parseMoneyInput, sortByNeed, thresholdError, type CashHealth } from "@/lib/cash";
import { imageToDataUrl } from "@/lib/image-upload";
import { formatMoney } from "@/lib/format";
import { formatSlsh } from "@/lib/slsh";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { CashRefreshReview, CashRefreshHistory } from "./CashRefreshReview";
import { CashProofButton } from "./CashProofButton";

type Draft = { cashier: Cashier; mobcashId: string; mobcash: string; zaad: string; edahab: string; threshold: string };
type Sending = { request: CashRequest; cashier: Cashier; receipt: string | null };

const HEALTH_CARD: Record<CashHealth, string> = {
  critical: "border-2 border-expense bg-expense-soft",
  low: "border-2 border-gold bg-gold-soft",
  unset: "border-border bg-background",
  ok: "border-border bg-background",
};
const HEALTH_TEXT: Record<CashHealth, string> = { critical: "text-expense", low: "text-gold-foreground", unset: "text-muted-foreground", ok: "text-income" };

/** Admin's live read-only grid of every cashier: balances, low-balance status and top-up requests. Only Admin Guud sets up a cashier or marks money as sent. */
export function CashMonitor({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const { cashiers, requests } = useCash(ctx.userId, true);
  const sendFn = useServerFn(markCashSent);
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const mayEdit = canSetupCashier(ctx.isMainAdmin);
  const money = (n: number) => formatMoney(n, ctx.currencyCode);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cash"] });
  const fail = (error: Error) => { toast.error(error.message); void refresh(); };

  const markSent = useMutation({
    mutationFn: (input: Sending) => sendFn({ data: input.receipt ? { requestId: input.request.id, imageDataUrl: input.receipt } : { requestId: input.request.id } }),
    onSuccess: async () => { setSending(null); await refresh(); toast.success("Shaqaalaha waa la ogeysiiyay: Lacagtii Waa La Diray — Sugaya Refresh ⏳"); },
    onError: fail,
  });
  const cancel = useMutation({
    mutationFn: async (row: CashRequest) => {
      const { error } = await supabase.rpc("cancel_cash_request", { _request_id: row.id });
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Dalabka waa la joojiyay."); },
    onError: fail,
  });
  const save = useMutation({
    mutationFn: async (input: Draft) => {
      const [mobcash, zaad, edahab] = [input.mobcash, input.zaad, input.edahab].map((value) => parseMoneyInput(value));
      if (mobcash === null || mobcash === undefined || zaad === null || zaad === undefined || edahab === null || edahab === undefined) throw new Error("Geli saddexda hadhaa oo sax ah.");
      const problem = thresholdError(input.threshold);
      if (problem) throw new Error(problem);
      const { error } = await supabase.rpc("set_cashier_setup", { _branch_id: input.cashier.id, _mobcash_id: input.mobcashId.trim().replace(/^#/, ""), _mobcash: mobcash, _zaad: zaad, _edahab: edahab, _threshold: parseMoneyInput(input.threshold) ?? 0 });
      if (error) throw error;
    },
    onSuccess: async () => { setDraft(null); await refresh(); toast.success("Cashier-ka waa la kaydiyay ✅"); },
    onError: fail,
  });
  const attach = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file || !sending) return;
    try {
      setSending({ ...sending, receipt: await imageToDataUrl(file) });
    } catch {
      toast.error("Sawirka lama diyaarin karin. Mar kale isku day.");
    }
  };

  const list = sortByNeed(cashiers.data ?? []);
  const all = requests.data ?? [];
  const open = (id: string) => all.find((row) => row.branchId === id && isOpenRequest(row.status));
  const lastProof = (id: string) => all.find((row) => row.branchId === id && row.status === "received" && row.hasRefreshProof);
  const count = (health: CashHealth) => list.filter((row) => cashHealth(row) === health).length;
  const critical = count("critical");
  const low = count("low");
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="cash-monitor">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Activity className="h-5 w-5 text-income" aria-hidden="true" />Muuqaalka Tooska ah ee Hadhaaga</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Hadhaaga Cashier kasta iyo dalabyada hadhaaga, si toos ah. Hadhaagu si otomaatig ah ayuu isu beddelaa; shaqaaluhu gacanta kuma qori karo.</p>
      </div>
      {list.length > 0 && (
        <div className={`rounded-xl border-2 px-3 py-2 ${critical > 0 ? "border-expense bg-expense-soft" : low > 0 ? "border-gold bg-gold-soft" : "border-income bg-income-soft"}`} data-testid="cash-need">
          <p className="text-sm font-extrabold text-foreground">Kuwa U Baahan Dalab 🚨</p>
          <p className="mt-0.5 break-words text-xs font-semibold text-foreground">
            {critical === 0 && low === 0 ? "Meherad u baahan dalab hadda ma jirto 🟢" : `🔴 Degdeg: ${critical} • 🟡 Soo yaraanaya: ${low}`}
          </p>
        </div>
      )}
      {cashiers.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Waa la soo dejinayaa…</p>}
      {(cashiers.isError || requests.isError) && <p role="alert" className="text-sm font-semibold text-destructive">Hadhaaga lama soo dejin karin. Mar kale fur qaybtan.</p>}
      {mayEdit && <CashRefreshReview userId={ctx.userId} currencyCode={ctx.currencyCode} disabled={false} />}
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {list.map((cashier) => {
          const request = open(cashier.id);
          const proof = lastProof(cashier.id);
          const health = cashHealth(cashier);
          return (
            <li key={cashier.id} className={`min-w-0 space-y-1.5 rounded-xl border p-2.5 ${HEALTH_CARD[health]}`} data-cashier={cashier.name} data-health={health}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
                <div className="min-w-0">
                  <p className="break-words text-sm font-extrabold leading-tight text-foreground">{cashier.name}</p>
                  <p className="break-all text-[11px] font-semibold text-muted-foreground">Mobcash {mobcashTag(cashier.mobcashId)}</p>
                </div>
                {mayEdit && <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Deji Cashier-ka ${cashier.name}`} onClick={() => setDraft({ cashier, mobcashId: cashier.mobcashId, mobcash: String(cashier.mobcash), zaad: String(cashier.zaad), edahab: String(cashier.edahab), threshold: String(cashier.threshold) })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></Button>}
              </div>
              <p className={`break-words text-[11px] font-extrabold leading-tight ${HEALTH_TEXT[health]}`} data-testid="cash-health">{CASH_HEALTH_LABEL[health]}</p>
              <p className={`break-words text-lg font-extrabold tabular-nums leading-tight ${health === "critical" || cashier.mobcash < 0 ? "text-expense" : "text-income"}`}>{money(cashier.mobcash)}</p>
              <p className="break-words text-[11px] font-semibold tabular-nums text-muted-foreground">Xadka {money(cashier.threshold)}<br />ZAAD {money(cashier.zaad)}<br />eDahab {money(cashier.edahab)}</p>
              {cashier.zaadSlsh != null && <p className="break-words text-[11px] font-bold tabular-nums text-foreground">ZAAD {formatSlsh(cashier.zaadSlsh)}</p>}
              {cashier.edahabSlsh != null && <p className="break-words text-[11px] font-bold tabular-nums text-foreground">eDahab {formatSlsh(cashier.edahabSlsh)}</p>}
              {request ? (
                <div className="space-y-1.5 rounded-lg border border-gold bg-card px-2 py-1.5 text-foreground">
                  <p className="break-words text-[11px] font-extrabold leading-tight">{CASH_STATUS_LABEL[request.status]}</p>
                  <p className="break-words text-[11px] font-semibold leading-tight">{money(request.amount)} • {request.staffName}<br />{formatCashTime(request.createdAt)}</p>
                  {mayEdit && request.status === "pending" && <Button type="button" size="sm" className="h-9 w-full gap-1.5 bg-income px-2 text-xs font-bold text-income-foreground hover:bg-income/90" onClick={() => setSending({ request, cashier, receipt: null })}><Send className="h-3.5 w-3.5" aria-hidden="true" />Waan Diray 💸</Button>}
                  {request.hasSentReceipt && <CashProofButton requestId={request.id} which="sent" label="Eeg rasiidka" className="w-full" />}
                  {mayEdit && <Button type="button" size="sm" variant="outline" className="h-8 w-full px-2 text-xs" disabled={cancel.isPending} onClick={() => cancel.mutate(request)}>Jooji dalabka</Button>}
                </div>
              ) : <p className="text-[11px] font-medium text-muted-foreground">Dalab furan ma jiro</p>}
              <CashRefreshHistory userId={ctx.userId} branchId={cashier.id} currencyCode={ctx.currencyCode} />
              {!request && proof && (
                <div className="space-y-1 text-[11px] font-semibold leading-tight text-muted-foreground">
                  <p className="break-words tabular-nums">Refresh-kii u dambeeyay: {proof.balanceBefore === null ? "—" : money(proof.balanceBefore)} → {proof.balanceAfter === null ? "—" : money(proof.balanceAfter)}</p>
                  <CashProofButton requestId={proof.id} which="refresh" label="Eeg sawirka Refresh-ka" className="w-full" />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Dialog open={draft !== null} onOpenChange={(next) => { if (!next && !save.isPending) setDraft(null); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader><DialogTitle>Deji Cashier-ka • {draft?.cashier.name}</DialogTitle><DialogDescription>Mobcash ID-ga iyo hadhaaga bilowga ah (Admin Guud keliya). Kadib hadhaagu si otomaatig ah ayuu u cusboonaadaa.</DialogDescription></DialogHeader>
          {draft && <fieldset disabled={save.isPending} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold"><span>Mobcash ID (#)</span><Input inputMode="numeric" maxLength={30} value={draft.mobcashId} onChange={(e) => setDraft({ ...draft, mobcashId: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga Mobcash</span><Input inputMode="decimal" value={draft.mobcash} onChange={(e) => setDraft({ ...draft, mobcash: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Xadka Digniinta Hadhaaga ($)</span><Input inputMode="decimal" placeholder="100" value={draft.threshold} onChange={(e) => setDraft({ ...draft, threshold: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga ZAAD</span><Input inputMode="decimal" value={draft.zaad} onChange={(e) => setDraft({ ...draft, zaad: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga eDahab</span><Input inputMode="decimal" value={draft.edahab} onChange={(e) => setDraft({ ...draft, edahab: e.target.value })} /></label>
          </fieldset>}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setDraft(null)}>Jooji</Button><Button className="gap-2" disabled={save.isPending} onClick={() => { if (draft) save.mutate(draft); }}><Save className="h-4 w-4" aria-hidden="true" />Kaydi</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={sending !== null} onOpenChange={(next) => { if (!next && !markSent.isPending) setSending(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>Waan Diray 💸 • {sending?.cashier.name}</DialogTitle><DialogDescription>Xaqiiji inaad {sending ? money(sending.request.amount) : ""} u dirtay Masteragent-ka. Rasiidka wareejinta waad ku lifaaqi kartaa (ikhtiyaari).</DialogDescription></DialogHeader>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" data-testid="cash-receipt-file" onChange={(e) => void attach(e.target.files?.[0])} />
          <Button type="button" variant="outline" className="h-11 w-full gap-2" disabled={markSent.isPending} onClick={() => fileRef.current?.click()}><Paperclip className="h-4 w-4" aria-hidden="true" />{sending?.receipt ? "Beddel rasiidka" : "Ku lifaaq rasiidka (ikhtiyaari)"}</Button>
          {sending?.receipt && <img src={sending.receipt} alt="Rasiidka wareejinta" className="max-h-48 w-full rounded-md border border-border object-contain" />}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={markSent.isPending} onClick={() => setSending(null)}>Jooji</Button><Button className="gap-2 bg-income text-income-foreground hover:bg-income/90" disabled={markSent.isPending} onClick={() => { if (sending) markSent.mutate(sending); }}>{markSent.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}Waan Diray 💸</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
