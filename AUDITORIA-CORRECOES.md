# HSK Books — correções da auditoria de 01/01/2027

Base: 3f4e51e. Preservados livros, traduções, HSK, componentes, FSRS, formato de backup e chave local. O índice gerado não contém novos capítulos.

| Achado | Correção |
|---|---|
| F01 | Validação de cartas/estatísticas/preferências/contexto/posições; cópia anterior à restauração e recuperação manual, inclusive na inicialização com falha. |
| F02 | Estado de armazenamento persistente, confirmação condicionada, tentar novamente e exportar dados em memória. |
| F03 | Semântica de página e modal, fundo inert, navegação principal disponível, retorno de foco. |
| F04 | Índice lexical e tamanhos pré-calculados; três obras externas sob demanda por obra; Cache API versionada, com fallback de rede. Inicialização fria local: aproximadamente 2,44 MB vs 7 MB. |
| F05 | Estados de quota, suspensos, adiados e retorno do cartão; fila distingue disponibilidade. |
| F06 | Rascunho preservado em memória e localStorage, descarte explícito. |
| F07 | Retomar/começar leitura primeiro, ações administrativas recolhíveis, estudo de hoje. |
| F08–F09 | Acento do claro escurecido para contraste de filtros e destaque. |
| F10 | Avaliações em fluxo normal; card reduzido, metadados recolhidos. |
| F11 | Sumário no título da barra e atalhos de leitura/vocabulário. |
| F12 | Navegação por bloco com foco móvel e setas; 6 paradas na primeira seção, antes 76. |
| F13 | Histórico de painéis e retorno ao elemento anterior. |
| F14 | Terminologia mais clara; dados FSRS avançados recolhíveis. |
| F15 | Legenda visível de barras e cobertura. |
| F16 | Estado persistente de voz e orientações. |
| F17 | Confirmação e desfazer remoção. |
| F18 | Limpar filtros em biblioteca, catálogo, domínio e radicais. |
| F19 | Campos obrigatórios e foco no erro, mensagens de validação anunciadas. |
| F20 | Paginação da fila e catálogo, seleção individual de palavras por seção. |
| F21 | Controles da música compactos, práticas recolhíveis, área de texto separada da navegação. |
| F22 | Orientação inicial dispensável, ajuda no sumário. |
| F23 | Alvos principais de 44 px e barra de progresso com caixa real maior. |
| F24 | Removidos aros antigos e sombras cromáticas; corrigida precedência semântica de cobertura; documentação de tokens. |
| F25 | Rótulos permanentes para buscas e exercício. |
| F26 | Rótulos de exportação CSV para Anki padronizados. |
| F27 | Grade de ferramentas adaptada a desktop. |
| F28 | Ação de iniciar leitura no dashboard vazio, meta e retenção em destaque. |
| F29 | Preferência de tema aplicada antes do CSS e corpus. |

## Verificação
Chromium headless: 320, 390, 1280 px; testes com dados sintéticos. Backup malformado bloqueado, erro de quota visível, rascunho recuperado, revisão de reconhecimento/produção e radicais, FSRS (suspensão, limites, adiamento e desfazer), leitura de Brás Cubas, exportação/restauração válida, retomada exata, navegação de teclado, sumário, catálogo e tela musical. Sem erros JS nos testes finais realizados. Não foram testados leitor de tela real, voz/microfone físicos ou rede móvel real.

## Limites da implementação
Carregamento sob demanda é por obra externa, não por capítulo individual. O catálogo e as obras-base ainda são carregados inicialmente; variação de contexto usa as obras já carregadas. Cache API depende de disponibilidade e espaço do navegador. Se o localStorage falhar, mudanças ficam em memória até salvar ou exportar; não é sincronização em nuvem. A recuperação de backup depende de espaço suficiente para a cópia anterior. O sistema de estilos mantém os seletores históricos necessários; não houve reescrita estética integral. 
