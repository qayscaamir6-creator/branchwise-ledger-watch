import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LogOut, ShieldAlert } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { getMyContext } from "@/lib/accounting.functions";
import { AuthScreen } from "@/components/AuthScreen";
import { AdminView } from "@/components/AdminView";
import { BranchView } from "@/components/BranchView";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayLogin } from "@/lib/account-rules";
import { BranchWelcome } from "@/components/BranchWelcome";
import { removePushSubscription } from "@/lib/push.functions";
import { currentPushEndpoint } from "@/lib/push-client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Suldaan Smart — Xisaabaadka 7-da Meheradood" },
      { name: "description", content: "Ku midee xisaabaadka 7-da Meheradood, codadka la duubo, fariimaha gudaha, iyo ogeysiisyada tooska ah." },
      { property: "og:title", content: "Suldaan Smart — Xisaabaadka 7-da Meheradood" },
      { property: "og:description", content: "Ku midee xisaabaadka 7-da Meheradood, codadka la duubo, fariimaha gudaha, iyo ogeysiisyada tooska ah." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SuldaanSmartHome,
});

function SuldaanSmartHome() {
  const { user, loading: authLoading, signOut: authSignOut, sessionId } = useAuth();
  const removePush = useServerFn(removePushSubscription);
  // A signed-out phone must stop receiving that account's notifications.
  const signOut = async () => {
    try {
      const endpoint = await currentPushEndpoint();
      if (endpoint) await removePush({ data: { endpoint } });
    } catch {
      // Signing out must not depend on the notification cleanup.
    }
    await authSignOut();
  };
  const getContextFn = useServerFn(getMyContext);

  const { data: ctx, isLoading: ctxLoading, refetch } = useQuery({
    queryKey: ["my-context", user?.id],
    queryFn: () => getContextFn(),
    enabled: Boolean(user),
  });

  if (authLoading || (user && ctxLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">Waa la furayaa Suldaan Smart...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!ctx || ctx.role === "unassigned") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md border-border shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldAlert className="h-5 w-5 text-primary" />
              Akoonkaagu wuxuu sugayaa fasax
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Akoonkaaga (<span className="font-medium text-foreground">{displayLogin(user.email ?? "")}</span>) weli laguma xirin meherad ama doorka Admin.
            </p>
            <p>
              Haddii aad tahay mulkiilaha (Admin), la wadaag iimaylkaaga wada-hadalka si laguugu xiro Admin; haddii aad tahay shaqaale meherad, Admin-ka ayaa kuugu xiraya mid ka mid ah 7-da meheradood.
            </p>
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => refetch()} className="flex-1">
                Dib u hubi
              </Button>
              <Button type="button" variant="ghost" onClick={signOut} className="gap-1.5">
                <LogOut className="h-4 w-4" />
                Ka bax
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (ctx.role === "admin") {
    return <AdminView ctx={ctx} onSignOut={signOut} />;
  }

  return (
    <>
      <BranchView ctx={ctx} onSignOut={signOut} />
      {ctx.branch && <BranchWelcome branchName={ctx.branch.name} sessionId={sessionId} />}
    </>
  );
}
