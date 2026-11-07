"""Relatorio de integridade da VPS: o portao de validacao do servico.

Roda: uv run python -m app.vps.verificar

Os testes cobrem a regra; este relatorio cobre o mundo real: os segredos estao
no ambiente? o banco abre e esta integro? o modelo carrega e separa pessoas
diferentes? os vetores gravados combinam com o modelo configurado?

Num servidor, carregue o ambiente do servico antes:
    set -a; . ./.env; set +a; uv run python -m app.vps.verificar

Sai com 1 se algo estiver quebrado, 0 se estiver tudo certo. Avisos nao
derrubam o relatorio.
"""

from __future__ import annotations

import sys
from pathlib import Path

from app import config, db, reconhecimento, sync
from app.vps import banco

OK = "[ok]     "
AVISO = "[aviso]  "
FALHA = "[falha]  "


class Relatorio:
    def __init__(self) -> None:
        self.falhas = 0
        self.avisos = 0

    def ok(self, mensagem: str) -> None:
        print(OK + mensagem)

    def aviso(self, mensagem: str) -> None:
        self.avisos += 1
        print(AVISO + mensagem)

    def falha(self, mensagem: str) -> None:
        self.falhas += 1
        print(FALHA + mensagem)


def verificar_python(rel: Relatorio) -> None:
    maior, menor = sys.version_info[:2]
    if (maior, menor) == (3, 12):
        rel.ok(f"Python {maior}.{menor} - versao esperada")
    else:
        rel.falha(
            f"Python {maior}.{menor}; o projeto exige 3.12. "
            "Recrie o ambiente com: uv venv --python 3.12 && uv sync"
        )


def verificar_ambiente(rel: Relatorio) -> None:
    """Variaveis obrigatorias. Nunca imprime o valor de um segredo."""
    for nome, valor in (("SEGREDO_SITE", config.SEGREDO_SITE), ("SEGREDO_TERMINAL", config.SEGREDO_TERMINAL)):
        if not valor:
            rel.falha(f"{nome} ausente: o servico se recusa a subir sem ele")
        elif len(valor) < 32:
            rel.aviso(f"{nome} tem {len(valor)} caracteres; gere um com: openssl rand -hex 32")
        else:
            rel.ok(f"{nome} presente ({len(valor)} caracteres)")

    if config.SEGREDO_SITE and config.SEGREDO_SITE == config.SEGREDO_TERMINAL:
        rel.aviso("SEGREDO_SITE e SEGREDO_TERMINAL sao iguais; use valores distintos")

    if config.URL_SITE_MATCH:
        rel.ok(f"URL_SITE_MATCH = {config.URL_SITE_MATCH}")
    else:
        rel.aviso("URL_SITE_MATCH ausente: confirmacoes ficam na fila sem avisar o portal")


def verificar_diretorios(rel: Relatorio) -> None:
    try:
        config.garantir_diretorios()
    except OSError as erro:
        rel.falha(f"nao foi possivel criar os diretorios de dados: {erro}")
        return
    for caminho in (config.DIR_DADOS, config.DIR_FACES):
        teste = Path(caminho) / ".escrita"
        try:
            teste.write_text("ok", encoding="utf-8")
            teste.unlink()
        except OSError as erro:
            rel.falha(f"sem permissao de escrita em {caminho}: {erro}")
            return
    rel.ok(f"diretorios de dados gravaveis em {config.DIR_DADOS}")


def verificar_banco(rel: Relatorio):
    try:
        conn = db.conectar()
        banco.criar_esquema(conn)
    except Exception as erro:  # noqa: BLE001
        rel.falha(f"nao foi possivel abrir o banco: {erro}")
        return None

    integridade = conn.execute("PRAGMA integrity_check").fetchone()[0]
    if integridade != "ok":
        rel.falha(f"banco corrompido: {integridade}")
        return conn

    tabelas = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    faltando = {"rostos", "outbox"} - tabelas
    if faltando:
        rel.falha(f"tabelas ausentes no banco: {', '.join(sorted(faltando))}")
    else:
        rel.ok(f"banco integro em {config.CAMINHO_BANCO}")
    return conn


