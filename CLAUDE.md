# CLAUDE.md — ES-DE Theme Editor (ESTh)

Guia rápido para sessões do Claude Code neste repositório.

## O que é

Editor visual de temas para o ES-DE (EmulationStation Desktop Edition):
edita `pos`/`size`/`origin` e demais propriedades de elementos de tema
(`carousel`, `image`, `text`, etc.) com import/export de `theme.xml`, sem
depender do binário do ES-DE para o preview.

Documentos, em inglês simplificado (ASD-STE100, uns 80%): `README.md` (apresentação),
`docs/USERGUIDE.md` (passo a passo com figuras), `docs/REFERENCE.md` (cada função,
elementos, limites, problemas), `docs/ARCHITECTURE.md` (por dentro, API, arquivos) e
`CONTRIBUTING.md` (rodar do código, testes, publicar). O histórico está no `git log`.

## Comandos essenciais

```bash
# Backend (FastAPI)
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Testes do backend (parser/serializer/geometry/capabilities/variables/API)
cd backend
pip install -r requirements-dev.txt
pytest -v

# Frontend (React + Vite + TS)
cd frontend
npm install
npm run dev          # dev server, padrão http://localhost:5173
npm run build         # tsc -b && vite build
npm test              # vitest run (frontend/tests/)
npm run e2e           # Playwright (frontend/e2e/); 1ª vez: npx playwright install chromium
```

A CI (`.github/workflows/ci.yml`) roda tudo isto a cada push:

- **Backend** (`backend/tests/`, pytest, Python 3.10 e 3.13): parser, export,
  schema, API. `test_docs.py` compara os documentos com o programa
  (tabelas, lista de arquivos, botões, links): mudou o programa, atualize o
  documento.
- **Frontend** (`frontend/tests/`, Vitest): funções e Inspector, sem canvas.
- **Navegador** (`frontend/e2e/`, Playwright): canvas, import/export e o
  tutorial do `CONTRIBUTING.md`, com backend e frontend reais. Os testes leem a cor de
  pontos do canvas; não comparam a tela com uma foto, porque a letra muda de
  um computador para outro. As portas 8000 e 5173 precisam estar livres.

- **Executável** (`backend/tests/smoke_executable.py`, Linux e Windows): gera com
  o PyInstaller, abre e salva um tema.

Quem publica é o dono: ele cria a release `v*` na página do GitHub e `.github/workflows/release.yml` gera e
anexa os arquivos sozinho. A tag manda na versão (`backend/set_version.py` a escreve antes de gerar): nunca voltar a
exigir que ela seja igual à do `package.json`, nem pedir para rodar o workflow à mão. Tag com sufixo
(`v0.2.0-beta`) sai como pré-release; as outras, como versão normal. O Linux
é gerado no Ubuntu mais antigo, para abrir em sistemas mais antigos.

Mudou a tela: confira as figuras (`docs/images/*.webp`) e o vídeo `docs/tutorial.mp4`, com
narração em inglês (voz `af_heart` do Kokoro) e legendas em `docs/tutorial.srt`. Use só arte feita para o ESTh ou para o box3d.

Teste novo: veja falhar antes da correção. Nada aqui compara o preview com o
ES-DE real.

## Arquitetura

```
theme.xml ⇄ backend (parser.py / serializer.py) ⇄ modelo interno (JSON) ⇄ frontend (canvas + inspector)
```

