import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Activity, Loader2, Pencil, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { useCash, type Cashier, type CashRequest } from "@/hooks/useCash";
import { CASH_STATUS_LABEL, formatCashTime, isOpenRequest, mobcashTag, parseMoneyInput } from "@/lib/cash";
import { formatMoney } from "@/lib/format";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

type Draft = { cashier: Cashier; mobcashId: string; mobcash: string; zaad: string; edahab: string };

/** Admin's live read-only grid of every cashier's balances and top-up requests; only Admin Guud marks money as sent or sets up a cashier. */
export function CashMonitor({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const { cashiers, requests } = useCash(ctx.userId, true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const money = (n: number) => formatMoney(n, ctx.currencyCode);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cash"] });
  const fail = (error: Error) => { toast.error(error.message); void refresh(); };

  const markSent = useMutation({
    mutationFn: async (row: CashRequest) => {
      const { error } = await supabase.rpc("mark_cash_sent", { _request_id: row.id });
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Shaqaalaha waa la ogeysiiyay: lacagtii waa la diray 💸"); },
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
      if (input.mobcashId.trim() !== input.cashier.mobcashId) {
        const { error } = await supabase.rpc("set_branch_mobcash_id", { _branch_id: input.cashier.id, _mobcash_id: input.mobcashId.trim().replace(/^#/, "") });
        if (error) throw error;
      }
      if (mobcash !== input.cashier.mobcash || zaad !== input.cashier.zaad || edahab !== input.cashier.edahab) {
        const { error } = await supabase.rpc("sync_cashier_balances", { _branch_id: input.cashier.id, _mobcash: mobcash, _zaad: zaad, _edahab: edahab });
        if (error) throw error;
      }
    },
    onSuccess: async () => { setDraft(null); await refresh(); toast.success("Cashier-ka waa la kaydiyay ✅"); },
    onError: fail,
  });

  const list = cashiers.data ?? [];
  const open = (id: string) => (requests.data ?? []).find((row) => row.branchId === id && isOpenRequest(row.status));
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="cash-monitor">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Activity className="h-5 w-5 text-income" aria-hidden="true" />Muuqaalka Tooska ah ee Hadhaaga</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Hadhaaga Cashier kasta iyo dalabyada hadhaaga, si toos ah. Akhris keliya — tirooyinka shaqaalaha ayaa beddela.</p>
      </div>
      {cashiers.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Waa la soo dejinayaa…</p>}
      {(cashiers.isError || requests.isError) && <p role="alert" className="text-sm font-semibold text-destructive">Hadhaaga lama soo dejin karin. Mar kale fur qaybtan.</p>}
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {list.map((cashier) => {
          const request = open(cashier.id);
          return (
            <li key={cashier.id} className={`min-w-0 space-y-1.5 rounded-xl border bg-background p-2.5 ${request ? "border-2 border-gold" : "border-border"}`} data-cashier={cashier.name}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
                <div className="min-w-0">
                  <p className="break-words text-sm font-extrabold leading-tight text-foreground">{cashier.name}</p>
                  <p className="break-all text-[11px] font-semibold text-muted-foreground">Mobcash {mobcashTag(cashier.mobcashId)}</p>
                </div>
                {ctx.isMainAdmin && <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Deji Cashier-ka ${cashier.name}`} onClick={() => setDraft({ cashier, mobcashId: cashier.mobcashId, mobcash: String(cashier.mobcash), zaad: String(cashier.zaad), edahab: String(cashier.edahab) })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></Button>}
              </div>
              <p className={`break-words text-lg font-extrabold tabular-nums leading-tight ${cashier.mobcash < 0 ? "text-expense" : "text-income"}`}>{money(cashier.mobcash)}</p>
              <p className="break-words text-[11px] font-semibold tabular-nums text-muted-foreground">ZAAD {money(cashier.zaad)}<br />eDahab {money(cashier.edahab)}</p>
              {request ? (
                <div className="space-y-1.5 rounded-lg bg-gold-soft px-2 py-1.5 text-gold-foreground">
                  <p className="break-words text-[11px] font-extrabold leading-tight">{CASH_STATUS_LABEL[request.status]}</p>
                  <p className="break-words text-[11px] font-semibold leading-tight">{money(request.amount)} • {request.staffName}<br />{formatCashTime(request.createdAt)}</p>
                  {ctx.isMainAdmin && request.status === "pending" && <Button type="button" size="sm" className="h-9 w-full gap-1.5 bg-income px-2 text-xs font-bold text-income-foreground hover:bg-income/90" disabled={markSent.isPending} onClick={() => markSent.mutate(request)}><Send className="h-3.5 w-3.5" aria-hidden="true" />Waan Diray 💸</Button>}
                  {ctx.isMainAdmin && <Button type="button" size="sm" variant="outline" className="h-8 w-full px-2 text-xs" disabled={cancel.isPending} onClick={() => cancel.mutate(request)}>Jooji dalabka</Button>}
                </div>
              ) : <p className="text-[11px] font-medium text-muted-foreground">Dalab furan ma jiro</p>}
            </li>
          );
        })}
      </ul>
      <Dialog open={draft !== null} onOpenChange={(next) => { if (!next && !save.isPending) setDraft(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>Deji Cashier-ka • {draft?.cashier.name}</DialogTitle><DialogDescription>Mobcash ID-ga iyo hadhaaga bilowga ah. Kadib shaqaalaha ayaa hadhaaga si toos ah u cusboonaysiiya.</DialogDescription></DialogHeader>
          {draft && <fieldset disabled={save.isPending} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold"><span>Mobcash ID (#)</span><Input inputMode="numeric" maxLength={30} value={draft.mobcashId} onChange={(e) => setDraft({ ...draft, mobcashId: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga Mobcash</span><Input inputMode="decimal" value={draft.mobcash} onChange={(e) => setDraft({ ...draft, mobcash: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga ZAAD</span><Input inputMode="decimal" value={draft.zaad} onChange={(e) => setDraft({ ...draft, zaad: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Hadhaaga eDahab</span><Input inputMode="decimal" value={draft.edahab} onChange={(e) => setDraft({ ...draft, edahab: e.target.value })} /></label>
          </fieldset>}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setDraft(null)}>Jooji</Button><Button className="gap-2" disabled={save.isPending} onClick={() => { if (draft) save.mutate(draft); }}><Save className="h-4 w-4" aria-hidden="true" />Kaydi</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
