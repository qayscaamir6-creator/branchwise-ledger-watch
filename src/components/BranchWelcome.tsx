import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { shouldShowBranchWelcome, welcomeDismissalKey, welcomeMessageText } from "@/lib/branch-welcome";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function BranchWelcome({ branchName, sessionId }: { branchName: string; sessionId: string | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!sessionId) {
      setOpen(false);
      return;
    }
    let dismissed: string | null = null;
    try {
      dismissed = localStorage.getItem(welcomeDismissalKey(sessionId));
    } catch {
      // Storage may be blocked; the welcome still works for this mounted session.
    }
    setOpen(shouldShowBranchWelcome(sessionId, dismissed));
  }, [sessionId]);

  // Read fresh each time the popup opens, so a message Admin Guud just saved shows at once.
  const message = useQuery({
    queryKey: ["welcome-message"],
    enabled: open,
    staleTime: 0,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.rpc("current_welcome_message");
      if (error) throw error;
      return data ?? "";
    },
  });

  const dismiss = () => {
    if (sessionId) {
      try {
        localStorage.setItem(welcomeDismissalKey(sessionId), "dismissed");
      } catch {
        // Do not prevent the employee from starting work if storage is unavailable.
      }
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss(); }}>
      <DialogContent className="branch-welcome w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] gap-0 overflow-x-hidden overflow-y-auto rounded-lg border-gold/50 bg-card p-0 text-center [&>button]:text-navy-foreground" onInteractOutside={(event) => event.preventDefault()}>
        <div className="relative min-w-0 overflow-hidden bg-navy px-5 pb-6 pt-8 text-navy-foreground">
          <img src={suldaanLogo.url} alt="SULDAAN SMART" className="relative mx-auto h-24 w-24 rounded-lg border-2 border-gold object-cover" />
          <p className="relative mt-4 text-sm font-bold tracking-normal">SULDAAN SMART</p>
          <div className="relative mt-2 flex items-center justify-center gap-2 text-gold">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-semibold">SULDAAN ONLINE BUSINESS</span>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
        </div>
        <div className="min-w-0 space-y-5 px-5 pb-7 pt-5">
          <DialogTitle className="text-2xl font-extrabold leading-tight tracking-normal text-foreground [overflow-wrap:anywhere]">
            Ku soo dhawoow {branchName}!
          </DialogTitle>
          <DialogDescription data-testid="welcome-message" className="min-h-12 whitespace-pre-line text-base leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
            {message.isPending ? "" : welcomeMessageText(message.data)}
          </DialogDescription>
          <Button className="h-12 w-full gap-2 bg-navy text-base font-bold text-navy-foreground hover:bg-navy/90" onClick={dismiss}>
            Bilaab Shaqada <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}