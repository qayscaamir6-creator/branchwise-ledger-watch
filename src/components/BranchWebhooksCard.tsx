import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Save, Webhook } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { WEBHOOK_URL_MAX, localTransferNumber, normalizeWebhookUrl } from "@/lib/slsh";
import { useWithdrawalAccount } from "@/hooks/useWithdrawalAccount";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Dejinta: one MacroDroid webhook per shop. Rendered only for Admin Guud; RLS on branch_webhooks is the real boundary. */
export function BranchWebhooksCard({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const queryKey = ["branch-webhooks", ctx.userId];
  const account = useWithdrawalAccount(ctx.userId);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState(false);
  const saved = useQuery({
    queryKey,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.from("branch_webhooks").select("branch_id, url").limit(500);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((row) => [row.branch_id, row.url]));
    },
  });
  const valueOf = (branchId: string) => draft[branchId] ?? saved.data?.[branchId] ?? "";
  const changed = ctx.branches.filter((b) => draft[b.id] !== undefined && draft[b.id]?.trim() !== (saved.data?.[b.id] ?? ""));

  const mutation = useMutation({
    mutationFn: async () => {
      const upserts: { branch_id: string; url: string }[] = [];
      const removals: string[] = [];
      for (const branch of changed) {
        const result = normalizeWebhookUrl(draft[branch.id] ?? "");
        if (!result.ok) throw new Error(`${branch.name}: ${result.error}`);
        if (result.url) upserts.push({ branch_id: branch.id, url: result.url });
        else removals.push(branch.id);
      }
      if (upserts.length > 0) {
        const { error } = await supabase.from("branch_webhooks").upsert(upserts, { onConflict: "branch_id" });
        if (error) throw new Error("Webhook-yada lama kaydin karin. Mar kale isku day.");
      }
      if (removals.length > 0) {
        const { error } = await supabase.from("branch_webhooks").delete().in("branch_id", removals);
        if (error) throw new Error("Webhook-yada lama kaydin karin. Mar kale isku day.");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setDraft({});
      setVisible(false);
      toast.success("Webhook-yada MacroDroid waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  const busy = saved.isPending || mutation.isPending;
  const lambar = account.data ? localTransferNumber(account.data) : null;
  const ready = ctx.branches.filter((b) => (saved.data?.[b.id] ?? "") !== "").length;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="branch-webhooks">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground"><Webhook className="h-5 w-5 shrink-0" aria-hidden="true" /><span>MacroDroid Auto-USSD Webhooks</span></h2>
          <p className="mt-1 text-sm text-muted-foreground">Meherad kasta geli Webhook URL-ka taleefankeeda. Marka lacag-bixinta la xaqiijiyo, app-ku wuxuu ugu yeedhaa <span className="break-all font-semibold text-foreground">?lambar={lambar ?? "…"}&amp;lacag=[lacagta meheradda]</span> si lacagta SLSH loogu wareejiyo Akoonka Dhexe.</p>
          <p className="mt-1 text-xs text-muted-foreground">Admin Guud oo keliya ayaa arka. Qof kasta oo haysta URL-kan wuxuu amri karaa wareejin, sidaas darteed cidna ha la wadaagin. {ready}/{ctx.branches.length} meheradood ayaa diyaar ah.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}{visible ? "Qari" : "Muuji"}
        </Button>
      </div>
      {saved.isError && <p role="alert" className="text-sm text-destructive">Webhook-yada lama soo dejin karin. Mar kale fur Dejinta.</p>}
      <fieldset disabled={busy || saved.isError} className="space-y-3">
        {ctx.branches.map((branch) => (
          <label key={branch.id} className="block space-y-1.5 text-sm font-semibold text-foreground">
            <span className="break-words">{branch.name}{(saved.data?.[branch.id] ?? "") !== "" ? " ✅" : ""}</span>
            <Input
              type={visible ? "url" : "password"}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={WEBHOOK_URL_MAX}
              placeholder="https://trigger.macrodroid.com/…/magaca"
              value={valueOf(branch.id)}
              onChange={(event) => setDraft((prev) => ({ ...prev, [branch.id]: event.target.value }))}
            />
          </label>
        ))}
      </fieldset>
      <Button type="button" disabled={busy || saved.isError || changed.length === 0} className="gap-2 bg-income text-income-foreground hover:bg-income/90" onClick={() => mutation.mutate()}>
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}Kaydi Webhook-yada
      </Button>
    </section>
  );
}
