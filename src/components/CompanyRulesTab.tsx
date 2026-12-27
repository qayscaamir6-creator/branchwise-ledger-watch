import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Loader2, Pencil, Plus, Save, ScrollText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { canManageCompanyRules, canReadCompanyRules, formatRuleTime, ruleColorIndex, RULE_BODY_MAX, RULE_TITLE_MAX, validateRuleDraft, type RuleDraft } from "@/lib/company-rules";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./ui/alert-dialog";

const PAGE_SIZE = 20;
type Rule = { id: string; title: string; body: string; updated_at: string };

export function CompanyRulesTab({ ctx, readOnly = false }: { ctx: UserContextDto; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const canManage = canManageCompanyRules(ctx.role);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<{ id: string | null; draft: RuleDraft } | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const rules = useQuery({
    queryKey: ["company-rules", ctx.userId, page],
    enabled: canReadCompanyRules(ctx.role),
    queryFn: async () => {
      const { data, error, count } = await supabase.from("company_rules").select("id, title, body, updated_at", { count: "exact" }).order("created_at", { ascending: true }).order("id").range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? 0 };
    },
  });
  const changed = async () => {
    await queryClient.invalidateQueries({ queryKey: ["company-rules"] });
    await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
  };
  const save = useMutation({
    mutationFn: async (input: { id: string | null; draft: RuleDraft }) => {
      if (!canManage) throw new Error("Ma lihid oggolaanshaha beddelka xeerarka.");
      const result = validateRuleDraft(input.draft);
      if (!result.ok) throw new Error(result.error);
      const request = input.id ? supabase.from("company_rules").update(result.rule).eq("id", input.id).select("id") : supabase.from("company_rules").insert(result.rule).select("id");
      const { data, error } = await request;
      if (error) throw error;
      if (!data?.length) throw new Error("Xeerka lama kaydin. Mar kale isku day.");
    },
    onSuccess: async () => { setEditing(null); await changed(); toast.success("Xeerka waa la kaydiyay ✅"); },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      if (!canManage) throw new Error("Ma lihid oggolaanshaha tirtirista xeerarka.");
      const { data, error } = await supabase.from("company_rules").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Xeerka lama tirtirin. Mar kale isku day.");
    },
    onSuccess: async () => { setDeleting(null); setPage(0); await changed(); toast.success("Xeerka waa la tirtiray."); },
    onError: (error) => toast.error(error.message),
  });
  if (!canReadCompanyRules(ctx.role)) return null;
  return (
    <section className="space-y-4" data-theme="rules" data-testid="company-rules">
      <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-income-soft p-3 text-income"><ScrollText className="h-6 w-6" aria-hidden="true" /></span><h2 className="text-xl font-bold text-foreground">Xeerarka Shirkadda</h2></div>
        <p className="text-sm leading-relaxed text-muted-foreground">Shuruudaha &amp; xeerarka shirkadda. Halkan ka akhri siyaasadaha shaqada wakhti kasta.</p>
        {canManage && <Button className="dashboard-action gap-2" disabled={readOnly} onClick={() => setEditing({ id: null, draft: { title: "", body: "" } })}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Xeer Cusub</Button>}
      </div>
      {rules.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Xeerarka waa la soo dejinayaa…</p>}
      {rules.isError && <div role="alert" className="space-y-2 rounded-xl border border-destructive p-4 text-destructive"><p>Xeerarka lama soo dejin karin.</p><Button variant="outline" onClick={() => void rules.refetch()}>Mar kale isku day</Button></div>}
      {rules.isSuccess && rules.data.rows.length === 0 && <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">Weli xeerar lama darin.{canManage ? " Taabo Ku dar Xeer Cusub si aad u bilowdo." : " Maamulka ayaa halkan ku dari doona xeerarka shirkadda."}</p>}
      <div className="space-y-3">
        {rules.data?.rows.map((rule, index) => <article key={rule.id} data-rule-color={ruleColorIndex(page * PAGE_SIZE + index)} className="rule-card space-y-3 rounded-2xl border p-5 shadow-sm" aria-label={rule.title}>
          <h3 className="rule-title break-words text-lg font-bold">{rule.title}</h3>
          {rule.body && <p className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground">{rule.body}</p>}
          <p className="flex items-start gap-1.5 border-t border-border pt-3 text-xs text-muted-foreground"><Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span>La cusboonaysiiyay <time dateTime={rule.updated_at}>{formatRuleTime(rule.updated_at)}</time> (UTC+3)</span></p>
          {canManage && <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" className="gap-1.5" disabled={readOnly} onClick={() => setEditing({ id: rule.id, draft: { title: rule.title, body: rule.body } })}><Pencil className="h-4 w-4" aria-hidden="true" />Wax ka beddel</Button><Button variant="outline" size="sm" className="gap-1.5 text-destructive" disabled={readOnly} onClick={() => setDeleting(rule)}><Trash2 className="h-4 w-4" aria-hidden="true" />Tirtir</Button></div>}
        </article>)}
      </div>
      {(rules.data?.total ?? 0) > PAGE_SIZE && <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Hore</Button><p className="text-sm text-muted-foreground">Bogga {page + 1}</p><Button variant="outline" disabled={(page + 1) * PAGE_SIZE >= (rules.data?.total ?? 0)} onClick={() => setPage((value) => value + 1)}>Xiga</Button></div>}
      {canManage && <>
        <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !save.isPending) setEditing(null); }}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{editing?.id ? "Wax ka beddel xeerka" : "Ku dar Xeer Cusub"}</DialogTitle><DialogDescription>Qor cinwaanka iyo faahfaahinta. Dhammaan shaqaaluhu way akhrin karaan xeerkan.</DialogDescription></DialogHeader>
            <label className="block space-y-2 text-sm font-semibold"><span>Cinwaanka xeerka</span><Input maxLength={RULE_TITLE_MAX} value={editing?.draft.title ?? ""} onChange={(event) => setEditing((current) => current ? { ...current, draft: { ...current.draft, title: event.target.value } } : null)} /></label>
            <label className="block space-y-2 text-sm font-semibold"><span>Faahfaahinta xeerka</span><Textarea rows={8} maxLength={RULE_BODY_MAX} value={editing?.draft.body ?? ""} onChange={(event) => setEditing((current) => current ? { ...current, draft: { ...current.draft, body: event.target.value } } : null)} /></label>
            <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setEditing(null)}>Jooji</Button><Button disabled={save.isPending} className="gap-2" onClick={() => { if (editing) save.mutate(editing); }}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Kaydi Xeerka</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open && !remove.isPending) setDeleting(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Ma tirtirtaa xeerkan?</AlertDialogTitle><AlertDialogDescription>“{deleting?.title}” si joogto ah ayaa loo tirtirayaa.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={remove.isPending}>Jooji</AlertDialogCancel><AlertDialogAction disabled={remove.isPending} className="bg-destructive text-destructive-foreground" onClick={(event) => { event.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>Haa, tirtir</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      </>}
    </section>
  );
}