```
backend/app/
├── schema/es_de_elements.py   ÚNICA fonte da verdade do schema de elementos ES-DE
├── schema/property_help.py     explicação de cada propriedade, e quando ela tem efeito
├── parser.py                  theme.xml -> modelo interno (JSON)
├── serializer.py               modelo interno -> theme.xml (confere antes de devolver)
├── source_patch.py              altera só o que foi editado no texto original
├── theme_folder.py              pasta do tema: abrir, imagens, gravar com cópia de segurança
├── theme_assets.py              imagens, fontes, vídeos e animações que um caminho pode usar (só lê nomes)
├── theme_images.py              conferência das imagens: sistemas sem imagem, tamanho, nome (só lê)
├── image_size.py                tamanho e formato de uma imagem, pelos primeiros bytes
├── new_theme.py                 arquivos de um tema novo (só o texto; quem grava é theme_folder.py)
├── change_element.py            nome de um elemento (tema inteiro) e lugar dele (mover, copiar)
├── theme_structure.py           opção nova (variante, cores, tela, fonte) e arquivo novo
├── transitions.py               perfis de `<transitions>` do capabilities.xml
├── new_variable.py              variável nova, e ligar uma propriedade a ela
├── values.py                    ler/conferir/escrever valores (faixa e enum do schema)
├── xml_input.py                 única entrada de XML (recusa DOCTYPE, codificação sem perda)
├── geometry.py                  conversão normalizado (0..1) <-> pixel
├── capabilities.py              parse de capabilities.xml (variantes, cores, fontes, proporções)
├── compose.py                   tema completo, na ordem do ThemeData.cpp (só lê)
├── systems.py                   sistemas do ES-DE (nome, nome completo, tema)
├── variables.py                 parse de arquivo de variáveis por colorScheme
└── main.py                      rotas FastAPI (/schema, /theme/parse, /theme/serialize, ...)

frontend/src/
├── schema/types.ts             tipos espelhando o schema do backend (sincronia manual)
├── items.ts                     o que o canvas mostra e o que dá para editar (origem de cada valor)
├── arrange.ts                   alinhar e distribuir, em pixels
├── variables.ts                 variáveis: origem, cadeia (`${a}` -> `${b}`), usos
├── usePreview.ts                pede o tema completo ao backend a cada mudança
├── render/elements.ts           desenho e tamanho de cada tipo, com as contas do C++ do ES-DE
├── render/carousel.ts           lugar, tamanho e ordem dos itens do carrossel, como no CarouselComponent.h
├── render/text.ts               linhas e posição do texto
├── render/iconFont.ts           a estrela e o controle que o ES-DE escreve no meio do texto
├── render/image.ts              tamanho, tile, cor e cantos de imagem
├── render/color.ts              cores RRGGBBAA
├── render/sample.ts             jogos de exemplo, e a arte de cada um (`frontend/public/sample/`)
├── render/assets.ts             carrega imagens, fontes e animações
├── render/animation.ts          lê GIF e Lottie; diz o quadro de cada momento
├── keys.ts                      atalhos: nome da tecla, e quando ela é de um campo
├── components/ElementList.tsx  lista de elementos, da frente para o fundo
├── components/Viewport.tsx     zoom, rolagem e barra da grade
├── components/DraftInput.tsx   campo que guarda o texto incompleto
├── components/Menu.tsx         menu Theme
├── components/StartScreen.tsx  tela inicial, com os temas recentes
├── components/ShortcutsDialog.tsx  lista de atalhos do teclado e do mouse
├── recent.ts                    temas recentes: pasta, hora e miniatura, só neste navegador
├── components/Icon.tsx         ícones SVG (nunca emoji ou letra no lugar de ícone)
├── components/AddDialog.tsx    tipo e destino de um elemento novo
├── components/DestinationList.tsx  lista de lugares do tema
├── components/RenameDialog.tsx nome novo
├── components/MoveDialog.tsx   mover ou copiar para outro lugar do tema
├── components/UseVariableDialog.tsx  ligar uma propriedade a uma variável
├── components/SuggestionField.tsx  texto com os valores que o ES-DE conhece (`suggestions`)
├── components/ImagesDialog.tsx  imagens do tema: por sistema e por tamanho
├── components/AddImagesDialog.tsx  copiar imagens para o tema, uma por sistema
├── components/PathDialog.tsx   escolher um arquivo do tema para um caminho
├── paths.ts                     caminho a partir do arquivo que o usa, e modelos prontos
├── components/CreateDialog.tsx  variante, outra opção ou arquivo novo
├── components/TransitionsDialog.tsx  perfis de transição entre telas
├── components/NewVariableForm.tsx  nome, valor e alcance de uma variável nova
├── components/RemoveDialog.tsx de que lugares remover, e o que sai junto
├── components/Canvas.tsx       canvas react-konva: seleção, drag, resize
├── components/CanvasMarks.tsx  linhas-guia, área e destaque, numa camada própria
├── components/ContextMenu.tsx  menu do botão direito
├── components/PreviewOptionsBar.tsx  variante, cores, fonte, tela, sistema
├── components/Inspector.tsx    painel de propriedades DIRIGIDO PELO SCHEMA (GET /schema)
├── group.ts                     vários elementos no painel como se fossem um
├── components/PropertyHelp.tsx  o "?": explicação, texto do arquivo, variável, remover valor
├── components/ArrangePanel.tsx  botões de alinhar e distribuir
├── components/ColorField.tsx    cor, código e opacidade
├── components/AnchorPicker.tsx  os nove pontos do `origin`
├── components/FolderDialog.tsx  abrir a pasta de um tema
├── components/FolderPicker.tsx  navegação por pastas (abrir e criar)
├── components/NewThemeDialog.tsx  nome, formato e lugar de um tema novo
├── components/VariablesPanel.tsx  aba com as variáveis das opções escolhidas
├── components/VariableDialog.tsx  pergunta: mudar a variável ou só o valor
├── components/WarningsPanel.tsx avisos da importação
├── api.ts                       chamadas ao backend; erro vira mensagem
├── model.ts                     cloneModel (mantém `source`/`ref`), nomes sem repetição
├── geometry.ts                  espelha backend/app/geometry.py no frontend
└── App.tsx                      estado do modelo, undo/redo, import/export
```

