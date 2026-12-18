import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { FRASES, SERIO, ehTelaSeria, sortearFrase } from "@/lib/funnyMessages";

/** Faixa no topo quando o aparelho fica sem internet. Some sozinha quando a conexão volta. Mensagem clara + botão sempre visíveis. */
export function OfflineAviso() {
  const caminho = useRouterState({ select: (s) => s.location.pathname });
  const [offline, setOffline] = useState(false);
  const [frase, setFrase] = useState<string>(FRASES.offline.frases[0]);

  useEffect(() => {
    const atualizar = () => {
      const off = !navigator.onLine;
      setOffline(off);
      if (off) setFrase(sortearFrase("offline"));
    };
    atualizar();
    window.addEventListener("online", atualizar);
    window.addEventListener("offline", atualizar);
    return () => {
      window.removeEventListener("online", atualizar);
      window.removeEventListener("offline", atualizar);
    };
  }, []);

  if (!offline) return null;
  const serio = ehTelaSeria(caminho);
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-0 z-[100] border-b border-border bg-card px-4 py-2 text-center text-sm shadow-lg">
      <span className="font-medium text-foreground">Você está sem conexão.</span>{" "}
      <span className="text-muted-foreground">{serio ? SERIO.offline : frase}</span>{" "}
      <button type="button" onClick={() => window.location.reload()} className="ml-1 rounded-md border border-input px-3 py-1 text-xs font-medium hover:bg-accent">
        {FRASES.offline.botao}
      </button>
    </div>
  );
}
