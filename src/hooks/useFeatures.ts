import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { UserContextDto } from "@/lib/accounting.functions";
import { levelFor, toLevel, type FeatureLevel, type RegistryRow } from "@/lib/features";

export const REGISTRY_COLUMNS = "key, label, manager_default, employee_default, is_custom, hidden, description";

/** The signed-in account's level per section, decided by the database and refreshed by the useMessaging channel. */
export function useFeatures(ctx: Pick<UserContextDto, "userId" | "isMainAdmin">) {
  const levels = useQuery({
    queryKey: ["features", "levels", ctx.userId],
    queryFn: async (): Promise<Record<string, FeatureLevel>> => {
      const { data, error } = await supabase.rpc("my_feature_levels");
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((row) => [row.key, toLevel(row.level)]));
    },
  });
  const registry = useQuery({
    queryKey: ["features", "registry"],
    queryFn: async (): Promise<RegistryRow[]> => {
      const { data, error } = await supabase.from("feature_registry").select(REGISTRY_COLUMNS).order("created_at").order("key");
      if (error) throw error;
      return data ?? [];
    },
  });
  const map = levels.data;
  const level = useCallback((key: string) => levelFor(map, key, ctx.isMainAdmin), [map, ctx.isMainAdmin]);
  const modules = useMemo(
    () => (registry.data ?? []).filter((row) => row.is_custom && (ctx.isMainAdmin || (!row.hidden && level(row.key) !== "off"))),
    [registry.data, ctx.isMainAdmin, level],
  );
  return { ready: ctx.isMainAdmin || levels.isSuccess, failed: !ctx.isMainAdmin && levels.isError, level, modules, registry: registry.data ?? [] };
}

export type Features = ReturnType<typeof useFeatures>;
