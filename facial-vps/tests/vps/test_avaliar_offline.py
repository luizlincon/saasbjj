import json

import cv2
import numpy as np
import pytest

from app.vps import avaliar_offline
from tests.vps.fakes import ReconhecedorFalso, rosto, v


def vetores_de_teste():
    return {
        "ana": [v(1, 0.05, 0), v(1, -0.05, 0), v(1, 0.1, 0)],
        "bia": [v(0, 1, 0.05), v(0, 1, -0.05)],
        "caio": [v(0, 0.1, 1), v(0, -0.1, 1)],
    }


def test_curva_separa_genuino_de_impostor_e_sugere_limiar():
    rel = avaliar_offline.avaliar(vetores_de_teste(), far_alvo=0.0)
    assert rel["alunos"] == 3 and rel["fotos"] == 7
    assert rel["pares_genuinos"] == 3 + 1 + 1
    assert rel["pares_impostores"] == 21 - 5
    assert rel["genuino"]["minimo"] > 0.9 and rel["impostor"]["maximo"] < 0.2
    # FAR/FRR monotonicos: limiar maior => menos impostores passam, mais genuinos caem
    fars = [p["far"] for p in rel["curva"]]
    frrs = [p["frr"] for p in rel["curva"]]
    assert fars == sorted(fars, reverse=True) and frrs == sorted(frrs)
    assert rel["sugerido"] is not None and 0.1 <= rel["sugerido"]["limiar"] <= 0.91
    assert rel["sugerido"]["far"] == 0.0
    assert rel["eer"]["far"] == 0.0 and rel["eer"]["frr"] == 0.0
    assert rel["mais_parecidos"] and rel["mais_parecidos"][0]["similaridade"] < 0.2


def test_sem_limiar_possivel_nao_sugere():
    vet = {"a": [v(1, 0, 0), v(0, 1, 0)], "b": [v(1, 0.01, 0), v(0, 1, 0.01)]}  # alunos identicos
    rel = avaliar_offline.avaliar(vet, far_alvo=0.0)
    assert rel["sugerido"] is None
    assert "nenhum limiar" in avaliar_offline.formatar(rel)


def test_entradas_insuficientes_levantam_erro():
    with pytest.raises(ValueError):
        avaliar_offline.avaliar({"a": [v(1, 0, 0)]})
    with pytest.raises(ValueError):
        avaliar_offline.avaliar({"a": [v(1, 0, 0), v(1, 0.1, 0)]})  # sem impostor
    with pytest.raises(ValueError):
        avaliar_offline.avaliar({"a": [v(1, 0, 0)], "b": [v(0, 1, 0)]})  # sem genuino


class ReconhecedorPorPixel(ReconhecedorFalso):
    """O vetor depende do valor do pixel (imagem lisa): permite montar pastas de teste."""

    mapa = {10: v(1, 0.02, 0), 11: v(1, -0.02, 0), 20: v(0, 1, 0.02), 21: v(0, 1, -0.02)}

    def detectar(self, frame):
        valor = int(frame[0, 0, 0])
        return [rosto(self.mapa[valor])] if valor in self.mapa else []


def _gravar(caminho, valor):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    assert cv2.imwrite(str(caminho), np.full((16, 16, 3), valor, np.uint8))


def test_coletar_e_main_com_reconhecedor_falso(tmp_path, capsys):
    _gravar(tmp_path / "ana" / "1.png", 10)
    _gravar(tmp_path / "ana" / "2.png", 11)
    _gravar(tmp_path / "bia" / "1.png", 20)
    _gravar(tmp_path / "bia" / "2.png", 21)
    _gravar(tmp_path / "bia" / "3.png", 99)  # sem rosto
    (tmp_path / "bia" / "notas.txt").write_text("ignorado")
    vetores, descartes = avaliar_offline.coletar_vetores(ReconhecedorPorPixel(), tmp_path)
    assert {k: len(x) for k, x in vetores.items()} == {"ana": 2, "bia": 2}
    assert descartes == {"ilegivel": 0, "sem_rosto": 1}

    assert avaliar_offline.main([str(tmp_path), "--far-alvo", "0"], reconhecedor=ReconhecedorPorPixel()) == 0
    saida = capsys.readouterr().out
    assert "limiar sugerido" in saida and "FAR" in saida

    assert avaliar_offline.main([str(tmp_path), "--json"], reconhecedor=ReconhecedorPorPixel()) == 0
    dados = json.loads(capsys.readouterr().out)
    assert dados["descartes"]["sem_rosto"] == 1 and dados["sugerido"] is not None


def test_main_com_diretorio_inexistente_ou_vazio(tmp_path, capsys):
    assert avaliar_offline.main([str(tmp_path / "nao-existe")], reconhecedor=ReconhecedorFalso()) == 2
    assert avaliar_offline.main([str(tmp_path)], reconhecedor=ReconhecedorFalso()) == 1
