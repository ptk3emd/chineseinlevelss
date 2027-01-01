# HSK Books — sistema de design

O produto é um leitor editorial para estudar mandarim. A tarefa principal é ler, consultar, recuperar uma palavra e retomar. Revisão e catálogo complementam a leitura e não substituem seu protagonismo.

- Temas: dark (#151719) e white (#fff). A cor coral é acento de ação, não texto de apoio; no claro, o acento escuro #a63830 preserva contraste. Tons do pinyin têm semântica própria. Cobertura lexical usa verde, amarelo e coral; não reutilizar a cor de domínio em todos os indicadores.
- Leitura: mantém tipografia chinesa, tamanho e espaçamento ajustáveis, tradução sob demanda e lombadas editoriais. O título da barra abre o sumário; ajuda e vocabulário ficam acessíveis a partir dele.
- Navegação: páginas completas são landmarks, não diálogos. Somente diálogos verdadeiros prendem foco. O leitor utiliza foco móvel por bloco com setas entre palavras. Alvos de toque principais de 44 px.
- Revisão: frente sem resposta; verso com significado, contexto, áudio e quatro avaliações; detalhes técnicos recolhíveis e avaliações em fluxo normal, não sobrepostas à resposta.
- Glass: reservado às superfícies de navegação e controles, com sombras neutras. As lombadas coloridas são intencionais. Não use halo cromático.
- CSS: estilos de base, componentes, tema editorial e estúdio pedagógico; a seção de acessibilidade/estado de 2027-01 consolida correções. Remover regras antigas mediante regressão visual; evitar mais gerações de sobreposição. A fonte de verdade de tema permanece no bloco html[data-theme].
- Estado: avisos de erro de armazenamento persistentes; nunca ocultar informação de falha atrás de confirmação positiva. Backups mantêm o formato e a chave de armazenamento anterior.
- Dados: app.js e JSON separados. O índice data/library-index.json é produzido por scripts/build-library-index.py; regenerar ao alterar os três livros externos. A versão do cache deve mudar quando o corpus mudar.
