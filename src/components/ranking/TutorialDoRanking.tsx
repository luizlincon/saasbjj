import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CHAVE_TUTORIAL_RANKING, PASSOS_DO_TUTORIAL } from "@/lib/ranking-tutorial";

/** Botão "Como jogar" + o tutorial, que abre sozinho na primeira visita (a escolha fica guardada no aparelho). */
export function TutorialDoRanking() {
  const [aberto, setAberto] = useState(false);
  const [passo, setPasso] = useState(0);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(CHAVE_TUTORIAL_RANKING)) setAberto(true);
    } catch {
      // Sem localStorage (modo privado): o botão "Como jogar" continua disponível.
    }
  }, []);

  function mudar(valor: boolean) {
    setAberto(valor);
    if (valor) {
      setPasso(0);
      return;
    }
    try {
      window.localStorage.setItem(CHAVE_TUTORIAL_RANKING, "1");
    } catch {
      // idem
    }
  }

  const atual = PASSOS_DO_TUTORIAL[passo]!;
  const ultimo = passo === PASSOS_DO_TUTORIAL.length - 1;

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => mudar(true)}>
        <HelpCircle className="mr-1.5 h-4 w-4" aria-hidden />
        Como jogar
      </Button>
      <Dialog open={aberto} onOpenChange={mudar}>
        <DialogContent className="max-w-md">
          <DialogHeader className="items-center text-center">
            <span aria-hidden className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-border bg-muted text-5xl">
              {atual.peca}
            </span>
            <DialogTitle className="mt-2 font-display text-2xl">{atual.titulo}</DialogTitle>
            <DialogDescription className="text-left text-sm leading-relaxed text-foreground/80">{atual.texto}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center gap-1.5" aria-label={`Passo ${passo + 1} de ${PASSOS_DO_TUTORIAL.length}`}>
            {PASSOS_DO_TUTORIAL.map((p, i) => (
              <span key={p.titulo} className={`h-1.5 rounded-full transition-all ${i === passo ? "w-6 bg-primary" : "w-1.5 bg-border"}`} />
            ))}
          </div>
          <div className="flex justify-between gap-2">
            <Button type="button" variant="ghost" disabled={passo === 0} onClick={() => setPasso((p) => Math.max(0, p - 1))}>
              Voltar
            </Button>
            {ultimo ? (
              <Button type="button" onClick={() => mudar(false)}>
                Entendi, vamos jogar!
              </Button>
            ) : (
              <Button type="button" onClick={() => setPasso((p) => p + 1)}>
                Próximo
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
