import { useState } from "react";
import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { ScanFace, LogOut, Info, Wifi, WifiOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmarSaidaDoTerminal } from "@/components/biometrics/terminal-saida";
import { TerminalCamera } from "@/components/biometrics/TerminalCamera";
import { useReconhecimentoVps } from "@/components/biometrics/useReconhecimentoVps";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

/** ~3 quadros por segundo: o suficiente para o voto de 5 quadros fechar em menos de 2 s. */
const INTERVALO_QUADROS_MS = 120; // um quadro por vez: o próximo só sai quando o anterior responde

export const Route = createFileRoute("/terminal")({
  beforeLoad: async ({ context }) => {
    const { supabase } = context as any;
    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      throw redirect({ to: "/auth" });
    }

    // `limit(1)`: quem acumula papéis (ex.: admin e teacher) não pode ser barrado por `.single()`.
    const { data: roleData } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .in("role", ["admin_master", "admin", "teacher"])
      .limit(1)
      .maybeSingle();

    if (!roleData) {
      throw redirect({ to: "/auth" });
    }
  },
  head: () => ({
    meta: [
      { title: "Terminal de Recepção — FlowFight Academy" },
      { name: "description", content: "Terminal de recepção para a academia FlowFight Academy." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TerminalPage,
});

function TerminalPage() {
  const navigate = useNavigate();
  const { onFrame, livre, mensagem, itens, selo, indisponivel, orientacao, sessaoExpirada, contextoComFalha } =
    useReconhecimentoVps();
  // Sair do terminal leva à área da equipe: pede a senha de quem está logado (ver terminal-saida.ts).
  const [saindo, setSaindo] = useState(false);
  const [senha, setSenha] = useState("");
  const [erroSaida, setErroSaida] = useState("");
  const [verificando, setVerificando] = useState(false);

  const confirmarSaida = async () => {
    setVerificando(true);
    setErroSaida("");
    try {
      const r = await confirmarSaidaDoTerminal(supabase.auth, senha);
      if (r.ok) {
        void navigate({ to: "/painel" });
        return;
      }
      setErroSaida(
        r.motivo === "senha_incorreta"
          ? "Senha incorreta."
          : r.motivo === "senha_vazia"
            ? "Digite a senha."
            : "Sessão expirada. Entre novamente.",
      );
    } catch {
      setErroSaida("Não foi possível verificar agora. Tente de novo.");
    } finally {
      setVerificando(false);
      setSenha("");
    }
  };

  return (
    <div className="min-h-dvh bg-[#090909] text-[#FFFFFF] flex flex-col font-sans">
      {/* Header Minimalista */}
      <header className="h-20 border-b border-white/5 px-6 flex items-center justify-between bg-black/20 backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <Logo variant="light" className="scale-90 origin-left" />
          <div className="h-6 w-px bg-white/10 hidden sm:block" />
          <div className="hidden sm:block">
             <h1 className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#E7E7E7]">Terminal de Recepção</h1>
             <p className="text-[9px] text-[#8C8C8C] uppercase tracking-widest mt-0.5">FlowFight Academy</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div
            className={cn(
              "flex items-center gap-2 px-3 py-2 border text-[9px] font-bold uppercase tracking-widest",
              indisponivel ? "border-destructive/40 text-destructive" : "border-white/5 text-[#E7E7E7]",
            )}
            role="status"
          >
            {indisponivel ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
            {indisponivel ? "Reconhecimento indisponível" : contextoComFalha ? "Reconhecimento ativo (turma não sincronizada)" : "Reconhecimento ativo"}
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="rounded-none text-[#8C8C8C] hover:text-[#FFFFFF] hover:bg-white/5"
            onClick={() => {
              setErroSaida("");
              setSenha("");
              setSaindo(true);
            }}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Sair do Terminal
          </Button>
        </div>
      </header>

      <Dialog open={saindo} onOpenChange={(aberto) => !verificando && setSaindo(aberto)}>
        <DialogContent className="rounded-none">
          <DialogHeader>
            <DialogTitle>Sair do terminal</DialogTitle>
            <DialogDescription>Somente a equipe. Digite a senha do usuário conectado neste terminal.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void confirmarSaida();
            }}
            className="space-y-3"
          >
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Senha da equipe"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoFocus
            />
            {erroSaida && (
              <p className="text-sm text-destructive" role="alert">
                {erroSaida}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSaindo(false)} disabled={verificando}>
                Cancelar
              </Button>
              <Button type="submit" disabled={verificando}>
                {verificando ? "Verificando..." : "Sair"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {sessaoExpirada && (
        <div className="bg-destructive/20 border-b border-destructive/40 px-6 py-3 text-center text-sm" role="alert">
          A sessão deste terminal expirou. Você será levado ao login para entrar novamente.
        </div>
      )}

      {/* Main Content - Terminal */}
      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-8">
        <div className="w-full max-w-6xl space-y-5 sm:space-y-8 animate-in fade-in zoom-in-95 duration-700">
          {/* Instruções / Título central */}
          <div className="text-center space-y-2">
            <h2 className="font-display text-4xl sm:text-5xl tracking-tight text-[#FFFFFF]">Passe pela câmera</h2>
            <p className="text-[#8C8C8C] text-sm uppercase tracking-[0.15em]">O reconhecimento é automático: não precisa parar</p>
          </div>

          {/* Container da Câmera */}
          <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-b from-[#E7E7E7]/20 to-transparent blur opacity-25 group-hover:opacity-40 transition duration-1000"></div>
            <TerminalCamera
              onFrame={onFrame}
              intervalMs={INTERVALO_QUADROS_MS}
              className="relative aspect-[3/4] max-h-[78vh] w-full shadow-2xl border-white/10 sm:aspect-video"
              lastResult={selo}
              podeCapturar={livre}
            />
          </div>

          {/* Mensagem de estado: lida pela turma, então nunca traz o motivo de um bloqueio */}
          <div
            className={cn(
              "min-h-24 border px-6 py-5 text-center transition-colors duration-300",
              mensagem.tipo === "ok" && "border-success/40 bg-success/10",
              mensagem.tipo === "aviso" && "border-warning/40 bg-warning/10",
              mensagem.tipo === "erro" && "border-destructive/40 bg-destructive/10",
              mensagem.tipo === "neutro" && "border-white/5 bg-black/20",
            )}
            aria-live="polite"
          >
            <p className="font-display text-2xl sm:text-3xl tracking-tight">{mensagem.titulo}</p>
            {mensagem.detalhe && (
              <p className="mt-1 text-sm uppercase tracking-[0.15em] text-[#E7E7E7]">{mensagem.detalhe}</p>
            )}
            {orientacao && mensagem.progresso === undefined && (
              <p className="mt-2 text-xs uppercase tracking-[0.15em] text-[#8C8C8C]">{orientacao}</p>
            )}
            {mensagem.progresso !== undefined && (
              <div className="mx-auto mt-4 h-1 w-48 bg-white/10">
                <div
                  className="h-full bg-accent transition-all duration-300"
                  style={{ width: `${Math.round(mensagem.progresso * 100)}%` }}
                />
              </div>
            )}
          </div>

          {/* Quem acabou de ser reconhecido (várias pessoas ao mesmo tempo). Nunca mostra o motivo de um bloqueio. */}
          {itens.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Pessoas reconhecidas">
              {itens.map((item) => (
                <li
                  key={item.alunoId}
                  className={cn(
                    "border px-4 py-3 animate-in fade-in slide-in-from-bottom-2 duration-300",
                    item.tipo === "ok" ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10",
                  )}
                >
                  <p className="font-display text-lg leading-tight tracking-tight">{item.titulo}</p>
                  {item.detalhe && (
                    <p className="mt-0.5 text-xs uppercase tracking-[0.15em] text-[#E7E7E7]">{item.detalhe}</p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Rodapé de Segurança / LGPD: aviso permanente de que há reconhecimento facial em uso */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-4">
            <div className="flex items-center gap-3 text-[#8C8C8C]">
              <div className="bg-[#232323] p-2 rounded-full">
                <ScanFace className="h-5 w-5" />
              </div>
              <div className="text-left">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#E7E7E7]">Reconhecimento facial em uso</p>
                <p className="text-[9px] max-w-[320px] leading-relaxed">
                  A imagem é enviada ao servidor da academia só para reconhecer você e não é guardada. Quem não for reconhecido tem o rosto guardado por até 24 horas, para a equipe conferir.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 bg-[#232323]/50 border border-white/5 rounded-none">
               <Info className="h-3.5 w-3.5 text-accent" />
               <span className="text-[9px] font-bold tracking-widest uppercase text-accent">Terminal Seguro</span>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Info */}
      <footer className="p-6 text-center">
         <p className="text-[9px] text-[#8C8C8C] uppercase tracking-[0.3em]">FlowFight Academy · 2026</p>
      </footer>
    </div>
  );
}
