import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, AlertCircle, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { adminUpdateSettings, type UserContextDto } from "@/lib/accounting.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const STATUS_LABELS: Record<string, string> = {
  pending: "Sugaya",
  accepted: "La aqbalay",
  sent: "La diray",
  delivered: "Gaaray",
  read: "La akhriyay",
  failed: "Fashilmay",
};

interface AdminWhatsAppTabProps {
  ctx: UserContextDto;
}

export function AdminWhatsAppTab({ ctx }: AdminWhatsAppTabProps) {
  const queryClient = useQueryClient();
  const updateSettingsFn = useServerFn(adminUpdateSettings);
  const [phone, setPhone] = useState(ctx.adminWhatsAppPhone ? `+${ctx.adminWhatsAppPhone}` : "+252672222291");
  const [saving, setSaving] = useState(false);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["whatsapp-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_outbound_messages")
        .select("id, recipient_phone, message_body, status, error_details, created_at")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updateSettingsFn({ data: { adminWhatsAppPhone: phone } });
      setPhone(`+${res.adminWhatsAppPhone}`);
      toast.success("Lambarka WhatsApp-ka Admin-ka waa la kaydiyay.");
      await queryClient.invalidateQueries({ queryKey: ["my-context"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kaydinta lambarka way fashilantay.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="h-4 w-4 text-whatsapp" />
            Dejinta Ogeysiiska WhatsApp-ka
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg bg-secondary/70 px-3 py-2 text-xs">
            {ctx.whatsappConnected ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-whatsapp" />
                <span>Meta WhatsApp Business API wuu ku xiran yahay mashruuca.</span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 shrink-0 text-expense" />
                <span>WhatsApp Business weli laguma xirin mashruuca — ku xir kaarka WhatsApp ee wada-hadalka.</span>
              </>
            )}
          </div>

          <form onSubmit={handleSave} className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="adminPhone">Lambarka WhatsApp-ka Admin-ka</Label>
              <Input id="adminPhone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+252672222291" required />
            </div>
            <Button type="submit" disabled={saving}>
              {saving ? "Waa la kaydinayaa..." : "Kaydi Lambarka"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Diiwaanka Ogeysiisyada la Diray</h2>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
        ) : logs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Weli wax ogeysiis WhatsApp ah lama dirin.
          </div>
        ) : (
          <div className="space-y-2.5">
            {logs.map((log) => (
              <div key={log.id} className="rounded-xl border border-border bg-card p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">+{log.recipient_phone}</span>
                  <span className={log.status === "failed" ? "font-semibold text-expense" : "font-semibold text-whatsapp"}>
                    {STATUS_LABELS[log.status] ?? log.status}
                  </span>
                </div>
                <p className="whitespace-pre-line text-xs text-muted-foreground">{log.message_body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}