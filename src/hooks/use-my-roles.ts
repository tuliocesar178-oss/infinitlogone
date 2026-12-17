import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getUserRolesCached, type AppRole } from "@/lib/roles";

export type MyRoles = { userId: string | null; roles: AppRole[]; isAdmin: boolean; isFinance: boolean; isOperations: boolean };

const EMPTY: MyRoles = { userId: null, roles: [], isAdmin: false, isFinance: false, isOperations: false };

/** Perfis do usuário atual. Só orienta a tela: o banco confere cada ação de novo. */
export function useMyRoles(): MyRoles {
  const { data } = useQuery({
    queryKey: ["my-roles"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<MyRoles> => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return EMPTY;
      const roles = await getUserRolesCached(auth.user.id);
      const isAdmin = roles.includes("admin");
      return {
        userId: auth.user.id,
        roles,
        isAdmin,
        isFinance: isAdmin || roles.includes("financeiro"),
        isOperations: isAdmin || roles.includes("logistics"),
      };
    },
  });
  return data ?? EMPTY;
}
