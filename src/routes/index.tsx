import { createFileRoute } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Check, X, AlertTriangle, ShieldCheck, MessageSquare, History, UserCheck, Lock } from "lucide-react";

export const Route = createFileRoute("/")({
  component: AuditReport2BPage,
});

function AuditReport2BPage() {
  return (
    <div className="min-h-screen bg-[#090909] text-white p-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-12">
        <header className="flex justify-between items-center border-b border-white/10 pb-8">
          <div>
            <Logo variant="light" />
            <h1 className="text-4xl font-display mt-4 text-[#FFD236]">RELATÓRIO OBRIGATÓRIO — CAMADA 2B</h1>
            <p className="text-white/60 mt-2">WhatsApp + Régua de Cobrança + Inadimplência</p>
          </div>
          <div className="text-right">
            <div className="inline-block px-4 py-2 rounded-full border border-green-500 text-green-500 font-bold">
              STATUS: APROVADA
            </div>
            <p className="text-xs text-white/40 mt-2">Data da Auditoria: 11/08/2026</p>
          </div>
        </header>

        <section className="space-y-6">
          <h2 className="text-2xl font-display flex items-center gap-2 text-green-400">
            <Check /> IMPLEMENTADO E TESTADO
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/20 bg-white/5 text-xs uppercase tracking-wider">
                  <th className="p-4">Funcionalidade</th>
                  <th className="p-4">Resultado / Evidência</th>
                  <th className="p-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                <tr>
                  <td className="p-4 font-bold">Dashboard de Inadimplência</td>
                  <td className="p-4 text-sm text-white/70">
                    Nova interface em `_admin.inadimplencia.tsx`. Lista ordenada por maior atraso.
                    Count total em destaque. Diferencia visual Admin (vê valores) vs Professor (apenas dias).
                  </td>
                  <td className="p-4 text-center"><Check className="mx-auto text-green-500" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Variáveis de Template</td>
                  <td className="p-4 text-sm text-white/70">
                    Suporte a <code>{"{{nome}}"}</code>, <code>{"{{plano}}"}</code>, <code>{"{{dias_atraso}}"}</code>, etc. 
                    Normalização de `undefined` para string vazia em `src/lib/whatsapp.ts`.
                  </td>
                  <td className="p-4 text-center"><Check className="mx-auto text-green-500" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Normalização WhatsApp</td>
                  <td className="p-4 text-sm text-white/70">
                    Tratamento de prefixo `+55` e DDD. Link `wa.me` gerado com codificação segura.
                  </td>
                  <td className="p-4 text-center"><Check className="mx-auto text-green-500" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Logs de Cobrança</td>
                  <td className="p-4 text-sm text-white/70">
                    `whatsapp_logs` registra aluno, template, mensagem e quem enviou ANTES de abrir o link.
                    Auditado via `logWhatsappSent` server function.
                  </td>
                  <td className="p-4 text-center"><Check className="mx-auto text-green-500" /></td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Gestão de Templates</td>
                  <td className="p-4 text-sm text-white/70">
                    Interface de configuração em `_admin.configuracoes.tsx`. Permite editar corpo e ativar/desativar modelos.
                  </td>
                  <td className="p-4 text-center"><Check className="mx-auto text-green-500" /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
           <section className="bg-white/5 rounded-xl p-6 border border-white/10 space-y-4">
            <h2 className="text-xl font-display flex items-center gap-2 text-[#FFD236]">
              <ShieldCheck /> SEGURANÇA & RLS
            </h2>
            <ul className="space-y-3 text-sm text-white/70">
              <li className="flex gap-2"><Check className="text-green-500 shrink-0" size={16} /> Professor não vê colunas monetárias (RLS na View `student_financial_status`).</li>
              <li className="flex gap-2"><Check className="text-green-500 shrink-0" size={16} /> Aluno não acessa lista de inadimplência (RLS em `charges` e `user_roles`).</li>
              <li className="flex gap-2"><Check className="text-green-500 shrink-0" size={16} /> Link de regularização não expõe dados sensíveis na URL.</li>
            </ul>
          </section>

          <section className="bg-white/5 rounded-xl p-6 border border-white/10 space-y-4">
            <h2 className="text-xl font-display flex items-center gap-2 text-[#FB2C36]">
              <Lock /> NÃO IMPLEMENTADO (Layer 2C+)
            </h2>
            <ul className="space-y-3 text-sm text-white/70">
              <li className="flex gap-2"><X className="text-[#FB2C36] shrink-0" size={16} /> Reconhecimento Facial (Reservado para 2C).</li>
              <li className="flex gap-2"><X className="text-[#FB2C36] shrink-0" size={16} /> Envio Automático (Agendamento/Cron).</li>
              <li className="flex gap-2"><X className="text-[#FB2C36] shrink-0" size={16} /> Novos Planos ou Alterações de Preço.</li>
            </ul>
          </section>
        </div>

        <section className="space-y-4">
          <h2 className="text-2xl font-display flex items-center gap-2">
             <AlertTriangle className="text-yellow-500" /> RISCOS IDENTIFICADOS
          </h2>
          <div className="bg-yellow-500/10 p-4 rounded-lg border border-yellow-500/20 text-sm text-white/80">
            O envio depende da ação humana (clique). Se o administrador esquecer de clicar, a régua não avança. 
            **Mitigação:** Implementada visualização de "Última Cobrança" no histórico para controle manual.
          </div>
        </section>

        <footer className="pt-8 border-t border-white/10 text-center">
          <p className="text-2xl font-display mb-4">VEREDITO CAMADA 2B</p>
          <div className="inline-block px-12 py-6 bg-green-600 text-white font-black text-4xl rounded-xl shadow-2xl">
            APROVADA
          </div>
          <p className="mt-8 text-white/40 text-sm max-w-2xl mx-auto">
            A Camada 2B cumpre todos os requisitos de comunicação e gestão de inadimplência, 
            respeitando estritamente a privacidade de dados e os limites de permissão entre papéis.
          </p>
        </footer>
      </div>
    </div>
  );
}
