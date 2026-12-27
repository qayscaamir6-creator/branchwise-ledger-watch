import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, IdCard, Loader2, MessageSquare, Pencil, Phone, Plus, Printer, Save, Search, ShieldCheck, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import type { UserContextDto } from "@/lib/accounting.functions";
import { SHIFT_KEYS, SHIFT_KEY_LABEL, currentMonth, shiftKeyLabel, toShiftKey } from "@/lib/attendance";
import { formatMoney } from "@/lib/format";
import {
  CHECKLIST_ITEMS, EMPLOYMENT_STATUSES, EMPLOYMENT_STATUS_LABEL, JOB_TITLE_LABEL, STAFF_ADDRESS_MAX, STAFF_DOCS, STAFF_DOCS_BUCKET, STAFF_NAME_MAX, STAFF_PHONE_MAX,
  SUBMISSIONS_BUCKET, SUBMISSION_DOCS, SUBMISSION_INFO_FIELDS, SUBMISSION_STATUS_LABEL,
  callHref, canAccessStaffFiles, documentFileError, documentPath, formatStartDate, isPdfPath, netMonthlyPay, parseChecklist, parseSubmissionInfo, toEmploymentStatus, toSubmissionStatus,
  validateStaffFileDraft, whatsappHref, type StaffDoc, type StaffDocColumn, type StaffFileDraft,
} from "@/lib/staff-files";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

const PAGE_SIZE = 20;
type Submission = Tables<"staff_document_submissions">;
type StaffFile = Tables<"staff_members"> & { profile: Tables<"staff_profiles"> | null; accounts: string[]; submission: Submission | null };
type Paths = Record<StaffDocColumn, string | null>;
type Editor = { id: string; isNew: boolean; draft: Required<StaffFileDraft>; paths: Paths; oldPaths: Paths; files: Partial<Record<StaffDocColumn, File>> };
const selectClass = "h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground";
const MEMBER_COLUMNS = "id, branch_id, full_name, shift, active, created_at, preferred_shift";

/** Profiles, account assignments and employee submissions for a page of staff; every read is refused unless the files are unlocked. */
async function withDetails(members: Tables<"staff_members">[]): Promise<StaffFile[]> {
  if (!members.length) return [];
  const ids = members.map((member) => member.id);
  const [profiles, assignments, submissions] = await Promise.all([
    supabase.from("staff_profiles").select("*").in("staff_id", ids),
    supabase.from("staff_account_assignments").select("staff_id, branch_id").in("staff_id", ids),
    supabase.from("staff_document_submissions").select("*").in("staff_id", ids),
  ]);
  const failed = profiles.error ?? assignments.error ?? submissions.error;
  if (failed) throw failed;
  return members.map((member) => ({
    ...member,
    profile: profiles.data?.find((row) => row.staff_id === member.id) ?? null,
    accounts: (assignments.data ?? []).filter((row) => row.staff_id === member.id).map((row) => row.branch_id),
    submission: submissions.data?.find((row) => row.staff_id === member.id) ?? null,
  }));
}

