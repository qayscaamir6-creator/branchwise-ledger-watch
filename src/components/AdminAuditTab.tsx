import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MAIN_ADMIN_LABEL } from "@/lib/account-rules";
import { formatMessageTime } from "@/lib/messages";

/** Read-only record of what each Admin did; rows are written by the database and server only. */
export function AdminAuditTab() {
  const { data: rows = [], isLoading, isError } = useQuery({
    queryKey: ["audit-log"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_audit_log")
        .select("id, actor_label, actor_name, action, details, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">Diiwaanka Falalka Admin-ka</h2>
        <p className="text-xs text-muted-foreground">Fal kasta waxaa ku qoran Admin-kii sameeyay: Admin Guud ama Maamulaha Shaqada.</p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
      ) : isError ? (
        <p className="text-sm text-destructive">Diiwaanka lama soo dejin karin. Mar kale isku day.</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Weli wax fal ah lama diiwaangelin.
        </div>
      ) : (
        <ul className="space-y-2" data-testid="audit-log">
          {rows.map((row) => (
            <li key={row.id} className="rounded-xl border border-border bg-card p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 text-sm font-semibold text-foreground">{row.action}</p>
                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatMessageTime(row.created_at)}</span>
              </div>
              {row.details && <p className="mt-0.5 break-words text-sm text-muted-foreground">{row.details}</p>}
              <p className="mt-1.5 text-[11px] font-semibold">
                <span
                  className={`rounded-md px-1.5 py-0.5 ${row.actor_label === MAIN_ADMIN_LABEL ? "bg-navy text-navy-foreground" : "border border-gold bg-gold-soft text-gold-foreground"}`}
                >
                  {row.actor_label}
                </span>
                {row.actor_name && <span className="ml-1.5 font-medium text-muted-foreground">{row.actor_name}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