## Regras de código

- **`es_de_elements.py` é o único lugar** onde "o que é um elemento ES-DE e
  quais propriedades ele aceita" é definido. Parser, serializer e o
  Inspector do frontend leem daqui (via `GET /schema`) — nunca duplicar
  conhecimento de schema em outro arquivo.
- **O arquivo do usuário não se perde.** Tema importado leva `source` (texto
  original) e cada elemento leva `ref`; o export edita só os trechos
  alterados, relê o resultado e recusa se não bater com o modelo. Sem edição,
  o arquivo volta idêntico byte a byte (`tests/test_source_patch.py`). Nunca
  gerar de novo o XML de um tema importado, nem copiar `ref` para um elemento
  novo. Clonar o modelo só com `cloneModel`.
- **Só `theme_folder.py` escreve em arquivo do usuário, e só nos XML do tema
  que foram editados ou criados aqui e nas imagens que o usuário adiciona
  (`add_images`, que não troca uma imagem sem o sistema dela em `replace`).** Sempre nesta ordem: conferir se o disco mudou em algum
  (409), copiar as versões atuais para `.esth-backup/`, gravar ao lado e trocar
  com `os.replace`; se um falhar, os anteriores voltam. Caminho vindo de fora
  passa por `theme_path`/`_inside`.
- **Tema novo é simples de propósito**: um lugar para cada elemento e cada cor, sem
  arte de terceiros, em pasta que não existia (`create_theme`). Não acrescente
  variantes nem repetições a ele (`tests/test_new_theme.py`).
- **Tela simples não tira função**: seletor com uma só escolha some, e volta com a
  segunda. O comando que cria a segunda fica sempre à vista no menu Theme.
- **Sem tema aberto, o modelo é `NO_THEME`** (App.tsx) e a tela é a inicial: nunca gravá-lo no navegador (apagaria
  o trabalho de outra aba) nem deixá-lo no histórico. Uma visita nova só mostra a tela inicial se tudo está salvo na
  pasta; trabalho não salvo sempre volta. Atalho novo entra também em `ShortcutsDialog.tsx`.
