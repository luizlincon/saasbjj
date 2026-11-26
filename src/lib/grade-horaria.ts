/** Grade de aulas exibida na página inicial (fonte: arte oficial da academia). `null` = sem aula naquele dia. */
export interface LinhaDaGrade {
  hora: string;
  aulas: Array<string | null>;
}
export interface GrupoDaGrade {
  titulo: string;
  dias: string[];
  linhas: LinhaDaGrade[];
}

const DIAS_ADULTO = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DIAS_KIDS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"];

const FUND = "JJ Fundamentos";
const AVAN = "JJ Avançado";
const GRAPPLING = "Grappling (No-Gi + aplicações para o MMA)";
const KIDS1 = "Kids 1 (3 a 7 anos)";
const KIDS2 = "Kids 2 (8 a 12 anos)";
const TEENS = "JJ Teens Competição (11 a 15 anos)";

export const GRADE: GrupoDaGrade[] = [
  {
    titulo: "Adulto",
    dias: DIAS_ADULTO,
    linhas: [
      { hora: "7h30 – 8h30", aulas: [FUND, AVAN, FUND, AVAN, "JJ Fundamentos No-Gi", null] },
      { hora: "10h – 11h", aulas: [null, null, null, null, null, "Aula integrada (todos os níveis com kimono)"] },
      { hora: "11h – 12h", aulas: [null, null, null, null, null, "Open mat (Gi e No-Gi)"] },
      { hora: "12h15 – 13h15", aulas: [AVAN, FUND, AVAN, FUND, "JJ Avançado No-Gi", null] },
      {
        hora: "18h30 – 19h30",
        aulas: [GRAPPLING, "JJ Fundamentos (No-Gi)", GRAPPLING, "JJ Fundamentos (No-Gi)", "Treino integrado: Fundamentos + Open mat (Gi e No-Gi)", null],
      },
      { hora: "19h30 – 20h30", aulas: [FUND, AVAN, FUND, AVAN, null, null] },
    ],
  },
  {
    titulo: "Kids e Teens",
    dias: DIAS_KIDS,
    linhas: [
      { hora: "9h30 – 10h", aulas: [KIDS1, null, KIDS1, null, KIDS1] },
      { hora: "10h15 – 11h", aulas: [KIDS2, null, KIDS2, null, KIDS2] },
      { hora: "17h – 17h45", aulas: [KIDS2, TEENS, KIDS2, TEENS, KIDS2] },
      { hora: "18h – 18h30", aulas: [KIDS1, null, KIDS1, null, KIDS1] },
    ],
  },
];

/** Aulas de um dia, em ordem de horário (usado na lista do celular). */
export function aulasDoDia(grupo: GrupoDaGrade, indiceDoDia: number): Array<{ hora: string; aula: string }> {
  return grupo.linhas.flatMap((l) => (l.aulas[indiceDoDia] ? [{ hora: l.hora, aula: l.aulas[indiceDoDia]! }] : []));
}
