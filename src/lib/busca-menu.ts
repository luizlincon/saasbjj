/**
 * Busca do menu: acha telas por palavra-chave e traz as "correlações" (telas do mesmo assunto).
 * Pura (sem React nem banco) para ser testada. O resultado só leva a telas que a pessoa já vê no menu.
 */

export type ItemBuscavel = { to: string; label: string; grupo?: string | undefined };

/** Tira acento, caixa e espaços repetidos: "Inadimplência" e "inadimplencia" viram a mesma coisa. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Palavras que a pessoa pode digitar para chegar a cada tela (além do nome dela). */
export const PALAVRAS: Record<string, string> = {
  "/painel": "inicio home resumo principal",
  "/checkmat-quest": "gamificacao gas medalhas bau frenzy gorila jogo desafios kids",
  "/quest-admin": "gamificacao gas medalhas baus desafios parametros auditoria ajuste",
  "/ceo": "indicadores numeros resultado faturamento metricas visao geral gestao",
  "/alunos": "aluno cadastro ficha pessoa cliente responsavel faixa grau",
  "/matriculas-do-mes": "novos alunos matricula mes entradas",
  "/matricula-nova": "cadastrar aluno novo inscricao matricular",
  "/matricula-massa": "importar lista varios alunos planilha lote",
  "/turmas": "aulas horarios grade turma professor presenca chamada",
  "/experimentais": "aula experimental teste visitante lead",
  "/oportunidades": "leads interessados funil prospects contato",
  "/professores": "instrutor treinador mestre equipe",
  "/equipe": "colaboradores funcionarios permissoes acesso",
  "/financeiro": "dinheiro cobranca mensalidade pagamento receita pix boleto cartao recebimento repasse",
  "/inadimplencia": "atraso devedor deve pagando atrasado cobranca vencida",
  "/avisos": "notificacao mensagem lembrete regua cobranca chaves ligar desligar ausencia atraso",
  "/primeiros-passos": "comecar configurar inicio checklist onboarding passo a passo",
  "/whatsapp": "mensagem zap conversa modelo texto envio",
  "/recados": "comunicado aviso mural",
  "/anuncios": "banner divulgacao comunicado",
  "/trafego-pago": "anuncio meta google ads facebook instagram marketing campanha",
  "/produtos": "item cobranca kimono faixa venda estoque",
  "/loja-admin": "loja pedidos camiseta rashguard shop youdraw entrega estoque",
  "/compra-coletiva": "rashguard lista pedido camisa uniforme",
  "/compra-coletiva-admin": "rashguard lista fornecedor camisa uniforme fechar",
  "/wellhub": "gympass parceiro agendamento",
  "/cupons": "desconto promocao codigo cupom",
  "/afiliados": "indicacao comissao link parceiro indicar ganhar porcentagem",
  "/regras-graduacao": "faixa grau ciclo graduar regra",
  "/graduacao": "faixa grau promover exame avaliacao",
  "/cartaz-matricula": "qr code cartaz imprimir link matricula",
  "/planos": "preco valor mensalidade plano assinatura anual",
  "/terminal": "reconhecimento facial leitor camera presenca totem biometria",
  "/nao-identificados": "rosto desconhecido facial totem",
  "/visao-aluno": "ver como aluno simular acesso",
  "/usuarios": "login senha acesso conta permissao",
  "/configuracoes": "ajustes sistema parametros academia",
};

export type ResultadoBusca = ItemBuscavel & {
  /** "direto" = o nome ou uma palavra da tela bate; "relacionado" = do mesmo assunto/grupo de um resultado direto. */
  tipo: "direto" | "relacionado";
};

function pontuar(item: ItemBuscavel, termos: string[]): number {
  const nome = normalizar(item.label);
  const palavras = normalizar(PALAVRAS[item.to] ?? "");
  const grupo = normalizar(item.grupo ?? "");
  let total = 0;
  for (const t of termos) {
    let p = 0;
    if (nome === t) p = 100;
    else if (nome.startsWith(t) || nome.split(" ").some((w) => w.startsWith(t))) p = 60;
    else if (nome.includes(t)) p = 40;
    else if (palavras.split(" ").some((w) => w === t)) p = 30;
    else if (palavras.split(" ").some((w) => w.startsWith(t)) || palavras.includes(t)) p = 20;
    else if (grupo.includes(t)) p = 10;
    if (p === 0) return 0; // todas as palavras digitadas precisam bater em algo
    total += p;
  }
  return total;
}

/**
 * Filtra por TODAS as palavras digitadas (em qualquer ordem). Depois dos resultados diretos, traz até `maxRelacionados`
 * telas do mesmo grupo dos melhores resultados, que são as correlações ("inadimplência" traz também Financeiro, Planos…).
 */
export function buscarNoMenu(itens: ItemBuscavel[], consulta: string, maxRelacionados = 4): ResultadoBusca[] {
  const termos = normalizar(consulta).split(" ").filter((t) => t.length >= 2 || /^\d+$/.test(t));
  if (termos.length === 0) return [];

  const diretos = itens
    .map((i) => ({ i, p: pontuar(i, termos) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || a.i.label.localeCompare(b.i.label, "pt-BR"))
    .map((x) => ({ ...x.i, tipo: "direto" as const }));

  const gruposDosMelhores = new Set(diretos.slice(0, 3).map((d) => d.grupo).filter((g): g is string => !!g));
  const jaTem = new Set(diretos.map((d) => d.to));
  const relacionados = itens
    .filter((i) => i.grupo && gruposDosMelhores.has(i.grupo) && !jaTem.has(i.to))
    .slice(0, maxRelacionados)
    .map((i) => ({ ...i, tipo: "relacionado" as const }));

  return [...diretos, ...relacionados];
}