- **O editor é para qualquer tema.** Nada no código pode depender do nome de um
  arquivo, variante ou elemento de um tema. Confira mudanças em mais de um tema.
- **Regra de desenho ou de composição vem do C++ do ES-DE**, não de memória nem
  do THEMES.md sozinho. Depois de mudar `render/` ou `compose.py`, desenhe um
  tema real e olhe o resultado.
- **Uma edição é gravada onde o valor está** (`editTarget`, em `items.ts`): em
  `views`, se é uma `<view>` direta do theme.xml; senão em `files`, pelo arquivo
  e pela posição do elemento nele (`placed_elements`, em `xml_input.py`). Essa
  posição só vale para o `source` que está junto; se o texto do preview é outro,
  nada é editável até o próximo.
- **Toda posição de `files` é a do texto original**, também depois de criar
  (`added`, com o bloco em `view_containers`) ou remover (`removed`): `place_ids`
  traduz as do resultado. Por isso o preview devolve o `source` original de um
  arquivo editado, e não o texto novo (senão a tela o bloqueia).
- **Opção ou arquivo novo troca o próprio `source`** (theme_structure.py): as
  edições pendentes entram no texto, e `revision` guarda a versão do disco (vazia
  = arquivo criado aqui). Os passos anteriores do histórico ficam com o texto deles
  (`originals`); nunca trocar neles um arquivo que já tinham.
- **Nome que falta no `capabilities.xml`, ou `<include>` de arquivo que não existe,
  derruba o tema**: os dois são gravados antes de quem os usa. Opção vazia só passa
  depois de `refusals` (compose.py); cópia só passa se desenhar igual à original.
- **Renomear vale para o tema inteiro** (todos os XML da pasta, `names` em
  `files`), mas só na view do elemento: o ES-DE junta definições por view, tipo e
  nome. Trocar só as da tela dividiria o elemento em outra variante; o mesmo nome na
  outra view é outro elemento, a não ser que um `<view name="system, gamelist">`
  defina os dois.
- **Elemento movido ou copiado leva `base`**, o texto original dos filhos, também
  o que o schema não conhece. `properties` diz o que mudou depois
  (`_new_children`, em serializer.py). Quem move compara o antes e o depois e
  avisa o que mudou de valor.
- **Um valor que é `${variavel}` nunca vira um valor fixo sem perguntar**: isso o
  desligaria dos esquemas de cores. A edição da variável vai para `files`, pela
  posição em `variable_nodes`.
- **Variável sem valor derruba o tema no ES-DE.** Criar ou usar uma variável só
  passa depois de `variable_gaps` (compose.py) conferir cada opção do tema, uma de
  cada vez. Variável nova vai em `newVariables`, com o bloco em
  `variable_containers` (não é a mesma lista de `view_containers`).
- **Um texto com `${...}` vale para qualquer tipo de propriedade** no modelo
  (`is_reference`, em values.py). O painel e o canvas recebem o valor final.
- **Caminho no XML começa sempre com `./`**, também para subir: `./../a.png`. Com
  `../a.png` ou `a.png` o ES-DE não acha o arquivo e, num `<include>`, recusa o tema
  (conferido no ES-DE 3.5.0). Ele parte da pasta do arquivo que contém o valor.
- **Sistema sem imagem não é erro**: muitos temas deixam sistemas de fora de propósito
  (o Iconic tem overlay para 54 de 195). A conferência informa. `_default.png` e
  `auto-*.png` são nomes do ES-DE, não nomes errados.
- **Uma sequência de teclas é um passo só do Desfazer**: `apply` recebe uma `key`
  e junta mudanças seguidas com a mesma. Nunca junta com o passo que está salvo.
- **Campo que edita o tema é `DraftInput`**: um número vazio ou incompleto não
  chega ao modelo, e um valor de variável só pergunta no fim da digitação.
