import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Loader2, Lock, LockKeyhole, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { RECORDS_PIN_MAX, RECORDS_PIN_MIN, validateNewRecordsPin } from "@/lib/company-records";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffFilesTab } from "./StaffFilesTab";

function SecretInput({ label, value, onChange, show, autoComplete }: { label: string; value: string; onChange: (value: string) => void; show: boolean; autoComplete: string }) {
  return (
    <label className="block space-y-1.5 text-left text-sm font-semibold text-foreground">
      <span>{label}</span>
      <Input type={show ? "text" : "password"} value={value} maxLength={RECORDS_PIN_MAX} autoComplete={autoComplete} className="h-12 text-center text-lg tracking-widest" onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ShowToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onToggle}>
      {show ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      {show ? "Qari" : "Muuji"}
    </Button>
  );
}

/**
 * Lock screen in front of Faylasha Shaqaalaha. The database is the boundary: staff_profiles and
 * staff-documents policies need staff_files_unlocked(), and leaving the tab removes the unlock.
 */
export function StaffFilesGate({ ctx }: { ctx: UserContextDto }) {
  const queryClient = useQueryClient();
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);

  const relock = useCallback(() => {
    queryClient.removeQueries({ queryKey: ["staff-files"] });
    queryClient.removeQueries({ queryKey: ["staff-document"] });
    void supabase.rpc("lock_staff_files").then(() => undefined, () => undefined);
  }, [queryClient]);

  useEffect(() => {
    relock();
    return relock;
  }, [relock]);

  const status = useQuery({
    queryKey: ["staff-files-pin-set", ctx.userId],
    queryFn: async (): Promise<boolean> => {
      const { data, error: rpcError } = await supabase.rpc("staff_files_pin_is_set");
      if (rpcError) throw rpcError;
      return data === true;
    },
  });

  const reset = () => { setPin(""); setConfirmation(""); setCurrentPin(""); setError(null); setShow(false); };

  const unlock = useMutation({
    mutationFn: async (secret: string) => {
      const { data, error: rpcError } = await supabase.rpc("unlock_staff_files", { _pin: secret });
      if (rpcError) throw new Error("Furaha lama hubin karin. Mar kale isku day.");
      if (data !== true) throw new Error("Furaha sirta ahi sax ma aha.");
    },
    onSuccess: () => { reset(); setUnlocked(true); },
    onError: (failure) => { setPin(""); setError(failure.message); },
  });

  const savePin = useMutation({
    mutationFn: async (input: { next: string; current: string | null }) => {
      const args = input.current === null ? { _new_pin: input.next } : { _new_pin: input.next, _current_pin: input.current };
      const { error: rpcError } = await supabase.rpc("set_staff_files_pin", args);
      if (rpcError) throw new Error(rpcError.message);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["staff-files-pin-set"] });
      reset();
      setChanging(false);
      setUnlocked(true);
      toast.success("Furaha sirta ah waa la kaydiyay ✅");
    },
    onError: (failure) => setError(failure.message),
  });

  const submitNew = (current: string | null) => {
    const result = validateNewRecordsPin(pin, confirmation);
    if (!result.ok) { setError(result.error); return; }
    setError(null);
    savePin.mutate({ next: result.pin, current });
  };

  if (unlocked) {
    return (
      <>
        <StaffFilesTab
          ctx={ctx}
          actions={
            <>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setUnlocked(false); reset(); relock(); }}>
                <Lock className="h-4 w-4" aria-hidden="true" />
                Xidh Hadda
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { reset(); setChanging(true); }}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Beddel Furaha Sirta ah
              </Button>
            </>
          }
        />
        <Dialog open={changing} onOpenChange={(open) => { if (!open && !savePin.isPending) { setChanging(false); reset(); } }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Beddel Furaha Sirta ah</DialogTitle>
              <DialogDescription>Geli furaha hadda jira, kadibna midka cusub laba jeer.</DialogDescription>
            </DialogHeader>
            <form className="space-y-3" onSubmit={(event: FormEvent) => { event.preventDefault(); submitNew(currentPin); }}>
              <SecretInput label="Furaha hadda jira" value={currentPin} onChange={setCurrentPin} show={show} autoComplete="current-password" />
              <SecretInput label="Furaha cusub" value={pin} onChange={setPin} show={show} autoComplete="new-password" />
              <SecretInput label="Ku celi furaha cusub" value={confirmation} onChange={setConfirmation} show={show} autoComplete="new-password" />
              <div className="flex justify-end"><ShowToggle show={show} onToggle={() => setShow((value) => !value)} /></div>
              {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" disabled={savePin.isPending} onClick={() => { setChanging(false); reset(); }}>Jooji</Button>
                <Button type="submit" className="gap-2 bg-income text-income-foreground hover:bg-income/90" disabled={savePin.isPending || !currentPin}>
                  {savePin.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Kaydi Furaha Cusub
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  const needsSetup = status.data === false;
  const busy = unlock.isPending || savePin.isPending;

  return (
    <section data-theme="staff" data-testid="staff-files-lock" className="mx-auto max-w-md rounded-3xl border border-border bg-card p-6 text-center shadow-sm">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-income-soft text-income">
        {needsSetup ? <ShieldCheck className="h-8 w-8" aria-hidden="true" /> : <LockKeyhole className="h-8 w-8" aria-hidden="true" />}
      </div>
      <h2 className="mt-4 text-xl font-bold text-foreground">{needsSetup ? "Samee Furaha Faylasha" : "Faylasha Shaqaalaha waa xidhan yihiin"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {needsSetup
          ? `Dooro Password ama PIN adiga kuu gaar ah (ugu yaraan ${RECORDS_PIN_MIN} xaraf ama lambar). Admin kale ma arki karo faylashan.`
          : "Geli Password-kaaga ama PIN-kaaga sirta ah si aad u aragto faylasha."}
      </p>
      {status.isPending && <p className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Waa la hubinayaa...</p>}
      {status.isError && (
        <div className="mt-6 space-y-3">
          <p role="alert" className="text-sm text-destructive">Qufulka lama hubin karin. Hubi internet-ka.</p>
          <Button variant="outline" onClick={() => void status.refetch()}>Isku day mar kale</Button>
        </div>
      )}
      {status.isSuccess && (
        <form
          className="mt-6 space-y-3"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (needsSetup) submitNew(null);
            else if (pin) { setError(null); unlock.mutate(pin); }
          }}
        >
          <SecretInput label={needsSetup ? "Furaha Sirta ah (Password/PIN)" : "Password / PIN"} value={pin} onChange={setPin} show={show} autoComplete={needsSetup ? "new-password" : "current-password"} />
          {needsSetup && <SecretInput label="Ku celi furaha" value={confirmation} onChange={setConfirmation} show={show} autoComplete="new-password" />}
          <div className="flex justify-end"><ShowToggle show={show} onToggle={() => setShow((value) => !value)} /></div>
          {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
          <Button type="submit" className="h-12 w-full gap-2 bg-income text-base font-bold text-income-foreground hover:bg-income/90" disabled={busy || !pin}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Lock className="h-4 w-4" aria-hidden="true" />}
            {needsSetup ? "Kaydi Furaha" : "Fur"}
          </Button>
        </form>
      )}
    </section>
  );
}