/** Signed URL reads use the caller's session: storage policies refuse everyone but Admin Guud with the files unlocked. */
function StaffDocument({ bucket = STAFF_DOCS_BUCKET, path, label, userId, compact = false }: { bucket?: string; path: string; label: string; userId: string; compact?: boolean }) {
  const url = useQuery({
    queryKey: ["staff-document", userId, bucket, path],
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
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

function submittedDocs(submission: Submission | null): { kind: string; label: string; path: string }[] {
  const docs = submission?.documents && typeof submission.documents === "object" ? (submission.documents as Record<string, unknown>) : {};
  return SUBMISSION_DOCS.flatMap((doc) => { const path = docs[doc.kind]; return typeof path === "string" && path ? [{ kind: doc.kind, label: doc.label, path }] : []; });
}

/** Every detail of one file as label/value pairs; the full view and the printed sheet show the same list. */
function fileFacts(member: StaffFile, branchName: (id: string) => string, money: (n: number) => string, deduction: number): [string, string][] {
  const p = member.profile;
  return [
    ["Magaca oo Buuxa", member.full_name], ["Meheradda", branchName(member.branch_id)], ["Galinka", shiftKeyLabel(member.preferred_shift)],
    ["Shaqada", JOB_TITLE_LABEL[p?.job_title === "manager" ? "manager" : "employee"]], ["Xaaladda", EMPLOYMENT_STATUS_LABEL[toEmploymentStatus(p?.employment_status)]],
    ["Taleefanka", p?.phone ?? ""], ["Xaafadda / Degmada", p?.home_address ?? ""], ["Taariikhda Bilowga", formatStartDate(p?.start_date ?? null)],
    ["Magaca Damiinka", p?.guarantor_name ?? ""], ["Taleefanka Damiinka", p?.guarantor_phone ?? ""], ["Goobta Shaqada / Xiriirka Damiinka", p?.guarantor_relation ?? ""],
    ["Lambarka ZAAD / eDahab", p?.wallet_number ?? ""], ["Mushaharka Bishii", p ? money(Number(p.monthly_salary)) : ""], ["Commission (%)", p ? `${Number(p.commission_rate)}%` : ""], ["Gunno", p ? money(Number(p.allowance)) : ""],
    ["Akoonnada loo xilsaaray", member.accounts.map(branchName).join(", ")],
    ["Ganaaxa daahitaanka (bishan)", deduction > 0 ? `-${money(deduction)}` : money(0)],
    ["Mushaharka saafiga ah (bishan)", p ? money(netMonthlyPay(Number(p.monthly_salary), Number(p.allowance), deduction)) : ""],
  ];
}

/** A plain sheet outside the app shell that the browser prints or saves as PDF; it prints once its images have loaded. */
function PrintSheet({ member, facts, onDone }: { member: StaffFile; facts: [string, string][]; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const images = useQuery({
    queryKey: ["staff-print", member.id],
    gcTime: 0,
    queryFn: async () => {
      const wanted = [
        ...STAFF_DOCS.flatMap((doc) => { const path = member.profile?.[doc.column]; return path && !isPdfPath(path) ? [{ bucket: STAFF_DOCS_BUCKET, label: doc.label, path }] : []; }),
        ...submittedDocs(member.submission).filter((doc) => !isPdfPath(doc.path)).map((doc) => ({ bucket: SUBMISSIONS_BUCKET, label: `${doc.label} (shaqaaluhu soo diray)`, path: doc.path })),
      ];
      const signed = await Promise.all(wanted.map(async (doc) => ({ label: doc.label, url: (await supabase.storage.from(doc.bucket).createSignedUrl(doc.path, 300)).data?.signedUrl ?? "" })));
      return signed.filter((doc) => doc.url);
    },
  });
  useEffect(() => {
    if (!images.isFetched) return;
    let active = true;
    const finish = () => { document.body.classList.remove("printing-staff-file"); onDone(); };
    void Promise.all(Array.from(ref.current?.querySelectorAll("img") ?? []).map((img) => img.decode().catch(() => undefined))).then(() => {
      if (!active) return;
      document.body.classList.add("printing-staff-file");
      window.addEventListener("afterprint", finish, { once: true });
      window.print();
    });
    return () => { active = false; window.removeEventListener("afterprint", finish); document.body.classList.remove("printing-staff-file"); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images.isFetched]);
  const checklist = parseChecklist(member.profile?.verification_checklist);
  return createPortal(<div ref={ref} className="staff-print-sheet">
    <h1>SULDAAN SMART • Faylka Shaqaalaha</h1>
    <h2>{member.full_name}</h2>
    <table><tbody>{facts.map(([label, value]) => <tr key={label}><th>{label}</th><td>{value || "—"}</td></tr>)}
      {CHECKLIST_ITEMS.map((item) => <tr key={item.key}><th>{item.label}</th><td>{checklist[item.key] ? "Waa la hubiyay ✓" : "Lama hubin"}</td></tr>)}
      <tr><th>Xaaladda dukumiintiyada</th><td>{SUBMISSION_STATUS_LABEL[toSubmissionStatus(member.submission?.status)]}</td></tr>
    </tbody></table>
    {images.data?.map((doc) => <figure key={doc.url}><figcaption>{doc.label}</figcaption><img src={doc.url} alt={doc.label} /></figure>)}
  </div>, document.body);
}

export function StaffFilesTab({ ctx, actions }: { ctx: UserContextDto; actions?: ReactNode }) {
  const queryClient = useQueryClient();
  const allowed = canAccessStaffFiles(ctx.role, ctx.isMainAdmin);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [viewing, setViewing] = useState<StaffFile | null>(null);
  const [editing, setEditing] = useState<Editor | null>(null);
  const [printing, setPrinting] = useState<StaffFile | null>(null);
  const [rejecting, setRejecting] = useState<{ member: StaffFile; note: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const staff = useQuery({
    queryKey: ["staff-files", ctx.userId, "list", search, page],
    enabled: allowed,
    queryFn: async () => {
      let request = supabase.from("staff_members").select(MEMBER_COLUMNS, { count: "exact" }).order("full_name").order("id");
      if (search.trim()) request = request.ilike("full_name", `%${search.trim().replace(/[%_]/g, "")}%`);
      const { data, error, count } = await request.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error) throw error;
      return { rows: await withDetails(data ?? []), total: count ?? 0 };
    },
  });
  const pending = useQuery({
    queryKey: ["staff-files", ctx.userId, "pending"],
    enabled: allowed,
    queryFn: async () => {
      const waiting = await supabase.from("staff_document_submissions").select("staff_id").eq("status", "pending").order("submitted_at").limit(100);
      if (waiting.error) throw waiting.error;
      const ids = (waiting.data ?? []).map((row) => row.staff_id);
      if (!ids.length) return [];
      const { data, error } = await supabase.from("staff_members").select(MEMBER_COLUMNS).in("id", ids).order("full_name");
      if (error) throw error;
      return withDetails(data ?? []);
    },
  });
  const payroll = useQuery({
    queryKey: ["attendance", "payroll", currentMonth()],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("attendance_payroll", { _month: `${currentMonth()}-01` });
      if (error) throw error;
      return data ?? [];
    },
  });
  const deductionOf = (id: string) => Number(payroll.data?.find((row) => row.staff_id === id)?.deduction ?? 0);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["staff-files"] }), queryClient.invalidateQueries({ queryKey: ["staff"] }), queryClient.invalidateQueries({ queryKey: ["audit-log"] })]);

  const startEditor = (member: StaffFile | null) => {
    const profile = member?.profile;
    const paths: Paths = { photo_path: profile?.photo_path ?? null, id_photo_path: profile?.id_photo_path ?? null, guarantor_doc_path: profile?.guarantor_doc_path ?? null, contract_path: profile?.contract_path ?? null };
    const preferredShift = toShiftKey(member?.preferred_shift ?? member?.shift);
    setFileError(null);
    setViewing(null);
    setEditing({
      id: member?.id ?? crypto.randomUUID(), isNew: !member,
      draft: {
        fullName: member?.full_name ?? "", branchId: member?.branch_id ?? "", shift: preferredShift === "night" ? "night" : "day", preferredShift, phone: profile?.phone ?? "", monthlySalary: String(profile?.monthly_salary ?? ""), homeAddress: profile?.home_address ?? "",
        guarantorName: profile?.guarantor_name ?? "", guarantorPhone: profile?.guarantor_phone ?? "", startDate: profile?.start_date ?? "", jobTitle: profile?.job_title === "manager" ? "manager" : "employee", employmentStatus: member && !member.active && !profile ? "stopped" : toEmploymentStatus(profile?.employment_status),
        guarantorRelation: profile?.guarantor_relation ?? "", walletNumber: profile?.wallet_number ?? "", commissionRate: String(profile?.commission_rate ?? ""), allowance: String(profile?.allowance ?? ""), accounts: member?.accounts ?? [], checklist: parseChecklist(profile?.verification_checklist),
      },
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
      const value = result.value;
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
        const { error } = await supabase.rpc("save_staff_file", {
          _staff_id: input.id, _full_name: value.fullName, _branch_id: value.branchId, _shift: value.shift,
          _profile: {
            phone: value.phone, monthly_salary: value.monthlySalary, home_address: value.homeAddress, guarantor_name: value.guarantorName, guarantor_phone: value.guarantorPhone, start_date: value.startDate,
            job_title: value.jobTitle, employment_status: value.employmentStatus, guarantor_relation: value.guarantorRelation, wallet_number: value.walletNumber, commission_rate: value.commissionRate, allowance: value.allowance,
            verification_checklist: value.checklist, ...paths,
          },
        });
        if (error) throw error;
      } catch (error) {
        if (uploaded.length) await supabase.storage.from(STAFF_DOCS_BUCKET).remove(uploaded);
        throw error;
      }
      const assigned = await supabase.rpc("assign_staff_accounts", { _staff_id: input.id, _accounts: value.accounts, _shift: value.preferredShift });
      if (assigned.error) toast.warning(`Faylka waa la kaydiyay, laakiin akoonnada lama xilsaarin: ${assigned.error.message}`);
      const replaced = STAFF_DOCS.flatMap((doc) => { const old = input.oldPaths[doc.column]; return old && old !== paths[doc.column] ? [old] : []; });
      if (replaced.length) {
        const { error } = await supabase.storage.from(STAFF_DOCS_BUCKET).remove(replaced);
        if (error) toast.warning("Faylka cusub waa la kaydiyay; nuqulkii hore weli wuxuu ku jiraa kaydka gaarka ah.");
      }
    },
    onSuccess: async () => {
      setEditing(null);
      setPage(0);
      await refresh();
      toast.success("Faylka shaqaalaha waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  const review = useMutation({
    mutationFn: async (input: { member: StaffFile; approve: boolean; note: string }) => {
      // Approval copies every submitted file into the official private folder, then the database merges the details into the official file.
      const documents: Record<string, string> = {};
      if (input.approve) {
        for (const doc of submittedDocs(input.member.submission)) {
          const official = STAFF_DOCS.find((item) => item.kind === doc.kind);
          if (!official) continue;
          const source = await supabase.storage.from(SUBMISSIONS_BUCKET).download(doc.path);
          if (source.error || !source.data) throw new Error(`${doc.label}: faylka lama koobiyayn karin. Mar kale isku day.`);
          const target = documentPath(input.member.id, official.kind, doc.path, crypto.randomUUID());
          const copied = await supabase.storage.from(STAFF_DOCS_BUCKET).upload(target, source.data, { contentType: source.data.type || "application/octet-stream", upsert: false });
          if (copied.error) throw new Error(`${doc.label}: faylka lama koobiyayn karin. Mar kale isku day.`);
          documents[doc.kind] = target;
        }
      }
      const { error } = await supabase.rpc("review_staff_documents", { _staff_id: input.member.id, _approve: input.approve, _note: input.note, _documents: documents });
      if (error) throw error;
      return input;
    },
    onSuccess: async (input) => {
      setRejecting(null);
      setViewing(null);
      await refresh();
      toast.success(input.approve ? `${input.member.full_name}: Shuruudaha Waa Buuxiyay ✅ — xogta iyo faylasha waxaa lagu daray faylka rasmiga ah.` : `${input.member.full_name}: dib ayaa loogu celiyay si uu u saxo.`);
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
  const branchName = (id: string) => ctx.branches.find((item) => item.id === id)?.name ?? "Meherad";
  const money = (n: number) => formatMoney(n, ctx.currencyCode);
  const fileField = (doc: StaffDoc) => editing && <div key={doc.column} className="space-y-2 rounded-xl border border-border p-3">
    <label className="block space-y-2 text-sm font-semibold"><span>{doc.label}</span><Input type="file" accept={doc.allowPdf ? "image/*,application/pdf" : "image/*"} onChange={(event) => { chooseFile(doc, event.target.files?.[0]); event.target.value = ""; }} /></label>
    {editing.files[doc.column] ? <p className="break-words text-xs text-income">La doortay: {editing.files[doc.column]?.name}</p> : editing.paths[doc.column] ? <p className="text-xs text-muted-foreground">Fayl hore ayaa kaydsan. Doorashada fayl cusub ayaa beddelaysa markaad kaydiso.</p> : <p className="text-xs text-muted-foreground">{doc.allowPdf ? "Sawir ama PDF" : "Sawir"} • Ugu badnaan 10MB</p>}
    {(editing.files[doc.column] || editing.paths[doc.column]) && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setEditing((current) => { if (!current) return null; const files = { ...current.files }; delete files[doc.column]; return { ...current, files, paths: { ...current.paths, [doc.column]: null } }; })}>Ka saar {doc.label}</Button>}
  </div>;
  const docOf = (kind: StaffDoc["kind"]) => STAFF_DOCS.find((doc) => doc.kind === kind);
  const reviewButtons = (member: StaffFile) => member.submission?.status === "pending" && <div className="flex flex-wrap gap-2">
    <Button size="sm" className="gap-1.5 bg-income text-income-foreground hover:bg-income/90" disabled={review.isPending} onClick={() => review.mutate({ member, approve: true, note: "" })}><Check className="h-4 w-4" aria-hidden="true" />Ansixi (Approve ✅)</Button>
    <Button size="sm" variant="outline" className="gap-1.5 border-expense text-expense" disabled={review.isPending} onClick={() => setRejecting({ member, note: "" })}><X className="h-4 w-4" aria-hidden="true" />Dib u Celi (Reject ❌)</Button>
  </div>;
  const card = (member: StaffFile, highlighted: boolean) => {
    const status = toSubmissionStatus(member.submission?.status);
    return <li key={member.id} className={`space-y-3 rounded-2xl border bg-card p-4 shadow-sm ${highlighted ? "border-2 border-gold" : "border-border"}`}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3"><div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">{member.profile?.photo_path ? <StaffDocument path={member.profile.photo_path} label={`Sawirka ${member.full_name}`} userId={ctx.userId} compact /> : <UserRound className="h-6 w-6" aria-hidden="true" />}</div><div className="min-w-0"><h3 className="break-words font-bold text-foreground">{member.full_name}</h3><p className="break-words text-xs text-muted-foreground">{branchName(member.branch_id)} • {shiftKeyLabel(member.preferred_shift)}</p><p className="text-xs font-semibold text-foreground">{EMPLOYMENT_STATUS_LABEL[member.profile ? toEmploymentStatus(member.profile.employment_status) : member.active ? "active" : "stopped"]}</p></div></div>
      <p className={`inline-block rounded-md px-2 py-1 text-xs font-bold ${status === "pending" ? "bg-gold-soft text-gold-foreground" : status === "approved" ? "bg-income-soft text-income" : "bg-muted text-muted-foreground"}`}>{SUBMISSION_STATUS_LABEL[status]}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm"><span className="text-muted-foreground">Taleefanka: <span className="text-foreground">{member.profile?.phone || "—"}</span></span><span className="text-muted-foreground">Mushaharka: <span className="font-semibold text-foreground">{member.profile ? money(Number(member.profile.monthly_salary)) : "—"}</span></span>{deductionOf(member.id) > 0 && <span className="text-muted-foreground">Ganaax bishan: <span className="font-semibold text-expense">-{money(deductionOf(member.id))}</span></span>}</div>
      {member.profile?.phone && <ContactLinks phone={member.profile.phone} />}
      {reviewButtons(member)}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button variant="outline" size="sm" className="gap-1.5" onClick={() => setViewing(member)}><FileText className="h-4 w-4" aria-hidden="true" />Eeg Faylka Buuxa</Button><Button variant="outline" size="sm" className="gap-1.5" onClick={() => startEditor(member)}><Pencil className="h-4 w-4" aria-hidden="true" />Wax ka beddel</Button><Button variant="outline" size="sm" className="gap-1.5" disabled={printing !== null} onClick={() => setPrinting(member)}><Printer className="h-4 w-4" aria-hidden="true" />Soo Deji Faylka (Export/Print PDF)</Button></div>
    </li>;
  };
  const submissionInfo = parseSubmissionInfo(viewing?.submission?.info);
  return <section className="space-y-4" data-theme="staff" data-testid="staff-files">
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-3"><span className="rounded-xl bg-income-soft p-3 text-income"><IdCard className="h-6 w-6" aria-hidden="true" /></span><h2 className="text-xl font-bold text-foreground">Faylasha Shaqaalaha</h2></div>
      <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Xog gaar ah: Admin Guud oo keliya ayaa arki kara, furihiisa sirta ah kadib. Maamulaha Shaqada iyo shaqaaluhu ma arkaan faylashan.</p>
      <div className="flex flex-wrap gap-2"><Button className="dashboard-action gap-2" onClick={() => startEditor(null)}><Plus className="h-4 w-4" aria-hidden="true" />Ku dar Shaqaale</Button>{actions}</div>
    </div>
    {(pending.data?.length ?? 0) > 0 && <div className="space-y-2 rounded-2xl border-2 border-gold bg-gold-soft/40 p-3" data-testid="staff-files-pending">
      <h3 className="text-sm font-bold text-foreground">La Hubinayo ⏳ — {pending.data?.length} fayl ayaa sugaya go'aankaaga</h3>
      <ul className="grid gap-3 sm:grid-cols-2">{pending.data?.map((member) => card(member, true))}</ul>
    </div>}
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input className="h-11 pl-9" aria-label="Raadi shaqaalaha" placeholder="Raadi magaca shaqaalaha…" value={search} onChange={(event) => { setPage(0); setSearch(event.target.value); }} /></div>
    {staff.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Faylasha waa la soo dejinayaa…</p>}
    {staff.isError && <div role="alert" className="space-y-2 text-sm text-destructive"><p>Faylasha lama soo dejin karin.</p><Button variant="outline" onClick={() => void staff.refetch()}>Mar kale isku day</Button></div>}
    {staff.isSuccess && !staff.data.rows.length && <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">{search ? "Magacaas lama helin." : "Weli shaqaale lama darin. Taabo Ku dar Shaqaale si aad u bilowdo."}</p>}
    <ul className="grid gap-3 sm:grid-cols-2">{staff.data?.rows.map((member) => card(member, false))}</ul>
    {(staff.data?.total ?? 0) > PAGE_SIZE && <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Hore</Button><p className="text-sm text-muted-foreground">Bogga {page + 1}</p><Button variant="outline" disabled={(page + 1) * PAGE_SIZE >= (staff.data?.total ?? 0)} onClick={() => setPage((value) => value + 1)}>Xiga</Button></div>}

    <Dialog open={viewing !== null} onOpenChange={(open) => { if (!open) setViewing(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{viewing?.full_name}</DialogTitle><DialogDescription>Faylka buuxa — xogta shaqaalaha, damiinka, mushaharka iyo dukumiintiyada.</DialogDescription></DialogHeader>
      {viewing && <>
        <dl className="grid gap-3 rounded-xl border border-border p-4 text-sm sm:grid-cols-2">
          {fileFacts(viewing, branchName, money, deductionOf(viewing.id)).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold text-foreground">{value || "—"}</dd></div>)}
        </dl>
        {viewing.profile?.phone && <ContactLinks phone={viewing.profile.phone} />}
        <ul className="grid gap-1.5 rounded-xl border border-border p-3 text-sm sm:grid-cols-2">{CHECKLIST_ITEMS.map((item) => <li key={item.key} className="font-medium">{parseChecklist(viewing.profile?.verification_checklist)[item.key] ? "✅" : "⬜"} {item.label}</li>)}</ul>
        <div className="grid gap-3 sm:grid-cols-2">{STAFF_DOCS.map((doc) => { const path = viewing.profile?.[doc.column]; return <div key={doc.column} className="space-y-2 rounded-xl border border-border p-3"><h3 className="text-sm font-semibold">{doc.label}</h3>{path ? <StaffDocument path={path} label={doc.label} userId={ctx.userId} /> : <p className="py-8 text-center text-xs text-muted-foreground">Lama soo gelin</p>}</div>; })}</div>
        {viewing.submission && <div className="space-y-3 rounded-xl border-2 border-gold p-3" data-testid="staff-submission">
          <h3 className="text-sm font-bold">Waxa shaqaaluhu soo diray • {SUBMISSION_STATUS_LABEL[toSubmissionStatus(viewing.submission.status)]}</h3>
          {viewing.submission.review_note && <p className="rounded-md bg-muted px-3 py-2 text-xs">Sababta dib u celinta: {viewing.submission.review_note}</p>}
          <dl className="grid gap-2 text-sm sm:grid-cols-2">{SUBMISSION_INFO_FIELDS.map((field) => <div key={field.key}><dt className="text-xs text-muted-foreground">{field.label}</dt><dd className="break-words font-semibold">{submissionInfo[field.key] || "—"}</dd></div>)}</dl>
          <div className="grid gap-3 sm:grid-cols-2">{submittedDocs(viewing.submission).map((doc) => <div key={doc.kind} className="space-y-2 rounded-xl border border-border p-3"><h4 className="text-sm font-semibold">{doc.label}</h4><StaffDocument bucket={SUBMISSIONS_BUCKET} path={doc.path} label={doc.label} userId={ctx.userId} /></div>)}</div>
          {reviewButtons(viewing)}
        </div>}
        <DialogFooter className="gap-2"><Button variant="outline" className="gap-2" disabled={printing !== null} onClick={() => setPrinting(viewing)}><Printer className="h-4 w-4" aria-hidden="true" />Soo Deji Faylka (Export/Print PDF)</Button><Button className="gap-2" onClick={() => startEditor(viewing)}><Pencil className="h-4 w-4" aria-hidden="true" />Wax ka beddel</Button></DialogFooter>
      </>}
    </DialogContent></Dialog>

    <Dialog open={rejecting !== null} onOpenChange={(open) => { if (!open && !review.isPending) setRejecting(null); }}><DialogContent className="w-[calc(100%-2rem)] rounded-lg"><DialogHeader><DialogTitle>Dib u Celi • {rejecting?.member.full_name}</DialogTitle><DialogDescription>Qor sababta; shaqaaluhu wuu arki doonaa, wuxuuna dib u soo gelin karaa dukumiintiyada.</DialogDescription></DialogHeader>
      {rejecting && <Textarea aria-label="Sababta dib u celinta" maxLength={500} rows={4} placeholder="Tusaale: Sawirku ma cadda" value={rejecting.note} onChange={(event) => setRejecting({ ...rejecting, note: event.target.value })} />}
      <DialogFooter className="gap-2"><Button variant="outline" disabled={review.isPending} onClick={() => setRejecting(null)}>Jooji</Button><Button className="bg-expense text-expense-foreground hover:bg-expense/90" disabled={review.isPending || !rejecting?.note.trim()} onClick={() => { if (rejecting) review.mutate({ member: rejecting.member, approve: false, note: rejecting.note.trim() }); }}>Dib u Celi</Button></DialogFooter>
    </DialogContent></Dialog>

    <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !save.isPending) { setEditing(null); setFileError(null); } }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing?.isNew ? "+ Ku dar Shaqaale" : "Wax ka beddel Shaqaale"}</DialogTitle><DialogDescription>Magaca iyo meheradda waa lama huraan. Sawirrada iyo dukumiintiyada si gaar ah ayaa loo kaydiyaa (ugu badnaan 10MB faylkiiba).</DialogDescription></DialogHeader>
      {editing && <fieldset disabled={save.isPending} className="min-w-0">
        <Tabs defaultValue="info" className="space-y-4">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
            <TabsTrigger value="info" className="whitespace-normal text-xs">Xogta Shaqaalaha</TabsTrigger>
            <TabsTrigger value="guarantor" className="whitespace-normal text-xs">Damiinka &amp; Amniga</TabsTrigger>
            <TabsTrigger value="pay" className="whitespace-normal text-xs">Mushaharka &amp; Commission-ka</TabsTrigger>
            <TabsTrigger value="docs" className="whitespace-normal text-xs">Dukumiintiyada &amp; Shuruudaha</TabsTrigger>
          </TabsList>
          <TabsContent value="info" className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-semibold"><span>Magaca oo Buuxa</span><Input maxLength={STAFF_NAME_MAX} value={editing.draft.fullName} onChange={(event) => setDraft({ fullName: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Taleefanka</span><Input type="tel" maxLength={STAFF_PHONE_MAX} placeholder="+252…" value={editing.draft.phone} onChange={(event) => setDraft({ phone: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold sm:col-span-2"><span>Xaafadda / Degmada</span><Input maxLength={STAFF_ADDRESS_MAX} value={editing.draft.homeAddress} onChange={(event) => setDraft({ homeAddress: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Shaqada</span><select className={selectClass} value={editing.draft.jobTitle} onChange={(event) => setDraft({ jobTitle: event.target.value === "manager" ? "manager" : "employee" })}><option value="employee">{JOB_TITLE_LABEL.employee}</option><option value="manager">{JOB_TITLE_LABEL.manager}</option></select></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Xaaladda</span><select className={selectClass} value={editing.draft.employmentStatus} onChange={(event) => setDraft({ employmentStatus: toEmploymentStatus(event.target.value) })}>{EMPLOYMENT_STATUSES.map((status) => <option key={status} value={status}>{EMPLOYMENT_STATUS_LABEL[status]}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Meheradda</span><select className={selectClass} value={editing.draft.branchId} onChange={(event) => setDraft({ branchId: event.target.value })}><option value="">Dooro meheradda</option>{ctx.branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Galinka</span><select className={selectClass} value={editing.draft.preferredShift} onChange={(event) => setDraft({ preferredShift: toShiftKey(event.target.value) })}>{SHIFT_KEYS.map((key) => <option key={key} value={key}>{SHIFT_KEY_LABEL[key]}</option>)}</select></label>
            <div className="sm:col-span-2">{docOf("photo") && fileField(docOf("photo") as StaffDoc)}</div>
          </TabsContent>
          <TabsContent value="guarantor" className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-semibold"><span>Magaca Damiinka oo Buuxa</span><Input maxLength={STAFF_NAME_MAX} value={editing.draft.guarantorName} onChange={(event) => setDraft({ guarantorName: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Taleefanka Damiinka</span><Input type="tel" maxLength={STAFF_PHONE_MAX} value={editing.draft.guarantorPhone} onChange={(event) => setDraft({ guarantorPhone: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold sm:col-span-2"><span>Goobta Shaqada / Xiriirka Damiinka</span><Input maxLength={STAFF_ADDRESS_MAX} value={editing.draft.guarantorRelation} onChange={(event) => setDraft({ guarantorRelation: event.target.value })} /></label>
            {docOf("guarantor") && fileField(docOf("guarantor") as StaffDoc)}
            {docOf("id") && fileField(docOf("id") as StaffDoc)}
          </TabsContent>
          <TabsContent value="pay" className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm font-semibold"><span>Lambarka ZAAD / eDahab</span><Input type="tel" maxLength={STAFF_PHONE_MAX} value={editing.draft.walletNumber} onChange={(event) => setDraft({ walletNumber: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Mushaharka Bishii ($)</span><Input type="number" min="0" step="0.01" value={editing.draft.monthlySalary} onChange={(event) => setDraft({ monthlySalary: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Commission (%)</span><Input type="number" min="0" max="100" step="0.01" value={editing.draft.commissionRate} onChange={(event) => setDraft({ commissionRate: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Gunno ($)</span><Input type="number" min="0" step="0.01" value={editing.draft.allowance} onChange={(event) => setDraft({ allowance: event.target.value })} /></label>
            <label className="space-y-1.5 text-sm font-semibold"><span>Taariikhda Bilowga</span><Input type="date" value={editing.draft.startDate} onChange={(event) => setDraft({ startDate: event.target.value })} /></label>
            <div className="space-y-1.5 sm:col-span-2"><p className="text-sm font-semibold">Akoonnada loo xilsaaray</p>
              <div className="grid gap-1.5 sm:grid-cols-2">{ctx.branches.map((item) => { const home = item.id === editing.draft.branchId; return <label key={item.id} className="flex min-h-10 items-center gap-2 rounded-md border border-input px-3 text-sm font-medium"><input type="checkbox" className="h-4 w-4" disabled={home} checked={home || editing.draft.accounts.includes(item.id)} onChange={(event) => setDraft({ accounts: event.target.checked ? [...editing.draft.accounts, item.id] : editing.draft.accounts.filter((id) => id !== item.id) })} />{item.name}{home ? " (meheraddiisa)" : ""}</label>; })}</div>
            </div>
          </TabsContent>
          <TabsContent value="docs" className="space-y-3">
            <div className="space-y-1.5 rounded-xl border border-border p-3"><p className="text-sm font-bold">Liiska Hubinta</p>
              {CHECKLIST_ITEMS.map((item) => <label key={item.key} className="flex min-h-10 items-center gap-2.5 text-sm font-medium"><input type="checkbox" className="h-5 w-5" checked={editing.draft.checklist[item.key]} onChange={(event) => setDraft({ checklist: { ...editing.draft.checklist, [item.key]: event.target.checked } })} />{item.label}</label>)}
            </div>
            {docOf("contract") && fileField(docOf("contract") as StaffDoc)}
          </TabsContent>
        </Tabs>
        {fileError && <p role="alert" className="mt-3 text-sm text-destructive">{fileError}</p>}
      </fieldset>}
      <DialogFooter className="gap-2"><Button variant="outline" disabled={save.isPending} onClick={() => setEditing(null)}>Jooji</Button><Button disabled={save.isPending} className="gap-2" onClick={() => { if (editing) save.mutate(editing); }}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}Kaydi Faylka Shaqaalaha</Button></DialogFooter>
    </DialogContent></Dialog>
    {printing && <PrintSheet member={printing} facts={fileFacts(printing, branchName, money, deductionOf(printing.id))} onDone={() => setPrinting(null)} />}
  </section>;
}
