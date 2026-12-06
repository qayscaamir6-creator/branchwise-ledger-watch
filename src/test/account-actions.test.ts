import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  roleRead: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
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
  supabaseAdmin: { auth: { admin: { updateUserById: mocks.updateUser, deleteUser: mocks.deleteUser } } },
}));

import { adminDeleteEmployeeAccount, adminUpdateUserPassword } from "@/lib/accounting.functions";

const context = {
  userId: "00000000-0000-4000-8000-000000000001",
  supabase: {
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: mocks.roleRead }) }),
  },
};
const employeeId = "00000000-0000-4000-8000-000000000002";
// The mock replaces RPC serialization with direct handler execution.
const deleteAccount = adminDeleteEmployeeAccount as unknown as (input: { data: { targetUserId: string }; context: typeof context }) => Promise<unknown>;
const changePassword = adminUpdateUserPassword as unknown as (input: { data: { targetUserId: string; newPassword: string }; context: typeof context }) => Promise<unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: true, error: null });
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
  it("refuses to delete an Admin", async () => {
    mocks.roleRead.mockResolvedValue({ data: [{ role: "admin" }], error: null });
    await expect(deleteAccount({ context, data: { targetUserId: employeeId } })).rejects.toThrow();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
  it("deletes the employee login without deleting ledger entries", async () => {
    await deleteAccount({ context, data: { targetUserId: employeeId } });
    expect(mocks.deleteUser).toHaveBeenCalledWith(employeeId);
  });
});