import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Pencil, Plus, Save, Store, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { REGISTRY_COLUMNS } from "@/hooks/useFeatures";
import {
  AUDIENCES, AUDIENCE_LABEL, FEATURE_LEVEL_LABEL, MODULE_DESCRIPTION_MAX, MODULE_LABEL_MAX,
  accountOverride, featureAudiences, moduleKey, roleLevel, toLevel, validateModuleDraft,
  type Audience, type FeatureLevel, type PermissionRow, type RegistryRow,
} from "@/lib/features";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Switch } from "./ui/switch";
import { ShopsManager, type SectionToShop } from "./ShopsManager";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";
type ModuleDraft = { key: string | null; label: string; description: string };

/** Dejinta > Maamulka Awoodaha: Admin Guud's switches per role, per-account overrides and the custom section builder. */
export function PermissionManager({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const [account, setAccount] = useState("");
  const [moduleDraft, setModuleDraft] = useState<ModuleDraft | null>(null);
  const [removing, setRemoving] = useState<RegistryRow | null>(null);
  const [toShop, setToShop] = useState<SectionToShop | null>(null);
  const registry = useQuery({
    queryKey: ["features", "registry"],
    queryFn: async (): Promise<RegistryRow[]> => {
      const { data, error } = await supabase.from("feature_registry").select(REGISTRY_COLUMNS).order("created_at").order("key");
      if (error) throw error;
      return data ?? [];
    },
  });
  const permissions = useQuery({
    queryKey: ["features", "permissions"],
    queryFn: async (): Promise<PermissionRow[]> => {
      const { data, error } = await supabase.from("feature_permissions").select("feature_key, audience, subject, level").limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const accounts = useQuery({
    queryKey: ["features", "accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("user_id, full_name, branch_id").order("full_name").limit(500);
      if (error) throw error;
      return (data ?? []).filter((row) => row.user_id !== ctx.userId);
    },
  });
  const rows = registry.data ?? [];
  const saved = permissions.data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["features"] });
  const fail = (error: Error) => toast.error(error.message);

  const setLevel = useMutation({
    mutationFn: async (input: { key: string; audience: "manager" | "employee" | "account"; subject: string; level: FeatureLevel | null }) => {
      const { error } = input.level === null
        ? await supabase.from("feature_permissions").delete().eq("feature_key", input.key).eq("audience", input.audience).eq("subject", input.subject)
        : await supabase.from("feature_permissions").upsert({ feature_key: input.key, audience: input.audience, subject: input.subject, level: input.level }, { onConflict: "feature_key,audience,subject" });
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Awoodda waa la kaydiyay ✅"); },
    onError: fail,
  });
  const saveModule = useMutation({
    mutationFn: async (input: ModuleDraft) => {
      const result = validateModuleDraft(input.label, input.description);
      if (!result.ok) throw new Error(result.error);
      const { error } = input.key
        ? await supabase.from("feature_registry").update({ label: result.label, description: result.description }).eq("key", input.key)
        : await supabase.from("feature_registry").insert({ key: moduleKey(crypto.randomUUID()), label: result.label, description: result.description, is_custom: true, manager_default: "view", employee_default: "view" });
      if (error) throw error;
    },
    onSuccess: async () => { setModuleDraft(null); await refresh(); toast.success("Qaybta waa la kaydiyay ✅"); },
    onError: fail,
  });
  const hideModule = useMutation({
    mutationFn: async (row: RegistryRow) => {
      const { error } = await supabase.from("feature_registry").update({ hidden: !row.hidden }).eq("key", row.key);
      if (error) throw error;
      return !row.hidden;
    },
    onSuccess: async (hidden) => { await refresh(); toast.success(hidden ? "Qaybta waa la qariyay." : "Qaybta waa la soo muujiyay."); },
    onError: fail,
  });
  const removeModule = useMutation({
    mutationFn: async (row: RegistryRow) => {
      const { error } = await supabase.from("feature_registry").delete().eq("key", row.key);
      if (error) throw error;
    },
    onSuccess: async () => { setRemoving(null); await refresh(); toast.success("Qaybta waa la saaray."); },
    onError: fail,
  });

  if (!ctx.isMainAdmin) return null;
  const chosen = accounts.data?.find((row) => row.user_id === account);
  const chosenAudience: Audience = chosen?.branch_id ? "employee" : "manager";
  const accountLabel = (row: { full_name: string; branch_id: string | null }) => `${row.branch_id ? ctx.branches.find((b) => b.id === row.branch_id)?.name ?? "Meherad" : AUDIENCE_LABEL.manager} • ${row.full_name || "Akoon"}`;
  const busy = setLevel.isPending;

  const roleControl = (row: RegistryRow, audience: Audience) => {
    const level = roleLevel(row, audience, saved);
    const fallback = toLevel(audience === "manager" ? row.manager_default : row.employee_default);
    const name = `${row.label} — ${AUDIENCE_LABEL[audience]}`;
    return (
      <div key={audience} className="space-y-1.5 rounded-lg border border-border p-2.5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <span className="text-xs font-semibold text-foreground">{AUDIENCE_LABEL[audience]}</span>
          <span className="flex items-center gap-1.5 text-xs font-bold">{level === "off" ? "OFF" : "ON"}
            <Switch aria-label={name} checked={level !== "off"} disabled={busy} onCheckedChange={(on) => setLevel.mutate({ key: row.key, audience, subject: "", level: on ? (fallback === "off" ? "view" : fallback) : "off" })} />
          </span>
        </div>
        {level !== "off" && (
          <select aria-label={`Heerka ${name}`} className={selectClass} value={level} disabled={busy} onChange={(e) => setLevel.mutate({ key: row.key, audience, subject: "", level: toLevel(e.target.value) })}>
            <option value="view">{FEATURE_LEVEL_LABEL.view}</option>
            <option value="full">{FEATURE_LEVEL_LABEL.full}</option>
          </select>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="permission-manager">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground"><KeyRound className="h-5 w-5 text-income" aria-hidden="true" />Maamulka Awoodaha</h2>
        <p className="mt-1 text-sm text-muted-foreground">Awoodda Buuxda ee Admin-ka Guud: Admin Guud mar walba wax walba wuu arkaa wuuna beddeli karaa — lama xaddidi karo, lamana xidhi karo. Isbeddelladu isla markiiba ayay ka muuqdaan shaashadaha kale.</p>
      </div>
      {(registry.isError || permissions.isError) && <p role="alert" className="text-sm text-destructive">Awoodaha lama soo dejin karin. Mar kale fur Dejinta.</p>}

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-foreground">Awoodaha Doorarka</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {rows.map((row) => {
            const audiences = featureAudiences(row.key);
            return (
              <li key={row.key} className="space-y-2 rounded-xl border border-border bg-background p-3" data-feature={row.key}>
                <p className="break-words text-sm font-bold text-foreground">{row.label}{row.is_custom ? <span className="ml-1.5 text-[11px] font-medium text-muted-foreground">• Qayb gaar ah{row.hidden ? " • La qariyay" : ""}</span> : null}</p>
                {audiences.length === 0
                  ? <p className="text-xs text-muted-foreground">Admin Guud oo keliya, furaha sirta ah kadib.</p>
                  : <div className={`grid gap-2 ${audiences.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>{AUDIENCES.filter((a) => audiences.includes(a)).map((a) => roleControl(row, a))}</div>}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold text-foreground">Awood Gaar ah oo Akoon</h3>
        <p className="text-xs text-muted-foreground">Dooro akoon meherad ama Maamulaha Shaqada si aad awood ka duwan doorkiisa u siiso. Shaqaaluhu taleefanka meheradda ayay wadaagaan, sidaas darteed awooddu waxay ku xidhan tahay akoonka.</p>
        <select aria-label="Dooro akoonka" className={selectClass} value={account} onChange={(e) => setAccount(e.target.value)}>
          <option value="">— Dooro akoon —</option>
          {accounts.data?.map((row) => <option key={row.user_id} value={row.user_id}>{accountLabel(row)}</option>)}
        </select>
        {chosen && (
          <ul className="grid gap-2 sm:grid-cols-2" data-testid="account-overrides">
            {rows.filter((row) => featureAudiences(row.key).includes(chosenAudience)).map((row) => {
              const override = accountOverride(row.key, chosen.user_id, saved);
              return (
                <li key={row.key} className="space-y-1 rounded-lg border border-border bg-background p-2.5">
                  <label className="block space-y-1 text-xs font-semibold text-foreground"><span className="break-words">{row.label}</span>
                    <select className={selectClass} value={override ?? "role"} disabled={busy} onChange={(e) => setLevel.mutate({ key: row.key, audience: "account", subject: chosen.user_id, level: e.target.value === "role" ? null : toLevel(e.target.value) })}>
                      <option value="role">Sida doorka ({FEATURE_LEVEL_LABEL[roleLevel(row, chosenAudience, saved)]})</option>
                      <option value="off">{FEATURE_LEVEL_LABEL.off}</option>
                      <option value="view">{FEATURE_LEVEL_LABEL.view}</option>
                      <option value="full">{FEATURE_LEVEL_LABEL.full}</option>
                    </select>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ShopsManager currencyCode={ctx.currencyCode} fromSection={toShop} />

      <div className="space-y-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <h3 className="text-sm font-bold text-foreground">Qaybaha Xogta ee Gaarka ah (Qoraallo keliya)</h3>
          <Button size="sm" className="gap-1.5" onClick={() => setModuleDraft({ key: null, label: "", description: "" })}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Qayb Cusub</Button>
        </div>
        <p className="text-xs text-muted-foreground">Qaybtani waa bog qoraallo oo keliya — ma aha Meherad, mana laha akoon, Cashier ama Clock-In. Meherad dhab ah ku dar "Ku dar Meherad Cusub" ee kore, ama qayb hore u jirtay ku beddel "Ka dhig Meherad".</p>
        {rows.filter((row) => row.is_custom).length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Weli qayb gaar ah lama samayn. Qayb kasta oo aad ku darto si toos ah ayay ugu biirtaa liiska awoodaha ee kore.</p>}
        <ul className="space-y-2" data-testid="custom-modules">
          {rows.filter((row) => row.is_custom).map((row) => (
            <li key={row.key} className="space-y-2 rounded-xl border border-border bg-background p-3">
              <p className="break-words text-sm font-bold text-foreground">{row.label}{row.hidden ? " (La qariyay)" : ""}</p>
              {row.description && <p className="break-words text-xs text-muted-foreground">{row.description}</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="gap-1.5" onClick={() => setToShop({ key: row.key, label: row.label })}><Store className="h-3.5 w-3.5" aria-hidden="true" />Ka dhig Meherad</Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setModuleDraft({ key: row.key, label: row.label, description: row.description })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Wax ka beddel</Button>
                <Button size="sm" variant="outline" className="gap-1.5" disabled={hideModule.isPending} onClick={() => hideModule.mutate(row)}>{row.hidden ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}{row.hidden ? "Muuji" : "Qari"}</Button>
                <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" onClick={() => setRemoving(row)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Ka saar</Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <Dialog open={moduleDraft !== null} onOpenChange={(open) => { if (!open && !saveModule.isPending) setModuleDraft(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>{moduleDraft?.key ? "Wax ka beddel Qaybta" : "Ku dar Qayb Cusub"}</DialogTitle><DialogDescription>Qaybtu waa bog qoraallo oo ka muuqda dashboard-yada "Qaybaha Ganacsiga"; ma aha Meherad. Awooddeeda waxaad ka maamulaysaa liiska awoodaha.</DialogDescription></DialogHeader>
          {moduleDraft && <fieldset disabled={saveModule.isPending} className="space-y-3">
            <label className="block space-y-1 text-sm font-semibold"><span>Magaca Qaybta</span><Input maxLength={MODULE_LABEL_MAX} value={moduleDraft.label} onChange={(e) => setModuleDraft({ ...moduleDraft, label: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-semibold"><span>Sharaxaad (ikhtiyaari)</span><Textarea rows={3} maxLength={MODULE_DESCRIPTION_MAX} value={moduleDraft.description} onChange={(e) => setModuleDraft({ ...moduleDraft, description: e.target.value })} /></label>
          </fieldset>}
          <DialogFooter className="gap-2"><Button variant="outline" disabled={saveModule.isPending} onClick={() => setModuleDraft(null)}>Jooji</Button><Button className="gap-2" disabled={saveModule.isPending} onClick={() => { if (moduleDraft) saveModule.mutate(moduleDraft); }}><Save className="h-4 w-4" aria-hidden="true" />Kaydi Qaybta</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={removing !== null} onOpenChange={(open) => { if (!open && !removeModule.isPending) setRemoving(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] rounded-lg">
          <DialogHeader><DialogTitle>Ka saar "{removing?.label}"?</DialogTitle><DialogDescription>Qaybta, xogta ku jirta iyo awoodaheeda oo dhan waa la tirtirayaa, dibna looma soo celin karo. Haddii aad rabto inaad ku meel gaar ahaan qariso, isticmaal "Qari".</DialogDescription></DialogHeader>
          <DialogFooter className="gap-2"><Button variant="outline" disabled={removeModule.isPending} onClick={() => setRemoving(null)}>Jooji</Button><Button className="bg-expense text-expense-foreground hover:bg-expense/90" disabled={removeModule.isPending} onClick={() => { if (removing) removeModule.mutate(removing); }}>Haa, Ka saar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
