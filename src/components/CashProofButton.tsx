import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Image as ImageIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { getCashProofUrl } from "@/lib/cash.functions";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";

/** Opens Admin Guud's transfer receipt or the employee's managment.io refresh screenshot through a short-lived private link. */
export function CashProofButton({ requestId, which, label, className = "" }: { requestId: string; which: "sent" | "refresh"; label: string; className?: string }) {
  const fetchUrl = useServerFn(getCashProofUrl);
  const [url, setUrl] = useState<string | null>(null);
  const open = useMutation({
    mutationFn: () => fetchUrl({ data: { requestId, which } }),
    onSuccess: (result) => setUrl(result.url),
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <>
      <Button type="button" variant="outline" size="sm" className={`h-8 gap-1.5 px-2 text-xs ${className}`} disabled={open.isPending} onClick={() => open.mutate()}>
        {open.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />}{label}
      </Button>
      <Dialog open={url !== null} onOpenChange={(next) => { if (!next) setUrl(null); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader><DialogTitle>{label}</DialogTitle><DialogDescription>Sawirku waa mid gaar ah; link-gu wuxuu dhacayaa 5 daqiiqo kadib.</DialogDescription></DialogHeader>
          {url && <img src={url} alt={label} className="h-auto w-full rounded-md border border-border" />}
        </DialogContent>
      </Dialog>
    </>
  );
}
