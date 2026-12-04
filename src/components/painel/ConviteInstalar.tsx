import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { descartarEventoDeInstalar, eventoDeInstalar, observarEventoDeInstalar } from "@/lib/instalar-evento";
import { CHAVE_CONVITE_INSTALAR, deveConvidarInstalar, sistemaDoAparelho, type SistemaDoAparelho } from "@/lib/instalar-app";

const lerDispensa = (): number | null => {
  try {
    const v = Number(localStorage.getItem(CHAVE_CONVITE_INSTALAR));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};

/**
 * Convite discreto para pôr o sistema na tela inicial do celular (o "Cheguei!" fica a um toque). Só aparece no celular, só se o app
 * ainda não está instalado e some por 30 dias depois de dispensado. Nunca quebra a tela: qualquer falha do navegador apenas esconde o convite.
 * O aviso de instalação do Android é guardado desde o carregamento da página (`instalar-evento`), então não se perde.
 */
export function ConviteInstalar() {
  const [podeInstalar, setPodeInstalar] = useState(false);
  const [sistema, setSistema] = useState<SistemaDoAparelho>("outro");
  const [standalone, setStandalone] = useState(true);
  const [dispensadoEm, setDispensadoEm] = useState<number | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    try {
      setSistema(sistemaDoAparelho(navigator.userAgent, navigator.maxTouchPoints ?? 0));
      setStandalone(
        window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as unknown as { standalone?: boolean }).standalone === true,
      );
      setDispensadoEm(lerDispensa());
    } catch {
      /* sem acesso ao aparelho: o convite simplesmente não aparece */
    }
    setPodeInstalar(eventoDeInstalar() !== null);
    setPronto(true);
    return observarEventoDeInstalar(() => setPodeInstalar(eventoDeInstalar() !== null));
  }, []);

  const dispensar = () => {
    const agora = Date.now();
    try {
      localStorage.setItem(CHAVE_CONVITE_INSTALAR, String(agora));
    } catch {
      /* sem armazenamento: some só nesta visita */
    }
    setDispensadoEm(agora);
  };

  if (!pronto || !deveConvidarInstalar({ sistema, standalone, podeInstalar, dispensadoEm, agora: Date.now() })) return null;

  const instalar = async () => {
    const evento = eventoDeInstalar();
    try {
      await evento?.prompt();
      await evento?.userChoice;
    } catch {
      /* o navegador recusou: segue sem instalar */
    }
    descartarEventoDeInstalar(); // o evento só vale uma vez
  };

  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-card p-4" role="note">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        {sistema === "ios" ? <Share className="h-5 w-5" /> : <Download className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Deixe a Progressive na tela inicial do celular</p>
        {sistema === "ios" ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Toque em <strong>Compartilhar</strong> (o quadrado com a seta) e depois em <strong>Adicionar à Tela de Início</strong>. Aí o “Cheguei!” fica a um toque.
          </p>
        ) : (
          <>
            <p className="mt-0.5 text-xs text-muted-foreground">Abre como um aplicativo, sem digitar o endereço, e o “Cheguei!” fica a um toque.</p>
            <Button size="sm" className="mt-2" onClick={() => void instalar()}>
              Instalar
            </Button>
          </>
        )}
      </div>
      <button type="button" onClick={dispensar} aria-label="Dispensar convite" className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
