import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  EMPTY_SUBMISSION_INFO, SUBMISSIONS_BUCKET, SUBMISSION_DOCS, SUBMISSION_INFO_FIELDS, SUBMISSION_STATUS_LABEL,
  canSubmitDocuments, documentFileError, submissionError, submissionPath, toSubmissionStatus, type SubmissionDoc, type SubmissionInfo,
} from "@/lib/staff-files";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

const selectClass = "h-12 w-full rounded-md border border-input bg-background px-3 text-base text-foreground";
type Files = Partial<Record<SubmissionDoc["kind"], File>>;

/**
 * "Faylkayga & Shuruudaha" on the shared shop phone. Only names and statuses come back from the database:
 * what a colleague already sent is never shown here, because picking a name is not a personal sign-in.
 */
export function MyFileCard({ userId, readOnly }: { userId: string; readOnly: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const [info, setInfo] = useState<SubmissionInfo>(EMPTY_SUBMISSION_INFO);
  const [files, setFiles] = useState<Files>({});
  const [accepted, setAccepted] = useState(false);
  const status = useQuery({
    queryKey: ["my-file", userId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_staff_document_status");
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.staff_id, name: row.full_name, status: toSubmissionStatus(row.status), note: row.review_note })).sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  const rows = status.data ?? [];
  const waiting = rows.filter((row) => canSubmitDocuments(row.status));
  const chosen = rows.find((row) => row.id === staffId);
  const reset = () => { setStaffId(""); setInfo(EMPTY_SUBMISSION_INFO); setFiles({}); setAccepted(false); };

  const submit = useMutation({
    mutationFn: async () => {
      if (!chosen) throw new Error("Dooro magacaaga.");
      const problem = submissionError(info, Object.keys(files), accepted);
      if (problem) throw new Error(problem);
      const documents: Record<string, string> = {};
      for (const doc of SUBMISSION_DOCS) {
        const file = files[doc.kind];
        if (!file) continue;
        const path = submissionPath(userId, chosen.id, doc.kind, file.name, crypto.randomUUID());
        const { error } = await supabase.storage.from(SUBMISSIONS_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw new Error(`${doc.label}: faylka lama soo gelin. Mar kale isku day.`);
        documents[doc.kind] = path;
      }
      const trimmed = Object.fromEntries(Object.entries(info).map(([key, value]) => [key, value.trim()]));
      const { error } = await supabase.rpc("submit_staff_documents", { _staff_id: chosen.id, _info: trimmed, _documents: documents, _rules_accepted: true });
      if (error) throw error;
      return chosen.name;
    },
    onSuccess: async (name) => {
      reset();
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["my-file"] });
      toast.success(`${name}: faylkaaga waa la diray — La Hubinayo ⏳`);
    },
    onError: (error) => toast.error(error.message),
  });

  const choose = (doc: SubmissionDoc, file: File | undefined) => {
    if (!file) return;
    const problem = documentFileError(doc, file);
    if (problem) { toast.error(problem); return; }
    setFiles((prev) => ({ ...prev, [doc.kind]: file }));
  };

  if (rows.length === 0) return null;
  return (
    <>
      {waiting.length > 0 ? (
        <div role="alert" data-testid="my-file-banner" className="space-y-2 rounded-xl border-2 border-gold bg-gold-soft px-3 py-3 text-gold-foreground">
          <p className="text-base font-extrabold">Fadlan soo buuxi dukumiintiyada shaqada ee kaa dhiman ⚠️</p>
          <p className="break-words text-sm font-medium">{waiting.map((row) => row.name).join(", ")}</p>
          <Button className="h-12 w-full gap-2 text-base font-bold" onClick={() => setOpen(true)}><FileCheck2 className="h-5 w-5" aria-hidden="true" />Soo Buuxi Hadda</Button>
        </div>
      ) : (
        <Button variant="outline" className="h-11 w-full justify-start gap-2" onClick={() => setOpen(true)}><FileCheck2 className="h-5 w-5" aria-hidden="true" />Faylkayga &amp; Shuruudaha</Button>
      )}
      <Dialog open={open} onOpenChange={(next) => { if (!submit.isPending) { setOpen(next); if (!next) reset(); } }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Faylkayga &amp; Shuruudaha</DialogTitle>
            <DialogDescription>Dooro magacaaga, buuxi xogtaada, soo geli dukumiintiyada. Marka aad dirto way xidhmaan ilaa Admin Guud hubiyo.</DialogDescription>
          </DialogHeader>
          <label className="block space-y-1.5 text-sm font-semibold"><span>Magacaaga</span>
            <select className={selectClass} value={staffId} disabled={submit.isPending} onChange={(e) => { reset(); setStaffId(e.target.value); }}>
              <option value="">— Dooro magac —</option>
              {rows.map((row) => <option key={row.id} value={row.id}>{row.name} • {SUBMISSION_STATUS_LABEL[row.status]}</option>)}
            </select>
          </label>
          {chosen && !canSubmitDocuments(chosen.status) && (
            <p data-testid="my-file-locked" className={`rounded-lg px-3 py-3 text-sm font-semibold ${chosen.status === "approved" ? "bg-income-soft text-income" : "bg-gold-soft text-gold-foreground"}`}>
              {chosen.status === "approved" ? "Shuruudaha Waa Buuxiyay ✅ — faylkaaga waa la ansixiyay, waana xidhan yahay." : "La Hubinayo ⏳ — faylkaaga waa la diray. Waxba lagama beddeli karo ilaa Admin Guud go'aamiyo."}
            </p>
          )}
          {chosen && canSubmitDocuments(chosen.status) && (
            <fieldset disabled={submit.isPending || readOnly} className="space-y-4">
              {readOnly && <p className="rounded-md bg-muted px-3 py-2 text-xs font-semibold text-muted-foreground">Aragti Keliya — akoonkan dukumiinti ma diri karo.</p>}
              {chosen.status === "rejected" && <p role="alert" className="rounded-lg border border-expense bg-background px-3 py-2 text-sm font-semibold text-expense">Dib loo Celiyay ❌ — {chosen.note || "Fadlan dib u soo geli dukumiintiyada."}</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                {SUBMISSION_INFO_FIELDS.map((field) => (
                  <label key={field.key} className="space-y-1.5 text-sm font-semibold"><span>{field.label}</span>
                    <Input type={field.type} maxLength={field.max} value={info[field.key]} onChange={(e) => setInfo((prev) => ({ ...prev, [field.key]: e.target.value }))} />
                  </label>
                ))}
              </div>
              {SUBMISSION_DOCS.map((doc) => (
                <label key={doc.kind} className="block space-y-1.5 rounded-xl border border-border p-3 text-sm font-semibold">
                  <span>{doc.label}{doc.required ? " *" : " (ikhtiyaari)"}</span>
                  <Input type="file" accept={doc.allowPdf ? "image/*,application/pdf" : "image/*"} onChange={(e) => { choose(doc, e.target.files?.[0]); e.target.value = ""; }} />
                  <span className={`block break-words text-xs font-medium ${files[doc.kind] ? "text-income" : "text-muted-foreground"}`}>{files[doc.kind] ? `La doortay: ${files[doc.kind]?.name}` : `${doc.allowPdf ? "Sawir ama PDF" : "Sawir"} • Ugu badnaan 10MB`}</span>
                </label>
              ))}
              <label className="flex items-start gap-2.5 rounded-xl border border-border p-3 text-sm font-semibold">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                <span>Waan akhriyay, waanan aqbalay Xeerarka Shirkadda.</span>
              </label>
              <Button className="h-12 w-full gap-2 text-base font-bold" onClick={() => submit.mutate()}>
                {submit.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" aria-hidden="true" />}U dir Admin-ka si loo hubiyo
              </Button>
            </fieldset>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
