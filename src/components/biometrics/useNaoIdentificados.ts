import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { emitirTokenTerminal } from "@/services/biometrics/terminal-token.functions";
import { precisaRenovar } from "./terminal-token-cliente";
import type { NaoIdentificado } from "./nao-identificados";

/** Mesma base do reconhecimento: no VPS é o mesmo domínio do portal (`/facial`, via Caddy), sem CORS. */
const BASE: string = (import.meta.env["VITE_FACIAL_API_BASE"] as string | undefined) ?? "/facial";
const VALIDADE_SEG = 43200;
const ATUALIZAR_A_CADA_MS = 30_000;

/**
 * Acesso do portal às fotos de quem não foi reconhecido. As fotos vivem só no serviço de reconhecimento (apagadas
 * sozinhas em 24 h); o navegador as busca com o token do terminal, que só a equipe logada recebe.
 */
export function useNaoIdentificados() {
  const emitir = useServerFn(emitirTokenTerminal);
  const qc = useQueryClient();
  const token = useRef<{ valor: string; expiraEm: number } | null>(null);

  const garantirToken = useCallback(async (): Promise<string> => {
    const agora = Math.floor(Date.now() / 1000);
    const atual = token.current;
    if (atual && !precisaRenovar(atual.expiraEm, agora, VALIDADE_SEG)) return atual.valor;
    const novo = await emitir();
    token.current = { valor: novo.token, expiraEm: novo.expiraEm };
    return novo.token;
  }, [emitir]);

  const lista = useQuery({
    queryKey: ["nao-identificados"],
    refetchInterval: ATUALIZAR_A_CADA_MS,
    retry: 1,
    queryFn: async (): Promise<{ itens: NaoIdentificado[]; retencao_horas: number }> => {
      const res = await fetch(`${BASE}/v1/nao-identificados`, { headers: { Authorization: `Bearer ${await garantirToken()}` } });
      if (res.status === 401) token.current = null;
      if (!res.ok) throw new Error("O serviço de reconhecimento não respondeu.");
      return res.json();
    },
  });

  const descartar = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${BASE}/v1/nao-identificados/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${await garantirToken()}` },
      });
      if (!res.ok) throw new Error("Não foi possível descartar.");
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["nao-identificados"] }),
  });

  /** A foto exige o token no cabeçalho, então vem como arquivo na memória (não dá para usar `<img src>` direto). */
  const buscarFoto = useCallback(
    async (id: string): Promise<string> => {
      const res = await fetch(`${BASE}/v1/nao-identificados/${id}/foto`, {
        headers: { Authorization: `Bearer ${await garantirToken()}` },
      });
      if (!res.ok) throw new Error("Foto indisponível");
      return URL.createObjectURL(await res.blob());
    },
    [garantirToken],
  );

  return { lista, descartar, buscarFoto };
}

/** Foto de um não identificado; libera a memória do arquivo ao sair da tela. */
export function useFoto(id: string, buscarFoto: (id: string) => Promise<string>) {
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    let criada: string | null = null;
    buscarFoto(id)
      .then((u) => {
        if (!ativo) {
          URL.revokeObjectURL(u);
          return;
        }
        criada = u;
        setUrl(u);
      })
      .catch(() => ativo && setFalhou(true));
    return () => {
      ativo = false;
      if (criada) URL.revokeObjectURL(criada);
    };
  }, [id, buscarFoto]);

  return { url, falhou };
}