def verificar_modelo(rel: Relatorio) -> reconhecimento.ArcFaceReconhecedor | None:
    reconhecedor = reconhecimento.ArcFaceReconhecedor()
    try:
        reconhecedor.carregar()
    except Exception as erro:  # noqa: BLE001
        rel.falha(
            f"nao foi possivel carregar o modelo '{config.MODELO}': {erro}. "
            "Na primeira execucao o download (~280 MB) precisa de internet."
        )
        return None
    rel.ok(f"modelo '{config.MODELO}' carregado (deteccao + reconhecimento, CPU)")
    return reconhecedor


def verificar_reconhecimento(rel: Relatorio, reconhecedor) -> None:
    """Ponta a ponta com uma foto real que vem junto com o insightface."""
    try:
        from insightface.data import get_image as pegar_imagem

        imagem = pegar_imagem("t1")
    except Exception as erro:  # noqa: BLE001
        rel.aviso(f"imagem de referencia indisponivel, pulando teste ponta a ponta: {erro}")
        return

    rostos = reconhecedor.detectar(imagem)
    if not rostos:
        rel.falha("o detector nao encontrou nenhum rosto na imagem de referencia")
        return
    rel.ok(f"deteccao encontrou {len(rostos)} rosto(s) na imagem de referencia")

    proprio = reconhecimento.similaridade(rostos[0].vetor, rostos[0].vetor)
    if proprio < 0.99:
        rel.falha(f"vetor comparado consigo mesmo deu {proprio:.3f}, esperado ~1.0")
    else:
        rel.ok(f"vetor consistente consigo mesmo ({proprio:.3f})")

    if len(rostos) < 2:
        rel.aviso("so um rosto na imagem: nao da para medir a separacao entre pessoas")
        return

    # Pessoas diferentes ficam LONGE uma da outra? Se nao, o limiar configurado
    # geraria troca de identidade.
    maior_entre_diferentes = max(
        reconhecimento.similaridade(rostos[i].vetor, rostos[j].vetor)
        for i in range(len(rostos))
        for j in range(i + 1, len(rostos))
    )
    if maior_entre_diferentes >= config.LIMIAR_SIMILARIDADE:
        rel.falha(
            f"duas pessoas diferentes atingiram {maior_entre_diferentes:.3f}, "
            f"acima do limiar {config.LIMIAR_SIMILARIDADE}. Aumente LIMIAR_SIMILARIDADE."
        )
    else:
        rel.ok(
            f"pessoas diferentes ficam em {maior_entre_diferentes:.3f}, "
            f"com folga ate o limiar {config.LIMIAR_SIMILARIDADE}"
        )


def verificar_vetores(rel: Relatorio, conn) -> None:
    linhas = list(conn.execute("SELECT modelo, COUNT(*) total FROM rostos GROUP BY modelo"))
    if not linhas:
        rel.aviso("nenhum rosto cadastrado ainda - cadastre pelo portal")
        return
    for linha in linhas:
        if linha["modelo"] == config.MODELO:
            rel.ok(f"{linha['total']} vetor(es) gravados com o modelo atual")
        else:
            rel.falha(
                f"{linha['total']} vetor(es) foram gerados por '{linha['modelo']}', "
                f"e o modelo atual e '{config.MODELO}'. Esses alunos nao serao reconhecidos."
            )


def imprimir_numeros(conn) -> None:
    print()
    print(f"          alunos com biometria  {banco.contar_alunos(conn)}")
    print(f"          rostos cadastrados .. {banco.contar_rostos(conn)}")
    print(f"          fila de envio ....... {sync.total_pendentes(conn)}")
    print(f"          escuta .............. {config.HOST}:{config.PORTA}")


def main() -> int:
    print("Verificacao do servico facial-vps")
    print("=" * 60)
    rel = Relatorio()

    verificar_python(rel)
    verificar_ambiente(rel)
    verificar_diretorios(rel)
    conn = verificar_banco(rel)

    reconhecedor = verificar_modelo(rel)
    if reconhecedor is not None:
        verificar_reconhecimento(rel, reconhecedor)
    if conn is not None:
        verificar_vetores(rel, conn)
        imprimir_numeros(conn)
        conn.close()

    print("=" * 60)
    if rel.falhas:
        print(f"{rel.falhas} falha(s), {rel.avisos} aviso(s). Corrija antes de usar.")
        return 1
    print(f"Tudo certo. {rel.avisos} aviso(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
