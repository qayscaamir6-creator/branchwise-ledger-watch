import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { previewCashRefresh, confirmCashRefresh } from "@/lib/cash.functions";
import { cashBalanceChange, formatCashTime, type CashRefreshReview as Review } from "@/lib/cash";
import { imageToDataUrl } from "@/lib/image-upload";
import { formatMoney } from "@/lib/format";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

export function CashRefreshReview({ userId, currencyCode, disabled, staffId }: { userId: string; currencyCode: string; disabled: boolean; staffId?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<Review | null>(null);
  const previewFn = useServerFn(previewCashRefresh);
  const confirmFn = useServerFn(confirmCashRefresh);
  const client = useQueryClient();
  const money = (n: number) => formatMoney(n, currencyCode);
  const preview = useMutation({
    mutationFn: async (input: File) => {
      const imageDataUrl = await imageToDataUrl(input);
      return previewFn({ data: staffId ? { staffId, imageDataUrl } : { imageDataUrl } });
    },
    onSuccess: setReview,
    onError: (error: Error) => toast.error(error.message),
  });
  const confirm = useMutation({
    mutationFn: (reviewId: string) => confirmFn({ data: { reviewId } }),
    onSuccess: async (result) => { setReview(null); await client.invalidateQueries({ queryKey: ["cash"] }); toast.success(`${result.count} meheradood: hadhaaga waa la cusboonaysiiyay ✅`); },
    onError: (error: Error) => toast.error(error.message),
  });
  return <div className="space-y-2" data-testid="cash-refresh-review">
    <input ref={file} type="file" accept="image/*" className="hidden" data-testid="cash-refresh-file" onChange={e => { const selected = e.target.files?.[0]; e.target.value = ""; if (selected) preview.mutate(selected); }} />
    <Button type="button" className="h-auto min-h-12 w-full whitespace-normal font-bold" disabled={disabled || preview.isPending || confirm.isPending} onClick={() => file.current?.click()}>{preview.isPending ? "AI-gu wuu akhrinayaa sawirka…" : "Soo Geli Sawirka Refresh-ka 📸"}</Button>
    <p className="text-xs text-muted-foreground">Cashier kasta waxaa lagu waafajiyaa Mobcash ID-ga kaydsan. Masteragent-ka laguma daro. Hadhaagu isma beddelo ilaa aad xaqiijiso.</p>
    <Dialog open={review !== null} onOpenChange={open => { if (!open && !confirm.isPending) setReview(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-lg">
        <DialogHeader><DialogTitle>Hubi Hadhaaga Refresh-ka</DialogTitle><DialogDescription>Hubi meheradda, ID-ga iyo hadhaaga cusub ka hor kaydinta. Tirooyinka gacanta laguma beddeli karo.</DialogDescription></DialogHeader>
        {!review?.rows.length && <p role="alert" className="text-destructive">Meherad la waafajiyay lama helin. Hubi Mobcash ID-ga ku kaydsan Deji Cashier-ka.</p>}
        <ul className="space-y-2">{review?.rows.map(row => { const change = cashBalanceChange(row.oldBalance, row.balance); return <li key={row.branchId} className="rounded-lg border border-border p-3" data-testid="cash-refresh-match">
          <p className="break-words font-bold">{row.branchName} • #{row.mobcashId}</p>
          <p>Hadhaagii Hore: {money(row.oldBalance)}</p><p className="font-bold">Hadhaaga Cusub: {money(row.balance)}</p>
          <p className={row.balance < row.oldBalance ? "text-expense" : "text-income"}>{change.symbol} {money(change.amount)}</p>
        </li>; })}</ul>
        {!!review?.blocked?.length && <div role="alert" className="rounded-lg border border-gold p-3 text-sm"><p className="font-bold">Meheradahan lama kaydinayo: Admin Guud weli ma xaqiijin in lacagta la diray.</p>{review.blocked.map(row => <p key={row.branchId}>{row.branchName} • #{row.mobcashId}</p>)}</div>}
        {!!review?.unmatched.length && <div className="rounded-lg border border-gold p-3 text-sm"><p className="font-bold">ID-yadan lama waafajin — lama kaydinayo:</p>{review.unmatched.map((row, i) => <p key={`${row.mobcashId}-${i}`}>#{row.mobcashId} • {money(row.balance)}</p>)}</div>}
        <DialogFooter className="gap-2"><Button variant="outline" disabled={confirm.isPending} onClick={() => setReview(null)}>Jooji</Button><Button disabled={disabled || confirm.isPending || !review?.reviewId || !review.rows.length} onClick={() => { if (review?.reviewId) confirm.mutate(review.reviewId); }}>{confirm.isPending ? "Waa la kaydinayaa…" : "Xaqiiji oo Kaydi Hadhaaga ✅"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

export function CashRefreshHistory({ userId, branchId, currencyCode }: { userId: string; branchId: string; currencyCode: string }) {
  const history = useQuery({ queryKey: ["cash", "refresh-history", userId, branchId], queryFn: async () => {
    const result = await supabase.from("cash_refresh_history").select("id, balance_before, balance_after, mobcash_id, created_at").eq("branch_id", branchId).order("created_at", { ascending: false }).order("id").limit(10);
    if (result.error) throw result.error;
    return result.data;
  } });
  return <details className="text-xs"><summary className="cursor-pointer font-bold">Taariikhda Hadhaaga ▲ / ▼</summary>
    {history.isError && <p role="alert">Taariikhda lama soo dejin karin.</p>}
    {history.isPending && <p>Waa la soo dejinayaa…</p>}
    {history.data?.length === 0 && <p>Weli Refresh lama kaydin.</p>}
    <ul className="space-y-1">{history.data?.map(row => { const before = Number(row.balance_before), after = Number(row.balance_after), change = cashBalanceChange(before, after); return <li key={row.id} className="break-words border-t border-border py-1"><p>{formatCashTime(row.created_at)} • #{row.mobcash_id}</p><p>{formatMoney(before, currencyCode)} → {formatMoney(after, currencyCode)}</p><p className={after < before ? "text-expense" : "text-income"}>{change.symbol} {formatMoney(change.amount, currencyCode)}</p></li>; })}</ul>
  </details>;
}
