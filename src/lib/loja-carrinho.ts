import { useSyncExternalStore } from "react";
import { adicionarAoCarrinho, alterarQuantidade, lerCarrinho, reconciliarPrecos, type ItemCarrinho } from "@/lib/loja";

// Carrinho da +Progressive Shop guardado no navegador (localStorage), com aviso entre abas. Só roda no cliente.
const CHAVE = "progressive-loja-carrinho";
const VAZIO: ItemCarrinho[] = [];

let itens: ItemCarrinho[] = VAZIO;
let carregado = false;
const ouvintes = new Set<() => void>();

function carregar() {
  if (carregado || typeof window === "undefined") return;
  carregado = true;
  try {
    itens = lerCarrinho(window.localStorage.getItem(CHAVE));
  } catch {
    itens = VAZIO;
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== CHAVE) return;
    itens = lerCarrinho(e.newValue);
    ouvintes.forEach((f) => f());
  });
}

function definir(novo: ItemCarrinho[]) {
  itens = novo;
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(novo));
  } catch {
    /* sem armazenamento (janela privada): o carrinho vale só nesta aba */
  }
  ouvintes.forEach((f) => f());
}

export const carrinho = {
  adicionar: (i: ItemCarrinho) => (carregar(), definir(adicionarAoCarrinho(itens, i))),
  quantidade: (chave: string, q: number) => (carregar(), definir(alterarQuantidade(itens, chave, q))),
  limpar: () => (carregar(), definir([])),
  /** Acerta os preços do carrinho com os atuais da loja (só grava se algo mudou). */
  atualizarPrecos: (precos: ReadonlyMap<string, number>) => {
    carregar();
    const novo = reconciliarPrecos(itens, precos);
    if (novo !== itens) definir(novo);
  },
};

export function useCarrinho(): ItemCarrinho[] {
  return useSyncExternalStore(
    (f) => {
      carregar();
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => (carregar(), itens),
    () => VAZIO,
  );
}
