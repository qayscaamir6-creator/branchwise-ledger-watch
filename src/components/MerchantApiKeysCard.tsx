import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  EMPTY_MERCHANT_CREDENTIALS,
  MERCHANT_FIELDS,
  normalizeMerchantCredentials,
  type MerchantCredentials,
} from "@/lib/merchant-credentials";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const COLUMNS = "waafi_merchant_uid, waafi_api_user_id, waafi_api_key, edahab_api_key, edahab_secret_key";
const GROUPS = [
  { title: "ZAAD / WaafiPay", prefix: "waafi_" },
  { title: "eDahab", prefix: "edahab_" },
] as const;

/** Rendered only for Admin Guud; RLS on merchant_api_credentials is the real boundary. */
export function MerchantApiKeysCard({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["merchant-api-credentials", userId];
  const saved = useQuery({
    queryKey,
    queryFn: async (): Promise<MerchantCredentials> => {
      const { data, error } = await supabase.from("merchant_api_credentials").select(COLUMNS).maybeSingle();
      if (error) throw error;
      return data ?? EMPTY_MERCHANT_CREDENTIALS;
    },
  });
  const [draft, setDraft] = useState<MerchantCredentials | null>(null);
  const [visible, setVisible] = useState(false);
  const values = draft ?? saved.data ?? EMPTY_MERCHANT_CREDENTIALS;
  const mutation = useMutation({
    mutationFn: async (value: MerchantCredentials) => {
      const { error } = await supabase.from("merchant_api_credentials").upsert({ id: true, ...value });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setDraft(null);
      setVisible(false);
      toast.success("Furayaasha API waa la kaydiyay ✅");
    },
    onError: () => toast.error("Furayaasha lama kaydin karin. Mar kale isku day."),
  });
  const busy = saved.isPending || mutation.isPending;
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm" data-testid="merchant-api-keys">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <KeyRound className="h-5 w-5 shrink-0" />
            <span className="truncate">Furayaasha Merchant API</span>
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Admin Guud oo keliya ayaa arki kara ama beddeli kara furayaashan.</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {visible ? "Qari" : "Muuji"}
        </Button>
      </div>
      {GROUPS.map((group) => (
        <fieldset key={group.prefix} className="space-y-3 rounded-xl border border-border p-3">
          <legend className="px-1 text-sm font-bold text-foreground">{group.title}</legend>
          {MERCHANT_FIELDS.filter((field) => field.key.startsWith(group.prefix)).map((field) => (
            <label key={field.key} className="block space-y-1 text-sm font-semibold text-foreground">
              <span>{field.label}</span>
              <Input
                type={field.secret && !visible ? "password" : "text"}
                name={field.key}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={field.secret ? "••••••" : ""}
                maxLength={field.max}
                value={values[field.key]}
                disabled={busy || saved.isError}
                onChange={(event) => setDraft({ ...values, [field.key]: event.target.value })}
              />
            </label>
          ))}
        </fieldset>
      ))}
      {saved.isError && <p role="alert" className="text-sm text-destructive">Furayaasha lama soo dejin karin. Mar kale fur Dejinta.</p>}
      <Button
        disabled={busy || saved.isError || draft === null}
        className="gap-2 bg-income text-income-foreground hover:bg-income/90"
        onClick={() => {
          const result = normalizeMerchantCredentials(values);
          if (!result.ok) { toast.error(result.error); return; }
          mutation.mutate(result.value);
        }}
      >
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Kaydi Furayaasha API
      </Button>
    </section>
  );
}
