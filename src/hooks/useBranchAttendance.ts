import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ATTENDANCE_COLUMNS, DEFAULT_ATTENDANCE_SETTINGS, previousDay, todayInZone, toShiftKey, type AttendanceRow, type AttendanceSettings, type ShiftKey, type StaffRow } from "@/lib/attendance";

/** Active staff of one branch; refreshed by the useMessaging realtime channel. */
export function useBranchStaff(branchId: string) {
  return useQuery({
    queryKey: ["staff", branchId],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase
        .from("staff_members")
        .select("id, branch_id, full_name, shift, active, preferred_shift")
        .eq("branch_id", branchId)
        .eq("active", true)
        .order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Today's check-ins of one branch, plus yesterday's so a night shift still open after midnight is included. */
export function useBranchAttendance(branchId: string) {
  return useQuery({
    queryKey: ["attendance", "today", branchId],
    queryFn: async (): Promise<AttendanceRow[]> => {
      const { data, error } = await supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .eq("branch_id", branchId)
        .gte("work_date", previousDay(todayInZone()))
        .order("clock_in_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** One employee's own shifts, newest first: the only attendance history the employee screen shows. */
export function useMyAttendance(staffId: string | null) {
  return useQuery({
    queryKey: ["attendance", "mine", staffId],
    enabled: staffId !== null,
    queryFn: async (): Promise<AttendanceRow[]> => {
      if (!staffId) return [];
      const { data, error } = await supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .eq("staff_id", staffId)
        .order("clock_in_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type ShiftStaff = { id: string; branch_id: string; full_name: string; shift: ShiftKey; accounts: { id: string; name: string }[] };

function parseAccounts(value: unknown): { id: string; name: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const id = (item as Record<string, unknown>)["id"];
    const name = (item as Record<string, unknown>)["name"];
    return typeof id === "string" && typeof name === "string" ? [{ id, name }] : [];
  });
}

/** Active employees who may work on this account, each with every account the Admin assigned to them. */
export function useShiftStaff(userId: string) {
  return useQuery({
    queryKey: ["staff", "shift", userId],
    queryFn: async (): Promise<ShiftStaff[]> => {
      const { data, error } = await supabase.rpc("branch_shift_staff");
      if (error) throw error;
      return (data ?? [])
        .map((row) => ({ id: row.id, branch_id: row.branch_id, full_name: row.full_name, shift: toShiftKey(row.shift), accounts: parseAccounts(row.accounts) }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
    },
  });
}

/** Shift times, grace period and late penalty set by Admin Guud. */
export function useAttendanceSettings() {
  return useQuery({
    queryKey: ["attendance-settings"],
    queryFn: async (): Promise<AttendanceSettings> => {
      const { data, error } = await supabase.from("attendance_settings").select("grace_minutes, late_penalty, day_start, afternoon_start, night_start").maybeSingle();
      if (error) throw error;
      return data ? { ...data, late_penalty: Number(data.late_penalty) } : DEFAULT_ATTENDANCE_SETTINGS;
    },
  });
}
