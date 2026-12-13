import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_WELCOME_MESSAGE, WELCOME_MESSAGE_MAX, normalizeWelcomeMessage } from "@/lib/branch-welcome";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Rendered only for Admin Guud; set_welcome_message and the settings trigger are the real boundary. */
export function WelcomeMessageCard() {
  const queryClient = useQueryClient();
  const saved = useQuery({
    queryKey: ["welcome-message"],
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.rpc("current_welcome_message");
      if (error) throw error;
      return data ?? "";
    },
  });
  const [draft, setDraft] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: async (message: string) => {
      const { error } = await supabase.rpc("set_welcome_message", { _message: message });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["welcome-message"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
      setDraft(null);
      toast.success("Farriinta soo-dhaweynta waa la kaydiyay ✅");
    },
    onError: (error) => toast.error(error.message),
  });
  const value = draft ?? saved.data ?? "";

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="welcome-message-card">
      <div>
        <h2 className="text-lg font-bold text-foreground">Farriinta Soo-dhaweynta</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Qoraalkani wuxuu ka dhex muuqdaa daaqadda “Ku soo dhawoow” marka shaqaaluhu furaan app-ka. Haddii aad faaruq ka tagto, farriinta caadiga ah ayaa muuqanaysa.
        </p>
      </div>
      <label className="block space-y-2 text-sm font-semibold text-foreground">
        <span>Farriinta Soo-dhaweynta (Welcome Message)</span>
        <Textarea
          value={value}
          rows={4}
          maxLength={WELCOME_MESSAGE_MAX}
          placeholder={DEFAULT_WELCOME_MESSAGE}
          disabled={saved.isPending || mutation.isPending}
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <p className="text-right text-xs tabular-nums text-muted-foreground">{value.length} / {WELCOME_MESSAGE_MAX}</p>
      {saved.isError && <p role="alert" className="text-sm text-destructive">Farriinta lama soo dejin karin. Mar kale fur Dejinta.</p>}
      <Button
        disabled={saved.isPending || saved.isError || mutation.isPending || value === saved.data}
        className="gap-2 bg-income text-income-foreground hover:bg-income/90"
        onClick={() => {
          const message = normalizeWelcomeMessage(value);
          if (message === null) { toast.error(`Farriintu waa inaysan ka badnaan ${WELCOME_MESSAGE_MAX} xaraf.`); return; }
          mutation.mutate(message);
        }}
      >
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Kaydi Farriinta
      </Button>
    </section>
  );
}
