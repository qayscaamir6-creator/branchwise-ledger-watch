import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ATTENDANCE_COLUMNS, previousDay, todayInZone, type AttendanceRow, type StaffRow } from "@/lib/attendance";

/** Active staff of one branch; refreshed by the useMessaging realtime channel. */
export function useBranchStaff(branchId: string) {
  return useQuery({
    queryKey: ["staff", branchId],
    queryFn: async (): Promise<StaffRow[]> => {
      const { data, error } = await supabase
        .from("staff_members")
        .select("id, branch_id, full_name, shift, active")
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
