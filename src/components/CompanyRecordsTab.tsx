import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Lock, Pencil, Plus, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import {
  RECORD_FIELDS_MAX,
  RECORD_TITLE_MAX,
  parseRecordFields,
  recordMatches,
  validateRecordDraft,
  type RecordDraft,
  type RecordField,
} from "@/lib/company-records";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface CompanyRecord extends RecordDraft {
  id: string;
  updatedAt: string;
}

const emptyDraft: RecordDraft = { title: "", body: "", fields: [] };
const QUERY_KEY = "company-records";

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Mogadishu" }).format(new Date(iso));
}

export const COMPANY_RECORDS_QUERY_KEY = "company-records";

export function CompanyRecordsTab({ ctx, actions }: { ctx: UserContextDto; actions?: ReactNode }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ id: string | null; draft: RecordDraft } | null>(null);
  const [deleting, setDeleting] = useState<CompanyRecord | null>(null);
  const [search, setSearch] = useState("");

  const records = useQuery({
    queryKey: [QUERY_KEY, ctx.userId],
    queryFn: async (): Promise<CompanyRecord[]> => {
      const { data, error } = await supabase
        .from("company_records")
        .select("id, title, body, fields, updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.id, title: row.title, body: row.body, fields: parseRecordFields(row.fields), updatedAt: row.updated_at }));
    },
  });

  const save = useMutation({
    mutationFn: async (input: { id: string | null; record: RecordDraft }) => {
      const payload = { title: input.record.title, body: input.record.body, fields: input.record.fields.map((f) => ({ label: f.label, value: f.value })) };
      const request = input.id
        ? supabase.from("company_records").update(payload).eq("id", input.id).select("id")
        : supabase.from("company_records").insert(payload).select("id");
      const { data, error } = await request;
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Xogta lama kaydin. Mar kale isku day.");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
      setEditing(null);
      toast.success("Xogta waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("company_records").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("Xogta lama tirtirin. Mar kale isku day.");
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
      setDeleting(null);
      toast.success("Xogta waa la tirtiray.");
    },
    onError: (error) => toast.error(error.message),
  });

  const visible = useMemo(() => (records.data ?? []).filter((record) => recordMatches(record, search)), [records.data, search]);

  const setDraft = (change: (draft: RecordDraft) => RecordDraft) =>
    setEditing((current) => (current ? { ...current, draft: change(current.draft) } : current));
  const setField = (index: number, patch: Partial<RecordField>) =>
    setDraft((draft) => ({ ...draft, fields: draft.fields.map((field, i) => (i === index ? { ...field, ...patch } : field)) }));

  const submit = () => {
    if (!editing) return;
    const result = validateRecordDraft(editing.draft);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    save.mutate({ id: editing.id, record: result.record });
  };

  return (
    <section className="space-y-4" data-theme="records" data-testid="company-records">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-foreground">XISAABTA SHIRKADA</h2>
          <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Qaybtan adiga oo keliya (Admin Guud) ayaa arki kara. Xog kasta si toos ah ayaa loogu kaydiyaa kaydka shirkadda.
          </p>
        </div>
        <Button className="dashboard-action h-11 gap-2 font-bold" onClick={() => setEditing({ id: null, draft: emptyDraft })}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Xog Cusub
        </Button>
        {actions && <div className="col-span-2 flex flex-wrap gap-2 border-t border-border pt-3">{actions}</div>}
      </div>

      {(records.data?.length ?? 0) > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Raadi xogta" placeholder="Raadi xogta..." value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-9" />
        </div>
      )}

      {records.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Xogta waa la soo dejinayaa...</p>}
      {records.isError && <p role="alert" className="text-sm text-destructive">Xogta lama soo dejin karin. Mar kale fur qaybtan.</p>}
      {records.isSuccess && records.data.length === 0 && (
        <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          Weli xog ma jirto. Taabo “Xog Cusub” si aad u bilowdo.
        </p>
      )}
      {records.isSuccess && records.data.length > 0 && visible.length === 0 && (
        <p className="text-sm text-muted-foreground">Wax u dhigma raadintaada lama helin.</p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {visible.map((record) => (
          <li key={record.id} className="flex flex-col gap-3 rounded-2xl border border-border border-l-4 border-l-section-records bg-card p-4 shadow-sm" data-testid="company-record">
            <div className="min-w-0">
              <h3 className="break-words text-base font-bold text-foreground">{record.title}</h3>
              <p className="text-xs text-muted-foreground">La cusboonaysiiyay {formatWhen(record.updatedAt)}</p>
            </div>
            {record.body && <p className="whitespace-pre-wrap break-words text-sm text-foreground">{record.body}</p>}
            {record.fields.length > 0 && (
              <dl className="divide-y divide-border rounded-xl border border-border text-sm">
                {record.fields.map((field, index) => (
                  <div key={index} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2 px-3 py-2">
                    <dt className="break-words font-semibold text-muted-foreground">{field.label}</dt>
                    <dd className="whitespace-pre-wrap break-words text-foreground">{field.value || "—"}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="mt-auto flex gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing({ id: record.id, draft: { title: record.title, body: record.body, fields: record.fields } })}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Wax ka beddel
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setDeleting(record)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Tirtir
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !save.isPending) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-theme="records">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Wax ka beddel xogta" : "Xog cusub"}</DialogTitle>
            <DialogDescription>Geli cinwaan, qoraal, iyo qaybo adiga kuu gaar ah haddii aad u baahato.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <label className="block space-y-1.5 text-sm font-semibold text-foreground">
                <span>Cinwaanka</span>
                <Input value={editing.draft.title} maxLength={RECORD_TITLE_MAX} onChange={(event) => setDraft((draft) => ({ ...draft, title: event.target.value }))} />
              </label>
              <label className="block space-y-1.5 text-sm font-semibold text-foreground">
                <span>Qoraalka</span>
                <Textarea rows={6} value={editing.draft.body} onChange={(event) => setDraft((draft) => ({ ...draft, body: event.target.value }))} />
              </label>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-foreground">Qaybaha gaarka ah</p>
                {editing.draft.fields.map((field, index) => (
                  <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-xl border border-border p-2">
                    <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                      <Input aria-label={`Magaca qaybta ${index + 1}`} placeholder="Magaca (tusaale: Lacagta)" value={field.label} onChange={(event) => setField(index, { label: event.target.value })} />
                      <Input aria-label={`Qiimaha qaybta ${index + 1}`} placeholder="Qiimaha" value={field.value} onChange={(event) => setField(index, { value: event.target.value })} />
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Saar qaybta ${index + 1}`} onClick={() => setDraft((draft) => ({ ...draft, fields: draft.fields.filter((_, i) => i !== index) }))}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={editing.draft.fields.length >= RECORD_FIELDS_MAX} onClick={() => setDraft((draft) => ({ ...draft, fields: [...draft.fields, { label: "", value: "" }] }))}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Ku dar qayb
                </Button>
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={save.isPending} onClick={() => setEditing(null)}>Jooji</Button>
            <Button className="gap-2 bg-income text-income-foreground hover:bg-income/90" disabled={save.isPending} onClick={submit}>
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Kaydi Xogta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open && !remove.isPending) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ma tirtirtaa xogtan?</AlertDialogTitle>
            <AlertDialogDescription>“{deleting?.title}” si joogto ah ayaa loo tirtirayaa, dibna looma soo celin karo.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Jooji</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={remove.isPending} onClick={(event) => { event.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>
              Haa, tirtir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
