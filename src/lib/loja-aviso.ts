/**
 * Aviso ao dono da loja, por WhatsApp, quando um pedido da +FlowFight Shop é PAGO (PIX confirmado pelo Asaas).
 * Funções puras: o texto e o número de destino. O envio fica em `services/loja-aviso.server.ts`.
 */

/**
 * Número que recebe o aviso: só o configurado em `LOJA_AVISO_WHATSAPP` no .env do servidor.
 * Sem configuração (ou formato inválido) não há aviso — nenhum telefone pessoal fica no código,
 * e o aviso de uma academia nunca cai no número de outra pessoa por padrão.
 */
export function numeroDoAviso(env: Record<string, string | undefined>): string | null {
  const bruto = (env["LOJA_AVISO_WHATSAPP"] ?? "").trim();
  if (!bruto || /^(desligado|nao|não|off|0)$/i.test(bruto)) return null;
  const d = bruto.replace(/\D/g, "");
  const comPais = d.length === 10 || d.length === 11 ? `55${d}` : d;
  return /^55\d{10,11}$/.test(comPais) ? comPais : null;
}

export interface DadosDoAviso {
  codigo: string;
  nome: string;
  total: number;
  frete: number;
  entrega: "retirada" | "domicilio";
  cidade?: string | null;
  uf?: string | null;
  itens: Array<{ nome: string; tamanho: string | null; quantidade: number; preco: number }>;
  /** Só para entrega em casa. */
  youdraw?: { enviado: boolean; codigo: string | null; custo: number | null; erro: string | null };
}

const dinheiro = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");

/** Mensagem para o dono: quem comprou, o quê, quanto entrou e o que fazer a seguir (repasse à YouDraw ou separar para retirada). */
export function textoDoAviso(d: DadosDoAviso): string {
  const linhas: string[] = [
    `*Nova compra paga na loja da academia* (#${d.codigo})`,
    "",
    `${d.nome} comprou:`,
    ...d.itens.map((i) => `• ${i.quantidade}× ${i.nome}${i.tamanho ? ` (${i.tamanho})` : ""} — ${dinheiro(i.preco * i.quantidade)}`),
    "",
    `Total recebido: ${dinheiro(d.total)}${d.frete > 0 ? ` (inclui frete de ${dinheiro(d.frete)})` : ""}`,
    "",
  ];
  const destino = [d.cidade, d.uf].filter(Boolean).join("/");
  if (d.entrega === "retirada") {
    linhas.push("Retirada na academia: separe o pedido. Nada a repassar para a YouDraw.");
  } else if (d.youdraw?.enviado) {
    linhas.push(
      `Entrega em casa${destino ? ` (${destino})` : ""}. O pedido já foi criado na YouDraw${d.youdraw.codigo ? ` (código ${d.youdraw.codigo})` : ""}.`,
      `*Faça o repasse para a YouDraw* no painel deles (Pedidos)${d.youdraw.custo != null ? `: custo de ${dinheiro(d.youdraw.custo)}` : ""}, para seguir com a encomenda.`,
    );
  } else {
    linhas.push(
      `Entrega em casa${destino ? ` (${destino})` : ""}, mas o pedido *não foi criado* na YouDraw${d.youdraw?.erro ? `: ${d.youdraw.erro}` : ""}.`,
      "Abra Loja > Pedidos no portal e clique em *Enviar para a YouDraw*.",
    );
  }
  return linhas.join("\n");
}
