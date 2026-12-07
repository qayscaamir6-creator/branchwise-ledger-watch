import { useState, type FormEvent } from "react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { signInWithUsername } from "@/lib/auth.functions";
import { lovable } from "@/integrations/lovable/index";
import suldaanLogo from "@/assets/suldaan-smart-logo.jpg.asset.json";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function GoogleLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

export function AuthScreen() {
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const signInFn = useServerFn(signInWithUsername);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setConfirmMessage(null);
    if (mode === "forgot") {
      const cleanEmail = email.trim();
      if (!cleanEmail) {
        toast.error("Fadlan geli iimaylka Admin-ka.");
        return;
      }
      setBusy(true);
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setConfirmMessage("Waxaan iimaylkaaga u dirnay xiriiriye aad ku beddesho erayga sirta ah.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Khalad ayaa dhacay.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!username.trim() || !password) {
      toast.error("Geli magaca meheradda iyo erayga sirta ah.");
      return;
    }
    setBusy(true);
    try {
      const result = await signInFn({ data: { username, password } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { error } = await supabase.auth.setSession({
        access_token: result.accessToken,
        refresh_token: result.refreshToken,
      });
      if (error) throw error;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gelitaanku wuu fashilmay. Mar kale isku day.");
    } finally {
      setBusy(false);
    }
  };

  const handleOAuth = async (provider: "google" | "lovable") => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, {
        redirect_uri: window.location.origin,
      });
      if (result.error) {
        toast.error(result.error.message || "Gelitaanku wuu fashilmay.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-background px-4 py-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-1.5">
          <img
            src={suldaanLogo.url}
            alt="Astaanta Suldaan Smart"
            className="mx-auto mb-4 h-24 w-24 rounded-2xl border border-border object-cover shadow-sm"
          />
          <h1 className="text-4xl font-extrabold uppercase tracking-tight text-primary">SULDAAN SMART</h1>
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground">XISAABAADKA SHIRKADDA SULDAAN ONLINE BUSINESS</p>
          <p className="text-sm text-muted-foreground">
            Gal akoonka meheraddaada ama kan Admin-ka si aad u dirto una aragto xisaabaadka.
          </p>
        </div>

        <Card className="border-border shadow-sm">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">
              {mode === "signin" && "Soo gal akoonkaaga"}
              {mode === "forgot" && "Soo celi erayga sirta ah"}
            </CardTitle>
            <CardDescription>
              {mode === "signin" && "Geli magaca meheraddaada iyo erayga sirta ah ee Admin-ku kuu sameeyay."}
              {mode === "forgot" && "Admin-ka oo keliya: geli iimaylkaaga si aan kuugu dirno xiriiriyaha beddelka. Meheraduhu Admin-ka ha la xiriiraan."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {confirmMessage && (
              <div className="rounded-lg bg-accent px-3 py-2.5 text-sm text-accent-foreground">
                {confirmMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signin" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="username">Magaca Meheradda (Username)</Label>
                  <Input
                    id="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Tusaale: buundo ama admin"
                    required
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="email">Iimaylka Admin-ka</Label>
                  <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </div>
              )}
              {mode !== "forgot" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Erayga sirta ah (Password)</Label>
                    {mode === "signin" && (
                      <button type="button" onClick={() => setMode("forgot")} className="text-xs text-primary hover:underline">
                        Ma ilowday?
                      </button>
                    )}
                  </div>
                  <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Fadlan sug..." : mode === "signin" ? "Soo gal" : "Dir xiriiriyaha"}
              </Button>
            </form>

            {mode !== "forgot" && (
              <>
                <div className="relative text-center text-xs text-muted-foreground before:absolute before:inset-x-0 before:top-1/2 before:border-t before:border-border">
                  <span className="relative bg-card px-2">ama</span>
                </div>
                <div className="grid gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleOAuth("google")}
                    disabled={busy}
                    className="w-full gap-2.5 bg-[#FFFFFF] text-[#1F1F1F] border-[#747775] hover:bg-[#F2F2F2]"
                  >
                    <GoogleLogo />
                    Ku sii wad Google
                  </Button>
                  <Button type="button" variant="outline" onClick={() => handleOAuth("lovable")} disabled={busy} className="w-full gap-2.5">
                    <LovableMark className="h-[18px] w-[18px]" />
                    Ku sii wad Lovable
                  </Button>
                </div>
              </>
            )}

            <div className="pt-1 text-center text-xs text-muted-foreground">
              {mode === "signin" ? (
                <span>Akoon ma lihid? Admin-ka ayaa kuu samaynaya.</span>
              ) : (
                <button type="button" onClick={() => setMode("signin")} className="text-primary font-medium hover:underline">
                  Ku noqo bogga gelitaanka
                </button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}