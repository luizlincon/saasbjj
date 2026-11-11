import { createContext, useContext } from "react";

/** Deixa as páginas da loja abrirem a gaveta do carrinho (que vive no layout `/loja`). */
export const LojaContexto = createContext<{ abrirCarrinho: () => void }>({ abrirCarrinho: () => {} });
export const useLoja = () => useContext(LojaContexto);
