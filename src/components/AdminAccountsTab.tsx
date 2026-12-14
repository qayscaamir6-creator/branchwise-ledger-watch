import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  adminAssignBranch,
  adminCreateBranchAccount,
  adminCreateCoAdmin,
  adminDeleteEmployeeAccount,
  adminListUsers,
  adminRenameBranch,
  adminUpdateUserPassword,
  type UserContextDto,
} from "@/lib/accounting.functions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { adminLabelForRoles, canEditAccount, MAIN_ADMIN_ROLE, normalizeLoginUsername, validateCoAdminUsername } from "@/lib/account-rules";
import { canDeleteAccount, displayLogin, usernameFromBranchName, validateBranchName, validateBranchUsername, validateNewPassword } from "@/lib/account-rules";

import { PresenceBadge } from "./PresenceBadge";
import { latestShopSeen } from "@/lib/presence";
import type { AccountPresence } from "@/hooks/usePresence";

import { StaffTeamsCard } from "./StaffTeamsCard";

type AccountSelection = { user_id: string; email: string; full_name: string };

interface AdminAccountsTabProps {
  ctx: UserContextDto;
  presence: AccountPresence;
}

export function AdminAccountsTab({ ctx, presence }: AdminAccountsTabProps) {
  const queryClient = useQueryClient();
  const listUsersFn = useServerFn(adminListUsers);
  const createBranchAccFn = useServerFn(adminCreateBranchAccount);
  const assignBranchFn = useServerFn(adminAssignBranch);
  const renameBranchFn = useServerFn(adminRenameBranch);
  const updatePasswordFn = useServerFn(adminUpdateUserPassword);
  const deleteAccountFn = useServerFn(adminDeleteEmployeeAccount);
  const createCoAdminFn = useServerFn(adminCreateCoAdmin);
  const [coName, setCoName] = useState("");
  const [coUsername, setCoUsername] = useState("");
  const [coPassword, setCoPassword] = useState("");
  const [creatingCo, setCreatingCo] = useState(false);

  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [branchId, setBranchId] = useState(ctx.branches[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Record<string, string>>({});
  const [editingTarget, setEditingTarget] = useState<Record<string, string>>({});
  const [savingBranches, setSavingBranches] = useState<Record<string, boolean>>({});
  const [passwordAccount, setPasswordAccount] = useState<AccountSelection | null>(null);
  const [deleteAccount, setDeleteAccount] = useState<AccountSelection | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => listUsersFn(),
  });

  const selectedBranch = ctx.branches.find((b) => b.id === branchId);
  const selectedUsername = selectedBranch ? usernameFromBranchName(selectedBranch.name) : "";

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchId) return;
    setCreating(true);
    try {
      const created = await createBranchAccFn({ data: { password, fullName, branchId } });
      toast.success(`Akoonka waa la sameeyay. Username-ka gelitaanka: ${created.username}`);
      setFullName("");
      setPassword("");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Samaynta akoonka way fashilantay.");
    } finally {
      setCreating(false);
    }
  };

  const handleCreateCoAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingCo) return;
    const usernameCheck = validateCoAdminUsername(coUsername, ctx.branches.map((b) => b.name));
    if (!usernameCheck.ok) { toast.error(usernameCheck.error); return; }
    const passwordCheck = validateNewPassword(coPassword);
    if (!passwordCheck.ok) { toast.error(passwordCheck.error); return; }
    setCreatingCo(true);
    try {
      const created = await createCoAdminFn({ data: { username: coUsername, fullName: coName, password: coPassword } });
      toast.success(`Maamulaha Shaqada waa la sameeyay. Username-ka gelitaanka: ${created.username}`);
      setCoName("");
      setCoUsername("");
      setCoPassword("");
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Samaynta Maamulaha Shaqada way fashilantay.");
    } finally {
      setCreatingCo(false);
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
    const nameCheck = validateBranchName(name);
    if (!nameCheck.ok) {
      toast.error(nameCheck.error);
      return;
    }
    const usernameCheck = validateBranchUsername(name, ctx.branches.filter((other) => other.id !== b.id).map((other) => other.name));
    if (!usernameCheck.ok) {
      toast.error(usernameCheck.error);
      return;
    }
    if (!Number.isFinite(targetAmount) || targetAmount < 0) {
      toast.error("Xisaabta laga rabo waa inay noqotaa tiro sax ah (0 ama ka badan).");
      return;
    }
    setSavingBranches((prev) => ({ ...prev, [b.id]: true }));
    try {
      await renameBranchFn({ data: { branchId: b.id, name, targetAmount } });
      toast.success("Xogta meheradda iyo Xisaabta Laga Rabo waa la kaydiyay.");
      await queryClient.invalidateQueries({ queryKey: ["my-context"] });
      setEditingBranch((prev) => { const next = { ...prev }; delete next[b.id]; return next; });
      setEditingTarget((prev) => { const next = { ...prev }; delete next[b.id]; return next; });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kaydinta meheradda way fashilantay.");
    } finally {
      setSavingBranches((prev) => ({ ...prev, [b.id]: false }));
    }
  };

  const closePassword = () => {
    setPasswordAccount(null);
    setNewPassword("");
    setConfirmPassword("");
  };

  const handlePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!passwordAccount || savingPassword) return;
    const check = validateNewPassword(newPassword);
    if (!check.ok) { toast.error(check.error); return; }
    if (newPassword !== confirmPassword) {
      toast.error("Labada eray ee sirta ahi isku mid ma aha.");
      return;
    }
    setSavingPassword(true);
    try {
      await updatePasswordFn({ data: { targetUserId: passwordAccount.user_id, newPassword } });
      closePassword();
      toast.success("Erayga sirta ah waa la beddelay.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Beddelista erayga sirta ah way fashilantay.");
    } finally { setSavingPassword(false); }
  };

  const handleDelete = async () => {
    if (!deleteAccount || deleting) return;
    setDeleting(true);
    try {
      await deleteAccountFn({ data: { targetUserId: deleteAccount.user_id } });
      setDeleteAccount(null);
      await queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      await queryClient.invalidateQueries({ queryKey: ["audit-log"] });
      toast.success("Akoonka waa la tirtiray.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tirtirista akoonka way fashilantay.");
    } finally { setDeleting(false); }
  };

  return (
    <div className="space-y-6">
      <StaffTeamsCard ctx={ctx} />
      <Card className="border-border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Samee Akoon Meherad</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="accName">Magaca mas'uulka</Label>
              <Input id="accName" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Tusaale: Maxamed Suldaan" required />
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
              <p className="text-sm font-medium leading-none">Username-ka gelitaanka</p>
              <p className="flex h-9 items-center rounded-md border border-border bg-muted px-3 text-sm font-semibold text-foreground" data-testid="derived-username">
                {selectedUsername || "—"}
              </p>
              <p className="text-xs text-muted-foreground">Waa magaca meheradda; si toos ah ayaa loo qaadaa.</p>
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

      {ctx.isMainAdmin && (
        <Card className="border-gold shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
              Samee Maamulaha Shaqada &amp; Shaqaalaha (Admin Labaad)
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Maamulaha Shaqada wuxuu maamulaa shaqaalaha iyo Xaadiriska (cafinta ganaaxa $3), wuxuu saxaa xisaabaadka meheradaha, wuxuu diraa Fariimaha iyo codadka, wuxuuna damin karaa qaylada. Ma beddeli karo, mana tirtiri karo akoonka Admin Guud.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateCoAdmin} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="coName">Magaca Maamulaha Shaqada</Label>
                <Input id="coName" value={coName} onChange={(e) => setCoName(e.target.value)} placeholder="Tusaale: Axmed Cali" minLength={2} maxLength={80} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="coUsername">Username-ka gelitaanka</Label>
                <Input id="coUsername" value={coUsername} onChange={(e) => setCoUsername(e.target.value)} placeholder="Tusaale: admin2" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} required />
                {coUsername.trim() !== "" && (
                  <p className="text-xs text-muted-foreground">Wuxuu ku gelayaa: <span className="font-semibold text-foreground">{normalizeLoginUsername(coUsername) || "—"}</span></p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="coPass">Erayga sirta ah</Label>
                <Input id="coPass" type="password" autoComplete="new-password" value={coPassword} onChange={(e) => setCoPassword(e.target.value)} placeholder="Ugu yaraan 6 xaraf" minLength={6} maxLength={72} required />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={creatingCo} className="w-full gap-2 sm:w-auto">
                  <ShieldCheck className="h-4 w-4" />
                  {creatingCo ? "Waa la samaynayaa..." : "Samee Maamulaha Shaqada"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Akoonnada Diiwaangashan</h2>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Waa la soo dejinayaa...</p>
        ) : (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.user_id} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{u.full_name || displayLogin(u.email)}</p>
                  {ctx.isMainAdmin && adminLabelForRoles(u.roles) === null && <PresenceBadge lastSeen={presence.rows.find((r) => r.user_id === u.user_id)?.last_seen_at} nowMs={presence.nowMs} unavailable={presence.unavailable} loading={presence.loading} />}
                  <p className="truncate text-xs text-muted-foreground">
                    {u.roles.includes(MAIN_ADMIN_ROLE)
                      ? `${displayLogin(u.email)} • Admin Guud (username: admin)`
                      : adminLabelForRoles(u.roles)
                        ? `Maamulaha Shaqada • Username: ${displayLogin(u.email)}`
                        : `Username: ${displayLogin(u.email)}`}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                {adminLabelForRoles(u.roles) === null && (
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
                {canEditAccount({ actorUserId: ctx.userId, targetUserId: u.user_id, targetRoles: u.roles, actorIsMainAdmin: ctx.isMainAdmin }).allowed && (
                <Button type="button" variant="outline" size="icon" title="Beddel erayga sirta ah" aria-label={`Beddel erayga sirta ah: ${displayLogin(u.email)}`} onClick={() => { setNewPassword(""); setConfirmPassword(""); setPasswordAccount(u); }}>
                  <KeyRound className="h-4 w-4" />
                </Button>
                )}
                {canDeleteAccount({ actorUserId: ctx.userId, targetUserId: u.user_id, targetRoles: u.roles, actorIsMainAdmin: ctx.isMainAdmin }).allowed && (
                  <Button type="button" variant="outline" size="icon" className="text-destructive hover:text-destructive" title="Tirtir akoonka" aria-label={`Tirtir akoonka: ${displayLogin(u.email)}`} onClick={() => setDeleteAccount(u)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Meheradaha &amp; Xadka Laga Rabo (Target)</h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {ctx.branches.map((b) => {
            const currentName = editingBranch[b.id] ?? b.name;
            const currentTarget = editingTarget[b.id] ?? String(b.target_amount);
            const changed = currentName !== b.name || Number(currentTarget) !== b.target_amount;
            return (
              <div key={b.id} className="space-y-2 rounded-lg border border-border bg-card p-3">
                <h3 className="text-sm font-medium">Meherad {b.branch_number}</h3>
                {ctx.isMainAdmin && <PresenceBadge lastSeen={latestShopSeen(presence.rows, b.id)} nowMs={presence.nowMs} unavailable={presence.unavailable} loading={presence.loading} />}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Magaca</Label>
                    <Input
                      value={currentName}
                      minLength={2}
                      maxLength={60}
                      disabled={savingBranches[b.id] === true}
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
                      disabled={savingBranches[b.id] === true}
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
                  disabled={!changed || savingBranches[b.id] === true}
                  onClick={() => handleSaveBranch(b)}
                >
                  {savingBranches[b.id] ? "Waa la kaydinayaa..." : "Kaydi Isbeddelka"}
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      <Dialog open={passwordAccount !== null} onOpenChange={(open) => { if (!open && !savingPassword) closePassword(); }}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <DialogHeader>
            <DialogTitle>Beddel erayga sirta ah</DialogTitle>
            <DialogDescription className="break-all">{passwordAccount?.full_name} — {passwordAccount ? displayLogin(passwordAccount.email) : ""}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handlePassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="newAccountPassword">Erayga sirta ah ee cusub</Label>
              <Input id="newAccountPassword" type="password" autoComplete="new-password" minLength={6} maxLength={72} required value={newPassword} disabled={savingPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmAccountPassword">Xaqiiji erayga sirta ah</Label>
              <Input id="confirmAccountPassword" type="password" autoComplete="new-password" minLength={6} maxLength={72} required value={confirmPassword} disabled={savingPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" disabled={savingPassword} onClick={closePassword}>Ka noqo</Button>
              <Button type="submit" disabled={savingPassword}>{savingPassword ? "Waa la kaydinayaa..." : "Kaydi erayga sirta ah"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleteAccount !== null} onOpenChange={(open) => { if (!open && !deleting) setDeleteAccount(null); }}>
        <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Tirtir akoonkan?</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              {deleteAccount?.full_name || (deleteAccount ? displayLogin(deleteAccount.email) : "")}: Akoonkan mar dambe ma geli karo abka. Xisaabaadkii iyo diiwaannadii hore way sii jirayaan. Tirtiristan lama soo celin karo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel disabled={deleting}>Ka noqo</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={deleting} onClick={handleDelete}>{deleting ? "Waa la tirtirayaa..." : "Tirtir akoonka"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}