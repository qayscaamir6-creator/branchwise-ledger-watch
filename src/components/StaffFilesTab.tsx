import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, IdCard, Loader2, MessageSquare, Pencil, Phone, Plus, Save, Search, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { UserContextDto } from "@/lib/accounting.functions";
import { formatMoney } from "@/lib/format";
import { staffShift, teamLabel } from "@/lib/shift-enforcement";
import { callHref, canAccessStaffFiles, documentFileError, documentPath, formatStartDate, isPdfPath, STAFF_DOCS, STAFF_DOCS_BUCKET, STAFF_ADDRESS_MAX, STAFF_NAME_MAX, STAFF_PHONE_MAX, validateStaffFileDraft, whatsappHref, type StaffDoc, type StaffDocColumn, type StaffFileDraft } from "@/lib/staff-files";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

const PAGE_SIZE = 20;
type StaffFile = Tables<"staff_members"> & { profile: Tables<"staff_profiles"> | null };
type Paths = Record<StaffDocColumn, string | null>;
type Editor = { id: string; isNew: boolean; draft: StaffFileDraft; paths: Paths; oldPaths: Paths; files: Partial<Record<StaffDocColumn, File>> };
const emptyPaths: Paths = { photo_path: null, id_photo_path: null, guarantor_doc_path: null };
const selectClass = "h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground";

/** Signed URL reads use the caller's session: storage policies refuse shop accounts. */
function StaffDocument({ path, label, userId, compact = false }: { path: string; label: string; userId: string; compact?: boolean }) {
  const url = useQuery({
    queryKey: ["staff-document", userId, path],
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(STAFF_DOCS_BUCKET).createSignedUrl(path, 300);
      if (error) throw error;
      return data.signedUrl;
    },
    staleTime: 240_000,
    gcTime: 0,
  });
  if (url.isPending) return <span className="flex h-16 items-center justify-center text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /></span>;
  if (url.isError) return <div className="text-xs text-destructive"><p>Faylka lama furin.</p><Button variant="ghost" size="sm" onClick={() => void url.refetch()}>Isku day mar kale</Button></div>;
  if (compact) return <img src={url.data} alt={label} width={56} height={56} loading="lazy" className="h-14 w-14 rounded-xl object-cover" />;
  return <a href={url.data} target="_blank" rel="noopener noreferrer" className="block space-y-2 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
    {isPdfPath(path) ? <div className="flex h-28 items-center justify-center gap-2 rounded-lg bg-muted text-muted-foreground"><FileText className="h-8 w-8" aria-hidden="true" /><span>PDF</span></div> : <img src={url.data} alt={label} width={300} height={180} loading="lazy" className="h-36 w-full rounded-lg bg-muted object-contain" />}
    <p className="text-center text-xs font-semibold text-primary">Fur {label}</p>
  </a>;
}

