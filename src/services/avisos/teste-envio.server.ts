import type { CanalEnvio } from "@/lib/avisos/tipos";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";

/**
 * Envio de TESTE para provar que um provedor funciona antes de ligar para os clientes: o administrador digita o
 * próprio telefone/e-mail e recebe uma mensagem fixa. Não usa aluno, cobrança nem valor, e não passa pela fila.
 *
 * Provedor Meta exige modelo aprovado para a empresa iniciar a conversa: sem um modelo `teste`, ele recusa com a
 * mensagem "sem modelo aprovado"; para testar a Meta, use um aviso real.
 */

const TEXTO_TESTE =
  "Teste de envio da FlowFight Academy. Se você recebeu esta mensagem, o canal está funcionando.";
const ASSUNTO_TESTE = "Teste de envio — FlowFight Academy";

export interface ResultadoTeste {
  ok: boolean;
  mensagem: string;
  idExterno?: string | undefined;
}

export async function enviarTesteDeCanal(deps: {
  canal: "whatsapp" | "email";
  destino: string;
  whatsapp: CanalEnvio | null;
  email: CanalEnvio | null;
}): Promise<ResultadoTeste> {
  const { canal } = deps;
  const nome = canal === "whatsapp" ? "WhatsApp" : "e-mail";
  const provedor = canal === "whatsapp" ? deps.whatsapp : deps.email;

  if (!provedor) {
    return {
      ok: false,
      mensagem: `O envio por ${nome} está desligado ou mal configurado no servidor (variáveis do .env).`,
    };
  }

  const destino =
    canal === "whatsapp" ? normalizarTelefone(deps.destino) : emailValido(deps.destino);
  if (!destino) {
    return {
      ok: false,
      mensagem:
        canal === "whatsapp"
          ? "Telefone inválido. Informe com DDD, por exemplo (11) 99999-8888."
          : "E-mail inválido.",
    };
  }

  try {
    const r = await provedor.enviar({
      canal,
      destino,
      assunto: canal === "email" ? ASSUNTO_TESTE : undefined,
      texto: TEXTO_TESTE,
      templateKey: "teste",
      variaveis: {},
    });
    if (r.ok) {
      return {
        ok: true,
        mensagem: `Enviado para ${destino}. Confira no aparelho${canal === "email" ? " (e na pasta de spam)" : ""}.`,
        idExterno: r.idExterno,
      };
    }
    return {
      ok: false,
      mensagem: `O provedor recusou o envio: ${r.erro ?? "motivo não informado"}.`,
    };
  } catch (erro) {
    return {
      ok: false,
      mensagem: `Falha ao falar com o provedor: ${erro instanceof Error ? erro.message : String(erro)}.`,
    };
  }
}
