/** Aviso ao dono, por WhatsApp, quando uma matrícula NOVA tem o primeiro pagamento confirmado. Texto puro (para testar). */

const dinheiro = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/ /g, " ");

export interface DadosNovaMatricula {
  aluno: string;
  responsavel?: string | null;
  plano: string;
  mensalidade: number;
  pago: number;
  telefone: string | null;
  origem: "site" | "recepcao";
  site: string;
}

export function textoNovaMatricula(d: DadosNovaMatricula): string {
  const linhas = [
    "*Nova matrícula paga* 🥋",
    "",
    `${d.aluno}${d.responsavel ? ` (responsável: ${d.responsavel})` : ""}`,
    `Plano: ${d.plano || "—"} · ${dinheiro(d.mensalidade)}/mês`,
    `Pagou agora: ${dinheiro(d.pago)}`,
    `Matrícula feita ${d.origem === "site" ? "pelo site" : "na recepção"}.`,
  ];
  if (d.telefone) linhas.push(`Telefone: ${d.telefone}`);
  linhas.push("", "Próximo passo: dar as boas-vindas e combinar o cadastro do rosto no primeiro treino.");
  linhas.push(`Acompanhe em ${d.site.replace(/\/+$/, "")}/matriculas-do-mes`);
  return linhas.join("\n");
}
