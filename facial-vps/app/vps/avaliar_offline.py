"""Avaliacao offline do reconhecimento: curva genuino x impostor e sugestao de limiar.

Uso:
    python -m app.vps.avaliar_offline <diretorio> [--far-alvo 0.001] [--json]

O diretorio tem UMA SUBPASTA POR ALUNO (o nome da pasta e so um rotulo; nada e enviado a lugar
nenhum) com varias fotos de cada um (jpg, png, webp, bmp). Usa o MESMO reconhecedor do servico
(ArcFace buffalo_l, CPU): em cada foto vale o maior rosto. Depois compara todos os pares:

- GENUINO: duas fotos do mesmo aluno; IMPOSTOR: fotos de alunos diferentes;
- para cada limiar: FRR = genuinos que cairiam abaixo dele; FAR = impostores que passariam;
- sugere o MENOR limiar com FAR <= `--far-alvo` (padrao 0.1%) e mostra o ponto de igualdade (EER).

Errar a pessoa e pior que nao reconhecer: por isso a sugestao parte do FAR, nao do FRR.
Use fotos de condicoes reais (camera do corredor, luz da academia), nao so as do cadastro.
So o LIMIAR_SIMILARIDADE e estimado aqui; a MARGEM_MINIMA depende de irmaos/parecidos e deve ser
conferida nos pares impostores mais parecidos listados no fim.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Callable

import cv2
import numpy as np

from app.reconhecimento import maior_rosto

EXTENSOES = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def coletar_vetores(
    reconhecedor,
    diretorio: Path,
    ler: Callable[[str], np.ndarray | None] = cv2.imread,
) -> tuple[dict[str, list[np.ndarray]], dict[str, int]]:
    """Vetor do maior rosto de cada foto, por aluno (subpasta). Devolve tambem contagens de descarte."""
    vetores: dict[str, list[np.ndarray]] = {}
    descartes = {"ilegivel": 0, "sem_rosto": 0}
    for pasta in sorted(p for p in Path(diretorio).iterdir() if p.is_dir()):
        for arquivo in sorted(pasta.iterdir()):
            if arquivo.suffix.lower() not in EXTENSOES:
                continue
            imagem = ler(str(arquivo))
            if imagem is None:
                descartes["ilegivel"] += 1
                continue
            rosto = maior_rosto(reconhecedor.detectar(imagem))
            if rosto is None:
                descartes["sem_rosto"] += 1
                continue
            vetores.setdefault(pasta.name, []).append(np.asarray(rosto.vetor, dtype=np.float32))
    return vetores, descartes


def avaliar(
    vetores: dict[str, list[np.ndarray]],
    far_alvo: float = 0.001,
    limiares: np.ndarray | None = None,
    top_confusos: int = 5,
) -> dict:
    """Curvas e sugestao a partir dos vetores por aluno (logica pura, sem modelo)."""
    if limiares is None:
        limiares = np.round(np.arange(0.10, 0.901, 0.01), 2)
    rotulos: list[str] = []
    linhas: list[np.ndarray] = []
    for aluno, lista in vetores.items():
        for vetor in lista:
            rotulos.append(aluno)
            linhas.append(np.asarray(vetor, dtype=np.float32))
    if len(linhas) < 2:
        raise ValueError("sao necessarias pelo menos duas fotos com rosto")

    matriz = np.stack(linhas)
    sims = matriz @ matriz.T
    ids = np.array([sorted(vetores).index(r) for r in rotulos])
    mesmo = ids[:, None] == ids[None, :]
    superior = np.triu(np.ones_like(mesmo, dtype=bool), k=1)
    genuinos = sims[mesmo & superior]
    impostores = sims[~mesmo & superior]
    if genuinos.size == 0:
        raise ValueError("nenhum par do mesmo aluno: cada aluno precisa de pelo menos duas fotos")
    if impostores.size == 0:
        raise ValueError("nenhum par de alunos diferentes: use pelo menos dois alunos")

    curva = []
    for t in limiares:
        curva.append(
            {
                "limiar": float(t),
                "far": float(np.mean(impostores >= t)),
                "frr": float(np.mean(genuinos < t)),
            }
        )
    eer = min(curva, key=lambda p: abs(p["far"] - p["frr"]))
    candidatos = [p for p in curva if p["far"] <= far_alvo]
    sugerido = candidatos[0] if candidatos else None

    # Impostores mais parecidos (pares de alunos): onde a MARGEM_MINIMA pode precisar de atencao.
    ranking: dict[tuple[str, str], float] = {}
    idx_i, idx_j = np.where(~mesmo & superior)
    for i, j in zip(idx_i, idx_j):
        par = tuple(sorted((rotulos[i], rotulos[j])))
        ranking[par] = max(ranking.get(par, -1.0), float(sims[i, j]))
    confusos = sorted(ranking.items(), key=lambda kv: kv[1], reverse=True)[:top_confusos]

    return {
        "alunos": len(vetores),
        "fotos": len(linhas),
        "pares_genuinos": int(genuinos.size),
        "pares_impostores": int(impostores.size),
        "genuino": {"media": float(genuinos.mean()), "minimo": float(genuinos.min()), "p05": float(np.percentile(genuinos, 5))},
        "impostor": {
            "media": float(impostores.mean()),
            "maximo": float(impostores.max()),
            "p95": float(np.percentile(impostores, 95)),
        },
        "curva": curva,
        "eer": eer,
        "far_alvo": far_alvo,
        "sugerido": sugerido,
        "mais_parecidos": [{"alunos": list(par), "similaridade": s} for par, s in confusos],
    }


def formatar(rel: dict, descartes: dict[str, int] | None = None) -> str:
    saida = [
        f"{rel['alunos']} aluno(s), {rel['fotos']} foto(s): {rel['pares_genuinos']} pares genuinos, "
        f"{rel['pares_impostores']} pares impostores",
    ]
    if descartes and any(descartes.values()):
        saida.append(f"descartadas: {descartes['sem_rosto']} sem rosto, {descartes['ilegivel']} ilegiveis")
    g, i = rel["genuino"], rel["impostor"]
    saida.append(f"genuino : media {g['media']:.3f}  p05 {g['p05']:.3f}  minimo {g['minimo']:.3f}")
    saida.append(f"impostor: media {i['media']:.3f}  p95 {i['p95']:.3f}  maximo {i['maximo']:.3f}")
    saida.append("")
    saida.append("limiar    FAR       FRR")
    for p in rel["curva"]:
        if round(p["limiar"] * 100) % 5 == 0:
            saida.append(f"{p['limiar']:.2f}    {p['far'] * 100:6.2f}%  {p['frr'] * 100:6.2f}%")
    e = rel["eer"]
    saida.append(f"\nigualdade (EER): limiar {e['limiar']:.2f}  FAR {e['far'] * 100:.2f}%  FRR {e['frr'] * 100:.2f}%")
    s = rel["sugerido"]
    if s is None:
        saida.append(f"nenhum limiar da faixa chega a FAR <= {rel['far_alvo'] * 100:.3f}%: junte mais fotos ou revise o conjunto")
    else:
        saida.append(
            f"limiar sugerido (menor com FAR <= {rel['far_alvo'] * 100:.3f}%): {s['limiar']:.2f}  "
            f"(FAR {s['far'] * 100:.3f}%, FRR {s['frr'] * 100:.2f}%)"
        )
        saida.append("so troque LIMIAR_SIMILARIDADE com um conjunto grande e realista; poucas fotos enganam.")
    if rel["mais_parecidos"]:
        saida.append("\nalunos diferentes mais parecidos (confira a MARGEM_MINIMA):")
        for item in rel["mais_parecidos"]:
            saida.append(f"  {item['similaridade']:.3f}  {item['alunos'][0]} x {item['alunos'][1]}")
    return "\n".join(saida)


def main(argv: list[str] | None = None, reconhecedor=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.vps.avaliar_offline", description=__doc__.split("\n\n")[0])
    ap.add_argument("diretorio", type=Path, help="pasta com uma subpasta de fotos por aluno")
    ap.add_argument("--far-alvo", type=float, default=0.001, help="FAR maximo aceito na sugestao (padrao 0.001)")
    ap.add_argument("--json", action="store_true", help="saida em JSON")
    args = ap.parse_args(argv)

    if not args.diretorio.is_dir():
        print(f"avaliar_offline: {args.diretorio} nao e um diretorio", file=sys.stderr)
        return 2
    if reconhecedor is None:
        from app.vps.detector import ArcFaceMulti

        reconhecedor = ArcFaceMulti()
        reconhecedor.carregar()

    vetores, descartes = coletar_vetores(reconhecedor, args.diretorio)
    try:
        rel = avaliar(vetores, far_alvo=args.far_alvo)
    except ValueError as erro:
        print(f"avaliar_offline: {erro}", file=sys.stderr)
        return 1
    print(json.dumps({**rel, "descartes": descartes}, ensure_ascii=False) if args.json else formatar(rel, descartes))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
