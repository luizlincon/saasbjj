import { Link } from "@tanstack/react-router";
import { CheckCircle2, KeyRound, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { textosDaConfirmacao } from "@/lib/matricula-confirmada";

/** Tela final do autocadastro: pagamento confirmado, como entrar e o próximo passo (biometria). */
export function MatriculaConfirmada({
  nomeAluno,
  email,
  ehKids,
}: {
  nomeAluno: string;
  email: string | null;
  ehKids: boolean;
}) {
  const textos = textosDaConfirmacao({ ehKids, email });
  const primeiroNome = nomeAluno.trim().split(/\s+/)[0] ?? "";

  return (
    <div className="space-y-6 text-center animate-in fade-in duration-500">
      <CheckCircle2 className="mx-auto h-14 w-14 text-success" aria-hidden />
      <div className="space-y-2">
        <h1 className="font-display text-3xl text-primary">Matrícula confirmada!</h1>
        <p className="text-muted-foreground">
          Pagamento recebido{primeiroNome ? `. Bem-vindo(a) à Progressive, ${primeiroNome}` : ""}.
        </p>
      </div>

      <ul className="space-y-4 rounded-lg border border-border bg-muted/30 p-5 text-left text-sm">
        <li className="flex gap-3">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span>
            <strong>Seu acesso ao portal.</strong> {textos.acesso} {textos.senha}
          </span>
        </li>
        <li className="flex gap-3">
          <ScanFace className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
          <span>
            <strong>Próximo passo.</strong> {textos.proximoPasso}
          </span>
        </li>
      </ul>

      <p className="text-xs text-muted-foreground">
        Guarde estas orientações. Se precisar de ajuda, fale com a recepção.
      </p>

      <Button asChild className="w-full" size="lg">
        <Link to="/auth">Entrar no portal</Link>
      </Button>
    </div>
  );
}