- **Os jogos de exemplo são de Mega Drive**, como o sistema que o preview abre (`DEFAULT_SYSTEM`, em compose.py).
  Só os quatro primeiros têm arte (`artOf`); ela não se repete nos outros, que mostram a caixa cinza. A arte foi feita com o
  box3d (caixa `megadrive`, cartucho `mega-cart`, controle `8bitdo-m30`), só existe no preview e nunca vai para o tema.
- **Elemento novo não grava valores padrão**, só o que falta para ele aparecer: `pos` (e
  `size`) sem padrão no ES-DE, `new_values` do schema e a cor, quando o padrão é preto
  (`colorForNew`). O resto o desenho completa com o schema (`withDefaults`).
- **Mudar `origin` muda `pos` no mesmo passo**, e o elemento fica no lugar. O valor vai para onde
  está o `pos`, se o ES-DE lê esse lugar depois (`order`, `isLater`): senão, as outras proporções
  de tela sairiam do lugar. Todos os elementos com a mesma definição são compensados.
- **Uma ferramenta diz o que não mudou** (`notice`) e em que proporção de tela mexeu
  (`aspectRatio` de cada origem, também em arquivo incluído por um bloco).
- **Bloquear e ocultar são só do editor** (`EditorMarks`, em items.ts): nunca vão para o modelo nem para
  o XML. O que cobre a tela inteira começa bloqueado (`covers`), menos lista, carrossel e grade.
- **O que segue o mouse fica em `CanvasMarks`**, com camada e estado próprios: um estado no `Canvas` ou no
  `App` redesenharia o tema inteiro a cada movimento.
- **`folder` fica dentro do modelo**, para o Desfazer nunca gravar o conteúdo
  de um tema na pasta de outro.
- **O backend recusa pedido de outro site** (Origin e Host, em `main.py`).
  CORS sozinho não basta: ele esconde a resposta, mas o pedido é executado.
- **Nome de propriedade só depois de conferir no THEMES.md.** O ES-DE é
  estrito: erro de estrutura ou propriedade vazia faz o tema não carregar. O
  schema já ofereceu 6 propriedades que não existem (`rows`, `columns`,
  `imageCornerRadius` em `image`...).
- **Inspector não conhece tipos de elemento hardcoded** — escolhe o input
  pelo `PropType` (`NORMALIZED_PAIR`, `PATH`, `BOOLEAN`, `COLOR`,
  `UNSIGNED_INTEGER`, `FLOAT`, `STRING`). Novas propriedades/elementos
  entram editando só o schema Python; se o Inspector precisar de lógica
  especial por tag, o design quebrou.
- **Propriedade nova no schema** leva texto em `property_help.py` (`HELP`), `unit` se é uma parte da
  tela e, se o desenho não a usa, entra em `NOT_IN_PREVIEW` (`test_schema.py` confere). `common`
  diz o que o painel mostra primeiro; o resto fica em "More properties", e um campo nunca muda
  de seção enquanto o elemento está selecionado.
- **px e % são só do painel**: o modelo recebe sempre de 0 a 1 (`toUnit`/`fromUnit`, em geometry.ts).
  O número que o usuário não mudou nunca é convertido e regravado.
- **Edição de vários elementos** passa pelo mesmo `edit`: um passo do Desfazer e uma pergunta de
  variável. Num par, o eixo que não foi alterado vai como `null` e cada elemento mantém o seu.
- **Precisão geométrica**: todo `pos`/`size`/`origin` é convertido para
  pixels ancorado em `REFERENCE_RESOLUTION` (hoje 1920×1080) antes de ir
  pro canvas, e reconvertido para normalizado antes de voltar ao
  XML/modelo. Nunca fazer aritmética direta em valores normalizados
  misturando com pixels — usar sempre `geometry.py` (backend) /
  `geometry.ts` (frontend).
