import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useWithdrawalAccount(userId: string) {
  return useQuery({
    queryKey: ["withdrawal-account-number", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("current_withdrawal_account_number");
      if (error) throw error;
      if (!data) throw new Error("Lambarka akoonka dhexe lama dejin.");
      return data;
    },
  });
}