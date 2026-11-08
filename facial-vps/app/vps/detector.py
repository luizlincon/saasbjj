"""ArcFace em duas etapas: achar os rostos, e so depois vetorizar os que precisam.

`ArcFaceReconhecedor.detectar` detecta E vetoriza todos os rostos do quadro. Com varias
criancas na imagem, a vetorizacao (a parte cara) seria repetida a cada quadro mesmo para
quem ja foi reconhecido. Aqui a deteccao e separada: `detectar_caixas` devolve so as
caixas (rapido) e `vetorizar` calcula o vetor de UM rosto, quando o servico decide que
vale a pena.

`detectar` (do pai) continua sendo usado no CADASTRO de rosto.
"""

from __future__ import annotations

import numpy as np

from app.reconhecimento import ArcFaceReconhecedor
from app.vps.rastreador import Caixa


class ArcFaceMulti(ArcFaceReconhecedor):
    def detectar_caixas(self, frame: np.ndarray) -> list[Caixa]:
        from insightface.app.common import Face

        app = self.carregar()
        bboxes, kpss = app.det_model.detect(frame, max_num=0, metric="default")
        caixas: list[Caixa] = []
        if bboxes is None:
            return caixas
        for i in range(bboxes.shape[0]):
            x1, y1, x2, y2 = (int(v) for v in bboxes[i, 0:4])
            score = float(bboxes[i, 4])
            kps = kpss[i] if kpss is not None else None
            if kps is None:
                continue  # sem pontos do rosto nao ha como alinhar para vetorizar
            face = Face(bbox=bboxes[i, 0:4], kps=kps, det_score=score)
            caixas.append(Caixa(bbox=(x1, y1, x2, y2), largura=max(0, x2 - x1), qualidade=score, bruto=face))
        return caixas

    def vetorizar(self, frame: np.ndarray, caixa: Caixa) -> np.ndarray:
        app = self.carregar()
        face = caixa.bruto
        app.models["recognition"].get(frame, face)
        return np.asarray(face.normed_embedding, dtype=np.float32)
