import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { registerPwa, watchAppUpdates, forceUpdateApplication } from "@/lib/pwa";
import { Button } from "./ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription } from "./ui/alert-dialog";

export function ForceUpdateScreen() {
  const [required, setRequired] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    void registerPwa().then((registration) => {
      if (!disposed && registration) stop = watchAppUpdates(registration, () => setRequired(true));
    });
    return () => { disposed = true; stop?.(); };
  }, []);
  const update = async () => {
    setUpdating(true);
    setError("");
    try { await forceUpdateApplication(); }
    catch (err) { setError(err instanceof Error ? err.message : "Cusboonaysiintu way fashilantay. Mar kale isku day."); setUpdating(false); }
  };
  return <AlertDialog open={required}>
    <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}
      className="left-0 top-0 z-[100] flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center overflow-y-auto rounded-none border-0 bg-background px-6 text-center sm:rounded-none">
      <div className="mb-4 rounded-3xl bg-accent p-5 text-primary"><Download className="h-12 w-12" aria-hidden="true" /></div>
      <AlertDialogTitle className="max-w-lg text-2xl font-extrabold text-foreground">Cusboonaysiin Cusub Ayaa Diyaar Ah!</AlertDialogTitle>
      <AlertDialogDescription className="max-w-lg text-base leading-relaxed">Si aad shaqada u sii wadato, fadlan cusboonaysii Application-ka SULDAAN SMART.</AlertDialogDescription>
      <Button disabled={updating} onClick={() => void update()} className="mt-5 h-auto min-h-14 w-full max-w-sm gap-2 whitespace-normal text-base font-bold">
        <RefreshCw className={`h-5 w-5 shrink-0 ${updating ? "animate-spin motion-reduce:animate-none" : ""}`} />
        {updating ? "Waa la cusboonaysiinayaa…" : "Cusboonaysii Hadda (Update Now)"}
      </Button>
      {error && <p role="alert" className="max-w-lg text-sm text-destructive">{error}</p>}
    </AlertDialogContent>
  </AlertDialog>;
}