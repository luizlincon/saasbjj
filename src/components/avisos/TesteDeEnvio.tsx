import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { enviarTesteDeEnvio } from "@/services/avisos/avisos.functions";

/**
 * Prova um provedor de envio antes de ligar para os clientes: manda uma mensagem fixa ao telefone/e-mail digitado
 * (o do próprio administrador). Não cria aluno, cobrança nem aviso na fila.
 */
export function TesteDeEnvio() {
  const enviar = useServerFn(enviarTesteDeEnvio);
  const [canal, setCanal] = useState<"whatsapp" | "email">("whatsapp");
  const [destino, setDestino] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; mensagem: string } | null>(null);

  async function testar() {
    setEnviando(true);
    setResultado(null);
    try {
      setResultado(await enviar({ data: { canal, destino } }));
    } catch (erro) {
      setResultado({
        ok: false,
        mensagem: erro instanceof Error ? erro.message : "Não foi possível enviar o teste.",
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="mb-6 rounded-lg border border-border bg-card p-4">
      <h2 className="font-display text-lg">Enviar um teste</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Manda uma mensagem de teste para o seu próprio telefone ou e-mail, pelo provedor configurado
        no servidor. Use antes de ligar para os clientes.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Canal do teste"
          className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm"
          value={canal}
          onChange={(e) => {
            setCanal(e.target.value as "whatsapp" | "email");
            setDestino("");
            setResultado(null);
          }}
        >
          <option value="whatsapp">WhatsApp</option>
          <option value="email">E-mail</option>
        </select>
        <Input
          aria-label="Destino do teste"
          className="max-w-xs"
          placeholder={canal === "whatsapp" ? "(11) 99999-8888" : "voce@exemplo.com"}
          value={destino}
          onChange={(e) => setDestino(e.target.value)}
        />
        <Button onClick={() => void testar()} disabled={enviando || destino.trim() === ""}>
          {enviando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Send className="mr-2 h-4 w-4" />
          )}
          Enviar teste
        </Button>
      </div>
      {resultado && (
        <p
          role="status"
          className={resultado.ok ? "mt-3 text-sm text-success" : "mt-3 text-sm text-destructive"}
        >
          {resultado.mensagem}
        </p>
      )}
    </section>
  );
}
