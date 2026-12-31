# Auditoria de conteúdo — 31/12/2026

## Catálogo
- HSK 2.0 (lista de 2009): 5.000 registros, 4.992 grafias únicas.
- HSK 3.0 (programa de exame de 2025): 11.000 registros, 10.896 grafias únicas; nível 7–9 agrupado.
- Fonte de comparação: [marpalo/hsk-vocabulary-dataset](https://github.com/marpalo/hsk-vocabulary-dataset), atribuição chinese-typing-practice.com/data/ (CC BY 4.0). Os hashes das listas consultadas estão em `data/hsk-meta.json`.
- A mesma grafia pode representar leituras e acepções em níveis diferentes. A classificação de caracteres isolados é a primeira ocorrência no vocabulário, não a classificação de palavras.
- 724 divergências de nível HSK 2.0 reconciliadas, 10 HSK 3.0; 34 novas grafias de palavras adicionadas; 286 e 2 correções de nível de caracteres, respectivamente, e dois caracteres adicionados.
- Todos os níveis foram comparados programaticamente com os registros de referência.

## Biblioteca
- Validação estrutural das obras pré-tokenizadas: 1.599 parágrafos, 88.798 tokens Han e 12.630 fragmentos bilíngues, sem erros de cobertura, offsets, sobreposição ou quantidade de sílabas.
- Brás Cubas: 160 capítulos mais dedicatória/ao leitor; 1.112 parágrafos, 71.327 tokens, 10.628 fragmentos. 477 correções de pinyin contextual, 34 de grafia tradicional, 25 parágrafos re-alinhados. Português e texto chinês simplificado preservados.
- O Problema dos Três Corpos: dois capítulos, 268 parágrafos. 57 ajustes de leitura contextual, 42 fusões de tokens em unidades lexicais, 727 segmentos bilíngues.
- Demais obras: 219 parágrafos/versos, 18 ajustes de pinyin ou segmentação. Harry Potter: 155 segmentos curtos em 38 linhas da adaptação existente.
- Revisão linguística orientada a problemas encontrados; não equivale a uma tradução literária nova ou a uma certificação humana de cada oração. As traduções existentes foram preservadas quando não foi identificado um problema concreto.

## Testes
- Busca, versão, nível, modos palavra/hanzi e cartões de revisão do catálogo.
- Níveis distintos de 只 (zhī/zhǐ).
- Persistência de palavras conhecidas e cartões após recarregar.
- Retomada de leitura e exportação/importação de backup; larguras de 320, 390 e 1280 px sem overflow horizontal nos testes.