- **`frontend/src/schema/types.ts` é mantido manualmente em sincronia**
  com `backend/app/schema/es_de_elements.py` e o payload de `GET
  /schema` — qualquer mudança de schema no backend deve refletir aqui.
  Gerar isso automaticamente é melhoria futura, não implementada.
- Valores `COLOR`/`PATH` podem ser uma referência `${nomeDaVariavel}` —
  resolvida **apenas para exibição** no canvas (`resolveVariable` em
  `types.ts`); o modelo/XML sempre preserva a referência original, nunca
  o valor resolvido.
- Elementos são desenhados no canvas **ordenados por `zIndex`**, não pela
  ordem do array do modelo (bug já corrigido uma vez — não reintroduzir).

- **O programa é todo em inglês simples**: tela, mensagens, comentários, testes e
  documentos. `test_docs.py` acusa português no código. Só este arquivo e os commits
  são em português.
- **Aparência**: cores, raios e fontes só pelas variáveis do topo de
  `styles.css`. A interface é neutra e o ciano marca só ação, seleção e foco, para não
  competir com o tema editado; o magenta é só do nome. `--border` é só divisor: o que se clica leva
  `--border-strong` (3:1). Botão cheio tem texto `--on-accent`, e só um por tela. `tests/colors.test.ts` mede o
  contraste e recusa cor fora do topo. A identidade é comum ao box3d e ao EmuPipeline, e nunca vai para o tema do usuário. Fontes vêm do
  próprio programa (`@fontsource`), com a licença. No canvas, a seleção tem borda escura, para aparecer em tema claro.
  Mudou a tela: olhe capturas de mais de um tema.

## Armadilhas conhecidas

- **`helpsystem`/`clock`/`systemstatus` são `instancesPerView: "multiple"`**
  — o THEMES.md real (baixado direto do gitlab.com/es-de/emulationstation-de,
  não por memória) diz "unlimited" pros três, com o próprio ES-DE
  descrevendo como dividir entradas entre múltiplas instâncias de
  `helpsystem`. Uma versão anterior deste schema tinha `helpsystem` como
  `"single"` por suposição, nunca conferida contra a doc — corrigido na
  Rodada 5. Não reintroduzir esse erro.
- **`helpsystem`/`systemstatus` não têm `size` nem `zIndex`; `clock` tem
  `size` mas sem default (semântica "auto" própria do ES-DE) e também
  sem `zIndex`** — real no ES-DE (conferido contra THEMES.md), não
  omissão. Todo elemento tem `pos`/`origin`; nem todo tem `size`/`zIndex`
  — checar `es_de_elements.py` antes de generalizar "todo elemento tem
  as 4 props de `COMMON_TRANSFORM_PROPS`".
- **Nem todo elemento com `pos`/`size` tem um DEFAULT real pra eles** —
  `image`, `video`, `text`, `datetime`, `gamelistinfo` não têm nenhum
  default de `pos`/`size` no ES-DE (confirmado contra THEMES.md: sem
  "Default is" pra essas props nesses elementos). O `PropertyDef.default`
  fica `None` de propósito nesses casos — o parser NÃO inventa um valor,
  e o Canvas desenha esses elementos com contorno tracejado + rótulo
  "sem pos real" (posição escalonada só pra dar algo editável, não a
  posição real do tema). Isso não é bug: é o próprio ES-DE que exige
  valor explícito ali. No tema completo, sem `pos` é 0 0, como no ES-DE.
- **`carousel`**: cada tipo lê só os alinhamentos que usa; `selectedItemOffset` e `itemDiagonalOffset` não seguem o eixo
  que o nome sugere, e as rodas ignoram espaço, escala progressiva e empilhamento. As contas estão em `render/carousel.ts`,
  conferidas na tela do ES-DE 3.5.0 com 24 configurações. Mudou ali: compare de novo com o ES-DE.
- **Condição de uma propriedade** (`only_when`): as formas `x is a or b`, `x is on` e `x has a value` viram `needs`, e o
  painel avisa quando o valor não tem efeito. Outra forma fica só no "?".
