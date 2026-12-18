import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check, Clock, ShieldCheck, Database, Lock } from "lucide-react";
import { BIOMETRIC_TERM_VERSION } from "@/lib/biometric-term";

export const Route = createFileRoute("/_authenticated/_admin/auditoria")({
  component: AuditPage,
});

interface Item {
  titulo: string;
  texto: React.ReactNode;
}

function Secao({ icone, titulo, itens }: { icone: React.ReactNode; titulo: string; itens: Item[] }) {
  return (
    <div className="rounded-lg border border-border bg-background p-8">
      <div className="flex items-center gap-3 mb-6">
        {icone}
        <h3 className="text-xl font-bold">{titulo}</h3>
      </div>
      <ul className="space-y-4 text-muted-foreground text-sm leading-relaxed">
        {itens.map((item) => (
          <li key={item.titulo} className="flex gap-3">
            <Check className="h-4 w-4 text-success shrink-0 mt-1" />
            <span>
              <strong>{item.titulo}:</strong> {item.texto}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Comportamento esperado de cada cenário. A validação real (câmera e luz da academia) ainda não foi feita. */
const CENARIOS: { cenario: string; esperado: string; observacao: string }[] = [
  {
    cenario: "Aluno cadastrado",
    esperado: "Presença registrada",
    observacao: "Após 2 ou 3 quadros concordando (cada pessoa é acompanhada sozinha), com margem sobre o 2º colocado.",
  },
  {
    cenario: "Pessoa não cadastrada",
    esperado: "Não reconhecido",
    observacao: "Nenhuma presença é registrada. O recorte do rosto fica guardado por até 24 h para a equipe conferir, e é apagado sozinho.",
  },
  {
    cenario: "Irmãos ou pessoas parecidas",
    esperado: "Não reconhecido",
    observacao: "A margem mínima recusa o empate: melhor não reconhecer do que chamar pelo nome errado.",
  },
  {
    cenario: "Mais de um rosto na câmera",
    esperado: "Vale o maior rosto",
    observacao: "Rosto pequeno ou ao fundo é ignorado. No cadastro, mais de um rosto é recusado.",
  },
  {
    cenario: "Biometria excluída",
    esperado: "Não reconhecido",
    observacao: "Fotos e vetores são apagados do servidor; o histórico de presença permanece.",
  },
  {
    cenario: "Sem consentimento válido",
    esperado: "Procure a recepção",
    observacao: "Regra do portal; a tela não informa o motivo.",
  },
  {
    cenario: "Servidor de reconhecimento fora do ar",
    esperado: "Aviso e lançamento manual",
    observacao: "O terminal avisa; o restante do portal segue funcionando.",
  },
  {
    cenario: "Portal fora do ar na confirmação",
    esperado: "Reconhecido, presença na fila",
    observacao: "O servidor guarda o evento e reenvia; presença repetida não duplica.",
  },
];

function AuditPage() {
  return (
    <div className="min-h-dvh bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <Link to="/painel" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Voltar ao Painel</Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[70svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-accent">FLOWFIGHT FLOW — BIOMETRIA NO SERVIDOR</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            AUDITORIA TÉCNICA
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Relatório técnico interno da infraestrutura biométrica, da segurança dos dados e da conformidade LGPD.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px]">
              <a href="#detalhes">VER DETALHES</a>
            </Button>
          </div>
        </div>
      </section>

      {/* Audit Report Section */}
      <section id="detalhes" className="bg-surface py-20 px-4 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <div className="mb-16 text-center">
            <h2 className="font-display text-fluid-3xl text-foreground mb-4">Relatório de Conformidade</h2>
            <div className="inline-flex items-center gap-2 rounded-full bg-warning/10 px-4 py-1.5 text-warning font-bold text-sm tracking-wider uppercase">
              <Clock className="h-4 w-4" /> Em validação
            </div>
          </div>

          <div className="grid gap-8">
            <Secao
              icone={<Database className="h-6 w-6 text-accent" />}
              titulo="1. MODELO & INFRAESTRUTURA"
              itens={[
                { titulo: "Modelo", texto: "ArcFace (InsightFace buffalo_l), com detecção SCRFD." },
                {
                  titulo: "Processamento",
                  texto:
                    "No servidor de reconhecimento da academia. O navegador da recepção envia os quadros da câmera por HTTPS; o reconhecimento NÃO roda no navegador.",
                },
                {
                  titulo: "Armazenamento",
                  texto:
                    "As fotos de cadastro (recortes alinhados) e os vetores ficam somente no servidor de reconhecimento. O banco do portal guarda apenas o vínculo, o consentimento e a auditoria.",
                },
                {
                  titulo: "Imagens da câmera",
                  texto: "Analisadas na hora, apenas para reconhecer a pessoa, e não são guardadas. Exceção: quando ninguém é reconhecido, o recorte do rosto (nunca o quadro inteiro) fica guardado por até 24 horas, para a equipe conferir, e é apagado automaticamente.",
                },
              ]}
            />

            <Secao
              icone={<Lock className="h-6 w-6 text-accent" />}
              titulo="2. DECISÃO & LIMIARES"
              itens={[
                { titulo: "Similaridade mínima", texto: "0,45 (cosseno). Quanto maior, mais rigoroso." },
                {
                  titulo: "Margem sobre o 2º colocado",
                  texto: "0,08. Em caso de empate (irmãos, parecidos) o sistema se recusa a decidir.",
                },
                { titulo: "Voto temporal", texto: "5 quadros seguidos concordando; intervalo mínimo de 8 s por aluno." },
                { titulo: "Tamanho mínimo do rosto", texto: "110 px de largura: quem está ao fundo não faz check-in." },
                {
                  titulo: "Ajuste",
                  texto:
                    "Variáveis de ambiente no servidor de reconhecimento, a calibrar com a luz e a câmera reais da academia. Valores iniciais, ainda não calibrados.",
                },
              ]}
            />

            <Secao
              icone={<ShieldCheck className="h-6 w-6 text-accent" />}
              titulo="3. PRIVACIDADE & SEGURANÇA (AUDITORIA)"
              itens={[
                {
                  titulo: "Consentimento",
                  texto: `Obrigatório e validado no servidor, com termo versionado (${BIOMETRIC_TERM_VERSION}), IP e navegador registrados.`,
                },
                {
                  titulo: "Acesso",
                  texto:
                    "O terminal usa um token assinado de curta duração (12 h), emitido só para administração e professores. Cadastro e exclusão exigem administrador.",
                },
                {
                  titulo: "Exclusão",
                  texto:
                    "Apaga de verdade as fotos e os vetores no servidor de reconhecimento. O histórico de presença permanece.",
                },
                {
                  titulo: "Tráfego",
                  texto: "As imagens trafegam do navegador da recepção ao servidor por conexão criptografada (HTTPS).",
                },
                {
                  titulo: "Logs",
                  texto: "Somente metadados técnicos (resultado, similaridade, terminal). Nenhuma imagem é registrada.",
                },
              ]}
            />
          </div>

          <div className="mt-12 overflow-x-auto">
            <h3 className="text-xl font-bold mb-2">Cenários de validação</h3>
            <p className="text-sm text-muted-foreground mb-6">
              Comportamento esperado de cada cenário. A validação em produção, com a câmera e a luz da academia, está pendente.
            </p>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="py-4 pr-4 font-bold uppercase tracking-wider text-xs">Cenário</th>
                  <th className="py-4 px-4 font-bold uppercase tracking-wider text-xs text-center">Esperado</th>
                  <th className="py-4 px-4 font-bold uppercase tracking-wider text-xs text-center">Validação</th>
                  <th className="py-4 pl-4 font-bold uppercase tracking-wider text-xs">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 text-muted-foreground">
                {CENARIOS.map((c) => (
                  <tr key={c.cenario}>
                    <td className="py-4 pr-4 font-medium text-foreground">{c.cenario}</td>
                    <td className="py-4 px-4 text-center">{c.esperado}</td>
                    <td className="py-4 px-4 text-center">
                      <span className="text-warning font-bold">PENDENTE</span>
                    </td>
                    <td className="py-4 pl-4 italic">{c.observacao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-12 p-8 border-2 border-dashed border-warning/30 bg-warning/5">
            <h4 className="font-display text-xl text-warning mb-2 uppercase tracking-widest">Situação</h4>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O reconhecimento passou do navegador para o servidor da academia. Por isso as imagens agora trafegam pela rede
              e as fotos de cadastro ficam guardadas no servidor, o que o termo de consentimento descreve. Os limiares são
              valores iniciais. <strong>Antes de uso geral: validar os cenários acima com a câmera real e calibrar.</strong>
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-10 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <p className="text-[10px] sm:text-xs text-muted/50 max-w-[200px] md:max-w-none">© 2026 FlowFight Academy · Relatório Técnico Reservado.</p>
        </div>
      </footer>
    </div>
  );
}
