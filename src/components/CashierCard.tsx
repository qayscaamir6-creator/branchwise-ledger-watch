import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calculator, Camera, Copy, Loader2, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { useCash, type Cashier, type CashRequest } from "@/hooks/useCash";
import { useShiftStaff } from "@/hooks/useBranchAttendance";
import {
  CASH_STATUS_LABEL, REFERENCE_KEY_MIN, WALLET_LABEL, amountInMessage, awaitsRefresh, duplicateReply, extractReference, formatCashTime, isOpenRequest,
  mobcashTag, parseMoneyInput, referenceKey, requestAmountError, walletInMessage, type DuplicateInfo, type Wallet,
} from "@/lib/cash";
import { submitCashRefresh } from "@/lib/cash.functions";
import { imageToDataUrl } from "@/lib/image-upload";
import { formatMoney } from "@/lib/format";
import { CashProofButton } from "./CashProofButton";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

const selectClass = "h-11 w-full rounded-md border border-input bg-background px-3 text-base text-foreground";

export function BalanceTiles({ cashier, currencyCode }: { cashier: Cashier; currencyCode: string }) {
  const tiles = [
    { label: `Hadhaaga Mobcash (${mobcashTag(cashier.mobcashId)})`, value: cashier.mobcash, strong: true },
    { label: "Hadhaaga ZAAD", value: cashier.zaad, strong: false },
    { label: "Hadhaaga eDahab", value: cashier.edahab, strong: false },
  ];
  return (
    <dl className="grid grid-cols-3 gap-1.5">
      {tiles.map((tile) => (
        <div key={tile.label} className={`min-w-0 rounded-lg border px-2 py-2 ${tile.strong ? "border-income bg-income-soft" : "border-border bg-background"}`}>
          <dt className="break-words text-[10px] font-semibold leading-tight text-muted-foreground">{tile.label}</dt>
          <dd className={`mt-1 break-words text-sm font-extrabold tabular-nums ${tile.value < 0 ? "text-expense" : "text-foreground"}`}>{formatMoney(tile.value, currencyCode)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Employee side of Dalabka Hadhaaga: the three live balances (never typed here), top-up requests, the managment.io refresh screenshot and customer deposits with the duplicate Reference ID check. */
export function CashierCard({ ctx, readOnly }: { ctx: UserContextDto; readOnly: boolean }) {
  const queryClient = useQueryClient();
  const { cashiers, requests } = useCash(ctx.userId, true);
  const staff = useShiftStaff(ctx.userId);
  const money = (n: number) => formatMoney(n, ctx.currencyCode);
  const [staffId, setStaffId] = useState("");
  const [requesting, setRequesting] = useState<{ cashier: Cashier; amount: string } | null>(null);
  const refreshFn = useServerFn(submitCashRefresh);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadFor, setUploadFor] = useState<CashRequest | null>(null);
  const [depositCashier, setDepositCashier] = useState("");
  const [text, setText] = useState("");
  const [wallet, setWallet] = useState<Wallet | "">("");
  const [amount, setAmount] = useState("");

  const list = cashiers.data ?? [];
  const staffList = staff.data ?? [];
  const actor = staffList.some((row) => row.id === staffId) ? staffId : null;
  const needsName = staffList.length > 0 && actor === null;
  const cashierId = list.some((row) => row.id === depositCashier) ? depositCashier : (list.find((row) => row.id === ctx.branch?.id)?.id ?? list[0]?.id ?? "");
  const openRequest = (id: string): CashRequest | undefined => (requests.data ?? []).find((row) => row.branchId === id && isOpenRequest(row.status));

  const extracted = useMemo(() => extractReference(text), [text]);
  const liveKey = extracted ? referenceKey(extracted.reference) : "";
  const [checkedRef, setCheckedRef] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setCheckedRef(extracted?.reference ?? ""), 350);
    return () => clearTimeout(timer);
  }, [extracted?.reference]);
  const checkedKey = referenceKey(checkedRef);
  const duplicate = useQuery({
    queryKey: ["cash", "duplicate", checkedKey],
    enabled: checkedKey.length >= REFERENCE_KEY_MIN,
    queryFn: async (): Promise<DuplicateInfo | null> => {
      const { data, error } = await supabase.rpc("check_transaction_reference", { _reference: checkedRef });
      if (error) throw error;
      const row = data?.[0];
      return row ? { staffName: row.staff_name, createdAt: row.created_at, amount: Number(row.amount), wallet: row.wallet === "zaad" || row.wallet === "edahab" ? row.wallet : null, branchName: row.branch_name, mobcashId: row.mobcash_id } : null;
    },
  });
  const checking = liveKey !== "" && (liveKey !== checkedKey || duplicate.isFetching);
  const found = liveKey !== "" && liveKey === checkedKey ? (duplicate.data ?? null) : null;
  const depositAmount = parseMoneyInput(amount);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["cash"] });
  const fail = (error: Error) => { toast.error(error.message); void refresh(); };
  const withActor = <T extends object>(args: T) => (actor ? { ...args, _staff_id: actor } : args);

  const request = useMutation({
    mutationFn: async (input: { cashier: Cashier; amount: string }) => {
      const problem = requestAmountError(input.amount);
      if (problem) throw new Error(problem);
      const { error } = await supabase.rpc("request_cash_topup", withActor({ _branch_id: input.cashier.id, _amount: parseMoneyInput(input.amount) ?? 0 }));
      if (error) throw error;
    },
    onSuccess: async () => { setRequesting(null); await refresh(); toast.success("Dalabka waa loo diray Admin Guud — Wuxuu Sugayaa Lacag ⏳"); },
    onError: fail,
  });
  const confirm = useMutation({
    mutationFn: async (input: { row: CashRequest; file: File }) => {
      let imageDataUrl: string;
      try {
        imageDataUrl = await imageToDataUrl(input.file);
      } catch {
        throw new Error("Sawirka lama diyaarin karin. Mar kale isku day.");
      }
      return refreshFn({ data: actor ? { requestId: input.row.id, staffId: actor, imageDataUrl } : { requestId: input.row.id, imageDataUrl } });
    },
    onSuccess: async (result) => { await refresh(); toast.success(`✅ Lacagtii Way Soo Dhacday! Hadhaagii Hore: ${money(result.oldBalance)} • Hadhaaga Cusub: ${money(result.newBalance)}`); },
    onError: fail,
  });
  const onRefreshFile = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (file && uploadFor) confirm.mutate({ row: uploadFor, file });
    setUploadFor(null);
  };
  const cancel = useMutation({
    mutationFn: async (row: CashRequest) => {
      const { error } = await supabase.rpc("cancel_cash_request", { _request_id: row.id });
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Dalabka waa la joojiyay."); },
    onError: fail,
  });
  const deposit = useMutation({
    mutationFn: async () => {
      if (!extracted) throw new Error("Geli Reference ID-ga ama fariinta lacagta.");
      if (wallet === "") throw new Error("Dooro ZAAD ama eDahab.");
      if (depositAmount === null || depositAmount <= 0) throw new Error("Geli lacagta macmiilku soo diray.");
      const { error } = await supabase.rpc("record_cashier_deposit", withActor({ _branch_id: cashierId, _wallet: wallet, _amount: depositAmount, _reference: extracted.reference, _message: text.trim().slice(0, 1000) }));
      if (error) throw error;
    },
    onSuccess: async () => { setText(""); setAmount(""); setWallet(""); await refresh(); toast.success("Deposit-ka waa la diiwaangeliyay ✅ — hadhaaga waa la cusboonaysiiyay."); },
    onError: fail,
  });

  const copyReply = async (info: DuplicateInfo) => {
    try {
      await navigator.clipboard.writeText(duplicateReply(info, money));
      toast.success("Jawaabta waa la koobiyeeyay ✅");
    } catch {
      toast.error("Jawaabta lama koobiyayn karin. Mar kale isku day.");
    }
  };
  const onMessage = (value: string) => {
    setText(value);
    const seenAmount = amountInMessage(value);
    if (seenAmount !== null && amount.trim() === "") setAmount(String(seenAmount));
    const seenWallet = walletInMessage(value);
    if (seenWallet && wallet === "") setWallet(seenWallet);
  };

  if (cashiers.isPending) return <p className="text-sm text-muted-foreground">Hadhaaga waa la soo dejinayaa…</p>;
  if (cashiers.isError) return <p role="alert" className="rounded-xl border border-destructive px-3 py-3 text-sm font-semibold text-destructive">Hadhaaga lama soo dejin karin. Fadlan dib u fur app-ka.</p>;
  if (list.length === 0) return null;
  const locked = readOnly || needsName;

  return (
    <section className={`space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm ${readOnly ? "view-only" : ""}`} data-testid="cashier-card">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground"><Calculator className="h-5 w-5 text-income" aria-hidden="true" />Xisaabiyaha Meheradda</h2>
        <p className="mt-1 text-xs text-muted-foreground">Hadhaaga tooska ah ee Mobcash, ZAAD iyo eDahab. Si otomaatig ah ayuu isu beddelaa; gacanta laguma qori karo. Admin Guud isla markiiba wuu arkaa.</p>
      </div>
      {readOnly && <p className="rounded-md bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">Aragti Keliya — akoonkan hadhaa ma dalban karo, waxna ma diiwaangelin karo.</p>}
      {staffList.length > 0 && (
        <label className="block space-y-1.5 text-sm font-semibold"><span>Magacaaga</span>
          <select className={selectClass} value={actor ?? ""} disabled={readOnly} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">— Dooro magacaaga —</option>
            {staffList.map((row) => <option key={row.id} value={row.id}>{row.full_name}</option>)}
          </select>
          {needsName && !readOnly && <span className="block text-xs font-medium text-muted-foreground">Dooro magacaaga si aad wax u dalbato ama u diiwaangeliso.</span>}
        </label>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="hidden" data-testid="cash-refresh-file" onChange={(e) => onRefreshFile(e.target.files?.[0])} />
      <ul className="space-y-3">
        {list.map((cashier) => {
          const open = openRequest(cashier.id);
          return (
            <li key={cashier.id} className="space-y-2.5 rounded-xl border border-border bg-background p-3" data-cashier={cashier.name}>
              <p className="break-words text-sm font-extrabold text-foreground">{cashier.name} <span className="font-semibold text-muted-foreground">{mobcashTag(cashier.mobcashId)}</span></p>
              <BalanceTiles cashier={cashier} currencyCode={ctx.currencyCode} />
              {!open && <Button type="button" className="h-12 w-full gap-2 text-base font-bold" disabled={locked} onClick={() => setRequesting({ cashier, amount: "" })}>Dalbo Hadhaa 📩</Button>}
              {open && !awaitsRefresh(open.status) && (
                <div className="space-y-2 rounded-lg border-2 border-gold bg-gold-soft px-3 py-2.5 text-gold-foreground" data-testid="cash-pending">
                  <p className="text-sm font-extrabold">{CASH_STATUS_LABEL.pending}</p>
                  <p className="break-words text-xs font-semibold">{money(open.amount)} • {open.staffName} • {formatCashTime(open.createdAt)}</p>
                  <Button type="button" variant="outline" size="sm" disabled={locked || cancel.isPending} onClick={() => cancel.mutate(open)}>Jooji dalabka</Button>
                </div>
              )}
              {open && awaitsRefresh(open.status) && (
                <div className="space-y-2 rounded-lg border-2 border-income bg-income-soft px-3 py-3" data-testid="cash-sent">
                  <p className="text-sm font-extrabold text-income">{CASH_STATUS_LABEL.sent}</p>
                  <p className="break-words text-xs font-semibold text-foreground">{money(open.amount)} • Marka Masteragent-ku Cashier-ka ku shubo, REFRESH ku samee managment.io, sawir ka qaad, kadibna halkan soo geli. AI-gu wuxuu akhrinayaa Mobcash ID-ga iyo Balance-ka cusub.</p>
                  {open.hasSentReceipt && <CashProofButton requestId={open.id} which="sent" label="Eeg rasiidka Admin Guud" />}
                  <Button type="button" className="h-auto min-h-14 w-full gap-2 whitespace-normal bg-income py-3 text-base font-extrabold text-income-foreground hover:bg-income/90" disabled={locked || confirm.isPending} onClick={() => { setUploadFor(open); fileRef.current?.click(); }}>
                    {confirm.isPending ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" /> : <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />}{confirm.isPending ? "AI-gu wuu akhrinayaa sawirka…" : "Soo Geli Sawirka Refresh-ka 📸"}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form className="space-y-3 rounded-xl border border-border bg-background p-3" data-testid="deposit-form" onSubmit={(e) => { e.preventDefault(); deposit.mutate(); }}>
        <div>
          <h3 className="text-sm font-extrabold text-foreground">Hubinta Fariimaha Lacagta • Diiwaangeli Deposit</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Macmiilku wuxuu soo diray ZAAD/eDahab, wuxuuna helay Mobcash: ZAAD/eDahab waa (+), Mobcash waa (−).</p>
        </div>
        {list.length > 1 && (
          <label className="block space-y-1.5 text-sm font-semibold"><span>Meheradda / Cashier-ka</span>
            <select className={selectClass} value={cashierId} disabled={locked} onChange={(e) => setDepositCashier(e.target.value)}>
              {list.map((row) => <option key={row.id} value={row.id}>{row.name} ({mobcashTag(row.mobcashId)})</option>)}
            </select>
          </label>
        )}
        <label className="block space-y-1.5 text-sm font-semibold"><span>Fariinta ZAAD/eDahab ama Reference ID</span>
          <Textarea rows={3} maxLength={1000} value={text} disabled={locked || deposit.isPending} placeholder="Halkan ku dheji fariinta lacagta ama qor Reference ID-ga" onChange={(e) => onMessage(e.target.value)} />
        </label>
        {text.trim() !== "" && (
          <p role="status" data-testid="reference-status" className="break-words text-xs font-semibold text-muted-foreground">
            {!extracted ? "Reference ID lama helin — qor ID-ga ama dheji fariinta oo dhan."
              : checking ? "Waa la hubinayaa…"
              : duplicate.isError ? "Hubinta way fashilantay. Mar kale isku day."
              : found ? ""
              : extracted.source === "message" ? "Fariinta oo dhan ayaa la hubiyay ✅ — hore looma isticmaalin." : `Reference ID: ${extracted.reference} ✅ — hore looma isticmaalin.`}
          </p>
        )}
        {found && (
          <div role="alert" data-testid="duplicate-warning" className="space-y-2 rounded-xl border-2 border-expense bg-expense px-3 py-3 text-expense-foreground">
            <p className="text-lg font-extrabold leading-snug">🛑 JOOJI! Fariintan hore ayaa loogu shubay!</p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm font-semibold">
              <dt>Shaqaalaha:</dt><dd className="break-words">{found.staffName || "—"}</dd>
              <dt>Waqtiga:</dt><dd className="tabular-nums">{formatCashTime(found.createdAt)}</dd>
              <dt>Lacagta:</dt><dd className="tabular-nums">{money(found.amount)}{found.wallet ? ` • ${WALLET_LABEL[found.wallet]}` : ""}</dd>
              <dt>Cashier-ka:</dt><dd className="break-words">{found.branchName} • Mobcash {mobcashTag(found.mobcashId)}</dd>
            </dl>
            <Button type="button" variant="outline" className="h-11 w-full gap-2 border-expense-foreground bg-background font-bold text-foreground" onClick={() => void copyReply(found)}><Copy className="h-4 w-4" aria-hidden="true" />Koobiyeey Jawaabta</Button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1.5 text-sm font-semibold"><span>Habka lacagta</span>
            <select className={selectClass} value={wallet} disabled={locked || deposit.isPending} onChange={(e) => setWallet(e.target.value === "zaad" || e.target.value === "edahab" ? e.target.value : "")}>
              <option value="">— Dooro —</option>
              <option value="zaad">{WALLET_LABEL.zaad}</option>
              <option value="edahab">{WALLET_LABEL.edahab}</option>
            </select>
          </label>
          <label className="block space-y-1.5 text-sm font-semibold"><span>Lacagta ($)</span>
            <Input inputMode="decimal" className="h-11" value={amount} disabled={locked || deposit.isPending} onChange={(e) => setAmount(e.target.value)} />
          </label>
        </div>
        <Button type="submit" className="h-12 w-full gap-2 text-base font-bold" disabled={locked || deposit.isPending || !extracted || checking || duplicate.isError || found !== null || wallet === "" || depositAmount === null || depositAmount <= 0}>
          {deposit.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Save className="h-5 w-5" aria-hidden="true" />}Kaydi Deposit-ka
        </Button>
      </form>

      <Dialog open={requesting !== null} onOpenChange={(next) => { if (!next && !request.isPending) setRequesting(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>Dalbo Hadhaa 📩 • {requesting?.cashier.name}</DialogTitle><DialogDescription>Qor lacagta Mobcash ee aad u baahan tahay. Dalabku toos ayuu ugu tagayaa Admin Guud.</DialogDescription></DialogHeader>
          {requesting && <label className="block space-y-1.5 text-sm font-semibold"><span>Lacagta la dalbanayo (USD)</span>
            <Input inputMode="decimal" autoFocus placeholder="200" value={requesting.amount} disabled={request.isPending} onChange={(e) => setRequesting({ ...requesting, amount: e.target.value })} />
          </label>}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={request.isPending} onClick={() => setRequesting(null)}>Jooji</Button><Button className="gap-2" disabled={request.isPending} onClick={() => { if (requesting) request.mutate(requesting); }}>{request.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}U dir Admin Guud</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
