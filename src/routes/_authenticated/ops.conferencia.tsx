import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { DeliveryReviews } from "@/components/finance/delivery-reviews";
import { requireRoles } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/ops/conferencia")({
  head: () => ({
    meta: [
      { title: "Conferência de entregas — InfinitLog" },
      { name: "description", content: "Conferência operacional das entregas antes da liberação do frete para pagamento ao motorista." },
      { property: "og:title", content: "Conferência de entregas — InfinitLog" },
      { property: "og:description", content: "Conferência operacional das entregas antes da liberação do frete para pagamento." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  // A tela é só para quem confere; o banco recusa a consulta dos demais perfis.
  beforeLoad: async ({ context }) => {
    const user = (context as { user?: { id: string } }).user;
    if (!user) throw redirect({ to: "/auth" });
    const roles = await requireRoles(user.id);
    if (!roles.includes("admin") && !roles.includes("logistics")) throw redirect({ to: "/painel-operacao" });
  },
  component: ConferenciaPage,
  errorComponent: ({ error }) => (
    <p role="alert" className="p-6 text-sm text-destructive">Não foi possível abrir a conferência: {error instanceof Error ? error.message : "tente novamente."}</p>
  ),
});

function ConferenciaPage() {
  return (
    <AppShell title="Conferência de entregas" subtitle="Confira a entrega e aprove para liberar o pagamento do frete">
      <DeliveryReviews />
    </AppShell>
  );
}
