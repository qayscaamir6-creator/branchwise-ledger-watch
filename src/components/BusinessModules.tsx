import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff, LayoutGrid, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Features } from "@/hooks/useFeatures";
import { MODULE_ITEM_BODY_MAX, MODULE_ITEM_TITLE_MAX, type RegistryRow } from "@/lib/features";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

type Draft = { id: string | null; title: string; body: string };

/** Custom business sections Admin Guud created in Maamulka Awoodaha; each holds simple notes (title and text). */
export function BusinessModules({ features }: { features: Features }) {
  const [open, setOpen] = useState<RegistryRow | null>(null);
  if (features.modules.length === 0) return null;
  return (
    <section className="space-y-2" data-testid="business-modules">
      <h2 className="text-sm font-bold text-foreground">Qaybaha Ganacsiga</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {features.modules.map((module) => (
          <Button key={module.key} variant="outline" className="h-auto min-h-12 justify-start gap-2 whitespace-normal px-3 py-2 text-left" onClick={() => setOpen(module)}>
            {module.hidden ? <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" /> : <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span className="min-w-0 break-words text-sm font-semibold">{module.label}{module.hidden ? " (La qariyay)" : ""}</span>
          </Button>
        ))}
      </div>
      <Dialog open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{open?.label}</DialogTitle>
            <DialogDescription>{open?.description || "Qayb ganacsi oo Admin Guud sameeyay."}</DialogDescription>
          </DialogHeader>
          {open && <ModuleItems module={open} canWrite={features.level(open.key) === "full"} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ModuleItems({ module, canWrite }: { module: RegistryRow; canWrite: boolean }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const items = useQuery({
    queryKey: ["module-items", module.key],
    queryFn: async () => {
      const { data, error } = await supabase.from("module_items").select("id, title, body, updated_at").eq("feature_key", module.key).order("created_at").order("id").limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["module-items", module.key] });
  const save = useMutation({
    mutationFn: async (input: Draft) => {
      const title = input.title.trim();
      if (!title) throw new Error("Qor cinwaanka.");
      const { error } = input.id
        ? await supabase.from("module_items").update({ title, body: input.body.trim() }).eq("id", input.id)
        : await supabase.from("module_items").insert({ feature_key: module.key, title, body: input.body.trim() });
      if (error) throw error;
    },
    onSuccess: async () => { setDraft(null); await refresh(); toast.success("Xogta waa la kaydiyay ✅"); },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("module_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Xogta waa la tirtiray."); },
    onError: (error) => toast.error(error.message),
  });
  return (
    <div className="space-y-3">
      {!canWrite && <p className="rounded-md bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">Aragti Keliya — qaybtan waad akhrin kartaa oo keliya.</p>}
      {items.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Waa la soo dejinayaa…</p>}
      {items.isError && <p role="alert" className="text-sm text-destructive">Xogta qaybtan lama soo dejin karin.</p>}
      {items.isSuccess && items.data.length === 0 && <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Weli waxba laguma qorin qaybtan.</p>}
      <ul className="space-y-2">
        {items.data?.map((item) => (
          <li key={item.id} className="space-y-1.5 rounded-xl border border-border bg-card p-3">
            <h3 className="break-words text-sm font-bold text-foreground">{item.title}</h3>
            {item.body && <p className="whitespace-pre-wrap break-words text-sm text-foreground">{item.body}</p>}
            {<div className="flex gap-2"><Button size="sm" variant="outline" className="gap-1.5" disabled={!canWrite} onClick={() => setDraft({ id: item.id, title: item.title, body: item.body })}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />Wax ka beddel</Button><Button size="sm" variant="ghost" className="gap-1.5 text-destructive" disabled={!canWrite || remove.isPending} onClick={() => remove.mutate(item.id)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Tirtir</Button></div>}
          </li>
        ))}
      </ul>
      {(canWrite && draft ? (
        <fieldset disabled={save.isPending} className="space-y-2 rounded-xl border border-border p-3">
          <label className="block space-y-1 text-sm font-semibold"><span>Cinwaanka</span><Input maxLength={MODULE_ITEM_TITLE_MAX} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-semibold"><span>Faahfaahinta</span><Textarea rows={4} maxLength={MODULE_ITEM_BODY_MAX} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
          <div className="flex gap-2"><Button className="gap-2" onClick={() => save.mutate(draft)}><Save className="h-4 w-4" aria-hidden="true" />Kaydi</Button><Button variant="outline" onClick={() => setDraft(null)}>Jooji</Button></div>
        </fieldset>
      ) : (
        <Button className="gap-2" disabled={!canWrite} onClick={() => setDraft({ id: null, title: "", body: "" })}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Xog Cusub</Button>
      ))}
    </div>
  );
}
