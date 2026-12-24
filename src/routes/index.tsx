import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getUserRolesCached, primaryRole, homeForRole } from "@/lib/roles";
import { PremiumHome } from "@/components/premium-home";
import { homeDesignQuery, homeDesignSchema } from "@/lib/home-design";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "INFINITLOG VAPT VUPT — Sua carga em boas mãos." },
      {
        name: "description",
        content:
          "Tecnologia, rastreamento e controle logístico para acompanhar sua operação do início à entrega. Acesse sua área ou rastreie sua carga.",
      },
      { property: "og:title", content: "InfinitLog Transportes" },
      {
        property: "og:description",
        content: "Tecnologia, rastreamento e controle logístico do início à entrega.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { design?: "current" | "premium-map" } => {
    const parsed = homeDesignSchema.safeParse(search.design);
    return parsed.success ? { design: parsed.data } : {};
  },
  component: LandingPage,
});

function LandingPage() {
  const navigate = useNavigate();
  const { design: preview } = Route.useSearch();
  const settings = useQuery(homeDesignQuery);
  // Keep the existing public appearance lookup and preview control; both layouts share the renewed public experience.
  const design = preview ?? settings.data?.design ?? 'current';

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session && !preview) {
        getUserRolesCached(data.session.user.id)
          .then((roles) => {
            // Sem papéis: fica na página inicial (evita ciclo de redirecionamentos).
            if (roles.length === 0) return;
            navigate({ to: homeForRole(primaryRole(roles)), replace: true });
          })
          // Sessão recusada ou sem conexão: a página inicial continua visível.
          .catch(() => undefined);
      }
    });
  }, [navigate, preview]);

  return <div data-home-design={design}><PremiumHome /></div>;
}
