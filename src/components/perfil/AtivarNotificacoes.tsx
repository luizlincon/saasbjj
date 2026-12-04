import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff, Share } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sistemaDoAparelho, type SistemaDoAparelho } from "@/lib/instalar-app";
import { chaveParaBytes, estadoDasNotificacoes } from "@/lib/notificacoes-app";
import { cancelarPushFn, chavePushFn, inscreverPushFn, testarPushFn } from "@/services/push.functions";

const temSuporte = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registro(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

const mensagemDeErro = (e: unknown) => (e instanceof Error && e.message ? e.message : "Não deu certo. Tente de novo.");

/**
 * "Lembrete das aulas": liga as notificações neste aparelho (lembrete ~1 h antes de cada aula da turma).
 * `compacto`: no painel, só aparece enquanto há algo a fazer (ativar ou instalar no iPhone); em "Meus dados", sempre.
 */
export function AtivarNotificacoes({ compacto = false }: { compacto?: boolean }) {
  const { data: chave } = useQuery({ queryKey: ["push-chave"], queryFn: () => chavePushFn(), staleTime: 60 * 60_000 });
  const [pronto, setPronto] = useState(false);
  const [sistema, setSistema] = useState<SistemaDoAparelho>("outro");
  const [instalado, setInstalado] = useState(false);
  const [permissao, setPermissao] = useState<"granted" | "denied" | "default" | null>(null);
  const [inscricao, setInscricao] = useState<PushSubscription | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        setSistema(sistemaDoAparelho(navigator.userAgent, navigator.maxTouchPoints ?? 0));
        setInstalado(
          window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as unknown as { standalone?: boolean }).standalone === true,
        );
        if (temSuporte()) {
          setPermissao(Notification.permission);
          const reg = await navigator.serviceWorker.getRegistration("/");
          const atual = (await reg?.pushManager.getSubscription()) ?? null;
          if (vivo) setInscricao(atual);
        }
      } catch {
        /* navegador sem acesso: fica como "pode ativar" ou "sem suporte" */
      }
      if (vivo) setPronto(true);
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const estado = estadoDasNotificacoes({
    pronto,
    chaveDoServidor: chave === undefined ? undefined : chave.chave,
    sistema,
    instalado,
    temSuporte: pronto && temSuporte(),
    permissao,
    inscrito: !!inscricao,
  });

  const ativar = async () => {
    if (!chave?.chave) return;
    setOcupado(true);
    try {
      // O pedido de permissão TEM de sair do toque (o iPhone recusa fora dele): é a primeira coisa aqui.
      const p = await Notification.requestPermission();
      setPermissao(p);
      if (p !== "granted") {
        if (p === "denied") toast.error("Notificações bloqueadas. Libere nas configurações do celular.");
        return;
      }
      const reg = await registro();
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave.chave) }));
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await inscreverPushFn({ data: { endpoint: json.endpoint, keys: json.keys, aparelho: navigator.userAgent.slice(0, 120) } });
      setInscricao(sub);
      toast.success("Pronto! Você vai receber o lembrete 1 hora antes da aula.");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  };

  const desativar = async () => {
    if (!inscricao) return;
    setOcupado(true);
    try {
      await cancelarPushFn({ data: { endpoint: inscricao.endpoint } });
      await inscricao.unsubscribe().catch(() => false);
      setInscricao(null);
      toast.success("Notificações desativadas neste aparelho.");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  };

  const testar = async () => {
    setOcupado(true);
    try {
      await testarPushFn();
      toast.success("Enviamos uma notificação de teste.");
    } catch (e) {
      toast.error(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  };

  if (estado === "carregando" || estado === "desligado_no_servidor") return null;
  if (compacto && estado !== "pode_ativar" && estado !== "instalar_no_iphone") return null;
  if (estado === "sem_suporte" && compacto) return null;

  return (
    <div className={`flex items-start gap-3 rounded-lg border border-border bg-card p-4 ${compacto ? "" : "mt-6 max-w-lg"}`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        {estado === "instalar_no_iphone" ? <Share className="h-5 w-5" /> : estado === "bloqueado" ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Lembrete das aulas</p>
        {estado === "instalar_no_iphone" && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            No iPhone, as notificações só funcionam com o app na tela de início: toque em <strong>Compartilhar</strong> e em{" "}
            <strong>Adicionar à Tela de Início</strong>, abra a Progressive por lá e ative aqui.
          </p>
        )}
        {estado === "sem_suporte" && (
          <p className="mt-0.5 text-xs text-muted-foreground">Este navegador não recebe notificações. No celular, use o Chrome (Android) ou o app na tela de início (iPhone).</p>
        )}
        {estado === "bloqueado" && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            As notificações estão bloqueadas para a Progressive. Libere nas configurações do celular (Notificações) e volte aqui.
          </p>
        )}
        {estado === "pode_ativar" && (
          <>
            <p className="mt-0.5 text-xs text-muted-foreground">Receba no celular um aviso 1 hora antes de cada aula da sua turma.</p>
            <Button size="sm" className="mt-2" disabled={ocupado} onClick={() => void ativar()}>
              Ativar notificações
            </Button>
          </>
        )}
        {estado === "ativo" && (
          <>
            <p className="mt-0.5 text-xs text-muted-foreground">Ativas neste aparelho: o aviso chega 1 hora antes de cada aula.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => void testar()}>
                Enviar teste
              </Button>
              <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => void desativar()}>
                Desativar
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
