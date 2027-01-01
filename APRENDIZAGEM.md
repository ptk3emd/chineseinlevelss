# HSK Books — atualização pedagógica (01/01/2027)

## Recuperação ativa e revisão espaçada

- Frente de reconhecimento sem significado, áudio ou sentença revelados. Na produção, a frente mostra a pista em português e permite digitar hanzi ou pinyin; as quatro avaliações ficam no verso.
- Direção mista por padrão; reconhecimento e produção podem ser selecionados individualmente.
- O modelo de memória implementa as equações publicadas do FSRS-6 (21 parâmetros padrão, dificuldade, estabilidade, curva de esquecimento, atualização intradia). O aplicativo usa etapas de aprendizagem de 1 e 10 minutos, reaprendizagem de 10 minutos, intervalos ordenados e meta de retenção configurável, inicialmente 90%.
- Não é o scheduler completo do Anki nem há otimizador de parâmetros personalizado. Os cartões SM-2 conservam os vencimentos, filas e contadores anteriores; o estado inicial usa a estabilidade/intervalo e dificuldade disponíveis como aproximação. Sem inventar logs de respostas anteriores.
- Limite inicial de 20 novos/dia. Oito lapsos suspendem o cartão por padrão; é possível reativá-lo. Palavras da mesma sentença são adiadas, não têm vencimento modificado. Desfazer restaura o cartão, adiamentos e estatísticas.

## Leitura

- Cobertura lexical por ocorrências de palavras marcadas como conhecidas: 98%+ (extensiva), 95–97,9% (assistida), abaixo de 95% (intensiva). Não é garantia de compreensão. Coleção ordenada por cobertura dentro de cada categoria.
- Pinyin adaptativo por padrão; alternativas oculto e sempre. Tradução de sentença sob demanda e seleção de trechos permanecem disponíveis.
- TTS de frases com velocidade de 0,6–1,2×, avanço manual ou contínuo e destaque por palavra quando o navegador envia eventos de fronteira. Quando não envia, apenas a sentença é destacada. Depende de voz de mandarim instalada; nenhuma gravação musical foi adicionada.
- Shadowing com gravação temporária local (MediaRecorder, HTTPS ou localhost e permissão de microfone), referência TTS e replay. Sem análise automática de pronúncia.

## Vocabulário, componentes e progresso

- Pares lexicais adjacentes minerados do corpus, até dois exemplos com contagem e contexto. Não são necessariamente colocações idiomáticas fixas.
- Rotação de até três contextos que compartilham a grafia e pinyin, quando disponíveis; não equivale a desambiguação semântica automática.
- 176 radicais/componentes selecionados e 261 decomposições visuais curadas, sem pretensão de completude, classificação oficial HSK ou reconstrução etimológica. Caracteres sem dados sinalizam isso explicitamente. Baralho de componentes separado das chaves de vocabulário.
- Meta diária 5–60 minutos, sequência de cumprimento e retenção observada em cartões jovens ou maduros (intervalo anterior ≥21 dias), a partir desta atualização. O tempo inclui leitura e revisão ativas, sem longos períodos de inatividade.

## Referências
- [FSRS-6: documentação das equações](https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-6).
- [Unicode UAX #38: radical-stroke e Unihan](https://unicode.org/reports/tr38/). Radicais de dicionário não são sempre componentes semânticos.
- Brown, Roediger & McDaniel. *Make It Stick* (2014).
- Nation. *Learning Vocabulary in Another Language*, 2ª ed. (2013).
- Cepeda et al. Distributed practice in verbal recall tasks (2006).

## Verificações
Testes de integração: frente/verso, produção, FSRS, suspensão, cota diária, adiamento de irmãos, undo, catálogo, tradução selecionada, retomada, backup e responsividade. A reprodução e gravação dependem do dispositivo final.
