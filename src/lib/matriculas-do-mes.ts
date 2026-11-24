// "Matrículas do mês": quem entrou no mês e como foi a jornada depois do pagamento. Regras puras (sem banco, sem relógio).

export type OrigemMatricula = "site" | "recepcao" | "massa";

export const ROTULO_ORIGEM: Record<OrigemMatricula, string> = {
  site: "Pelo site",
  recepcao: "Na recepção",
  massa: "Cadastro em massa",
};

/**
 * De onde veio a matrícula, pela primeira cobrança: o cadastro em massa (alunos que já treinavam antes do sistema) marca a
 * cobrança com "Cadastro em massa"; a matrícula feita pela administração usa origem "admin"; o resto é o autocadastro do site.
 */
export function origemDaMatricula(cobrancas: Array<{ origin: string | null; notes: string | null }>): OrigemMatricula {
  if (cobrancas.some((c) => /cadastro em massa/i.test(c.notes ?? ""))) return "massa";
  if (cobrancas.some((c) => c.origin === "admin")) return "recepcao";
  return "site";
}

/** Mês de referência "AAAA-MM" em Brasília: início (inclusivo) e fim (exclusivo) como instantes ISO. */
export function intervaloDoMes(mes: string): { inicio: string; fim: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!m) throw new Error("Mês inválido.");
  const ano = Number(m[1]);
  const mm = Number(m[2]);
  if (mm < 1 || mm > 12) throw new Error("Mês inválido.");
  const prox = mm === 12 ? { a: ano + 1, m: 1 } : { a: ano, m: mm + 1 };
  const pad = (n: number) => String(n).padStart(2, "0");
  return { inicio: `${ano}-${pad(mm)}-01T00:00:00-03:00`, fim: `${prox.a}-${pad(prox.m)}-01T00:00:00-03:00` };
}

/** Mês anterior/seguinte de "AAAA-MM". */
export function somarMes(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const total = a * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeDoMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return `${MESES[m - 1]} de ${a}`;
};

export type SituacaoBoasVindas = "enviada" | "falhou" | "aguardando" | "nao_enviada";

/** Situação da mensagem de boas-vindas pelos avisos gerados (WhatsApp e e-mail): basta um canal ter chegado. */
export function situacaoBoasVindas(avisos: Array<{ canal: string; status: string }>): SituacaoBoasVindas {
  if (avisos.length === 0) return "nao_enviada";
  if (avisos.some((a) => a.status === "enviada")) return "enviada";
  if (avisos.some((a) => a.status === "pendente" || a.status === "enviando")) return "aguardando";
  return "falhou";
}

export const ROTULO_BOAS_VINDAS: Record<SituacaoBoasVindas, string> = {
  enviada: "Boas-vindas entregue",
  falhou: "Boas-vindas falhou",
  aguardando: "Boas-vindas na fila",
  nao_enviada: "Sem boas-vindas",
};

export interface Jornada {
  pago: boolean;
  boasVindas: SituacaoBoasVindas;
  acessoCriado: boolean;
  rostoCadastrado: boolean;
  primeiroTreino: string | null;
}

/** As 5 etapas da experiência do aluno novo, na ordem em que acontecem. */
export const ETAPAS: Array<{ chave: keyof Jornada; rotulo: string; ok: (j: Jornada) => boolean }> = [
  { chave: "pago", rotulo: "Pagou a matrícula", ok: (j) => j.pago },
  { chave: "boasVindas", rotulo: "Recebeu as boas-vindas", ok: (j) => j.boasVindas === "enviada" },
  { chave: "acessoCriado", rotulo: "Tem acesso ao portal", ok: (j) => j.acessoCriado },
  { chave: "rostoCadastrado", rotulo: "Cadastrou o rosto", ok: (j) => j.rostoCadastrado },
  { chave: "primeiroTreino", rotulo: "Já treinou", ok: (j) => !!j.primeiroTreino },
];

export const etapasConcluidas = (j: Jornada) => ETAPAS.filter((e) => e.ok(j)).length;

/** Próxima coisa a fazer pelo aluno (a primeira etapa pendente), em linguagem de recepção. */
export function proximaAcao(j: Jornada): string | null {
  if (!j.pago) return "Matrícula sem pagamento: chamar para concluir";
  if (j.boasVindas !== "enviada") return "Mandar as boas-vindas pelo WhatsApp";
  if (!j.acessoCriado) return "Gerar o acesso ao portal";
  if (!j.rostoCadastrado) return "Cadastrar o rosto na recepção";
  if (!j.primeiroTreino) return "Convidar para o primeiro treino";
  return null;
}

/** Totais do topo da página: quantos chegaram em cada etapa. */
export function resumoDaJornada(jornadas: Jornada[]) {
  return ETAPAS.map((e) => ({ rotulo: e.rotulo, feitos: jornadas.filter(e.ok).length, total: jornadas.length }));
}

/** Link de WhatsApp com mensagem pronta (só números, com DDI 55). `null` sem telefone válido. */
export function linkWhatsApp(telefone: string | null, texto: string): string | null {
  const d = (telefone ?? "").replace(/\D/g, "");
  const n = d.length === 10 || d.length === 11 ? `55${d}` : d.length === 12 || d.length === 13 ? d : null;
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : null;
}
