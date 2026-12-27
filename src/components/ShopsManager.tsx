import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { adminAddBranch, adminRenameBranch } from "@/lib/accounting.functions";
import { mobcashTag, parseMoneyInput } from "@/lib/cash";
import { formatMoney } from "@/lib/format";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

type Shop = { id: string; branch_number: number; name: string; target_amount: number; hidden: boolean; mobcash_id: string };
type Draft = { id: string | null; name: string; target: string; mobcashId: string; savedMobcashId: string };

/** Meheradaha inside Maamulka Awoodaha: Admin Guud adds, edits, hides and removes shops. A shop with saved history can only be hidden, so no record is lost. */
export function ShopsManager({ currencyCode }: { currencyCode: string }) {
  const queryClient = useQueryClient();
  const addShop = useServerFn(adminAddBranch);
  const renameShop = useServerFn(adminRenameBranch);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<Shop | null>(null);
  const shops = useQuery({
    queryKey: ["shops"],
    queryFn: async (): Promise<Shop[]> => {
      const { data, error } = await supabase.from("branches").select("id, branch_number, name, target_amount, hidden, mobcash_id").order("branch_number").limit(500);
      if (error) throw error;
      return (data ?? []).map((row) => ({ ...row, target_amount: Number(row.target_amount) }));
    },
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["shops"] }),
      queryClient.invalidateQueries({ queryKey: ["my-context"] }),
      queryClient.invalidateQueries({ queryKey: ["cash"] }),
      queryClient.invalidateQueries({ queryKey: ["audit-log"] }),
    ]);
  };
  const fail = (error: Error) => toast.error(error.message);

  const save = useMutation({
    mutationFn: async (input: Draft) => {
      const target = input.target.trim() === "" ? 0 : parseMoneyInput(input.target);
      if (target === null || target < 0) throw new Error("Xadka laga rabo (Target) sax ma aha.");
      const mobcashId = input.mobcashId.trim().replace(/^#/, "");
      if (input.id === null) {
        await addShop({ data: { name: input.name, targetAmount: target, mobcashId } });
        return;
      }
      await renameShop({ data: { branchId: input.id, name: input.name, targetAmount: target } });
      if (mobcashId !== input.savedMobcashId) {
        const { error } = await supabase.rpc("set_branch_mobcash_id", { _branch_id: input.id, _mobcash_id: mobcashId });
        if (error) throw error;
      }
    },
    onSuccess: async () => { setDraft(null); await refresh(); toast.success("Meheradda waa la kaydiyay ✅"); },
    onError: fail,
  });
  const hide = useMutation({
    mutationFn: async (shop: Shop) => {
      const { error } = await supabase.rpc("set_branch_hidden", { _branch_id: shop.id, _hidden: !shop.hidden });
      if (error) throw error;
      return !shop.hidden;
    },
    onSuccess: async (hidden) => { await refresh(); toast.success(hidden ? "Meheradda waa la qariyay." : "Meheradda waa la soo muujiyay."); },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: async (shop: Shop) => {
      const { error } = await supabase.rpc("delete_branch", { _branch_id: shop.id });
      if (error) throw error;
    },
    onSuccess: async () => { setRemoving(null); await refresh(); toast.success("Meheradda waa la saaray."); },
    onError: (error) => { setRemoving(null); fail(error); },
  });

  return (
    <div className="space-y-2" data-testid="shops-manager">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h3 className="text-sm font-bold text-foreground">Meheradaha</h3>
        <Button size="sm" className="gap-1.5" onClick={() => setDraft({ id: null, name: "", target: "", mobcashId: "", savedMobcashId: "" })}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Meherad</Button>
      </div>
      <p className="text-xs text-muted-foreground">Magaca meheraddu waa username-ka lagu galo. Meherad la qariyay kama muuqato liisaska Admin-ka; xogteedii hore way kaydsan tahay.</p>
      {shops.isError && <p role="alert" className="text-sm text-destructive">Meheradaha lama soo dejin karin.</p>}
      <ul className="space-y-2">
        {(shops.data ?? []).map((shop) => (
          <li key={shop.id} className="space-y-2 rounded-xl border border-border bg-background p-3" data-shop={shop.name}>
            <p className="break-words text-sm font-bold text-foreground">{shop.name}{shop.hidden ? " (La qariyay)" : ""}</p>
            <p className="break-words text-xs text-muted-foreground">Target: {formatMoney(shop.target_amount, currencyCode)} • Mobcash {mobcashTag(shop.mobcash_id)}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setDraft({ id: shop.id, name: shop.name, target: String(shop.target_amount), mobcashId: shop.mobcash_id, savedMobcashId: shop.mobcash_id })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Wax ka beddel</Button>
              <Button size="sm" variant="outline" className="gap-1.5" disabled={hide.isPending} onClick={() => hide.mutate(shop)}>{shop.hidden ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}{shop.hidden ? "Muuji" : "Qari"}</Button>
              <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" onClick={() => setRemoving(shop)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Ka saar</Button>
            </div>
          </li>
        ))}
      </ul>
      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open && !save.isPending) setDraft(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>{draft?.id ? "Wax ka beddel Meheradda" : "Ku dar Meherad Cusub"}</DialogTitle><DialogDescription>Meheradda cusubi waxay ka muuqanaysaa shaxda xisaabta, fariimaha iyo Muuqaalka Tooska ah. Akoonkeeda ka samee Akoonnada.</DialogDescription></DialogHeader>
          {draft && <fieldset disabled={save.isPending} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold"><span>Magaca Meheradda</span><Input maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Xadka Laga Rabo (Target $)</span><Input inputMode="decimal" value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Mobcash ID (#)</span><Input inputMode="numeric" maxLength={30} value={draft.mobcashId} onChange={(e) => setDraft({ ...draft, mobcashId: e.target.value })} /></label>
          </fieldset>}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setDraft(null)}>Jooji</Button><Button className="gap-2" disabled={save.isPending} onClick={() => { if (draft) save.mutate(draft); }}><Save className="h-4 w-4" aria-hidden="true" />Kaydi Meheradda</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing !== null} onOpenChange={(open) => { if (!open && !remove.isPending) setRemoving(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>Ka saar "{removing?.name}"?</DialogTitle><DialogDescription>Meherad aan weli xog lahayn oo keliya ayaa la saari karaa. Haddii ay leedahay xisaab, shaqaale, akoon ama fariimo, waa la diidayaa — markaas isticmaal "Qari".</DialogDescription></DialogHeader>
          <DialogFooter className="gap-2"><Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>Jooji</Button><Button className="bg-expense text-expense-foreground hover:bg-expense/90" disabled={remove.isPending} onClick={() => { if (removing) remove.mutate(removing); }}>Haa, Ka saar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
