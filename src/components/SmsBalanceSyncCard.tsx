import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageSquare, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { SMS_SYNC_ORIGIN, SMS_SYNC_PATH, smsBalanceLink } from "@/lib/sms-balance";
import { Button } from "./ui/button";

export function SmsBalanceSyncCard({ ctx }: { ctx: UserContextDto }) {
  const client = useQueryClient();
  const queryKey = ["sms-balance-links", ctx.userId];
  const links = useQuery({ queryKey, enabled: ctx.isMainAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("branch_sms_links").select("branch_id, token").limit(500);
    if (error) throw error;
    return Object.fromEntries((data ?? []).map(row => [row.branch_id, row.token]));
  } });
  const create = useMutation({ mutationFn: async (branchId: string) => {
    const { error } = await supabase.rpc("ensure_branch_sms_link", { _branch_id: branchId });
    if (error) throw new Error("Link-ga lama samayn karin. Mar kale isku day.");
  }, onSuccess: () => client.invalidateQueries({ queryKey }), onError: error => toast.error(error.message) });
  if (!ctx.isMainAdmin) return null;
  return <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="sms-balance-sync">
    <h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquare className="h-5 w-5 shrink-0" aria-hidden="true" />SMS-ka Hadhaaga ZAAD / eDahab</h2>
    <p className="text-sm text-muted-foreground">MacroDroid wuxuu SMS-ka cusub ugu diraa link-ga meheraddeeda. Hadhaaga SMS-ka ayaa la kaydiyaa, ma aha lacagta la diray ama la helay. SLSH iyo USD waa kala gaar; Mobcash lama beddelo.</p>
    <code className="block break-all rounded-lg bg-muted p-3 text-xs">{SMS_SYNC_ORIGIN}{SMS_SYNC_PATH}</code>
    <p className="text-xs text-muted-foreground">Admin Guud oo keliya ayaa arka link-yadan. Link kastaa wuxuu beddeli karaa meheraddaas oo keliya; ha la wadaagin cid kale.</p>
    {links.isError && <p role="alert" className="text-sm text-destructive">Link-yada lama soo dejin karin. Mar kale fur Dejinta.</p>}
    <div className="space-y-3">{ctx.branches.map(branch => {
      const key = links.data?.[branch.id];
      const link = key ? smsBalanceLink(branch.name, key) : null;
      return <div key={branch.id} className="min-w-0 space-y-2 rounded-xl border border-border p-3" data-testid={`sms-link-${branch.id}`}>
        <h3 className="break-words text-sm font-bold">{branch.name}</h3>
        {link ? <><code className="block break-all text-xs text-muted-foreground">{link}</code>
          <Button type="button" variant="outline" className="gap-2" onClick={async () => { try { await navigator.clipboard.writeText(link); toast.success("Link-ga waa la koobiyeeyay ✅"); } catch { toast.error("Koobiyeeynta lama oggola. Link-ga kor ku qoran gacanta ka koobiyee."); } }}><Copy className="h-4 w-4" aria-hidden="true" />Koobiyeey Link-ga</Button></> :
          <Button type="button" variant="outline" disabled={links.isPending || links.isError || create.isPending} onClick={() => create.mutate(branch.id)}>{create.isPending && create.variables === branch.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}Samee Link-ga SMS</Button>}
      </div>;
    })}</div>
    <div className="space-y-2 text-xs text-muted-foreground">
      <p>MacroDroid: marka SMS cusub oo ZAAD/eDahab yimaado, isticmaal HTTP GET. Ku dar qoraalka SMS-ka oo URL-encoded ah kadib <code>sms=</code>. Ha beddelin <code>key</code> ama <code>meherad</code>.</p>
      <p>Si SMS duug ahi uusan u beddelin mid cusub, ku dar <code>&amp;timestamp=</code> iyo waqtigii SMS-ku markii hore yimid (epoch milliseconds); dib-u-diristu ha haysato isla waqtigaas. Waqtiga ku qoran SMS-ka ayaa mudnaan leh. SMS aan waqti lahayn waxaa loo tixgeliyaa waqtiga uu app-ku helo.</p>
      <p>POST JSON sidoo kale waa la aqbalaa: <code>key</code>, <code>meherad</code>, <code>sms</code>, iyo <code>timestamp</code>. Tani waxay ka ilaalisaa qoraalka SMS-ka inuu ku jiro URL-ka.</p>
      <p>SMS aan hadhaa iyo lacag cad lahayn lama kaydiyo. Marka meherad la magaca-beddelo, koobiyee link-geeda cusub. Link-yadu waxay shaqeeyaan marka noocan app-ka la daabaco.</p>
    </div>
  </section>;
}