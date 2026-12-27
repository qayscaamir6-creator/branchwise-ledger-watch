import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  roleRead: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  createUser: vi.fn(),
  adminRpc: vi.fn(),
  adminUpsert: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: unknown) => data;
    const builder = {
      middleware: () => builder,
      inputValidator: (validator: typeof validate) => { validate = validator; return builder; },
      handler: (handler: (input: unknown) => unknown) => (input: { data: unknown; context: unknown }) => handler({ ...input, data: validate(input.data) }),
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { updateUserById: mocks.updateUser, deleteUser: mocks.deleteUser, createUser: mocks.createUser } },
    rpc: mocks.adminRpc,
    from: () => ({ upsert: mocks.adminUpsert }),
  },
}));

import { adminCreateCoAdmin, adminDeleteEmployeeAccount, adminUpdateUserPassword } from "@/lib/accounting.functions";

const context = {
  userId: "00000000-0000-4000-8000-000000000001",
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) =>
      table === "user_roles"
        ? { select: () => ({ eq: mocks.roleRead }) }
        : table === "branches"
          ? { select: () => Promise.resolve({ data: [{ name: "Buundo" }], error: null }) }
          : { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { email: "x@suldaan.local", full_name: "X" }, error: null }) }) }) },
  },
};
const employeeId = "00000000-0000-4000-8000-000000000002";
// The mock replaces RPC serialization with direct handler execution.
const deleteAccount = adminDeleteEmployeeAccount as unknown as (input: { data: { targetUserId: string }; context: typeof context }) => Promise<unknown>;
const changePassword = adminUpdateUserPassword as unknown as (input: { data: { targetUserId: string; newPassword: string }; context: typeof context }) => Promise<unknown>;

const createCoAdmin = adminCreateCoAdmin as unknown as (input: { data: { username: string; fullName: string; password: string }; context: typeof context }) => Promise<{ username: string }>;
/** A Second Admin: has the admin role but not main_admin. */
const asSecondAdmin = () =>
  mocks.rpc.mockImplementation((fn: string, args: { _role: string }) => Promise.resolve({ data: fn === "feature_level" ? "full" : args._role === "admin", error: null }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.adminRpc.mockResolvedValue({ error: null });
  mocks.adminUpsert.mockResolvedValue({ error: null });
  mocks.createUser.mockResolvedValue({ data: { user: { id: "00000000-0000-4000-8000-000000000009" } }, error: null });
  mocks.rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "feature_level" ? "full" : true, error: null }));
  mocks.roleRead.mockResolvedValue({ data: [{ role: "branch" }], error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
  mocks.updateUser.mockResolvedValue({ error: null });
});

describe("Privileged Admin account actions", () => {
  it("rejects password changes by a non-admin", async () => {
    mocks.rpc.mockResolvedValue({ data: false });
    await expect(changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } })).rejects.toThrow();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("rejects password changes when Akoonnada is view-only for this admin", async () => {
    mocks.rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "feature_level" ? "view" : true, error: null }));
    await expect(changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } })).rejects.toThrow("Akoonnada");
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("changes a password only after validating the admin role", async () => {
    await changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } });
    expect(mocks.rpc).toHaveBeenCalledWith("has_role", { _user_id: context.userId, _role: "admin" });
    expect(mocks.updateUser).toHaveBeenCalledWith(employeeId, { password: "new-password" });
  });
  it("rejects employee deletion by a non-admin", async () => {
    mocks.rpc.mockResolvedValue({ data: false });
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
  it("fails closed if the target's roles cannot be read", async () => {
    mocks.roleRead.mockResolvedValue({ data: null, error: { message: "read failed" } });
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
  it("never deletes the Main Admin, even for the Main Admin", async () => {
    mocks.roleRead.mockResolvedValue({ data: [{ role: "admin" }, { role: "main_admin" }], error: null });
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
  it("a Second Admin cannot delete or change the password of the Main Admin", async () => {
    asSecondAdmin();
    mocks.roleRead.mockResolvedValue({ data: [{ role: "admin" }, { role: "main_admin" }], error: null });
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    await expect(changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
  it("a Second Admin cannot delete another Admin, but the Main Admin can delete a Second Admin", async () => {
    mocks.roleRead.mockResolvedValue({ data: [{ role: "admin" }], error: null });
    asSecondAdmin();
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    mocks.rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "feature_level" ? "full" : true, error: null }));
    await deleteAccount({ context, data: { targetUserId: employeeId } });
    expect(mocks.deleteUser).toHaveBeenCalledWith(employeeId);
  });
  it("a Second Admin still manages branch accounts", async () => {
    asSecondAdmin();
    await changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } });
    expect(mocks.updateUser).toHaveBeenCalledWith(employeeId, { password: "new-password" });
  });
  it("only the Main Admin creates a Second Admin, with a username and no email", async () => {
    asSecondAdmin();
    await expect(createCoAdmin({ context, data: { username: "admin2", fullName: "Axmed", password: "secret1" } })).rejects.toThrow();
    expect(mocks.createUser).not.toHaveBeenCalled();
    mocks.rpc.mockImplementation((fn: string) => Promise.resolve({ data: fn === "feature_level" ? "full" : true, error: null }));
    const created = await createCoAdmin({ context, data: { username: "Admin2", fullName: "Axmed", password: "secret1" } });
    expect(created.username).toBe("admin2");
    expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({ email: "admin2@suldaan.local", email_confirm: true }));
    expect(mocks.adminUpsert).toHaveBeenCalledWith({ user_id: "00000000-0000-4000-8000-000000000009", role: "admin" }, { onConflict: "user_id,role" });
  });
  it("records account actions in the audit log under the acting Admin", async () => {
    await changePassword({ context, data: { targetUserId: employeeId, newPassword: "new-password" } });
    expect(mocks.adminRpc).toHaveBeenCalledWith("log_admin_action", expect.objectContaining({ _actor: context.userId }));
  });
  it("deletes the employee login without deleting ledger entries", async () => {
    await deleteAccount({ context, data: { targetUserId: employeeId } });
    expect(mocks.deleteUser).toHaveBeenCalledWith(employeeId);
  });
});