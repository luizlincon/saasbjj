import { createServerFn } from "@tanstack/react-start";

/** Nome e slug da academia desta requisição (usuário logado: a dele; visitante: a do link). Público de propósito. */
export const academiaAtualFn = createServerFn({ method: "GET" }).handler(async () => {
  const { academiaAtual } = await import("./academia-atual.server");
  return academiaAtual();
});
