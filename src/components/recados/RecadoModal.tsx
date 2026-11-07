import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  lerVistosNaSessao,
  montarFila,
  registrarVistoNaSessao,
  type ArmazenamentoSessao,
  type RecadoPendente,
} from "@/lib/recados/fila";
import { marcarRecadoLido, recadosPendentes } from "@/services/recados.functions";

/** `sessionStorage` pode nem existir ou lançar (modo privado, política do navegador): nunca derruba a página. */
function storageDaSessao(): ArmazenamentoSessao | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Recados temporários da administração, um por vez, ao entrar no sistema. Texto puro (as quebras de linha são
 * preservadas por CSS; nada de HTML). Fechar grava a leitura; recados recorrentes não voltam na mesma sessão do
 * navegador. Qualquer falha ao buscar ou gravar fica só no console: o recado nunca pode quebrar a página.
 */
export function RecadoModal() {
  const buscar = useServerFn(recadosPendentes);
  const marcarLido = useServerFn(marcarRecadoLido);
  const [fila, setFila] = useState<RecadoPendente[]>([]);
  const total = useRef(0);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const pendentes = await buscar();
        if (!ativo) return;
        const aMostrar = montarFila(pendentes, lerVistosNaSessao(storageDaSessao()));
        total.current = aMostrar.length;
        setFila(aMostrar);
      } catch (erro) {
        console.error("[recados] não foi possível buscar os recados", erro);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [buscar]);

  const atual = fila[0];

  const fechar = useCallback(() => {
    if (!atual) return;
    registrarVistoNaSessao(storageDaSessao(), atual.id);
    void marcarLido({ data: { recadoId: atual.id } }).catch((erro: unknown) => {
      console.error("[recados] não foi possível registrar a leitura", erro);
    });
    setFila((f) => f.slice(1));
  }, [atual, marcarLido]);

  if (!atual) return null;
  const posicao = total.current - fila.length + 1;

  return (
    <Dialog
      open
      onOpenChange={(aberto) => {
        if (!aberto) fechar();
      }}
    >
      <DialogContent
        key={atual.id}
        // Só fecha pelo botão ou pelo X: um clique fora ou Esc sem querer não pode contar como "li".
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="break-words">{atual.titulo}</DialogTitle>
          <DialogDescription className="sr-only">Recado da academia</DialogDescription>
        </DialogHeader>
        <p className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-words text-sm">
          {atual.mensagem}
        </p>
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {total.current > 1 ? `Recado ${posicao} de ${total.current}` : ""}
          </span>
          <Button onClick={fechar}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
