import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Beddel Erayga Sirta ah — Suldaan Smart" },
      { name: "description", content: "Samee eray sir ah oo cusub akoonkaaga Suldaan Smart." },
      { property: "og:title", content: "Beddel Erayga Sirta ah — Suldaan Smart" },
      { property: "og:description", content: "Samee eray sir ah oo cusub akoonkaaga Suldaan Smart." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes("type=recovery")) {
      setReady(true);
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("Erayga sirta ahi waa inuu ka koobnaadaa ugu yaraan 6 xaraf.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Erayga sirta ah waa la beddelay.");
      navigate({ to: "/" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Beddelku wuu fashilmay.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-sm border-border shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Samee eray sir ah oo cusub</CardTitle>
        </CardHeader>
        <CardContent>
          {!ready ? (
            <p className="text-sm text-muted-foreground">
              Fadlan ka fur xiriiriyaha beddelka erayga sirta ah ee laguu soo diray iimaylkaaga.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="newPass">Erayga sirta ah ee cusub</Label>
                <Input id="newPass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Waa la kaydinayaa..." : "Kaydi erayga sirta ah"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}