- **`badges` sem `slots` não mostra nada** no ES-DE (visto nas capturas do
  Iconic).
- **`animation`**: o arquivo não é confiável. O Lottie usa a versão *light* (sem expressões,
  logo sem `eval`) e passa por `asInEsDe`, que tira os endereços de fontes,
  imagens e sons e inclui o quadro `op`, que o ES-DE mostra. O ES-DE estica o Lottie até a caixa e usa o tempo do primeiro quadro
  no GIF inteiro. Com mais de um `.json` no tema, o ES-DE 3.5.0 mostra o primeiro em
  todos (chave de cache vazia; visto na tela): o painel avisa. Ao comparar com o ES-DE,
  um Lottie por execução, e com `ddd` antes de `ks`.
- **`<transitions>`**: o ES-DE usa o primeiro perfil do `capabilities.xml`, a não ser que uma
  variante (ou a raiz de um arquivo incluído, nunca a do theme.xml) escolha outro. Nome
  que não existe derruba o tema. Um só perfil, selecionável e sem `<label>`, usa uma lista
  vazia ao abrir o menu (GuiMenu.cpp): por isso o rótulo é obrigatório.
- **Em `textlist`, `lineSpacing` muda a distância entre linhas, mas não a altura
  de cada texto**, que é sempre 1,5 × a fonte.
- **`image` sem `size`, `maxSize` nem `cropSize` não aparece no ES-DE**, e o preview também não a desenha
  (`hasNoSize`); o painel avisa. Só o arquivo aberto sozinho mostra o contorno, para dar o que editar.
- **`<text> </text>` é um valor vazio e derruba o tema; `&#160;` vale** e mostra só o fundo. Por isso o espaço é cortado
  com `XML_SPACE` (xml_input.py), nunca com `strip()` puro. `:space:` só vale em `defaultValue`.
- **Conferido na tela do ES-DE 3.5.0** (46 casos, `render/elements.ts` e `text.ts`): palavra longa quebra entre letras; `-1`
  em `itemSize` da grade é um item quadrado; os `badges` que o jogo não tem também contam no tamanho; brilho soma e
  saturação usa .299/.587/.114, nunca o filtro CSS; `format` só conhece Y, m, d, H, M e S. Mudou ali: compare de novo.
- **`image` maior que o próprio arquivo fica serrilhada no ES-DE** (`interpolation` é
  `nearest` por padrão; só com rotação oblíqua é `linear`). Bastam 4% a mais. O
  preview desenha assim e o painel oferece `linear` (`hasHardEdges`). Salvar e mover
  não mudam nenhum pixel (conferido no ES-DE 3.5.0). `mipmap` não aparece no preview.
- **CORS no backend** está liberado só para `http://localhost:5173`
  (`main.py`). O programa é só para uso local: ele lê e grava pastas do
  usuário, então nunca escutar em outro endereço além de 127.0.0.1.
- **`backend/esth.py`** serve a página de `frontend/dist`; mudou o frontend,
  rode `npm run build` antes de testar por ele.
- **`ProcessPoolExecutor`/paralelismo**: não se aplica aqui (não há
  paralelismo no backend hoje) — não confundir com padrões de outros
  projetos do usuário.

## Escopo atual (não incluído ainda)

Ver `docs/REFERENCE.md`, seção "Limits", para a lista completa: remover ou renomear variantes, outras opções, arquivos e variáveis, `<language>`, `gameselector` e
`sound`, animação e navegação das listas. `sound` fica de fora de propósito — só
existe sob `<view name="all">`, que o modelo interno não representa. O export
mantém tudo isso; só o preview não mostra.

## Commits (Conventional Commits)

```
feat(schema): adiciona elemento <sound> ao schema
fix(canvas): corrige ordenação por zIndex ao renderizar
refactor(inspector): remove conhecimento hardcoded de tipo de elemento
docs(readme): documenta rodada 4
```

Tipos válidos: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`
