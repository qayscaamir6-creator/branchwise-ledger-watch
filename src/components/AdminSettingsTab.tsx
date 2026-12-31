import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import type { UserContextDto } from "@/lib/accounting.functions";
import { canEditWithdrawalAccount, normalizeWithdrawalAccountNumber } from "@/lib/slsh";
import { saveWithdrawalAccountNumber } from "@/lib/slsh.functions";
import { useWithdrawalAccount } from "@/hooks/useWithdrawalAccount";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canAccessMerchantCredentials } from "@/lib/merchant-credentials";
import { MerchantApiKeysCard } from "@/components/MerchantApiKeysCard";
import { WelcomeMessageCard } from "@/components/WelcomeMessageCard";
import { PermissionManager } from "@/components/PermissionManager";
import { BranchWebhooksCard } from "@/components/BranchWebhooksCard";
import { canManageBranchWebhooks } from "@/lib/slsh";
import { SmsBalanceSyncCard } from "@/components/SmsBalanceSyncCard";

export function AdminSettingsTab({ ctx }: { ctx: UserContextDto }) {
  const canEdit = canEditWithdrawalAccount(ctx.role === "admin", ctx.isMainAdmin);
  const account = useWithdrawalAccount(ctx.userId);
  const [draft, setDraft] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const saveNumber = useServerFn(saveWithdrawalAccountNumber);
  const mutation = useMutation({
    mutationFn: saveNumber,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["withdrawal-account-number"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
      setDraft(null);
      toast.success("Lambarka akoonka dhexe waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  const value = draft ?? account.data ?? "";
  return (
    <div className="space-y-4">
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="admin-settings">
      <div>
        <h2 className="text-lg font-bold text-foreground">Dejinta Admin-ka</h2>
        <p className="mt-1 text-sm text-muted-foreground">Lambarkan ayaa loo isticmaalaa akoonka dhexe ee Withdrawal Money iyo lacag-bixinnada cusub ee SLSH. Lacag-bixinnadii hore lambarkooda way haystaan.</p>
      </div>
      <label className="block space-y-2 text-sm font-semibold text-foreground">
        <span>Lambarka Akoonka Dhexe ee Withdrawal Money</span>
        <Input type="tel" inputMode="tel" autoComplete="tel" value={value} onChange={(event) => setDraft(event.target.value)} disabled={!canEdit || account.isPending || mutation.isPending} maxLength={16} />
      </label>
      {account.isError && <p role="alert" className="text-sm text-destructive">Lambarka lama soo dejin karin. Mar kale fur Dejinta.</p>}
      {canEdit ? <Button disabled={account.isPending || account.isError || mutation.isPending || value === account.data} className="gap-2 bg-income text-income-foreground hover:bg-income/90" onClick={() => {
        const number = normalizeWithdrawalAccountNumber(value);
        if (!number) { toast.error("Geli lambar caalami ah oo sax ah, kuna bilaabmaya +."); return; }
        mutation.mutate({ data: { number } });
      }}>
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Kaydi Lambarka Akoonka Dhexe
      </Button> : <p className="text-sm text-muted-foreground">Admin Guud oo keliya ayaa beddeli kara lambarkan.</p>}
    </section>
    {canManageBranchWebhooks(ctx.isMainAdmin) && <BranchWebhooksCard ctx={ctx} />}
    {ctx.isMainAdmin && <SmsBalanceSyncCard ctx={ctx} />}
    {ctx.isMainAdmin && <PermissionManager ctx={ctx} />}
    {ctx.isMainAdmin && <WelcomeMessageCard />}
    {canAccessMerchantCredentials(ctx.isMainAdmin) && <MerchantApiKeysCard userId={ctx.userId} />}
    </div>
  );
}