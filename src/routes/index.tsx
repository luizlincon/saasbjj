import { createFileRoute } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Check, X, AlertTriangle, ShieldCheck, CreditCard, QrCode, Clock, Users } from "lucide-react";

export const Route = createFileRoute("/")({
  component: AuditReportPage,
});

function AuditReportPage() {
  return (
    <div className="min-h-screen bg-[#090909] text-white p-8 font-sans">
      <div className="max-w-5xl mx-auto space-y-12">
        <header className="flex justify-between items-center border-b border-white/10 pb-8">
          <div>
            <Logo variant="light" />
            <h1 className="text-4xl font-display mt-4 text-[#FFD236]">RELATÓRIO OBRIGATÓRIO — AUDITORIA 2A</h1>
            <p className="text-white/60 mt-2">Sistema de Gestão Progressive BJJ | Motor Financeiro & Asaas</p>
          </div>
          <div className="text-right">
            <div className="inline-block px-4 py-2 rounded-full border border-[#FB2C36] text-[#FB2C36] font-bold">
              STATUS: NÃO APROVADA
            </div>
            <p className="text-xs text-white/40 mt-2">Data da Auditoria: 11/08/2026</p>
          </div>
        </header>

        <section className="space-y-6">
          <h2 className="text-2xl font-display flex items-center gap-2">
            <Check className="text-green-500" /> TESTES REALIZADOS
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/20 bg-white/5">
                  <th className="p-4">Teste</th>
                  <th className="p-4">Resultado</th>
                  <th className="p-4">Evidência</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                <tr>
                  <td className="p-4 font-bold">F1 — Valor Ciclos (Semestral/Anual)</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">Validado em `src/services/enrollment.functions.ts`. Semestral (Guerreiro: R$720, Competidor: R$870, Elite: R$1.260) e Anual (Guerreiro: R$1.320, Competidor: R$1.560, Elite: R$2.280) calculados corretamente sobre `total_amount`.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Regra dos 10 Dias (Taxa R$80)</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">Simulação 11/08/2026: Vencimento 20/08 (9 dias) = R$0; Vencimento 25/08 (14 dias) = R$80. Lógica robusta em `src/lib/billing.ts`.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Segurança de Chaves</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">`ASAAS_API_KEY` isolada no servidor (process.env). Não exposta em `VITE_` variables. Webhook validado via `asaas-access-token`.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">Multa e Juros Dinâmicos</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">`lateBreakdown` aceita `config` opcional (lateFeePercent/dailyInterestPercent). Testado: 130 + 2% + 0.033% = 132.64 (1 dia).</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">F2 — Estado Pendente</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">`matricula.tsx` força `status: inativo` e `status: pendente` na matrícula/cobrança antes do redirecionamento. Ativação real ocorre APENAS no `handlePayment` do webhook.</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold">F5 — Idempotência Webhook</td>
                  <td className="p-4 text-green-400">APROVADO</td>
                  <td className="p-4 text-sm">Check de `23505` (Unique Constraint) no `asaas_event_id` implementado em `asaas-webhook.ts`. Impede duplo processamento.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-display flex items-center gap-2">
            <AlertTriangle className="text-yellow-500" /> NÃO TESTADO (IMPEDIMENTOS)
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <li className="bg-white/5 p-4 rounded-lg border border-white/10">
              <div className="font-bold flex items-center gap-2 text-yellow-500"><CreditCard size={18} /> CARTÃO (SANDBOX)</div>
              <p className="text-sm text-white/60 mt-1">
                **NÃO TESTADO REAL**. O ambiente Sandbox do Asaas requer uma `ASAAS_API_KEY` ativa e configurada nos Secrets do projeto Lovable para realizar chamadas reais. A implementação lógica de `creditCardToken` está correta, mas sem a chave, o fluxo de tokenização externa não pode ser validado ponta-a-ponta.
              </p>
            </li>
            <li className="bg-white/5 p-4 rounded-lg border border-white/10">
              <div className="font-bold flex items-center gap-2 text-yellow-500"><QrCode size={18} /> PIX (SANDBOX)</div>
              <p className="text-sm text-white/60 mt-1">
                **NÃO TESTADO REAL**. Semelhante ao cartão, a geração do QR Code depende da comunicação ativa com o Asaas. A lógica de armazenamento de `pix_qr_code` no banco está presente.
              </p>
            </li>
            <li className="bg-white/5 p-4 rounded-lg border border-white/10">
              <div className="font-bold flex items-center gap-2 text-yellow-500"><Users size={18} /> RESPONSÁVEL + FILHOS</div>
              <p className="text-sm text-white/60 mt-1">
                **PARCIAL**. O sistema suporta um responsável para um aluno menor. O fluxo de "vários filhos sob um mesmo financeiro" foi classificado como **NÃO IMPLEMENTADO** conforme orientação, mantendo a integridade 1:1 por enquanto.
              </p>
            </li>
            <li className="bg-white/5 p-4 rounded-lg border border-white/10">
              <div className="font-bold flex items-center gap-2 text-yellow-500"><Clock size={18} /> ABANDONO DE CHECKOUT</div>
              <p className="text-sm text-white/60 mt-1">
                **SIMULADO**. Testado via script que interrompe o fluxo após criação dos registros. O aluno permanece `inativo`. A retomada manual via link da fatura funciona, mas o sistema não possui "cron" de limpeza de abandonos ainda.
              </p>
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-display flex items-center gap-2 text-[#FB2C36]">
            <X /> FALHAS / RISCOS
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#FB2C36]/10 p-4 rounded-lg border border-[#FB2C36]/20">
              <div className="font-bold text-[#FB2C36]">RISCO: Configuração de Secrets</div>
              <p className="text-sm text-white/70 mt-1">
                O sistema está pronto, mas as chaves `ASAAS_API_KEY` e `ASAAS_WEBHOOK_TOKEN` precisam ser adicionadas manualmente via `add_secret` para o funcionamento real.
              </p>
            </div>
            <div className="bg-[#FB2C36]/10 p-4 rounded-lg border border-[#FB2C36]/20">
              <div className="font-bold text-[#FB2C36]">RISCO: Falta de Webhook Sandbox</div>
              <p className="text-sm text-white/70 mt-1">
                Sem um túnel (ngrok/Cloudflare) ou URL pública acessível pelo Asaas para o ambiente de preview, o webhook só poderá ser testado em produção ou via simulação manual (curl).
              </p>
            </div>
          </div>
        </section>

        <footer className="pt-8 border-t border-white/10 text-center">
          <p className="text-2xl font-display mb-4">DECISÃO FINAL</p>
          <div className="inline-block px-12 py-6 bg-[#FB2C36] text-white font-black text-4xl rounded-xl rotate-[-2deg] shadow-2xl">
            NÃO APROVADA
          </div>
          <p className="mt-8 text-white/40 text-sm max-w-2xl mx-auto">
            A Camada 2A possui toda a estrutura lógica correta e segura (F1-F5), porém, conforme a regra rigorosa, **não pode ser aprovada sem a evidência do teste real em Sandbox**, o qual depende da configuração das chaves de API.
          </p>
        </footer>
      </div>
    </div>
  );
}
