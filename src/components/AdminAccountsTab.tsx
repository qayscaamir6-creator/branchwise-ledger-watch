import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  adminAssignBranch,
  adminCreateBranchAccount,
  adminListUsers,
  adminRenameBranch,
  type UserContextDto,
} from "@/lib/accounting.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface AdminAccountsTabProps {
  ctx: UserContextDto;
}

export function AdminAccountsTab({ ctx }: AdminAccountsTabProps) {
  const queryClient = useQueryClient();
  const listUsersFn = useServerFn(adminListUsers);
  const createBranchAccFn = useServerFn(adminCreateBranchAccount);
  const assignBranchFn = useServerFn(adminAssignBranch);
  const renameBranchFn = useServerFn(adminRenameBranch);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [branchId, setBranchId] = useState(ctx.branches[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Record<string, string>>({});
  const [editingTarget, setEditingTarget] = useState<Record<string, string>>({});

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listUsersFn(),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    setCreating(true);
    try {
      await createBranchAccFn({ data: { email, password, fullName, branchId } });
      toast.success("Akoonka meheradda waa la sameeyay.");
      setFullName("");
      setEmail("");
      setPassword("");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Samaynta akoonka way fashilantay.");
    } finally {
      setCreating(false);
    }
  };

  const handleAssign = async (targetUserId: string, nextBranchId: string) => {
    try {
      await assignBranchFn({
        data: { targetUserId, branchId: nextBranchId === "none" ? null : nextBranchId },
      });
      toast.success("Meheradda akoonka waa la cusboonaysiiyay.");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Beddelku wuu fashilmay.");
    }
  };

  const handleSaveBranch = async (b: UserContextDto["branches"][number]) => {
    const name = (editingBranch[b.id] ?? b.name).trim();
    const rawTarget = editingTarget[b.id] ?? String(b.target_amount);
    const targetAmount = rawTarget.trim() === "" ? 0 : Number(rawTarget);
    if (!name) return;
    if (!Number.isFinite(targetAmount) || targetAmount < 0) {
      toast.error("Xisaabta laga rabo waa inay noqotaa tiro sax ah (0 ama ka badan).");
      return;
    }
    try {
      await renameBranchFn({ data: { branchId: b.id, name, targetAmount } });
      toast.success("Xogta meheradda iyo Xisaabta Laga Rabo waa la kaydiyay.");
      await queryClient.invalidateQueries({ queryKey: ["my-context"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kaydinta meheradda way fashilantay.");
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Samee Akoon Meherad (1 ilaa 8)</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="accName">Magaca mas'uulka</Label>
              <Input id="accName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Tusaale: Maxamed Meherad 1" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accBranch">Meheradda</Label>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger id="accBranch"><SelectValue placeholder="Dooro meherad" /></SelectTrigger>
                <SelectContent>
                  {ctx.branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accEmail">Iimaylka gelitaanka</Label>
              <Input id="accEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="meherad1@suldaan.com" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accPass">Erayga sirta ah</Label>
              <Input id="accPass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Ugu yaraan 6 xaraf" minLength={6} required />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={creating} className="w-full sm:w-auto gap-2">
                <UserPlus className="h-4 w-4" />
                {creating ? "Waa la samaynayaa..." : "Samee Akoonka Meheradda"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Akoonnada Diiwaangashan</h2>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
        ) : (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.user_id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{u.full_name || u.email}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.email} {u.roles.includes("admin") ? "• Admin" : ""}
                  </p>
                </div>
                {!u.roles.includes("admin") && (
                  <Select value={u.branch_id ?? "none"} onValueChange={(val) => handleAssign(u.user_id, val)}>
                    <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Lama xirin meherad</SelectItem>
                      {ctx.branches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">8-da Meheradood &amp; Xisaabta Laga Rabo (Target)</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {ctx.branches.map((b) => {
            const currentName = editingBranch[b.id] ?? b.name;
            const currentTarget = editingTarget[b.id] ?? String(b.target_amount);
            const changed = currentName !== b.name || Number(currentTarget) !== b.target_amount;
            return (
              <div key={b.id} className="space-y-2 rounded-xl border border-border bg-card p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Magaca</Label>
                    <Input
                      value={currentName}
                      onChange={(e) => setEditingBranch((prev) => ({ ...prev, [b.id]: e.target.value }))}
                      aria-label={`Magaca meheradda ${b.branch_number}`}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Laga Rabo ({ctx.currencyCode})</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={currentTarget}
                      onChange={(e) => setEditingTarget((prev) => ({ ...prev, [b.id]: e.target.value }))}
                      aria-label={`Xisaabta laga rabo ${b.name}`}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={!changed}
                  onClick={() => handleSaveBranch(b)}
                >
                  Kaydi Isbeddelka
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}