function ContactLinks({ phone }: { phone: string }) {
  const call = callHref(phone);
  const whatsapp = whatsappHref(phone);
  return <div className="flex flex-wrap gap-2">
    {call && <a href={call} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-semibold text-foreground"><Phone className="h-3.5 w-3.5" aria-hidden="true" />Wac</a>}
    {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-income bg-income-soft px-3 text-xs font-semibold text-income"><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />WhatsApp</a>}
  </div>;
}

export function StaffFilesTab({ ctx, actions }: { ctx: UserContextDto; actions?: ReactNode }) {
  const queryClient = useQueryClient();
  const allowed = canAccessStaffFiles(ctx.role, ctx.isMainAdmin);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<StaffFile | null>(null);
  const [editing, setEditing] = useState<Editor | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const staff = useQuery({
    queryKey: ["staff-files", ctx.userId, search, page],
    enabled: allowed,
    queryFn: async () => {
      let request = supabase.from("staff_members").select("id, branch_id, full_name, shift, active, created_at", { count: "exact" }).order("full_name").order("id");
      if (search.trim()) request = request.ilike("full_name", `%${search.trim().replace(/[%_]/g, "")}%`);
      const { data, error, count } = await request.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error) throw error;
      const members = data ?? [];
      if (!members.length) return { rows: [] as StaffFile[], total: count ?? 0 };
      const profiles = await supabase.from("staff_profiles").select("*").in("staff_id", members.map((member) => member.id));
      if (profiles.error) throw profiles.error;
      const profileMap = new Map((profiles.data ?? []).map((profile) => [profile.staff_id, profile]));
      return { rows: members.map((member) => ({ ...member, profile: profileMap.get(member.id) ?? null })), total: count ?? 0 };
    },
  });
  const startEditor = (member: StaffFile | null) => {
    const profile = member?.profile;
    const paths: Paths = { photo_path: profile?.photo_path ?? null, id_photo_path: profile?.id_photo_path ?? null, guarantor_doc_path: profile?.guarantor_doc_path ?? null };
    setFileError(null);
    setViewing(null);
    setEditing({
      id: member?.id ?? crypto.randomUUID(), isNew: !member,
      draft: { fullName: member?.full_name ?? "", branchId: member?.branch_id ?? "", shift: staffShift(member?.shift ?? "day"), phone: profile?.phone ?? "", monthlySalary: String(profile?.monthly_salary ?? ""), homeAddress: profile?.home_address ?? "", guarantorName: profile?.guarantor_name ?? "", guarantorPhone: profile?.guarantor_phone ?? "", startDate: profile?.start_date ?? "" },
      paths, oldPaths: { ...paths }, files: {},
    });
  };
  const save = useMutation({
    mutationFn: async (input: Editor) => {
      if (!allowed) throw new Error("Ma lihid oggolaanshaha faylasha shaqaalaha.");
      const result = validateStaffFileDraft(input.draft);
      if (!result.ok) throw new Error(result.error);
      const paths = { ...input.paths };
      const uploaded: string[] = [];
      try {
        for (const doc of STAFF_DOCS) {
          const file = input.files[doc.column];
          if (!file) continue;
          const errorText = documentFileError(doc, file);
          if (errorText) throw new Error(errorText);
          const path = documentPath(input.id, doc.kind, file.name, crypto.randomUUID());
          const { error } = await supabase.storage.from(STAFF_DOCS_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
          if (error) throw new Error(`${doc.label}: faylka lama soo gelin. Mar kale isku day.`);
          uploaded.push(path);
          paths[doc.column] = path;
        }
        const value = result.value;
        const { error } = await supabase.rpc("save_staff_file", { _staff_id: input.id, _full_name: value.fullName, _branch_id: value.branchId, _shift: value.shift, _profile: { phone: value.phone, monthly_salary: value.monthlySalary, home_address: value.homeAddress, guarantor_name: value.guarantorName, guarantor_phone: value.guarantorPhone, start_date: value.startDate, ...paths } });
        if (error) throw error;
      } catch (error) {
        if (uploaded.length) await supabase.storage.from(STAFF_DOCS_BUCKET).remove(uploaded);
        throw error;
      }
      const replaced = STAFF_DOCS.flatMap((doc) => { const old = input.oldPaths[doc.column]; return old && old !== paths[doc.column] ? [old] : []; });
      if (replaced.length) {
        const { error } = await supabase.storage.from(STAFF_DOCS_BUCKET).remove(replaced);
        if (error) toast.warning("Faylka cusub waa la kaydiyay; nuqulkii hore weli wuxuu ku jiraa kaydka gaarka ah.");
      }
    },
    onSuccess: async () => {
      setEditing(null);
      setPage(0);
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["staff-files"] }), queryClient.invalidateQueries({ queryKey: ["staff"] }), queryClient.invalidateQueries({ queryKey: ["audit-log"] })]);
      toast.success("Faylka shaqaalaha waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  const setDraft = (patch: Partial<StaffFileDraft>) => setEditing((current) => current ? { ...current, draft: { ...current.draft, ...patch } } : null);
  const chooseFile = (doc: StaffDoc, file: File | undefined) => {
    if (!file) return;
    const error = documentFileError(doc, file);
    setFileError(error);
    if (!error) setEditing((current) => current ? { ...current, files: { ...current.files, [doc.column]: file } } : null);
  };
  if (!allowed) return null;
  const branch = (id: string) => ctx.branches.find((item) => item.id === id);
  return <section className="space-y-4" data-theme="staff" data-testid="staff-files">
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-income-soft p-3 text-income"><IdCard className="h-6 w-6" aria-hidden="true" /></span><h2 className="text-xl font-bold text-foreground">Faylasha Shaqaalaha</h2></div>
      <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Xog gaar ah: Admin Guud oo keliya ayaa arki kara, furihiisa sirta ah kadib. Maamulaha Shaqada iyo shaqaaluhu ma arkaan faylashan.</p>
      <div className="flex flex-wrap gap-2"><Button className="dashboard-action gap-2" onClick={() => startEditor(null)}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Shaqaale Cusub</Button>{actions}</div>
    </div>
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input className="h-11 pl-9" aria-label="Raadi shaqaalaha" placeholder="Raadi magaca shaqaalaha…" value={search} onChange={(event) => { setPage(0); setSearch(event.target.value); }} /></div>
    {staff.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Faylasha waa la soo dejinayaa…</p>}
    {staff.isError && <div role="alert" className="space-y-2 text-sm text-destructive"><p>Faylasha lama soo dejin karin.</p><Button variant="outline" onClick={() => void staff.refetch()}>Mar kale isku day</Button></div>}
    {staff.isSuccess && !staff.data.rows.length && <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">{search ? "Magacaas lama helin." : "Weli shaqaale lama darin. Taabo Ku dar Shaqaale Cusub si aad u bilowdo."}</p>}
    <ul className="grid gap-3 sm:grid-cols-2">
      {staff.data?.rows.map((member) => <li key={member.id} className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3"><div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">{member.profile?.photo_path ? <StaffDocument path={member.profile.photo_path} label={`Sawirka ${member.full_name}`} userId={ctx.userId} compact /> : <UserRound className="h-6 w-6" aria-hidden="true" />}</div><div className="min-w-0"><h3 className="break-words font-bold text-foreground">{member.full_name}</h3><p className="break-words text-xs text-muted-foreground">{branch(member.branch_id)?.name ?? "Meherad"} • {member.shift === "night" ? "Team-ka Habeenka" : "Team-ka Maalinta"}</p>{!member.active && <p className="text-xs font-semibold text-destructive">Shaqaale la joojiyay</p>}</div></div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm"><span className="text-muted-foreground">Taleefanka: <span className="text-foreground">{member.profile?.phone || "—"}</span></span><span className="text-muted-foreground">Mushaharka: <span className="font-semibold text-foreground">{member.profile ? formatMoney(member.profile.monthly_salary, ctx.currencyCode) : "—"}</span></span></div>
        {member.profile?.phone && <ContactLinks phone={member.profile.phone} />}
        <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button variant="outline" size="sm" className="gap-1.5" onClick={() => setViewing(member)}><FileText className="h-4 w-4" aria-hidden="true" />Eeg Faylka</Button><Button variant="outline" size="sm" className="gap-1.5" onClick={() => startEditor(member)}><Pencil className="h-4 w-4" aria-hidden="true" />Wax ka beddel</Button></div>
      </li>)}
    </ul>
    {(staff.data?.total ?? 0) > PAGE_SIZE && <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Hore</Button><p className="text-sm text-muted-foreground">Bogga {page + 1}</p><Button variant="outline" disabled={(page + 1) * PAGE_SIZE >= (staff.data?.total ?? 0)} onClick={() => setPage((value) => value + 1)}>Xiga</Button></div>}
    <Dialog open={viewing !== null} onOpenChange={(open) => { if (!open) setViewing(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{viewing?.full_name}</DialogTitle><DialogDescription>Faylka shaqaalaha — xogta shaqsiga, shaqada iyo damiinka.</DialogDescription></DialogHeader>
      {viewing && <>
        <dl className="grid gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
          {[["Meheradda", branch(viewing.branch_id)?.name], ["Kooxda", teamLabel(staffShift(viewing.shift), viewing.shift === "night" ? branch(viewing.branch_id)?.night_shift_start_time : branch(viewing.branch_id)?.shift_start_time)], ["Taleefanka", viewing.profile?.phone], ["Mushaharka Bishii", viewing.profile ? formatMoney(viewing.profile.monthly_salary, ctx.currencyCode) : "—"], ["Xaafadda", viewing.profile?.home_address], ["Taariikhda Bilowga", formatStartDate(viewing.profile?.start_date ?? null)], ["Magaca Damiinka", viewing.profile?.guarantor_name], ["Taleefanka Damiinka", viewing.profile?.guarantor_phone]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold text-foreground">{value || "—"}</dd></div>)}
        </dl>
        {viewing.profile?.phone && <ContactLinks phone={viewing.profile.phone} />}
        <div className="grid gap-3 sm:grid-cols-3">{STAFF_DOCS.map((doc) => { const path = viewing.profile?.[doc.column]; return <div key={doc.column} className="space-y-2 rounded-xl border border-border p-3"><h3 className="text-sm font-semibold">{doc.label}</h3>{path ? <StaffDocument path={path} label={doc.label} userId={ctx.userId} /> : <p className="py-8 text-center text-xs text-muted-foreground">Lama soo gelin</p>}</div>; })}</div>
        <DialogFooter><Button className="gap-2" onClick={() => startEditor(viewing)}><Pencil className="h-4 w-4" aria-hidden="true" />Wax ka beddel</Button></DialogFooter>
      </>}
    </DialogContent></Dialog>
    <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !save.isPending) { setEditing(null); setFileError(null); } }}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing?.isNew ? "Ku dar Shaqaale Cusub" : "Wax ka beddel faylka shaqaalaha"}</DialogTitle><DialogDescription>Magaca iyo meheradda waa lama huraan. Sawirrada iyo dukumentiyada si gaar ah ayaa loo kaydiyaa (ugu badnaan 10MB faylkiiba).</DialogDescription></DialogHeader>
      {editing && <fieldset disabled={save.isPending} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-semibold"><span>Magaca oo Buuxa</span><Input maxLength={STAFF_NAME_MAX} value={editing.draft.fullName} onChange={(event) => setDraft({ fullName: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Taleefanka</span><Input type="tel" maxLength={STAFF_PHONE_MAX} placeholder="+252…" value={editing.draft.phone} onChange={(event) => setDraft({ phone: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Meheradda</span><select className={selectClass} value={editing.draft.branchId} onChange={(event) => setDraft({ branchId: event.target.value })}><option value="">Dooro meheradda</option>{ctx.branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Kooxda Shaqada</span><select className={selectClass} value={editing.draft.shift} onChange={(event) => setDraft({ shift: staffShift(event.target.value) })}><option value="day">{teamLabel("day", branch(editing.draft.branchId)?.shift_start_time)}</option><option value="night">{teamLabel("night", branch(editing.draft.branchId)?.night_shift_start_time)}</option></select></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Mushaharka Bishii ($)</span><Input type="number" min="0" step="0.01" value={editing.draft.monthlySalary} onChange={(event) => setDraft({ monthlySalary: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Taariikhda Bilowga</span><Input type="date" value={editing.draft.startDate} onChange={(event) => setDraft({ startDate: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold sm:col-span-2"><span>Xaafadda</span><Input maxLength={STAFF_ADDRESS_MAX} value={editing.draft.homeAddress} onChange={(event) => setDraft({ homeAddress: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Magaca Damiinka</span><Input maxLength={STAFF_NAME_MAX} value={editing.draft.guarantorName} onChange={(event) => setDraft({ guarantorName: event.target.value })} /></label>
          <label className="space-y-1.5 text-sm font-semibold"><span>Taleefanka Damiinka</span><Input type="tel" maxLength={STAFF_PHONE_MAX} value={editing.draft.guarantorPhone} onChange={(event) => setDraft({ guarantorPhone: event.target.value })} /></label>
        </div>
        <div className="space-y-3 border-t border-border pt-4"><h3 className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-income" aria-hidden="true" />Sawirrada &amp; Dukumentiyada Gaarka ah</h3>
          {STAFF_DOCS.map((doc) => <div key={doc.column} className="space-y-2 rounded-xl border border-border p-3">
            <label className="block space-y-2 text-sm font-semibold"><span>{doc.label}</span><Input type="file" accept={doc.allowPdf ? "image/*,application/pdf" : "image/*"} onChange={(event) => { chooseFile(doc, event.target.files?.[0]); event.target.value = ""; }} /></label>
            {editing.files[doc.column] ? <p className="break-words text-xs text-income">La doortay: {editing.files[doc.column]?.name}</p> : editing.paths[doc.column] ? <p className="text-xs text-muted-foreground">Fayl hore ayaa kaydsan. Doorashada fayl cusub ayaa beddelaysa markaad kaydiso.</p> : <p className="text-xs text-muted-foreground">{doc.allowPdf ? "Sawir ama PDF" : "Sawir"} • Ugu badnaan 10MB</p>}
            {(editing.files[doc.column] || editing.paths[doc.column]) && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setEditing((current) => { if (!current) return null; const files = { ...current.files }; delete files[doc.column]; return { ...current, files, paths: { ...current.paths, [doc.column]: null } }; })}>Ka saar {doc.label}</Button>}
          </div>)}
          {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
        </div>
      </fieldset>}
      <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setEditing(null)}>Jooji</Button><Button disabled={save.isPending} className="gap-2" onClick={() => { if (editing) save.mutate(editing); }}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}Kaydi Faylka Shaqaalaha</Button></DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
