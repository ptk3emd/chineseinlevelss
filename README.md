# Apex Reader · Imersão em Mandarim

Leitor estático com interface adaptada para dispositivos móveis. Não exige npm, framework ou etapa de compilação.

## Organização

| Arquivo | Responsabilidade |
| --- | --- |
| `index.html` | Estrutura, navegação e elementos da interface. |
| `styles.css` | Estilos, temas, layouts responsivos e estados visuais. |
| `app.js` | Inicialização, leitura, pinyin, dicionário, importações, revisão e estatísticas. |
| `data/books.json` | Obras, capítulos, parágrafos, traduções, tokens e metadados, inclusive os textos de importação incorporados. |
| `data/dictionary.json` | Dicionários de caracteres (`dict`), palavras (`lex`), fragmentos (`fragments`) e níveis (`charLevels`). |
| `data/hsk.json` | Base HSK usada para consulta e segmentação. Cada linha da matriz representa um registro. |

A versão HTML monolítica existente foi mantida como cópia de segurança.

## Executar

Hospede a raiz em um servidor estático, como GitHub Pages, ou execute localmente:

```bash
python3 -m http.server 8000
```

Abra `http://localhost:8000/`. A abertura direta de `index.html` por `file://` pode bloquear as requisições dos JSON; nessa situação, use um servidor ou a cópia monolítica.

A aplicação carrega todos os JSON na inicialização. Depois, a leitura, consulta e importação de conteúdo são processadas no navegador. Os dados pessoais continuam no `localStorage` do mesmo domínio (chave original preservada). Exporte um backup antes de mudar de domínio ou dispositivo.

## Editar conteúdo

Preserve os IDs das obras e a correspondência entre cada parágrafo, sua tradução e seus tokens. Os tokens usam a estrutura `[início, fim, chave, pinyin]`. Não altere a ordem ou os limites dos tokens sem ajustar as representações associadas. A base HSK e o léxico mantêm o formato original.
