# Frenzy em 3D

O painel do Quest já tem o visualizador 3D. Falta só o modelo.

1. Gere um `.glb` do Frenzy (a partir de `public/checkmat-quest/frenzy.webp`) em Meshy, Tripo, Luma ou com um modelador 3D.
2. Salve como `public/checkmat-quest/frenzy.glb` (ideal: menos de 5 MB, textura até 2048 px, de pé, olhando para +Z).
3. Dê o nome **faixa** (ou **belt**) ao material ou à peça da faixa: ela é pintada com a cor real do aluno.
4. Publique. Sem o arquivo, ou sem WebGL, o painel continua com a imagem 2D; com ele, aparece o 3D com o botão "Ver em 2D".

Animações embutidas no .glb ainda não são tocadas (hoje: respira e balança). Itens cosméticos equipados só aparecem na versão 2D por enquanto.
