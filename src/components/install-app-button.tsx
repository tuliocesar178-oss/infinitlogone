import { useEffect, useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  canPromptInstall,
  isStandalone,
  promptInstall,
  subscribeInstall,
  wasInstalled,
} from "@/lib/pwa";

/**
 * Botão "Instalar INFINITLOG".
 * - Chrome (Android/desktop) com oferta disponível: abre o diálogo nativo.
 * - Sem oferta: mantém o acesso e mostra instruções conforme o dispositivo.
 * - Dentro do app já instalado: não aparece.
 */
export function InstallAppButton({ className }: { className?: string }) {
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const installed = useSyncExternalStore(subscribeInstall, wasInstalled, () => false);
  // Ambiente só é conhecido após hidratação (evita divergência com o SSR).
  const [env, setEnv] = useState<{ ios: boolean; standalone: boolean } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    setEnv({
      ios: /iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
      standalone: isStandalone(),
    });
  }, []);

  if (!env || env.standalone || installed) return null;

  async function onClick() {
    if (!canPrompt) {
      setHelpOpen(true);
      return;
    }
    try {
      const outcome = await promptInstall();
      if (outcome === "accepted") toast.success("Instalação do INFINITLOG aceita. Confira a tela inicial.");
      else if (outcome === "dismissed") toast("Instalação cancelada.");
      else setHelpOpen(true);
    } catch {
      setHelpOpen(true);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className={className} onClick={onClick}>
        <Download className="h-4 w-4" /> Instalar INFINITLOG
      </Button>
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Instalar INFINITLOG</DialogTitle>
            <DialogDescription>
              {env.ios
                ? "No iPhone ou iPad, abra o site no Safari para adicionar o aplicativo à tela inicial."
                : "Se a instalação automática não estiver disponível, use o menu do navegador. As opções podem variar conforme o dispositivo."}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">Na prévia, abra primeiro o site publicado no navegador do celular:</p>
          <a href="https://infinitlogone.lovable.app" target="_blank" rel="noopener noreferrer" className="break-all text-sm font-semibold text-primary underline underline-offset-4">Abrir site publicado</a>
          {env.ios ? (
            <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
              <li>No Safari, toque em <strong>Compartilhar</strong>.</li>
              <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
              <li>Confirme em <strong>Adicionar</strong>.</li>
            </ol>
          ) : (
            <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
              <li>Abra o menu ⋮ do Chrome ou o menu do seu navegador.</li>
              <li>Procure <strong>Instalar app</strong>, <strong>Instalar INFINITLOG</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
              <li>Se a opção aparecer, selecione-a e confirme a instalação.</li>
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
