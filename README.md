# ESTh: ES-DE Theme Editor

ESTh is a visual editor for ES-DE themes. You open a theme file, move and
resize the parts of the screen with the mouse, and save the file again.
You do not need ES-DE on your computer to use ESTh.

![The ESTh window: toolbar at the top, canvas in the center, Inspector on the right](docs/images/editor.png)

> **Status:** ESTh is under development. The preview is approximate, and it
> does not show some theme functions. An export keeps them as they were. Read
> [Limits](#limits) before you edit a complex theme.

## Contents

- [What problem ESTh solves](#what-problem-esth-solves)
- [Words that you must know](#words-that-you-must-know)
- [Install and start](#install-and-start)
- [First theme in 10 minutes](#first-theme-in-10-minutes)
- [The screen](#the-screen)
- [How position and size operate](#how-position-and-size-operate)
- [Edit a theme that exists](#edit-a-theme-that-exists)
- [Colors and variables](#colors-and-variables)
- [Supported elements](#supported-elements)
- [Where ESTh keeps your work](#where-esth-keeps-your-work)
- [Limits](#limits)
- [Problems and solutions](#problems-and-solutions)
- [For developers](#for-developers)

## What problem ESTh solves

ES-DE (EmulationStation Desktop Edition) is a program that shows a collection
of retro games and starts them. A **theme** controls how ES-DE looks: the
images, the text, the colors and the position of each item.

A theme is a set of XML text files. To move an image, you usually change
numbers in a file, start ES-DE, look at the result, and do it again. ESTh
replaces that cycle with a picture that you can edit directly.

```mermaid
flowchart LR
    A[Theme folder] -->|Open| B[ESTh]
    B --> C[Move, resize, change properties]
    C --> B
    B -->|Save, with a backup| A
    A --> E[ES-DE]
```

ESTh does not run games and does not read your game collection. In the theme
folder, it changes only `theme.xml`, and only when you click **Salvar** (Save).

## Words that you must know

| Word | Meaning |
|---|---|
| **Theme** | A folder of XML files, images and fonts that controls how ES-DE looks. |
| **`theme.xml`** | The primary file of a theme. |
| **View** | One screen of ES-DE. `system` is the screen where you select a console. `gamelist` is the screen where you select a game. |
| **Element** | One item in a view, for example an image or a text. |
| **Property** | One setting of an element, for example `pos` or `color`. |
| **Asset** | An image file that the theme uses. |
| **Variable** | A name that represents a value. The theme writes `${gameNameColor}` and ES-DE replaces it with the value. |
| **Color scheme** | A set of variable values, for example "Dark" or "Light". |
| **Canvas** | The area of ESTh that shows the view. |
| **Inspector** | The panel on the right that shows the properties of the selected element. |

## Install and start

ESTh has two programs. The **backend** reads and writes the XML files. The
**frontend** is the page that you see in the browser. The two programs must
operate at the same time.

### Before you start

Install these programs:

- Git
- Python 3.10 or later
- Node.js 22.22.2 or a later 22 version (npm comes with it)

ESTh was last tested with Python 3.13 and Node.js 22.24.

### Step 1: Get the files

```bash
git clone https://github.com/RtaSistemas/ESTh.git
cd ESTh
```

### Step 2: Start the backend

In the first terminal, on Linux or macOS:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

On Windows (PowerShell), replace the second and third commands with these:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

To make sure that the backend operates, open <http://localhost:8000/schema>.
You must see JSON text.

### Step 3: Start the frontend

Keep the first terminal open. In a second terminal, from the `ESTh` folder:

```bash
cd frontend
npm install
npm run dev
```

### Step 4: Open the editor

Open <http://localhost:5173>. The editor shows a small example theme.

Use this address exactly. The frontend looks for the backend only at
`http://localhost:8000`, and the backend refuses requests from other sites.

To stop ESTh, push `Ctrl+C` in each terminal. The next time, do not install
again. Activate the Python environment, then start `uvicorn` and `npm run dev`.

### Alternative: only one terminal

If you do not change the code of ESTh, build the page one time. Then one
program does all the work:

```bash
cd frontend
npm install
npm run build
cd ../backend
python esth.py
```

This opens <http://localhost:8000> in your browser. Do Step 2 first, because
this program uses the same Python environment.

## First theme in 10 minutes

This procedure uses the example theme that ESTh shows at the first start. If
you changed it, click **Novo tema** (New theme) first. This deletes the
current work.

The buttons of the editor are in Portuguese. This README gives the
translation.

**1. Prepare a small theme folder.** Put any PNG image in it, with the name
`frame.png`:

```text
my-theme/
├── capabilities.xml
├── colors.xml
└── core/
    └── frame.png
```

Contents of `capabilities.xml`:

```xml
<themeCapabilities>
  <colorScheme name="dark">
    <label>Dark</label>
  </colorScheme>
</themeCapabilities>
```

Contents of `colors.xml`:

```xml
<theme>
  <colorScheme name="dark">
    <variables>
      <gameNameColor>FFCC00FF</gameNameColor>
    </variables>
  </colorScheme>
</theme>
```

**2. Load the image.** Click **Importar pasta de assets** (Import assets
folder) and select the `my-theme` folder. Your image replaces the blue
rectangle.

**3. Load the color.** Click **Importar capabilities.xml** and select that
file. A color scheme list and the **Importar variáveis** (Import variables)
button come into view. Click the button and select `colors.xml`. The text
"Super Mario World" changes from gray to yellow.

**4. Move an element.** Click the text and drag it. The `pos` values in the
Inspector change.

**5. Resize an element.** Drag one of the four white squares at the corners.

**6. Add an element.** Select `rating` in the list of types and click
**+ Adicionar elemento** (Add element). In the Inspector, set `pos` to
`0.6` and `0.6`. Set `size` to `0.2` and `0.06`. Five stars show.

**7. Correct an error.** Click **↶ Desfazer** (Undo) or **↷ Refazer** (Redo).

**8. Save the result.** Click **Exportar theme.xml** (Export). The browser
downloads the file. It contains the new element:

```xml
<rating name="rating1">
  <pos>0.60000 0.60000</pos>
  <size>0.20000 0.06000</size>
  <origin>0.00000 0.00000</origin>
  <zIndex>45</zIndex>
  <color>FFFFFFFF</color>
</rating>
```

## The screen

### Toolbar

| Button | Function |
|---|---|
| `system` / `gamelist` list | Selects the view that you edit. |
| **Desfazer** / **Refazer** | Undo / redo. |
| **Novo tema** | Deletes the current work and the loaded images, and shows the example theme. You cannot undo this. |
| Type list and **+ Adicionar elemento** | Adds an element of the selected type to the view. |
| **Remover selecionado** | Removes the selected elements. |
| **Esq.** / **Topo** | Aligns the selected elements to the left edge / top edge. |
| **Centro H** / **Centro V** | Puts the centers on the same horizontal position / vertical position. |
| **Abrir pasta do tema** | Opens a theme from its folder, with its images and color schemes. It replaces the current theme. You can undo it. |
| **Salvar** | Writes `theme.xml` in that folder. ESTh keeps the previous version. |
| **Importar theme.xml** | Opens a theme file. It replaces the current theme. You can undo it. |
| **Exportar theme.xml** | Downloads the theme file. |
| **Importar capabilities.xml** | Loads the list of color schemes. |
| **Importar variáveis** | Loads the variable values for the selected color scheme. |
| **Importar pasta de assets** | Loads the images from a folder. |

The align buttons operate when you select two or more elements.

### Canvas

- **Select one element:** click it.
- **Select more elements:** hold `Shift` and click each element.
- **Move:** drag an element. If you selected a group, all its elements move.
- **Resize:** drag a corner. A group keeps its proportions between elements.

Each element has a label with its type and name, for example `image:frame1`.

An element with a **dashed line** and the text `sem pos real` ("no real
position") has no position in the file that you imported. ESTh puts it near
the top left corner so that you can select it. That is not its position in
ES-DE. Drag the element to give it a position.

### Inspector

The Inspector shows all the properties of one selected element. A change has
an immediate effect on the canvas when the preview supports that property.

## How position and size operate

ES-DE does not use pixels. It uses fractions of the screen, so that a theme
can operate at different resolutions. `0` is the left or top edge. `1` is the
right or bottom edge.

| Property | Meaning |
|---|---|
| `pos` | The point on the screen where the element goes, as `X Y`. |
| `size` | The width and height, as fractions of the screen. |
| `origin` | The point of the element that goes on `pos`. `0 0` is its top left corner. `0.5 0.5` is its center. |
| `zIndex` | The order of the layers. A higher number goes on top. |

**Example.** An image has `pos` `0.5 0.5`, `size` `0.8 0.8` and `origin`
`0.5 0.5`. ESTh calculates with a screen of 1920 × 1080 pixels:

- Width: 0.8 × 1920 = 1536 pixels
- Height: 0.8 × 1080 = 864 pixels
- Left edge: 0.5 × 1920 − 0.5 × 1536 = 192 pixels
- Top edge: 0.5 × 1080 − 0.5 × 864 = 108 pixels

The center of the image is at the center of the screen. With `origin` `0 0`,
the top left corner of the image would be there instead.

The canvas always has the 16:9 shape.

## Edit a theme that exists

**1.** Click **Abrir pasta do tema** (Open theme folder). Go to the folder that
contains `theme.xml`, or write its full path. Click **Abrir este tema** (Open
this theme).

**2.** Edit the theme.

**3.** Click **Salvar** (Save). The blue bar at the top shows "✓ Salvo"
("Saved") when the file and the canvas are the same.

ESTh keeps your original file. It changes only the values that you
edited. Comments, spaces, `<include>`, `<variant>` and all other data stay as
they were. If you change nothing, the exported file is the same as the
original, byte for byte.

Before it writes, ESTh reads the new file again and compares it with the
canvas. If the two are different, or if a value is not correct, ESTh does not
write. A message tells you the cause.

**Backups.** Before each change, ESTh puts the previous `theme.xml` in the
folder `.esth-backup`, in the theme folder. The name contains the date and the
time, for example `theme-20261230-101500.xml`. To go back, copy that file over
`theme.xml` and open the folder again. ESTh does not delete backups.

**Changes by other programs.** If another program changed `theme.xml` after you
opened it, ESTh asks you before it replaces the file. The version of the other
program goes to `.esth-backup`.

You can also work without the folder. **Importar theme.xml** opens one file,
and **Exportar theme.xml** downloads the result. Then you must import the
images yourself, and copy the new file into the theme folder.

> **Caution:** ESTh is under development. Make a copy of the theme first, and
> test the new file in ES-DE.

```mermaid
flowchart TD
    A[Copy the theme folder] --> B[Open the copy in ESTh]
    B --> D{Does the theme have<br/>color schemes?}
    D -->|Yes| E[Select a scheme and<br/>import its variables file]
    D -->|No| F[Edit system and gamelist]
    E --> F
    F --> G[Save]
    G --> I[Test in ES-DE]
    I --> F
```

If you import the assets yourself, select the folder that contains
`theme.xml`. ESTh removes the
name of the selected folder and compares the remaining path with the theme:

| You select | File on the disk | Path that the theme must use |
|---|---|---|
| `my-theme` | `my-theme/core/frame.png` | `./core/frame.png` |
| `core` (incorrect) | `my-theme/core/frame.png` | `./frame.png` |

**Import messages.** After the import, a panel below the canvas shows what the
preview cannot show. For example, "bloco <include> ainda não suportado" means
"block <include> is not supported yet". The export keeps these items.

**Elements in two views.** A theme can use one block for two views, such as
`<view name="system,gamelist">`. If you change an element in only one of the
views, ESTh takes the element out of the shared block. It then writes one copy
for each view, immediately after the block.

**Values that are not correct.** ESTh does the same as ES-DE. It limits a
number to the permitted range, and it uses the default for other values. The
file keeps the initial value until you edit that property.

## Colors and variables

A color is a hexadecimal number: `RRGGBB` or `RRGGBBAA`. The last two digits
are the opacity. `FF` is fully visible and `00` is invisible.

A theme can write a variable in place of a color or a path. ESTh finds the
value in this sequence:

```mermaid
flowchart TD
    A["Value: ${gameNameColor}"] --> B{Is it in the variables<br/>of the selected color scheme?}
    B -->|Yes| C[Use that value]
    B -->|No| D{Is it in the variables<br/>block of theme.xml?}
    D -->|Yes| C
    D -->|No| E[Show gray text<br/>or a colored rectangle]
```

ESTh uses the value only for the preview. The exported file keeps
`${gameNameColor}`. If you select a color in the Inspector, that color
replaces the variable.

The variables file can have one of two formats:

- One `<variables>` block directly below `<theme>`.
- One or more `<colorScheme name="...">` blocks, each with its own
  `<variables>` block. One block can have more than one name, for example
  `name="dark,dark-blue"`.

Import the variables again for each color scheme that you want to see.

## Supported elements

| Element | Views | Maximum per view | What the preview shows |
|---|---|---|---|
| `carousel` | both | 1 | Sample rectangles in a row or column |
| `grid` | both | 1 | Sample rectangles in a grid |
| `textlist` | both | 1 | Sample game names |
| `image` | both | no limit | The real image, if you loaded it |
| `text` | both | no limit | The real text in a standard font |
| `video` | `gamelist` | no limit | The image in `defaultImage`, and a play symbol |
| `badges` | `gamelist` | no limit | Sample squares |
| `rating` | `gamelist` | no limit | Sample stars |
| `datetime` | `gamelist` | no limit | A sample date |
| `gamelistinfo` | `gamelist` | no limit | A sample counter |
| `helpsystem` | both | no limit | A colored rectangle |
| `clock` | both | no limit | A colored rectangle |
| `systemstatus` | both | no limit | A colored rectangle |

ESTh supports the properties for position and the most common properties for
appearance. It does not support all the properties of ES-DE. For the full
list, refer to the
[ES-DE theme documentation](https://gitlab.com/es-de/emulationstation-de/-/blob/master/THEMES.md).

## Where ESTh keeps your work

ESTh saves the project automatically in your browser, on your computer. When
you load the page again, the theme, the color schemes and the images return.
The undo history does not return.

The project is not in a file until you save or export it. If you clear the
browser data, or use a different browser or computer, the project is not
there. Save frequently.

## Limits

**Theme functions that the preview does not show.** The export keeps them:

- `<include>`: a theme that is divided into more than one file. ESTh reads
  only the file that you import.
- `<variant>`, `<aspectRatio>`, `<fontSize>`, `<language>` and
  `<transitions>`.
- `<view name="all">` and the `sound` elements.
- Variables in number properties, such as `<fontSize>${size}</fontSize>`.
  The preview uses the default, if there is one. The file keeps the variable.
- Variables that ES-DE calculates, such as `${system.theme}`.
- More than one block for the same color scheme in one variables file. ESTh
  reads only the first block that contains the name.

**Differences between the preview and ES-DE:**

- The preview does not use the theme fonts, `letterCase`, or the `tile`,
  `color` and `cornerRadius` of images.
- An image fills its box. If the proportions are different, the preview
  stretches the image.
- `horizontalWheel` and `verticalWheel` show as a straight line.
- Lists do not move, and there are no animations.
- `helpsystem`, `clock` and `systemstatus` always go on top in ES-DE. In the
  preview, other elements can hide them.
- An imported element without a `zIndex` goes to layer 0 in the preview.

**Result with a real theme.** The
[Iconic](https://github.com/Siddy212/iconic-es-de) theme divides its layout
between `<include>` files. Its `theme.xml` opens without an error, and ESTh
finds 11 elements in each view. But most of them have no position in that
file, so the preview does not look like the theme in ES-DE. An export does not
damage the theme, but the preview is not sufficient for a full edit of a theme
like Iconic. At this time, ESTh is useful for simple themes and for new
layouts.

## Problems and solutions

| Problem | Cause | Solution |
|---|---|---|
| The page shows "Carregando schema do backend..." and does not continue. | The page cannot connect to the backend. | Start the backend on port 8000. Open the page at `http://localhost:5173`, not `127.0.0.1`. Then load the page again. |
| `npm run dev` shows port 5174 or a different port. | A different program uses port 5173. | Stop that program and start the frontend again. The backend does not accept other ports. |
| An image shows as a blue rectangle. | The path in the theme does not match a loaded file, or it contains a variable with no value. | Import the folder that contains `theme.xml`. Compare the `path` property with the file names. |
| Text is gray. | The color is a variable with no value. | Import `capabilities.xml`, select a scheme, and import the variables file. |
| A new `rating` element is not visible. | Its default width is 0. ES-DE calculates the width, but ESTh does not. | Set the X value of `size`, for example to `0.2`. |
| "O tema não foi importado." ("The theme was not imported.") | The file is not correct XML, its first tag is not `<theme>`, or it contains a `DOCTYPE`. | Read the cause in the message and correct the file. |
| "Erro interno do backend." ("Internal error of the backend.") | A defect in ESTh. | Look at the terminal of the backend. The last lines give the cause. |
| "O tema não foi salvo." ("The theme was not saved.") | A value is not correct, the disk is full, or you do not have permission to write. | Read the cause in the message. If the theme is in a system folder, copy it to your themes folder first. |
| "O tema não foi exportado." ("The theme was not exported.") | A value is not correct, or the backend does not operate. | The message gives the element, the property and the permitted range. Correct the value in the Inspector. |
| The export of a theme has less data than the original. | You imported it with an older version of ESTh, which did not keep the original file. | Import the original `theme.xml` again. |
| "Só pode haver um elemento ..." ("There can be only one element ..."). | The view already has that `carousel`, `grid` or `textlist`. | Edit the element that exists, or remove it first. |

## For developers

### Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser: React + TypeScript"]
        APP[App.tsx<br/>state, undo, import, export]
        CAN[Canvas.tsx<br/>preview, drag, resize]
        INS[Inspector.tsx<br/>properties]
        STO[(localStorage<br/>IndexedDB)]
        APP --> CAN
        APP --> INS
        APP <--> STO
    end
    subgraph Server["Backend: Python + FastAPI"]
        API[main.py]
        PAR[parser.py]
        SER[serializer.py]
        PAT[source_patch.py]
        FOL[theme_folder.py]
        CFG[capabilities.py<br/>variables.py]
        SCH[es_de_elements.py<br/>schema]
        API --> PAR
        API --> SER
        API --> FOL
        FOL --> PAR
        FOL --> SER
        FOL --> CFG
        API --> CFG
        API --> SCH
        PAR --> SCH
        SER --> SCH
        SER --> PAT
    end
    APP <-->|HTTP + JSON| API
    FOL <--> DISK[(Theme folder)]
```

The most important rule: **the schema is the only definition of the
elements.** The file `backend/app/schema/es_de_elements.py` contains each
element, its properties, types, limits and default values. The parser and the
serializer read it directly. The Inspector gets it from `GET /schema` and
selects an input field from the property type.

The backend does not keep data. Each request is independent.

### How the export protects the file

```mermaid
flowchart TD
    A[Model from the page] --> B{Does it have source?}
    B -->|No: a new theme| C[Make a new XML file]
    B -->|Yes: an imported theme| D[Read source again and<br/>compare each property]
    D --> E{Is there a change?}
    E -->|No| F[Return source, the same bytes]
    E -->|Yes| G[Replace only the changed text<br/>source_patch.py]
    G --> H{Does the result agree<br/>with the model?}
    H -->|Yes| I[Return the result]
    H -->|No| J[Error 422, no file]
```

### Internal model

The parser changes `theme.xml` into this JSON. The frontend edits it, and the
serializer changes it back into XML.

```json
{
  "variables": { "spacerImage": "./images/space.png" },
  "views": {
    "system": [],
    "gamelist": [
      {
        "type": "image",
        "name": "frame1",
        "ref": 5,
        "properties": { "pos": [0.5, 0.5], "size": [0.8, 0.8], "zIndex": 10 }
      }
    ]
  },
  "warnings": [],
  "source": "<theme>...</theme>"
}
```

`source` is the text of the imported file. `ref` is the position of the
element in that file. A theme or an element that you make in ESTh does not have
them. Do not change these two values: the export uses them to find the text.

`warnings` contains one message for each item that the preview does not show.
The panel below the canvas shows them. You can also call the API:

```bash
curl -F "file=@theme.xml" http://localhost:8000/theme/parse
```

### API

| Request | Input | Output |
|---|---|---|
| `GET /schema` | none | The elements, properties and reference resolution |
| `POST /theme/parse` | `theme.xml` in the form field `file` | The internal model |
| `POST /theme/serialize` | The internal model as JSON | `theme.xml` |
| `GET /folders?path=` | A folder, or nothing for the home folder | Its subfolders |
| `POST /folder/open` | JSON with `path` | The model, the `revision` of the file and the color schemes |
| `POST /folder/save` | JSON with `model`, `revision` and `force` | The new `revision` and the path of the backup |
| `GET /folder/image?folder=&path=` | The theme folder and the path in the theme | The image |
| `POST /capabilities/parse` | `capabilities.xml` in the form field `file` | The list of color schemes |
| `POST /variables/parse?scheme_name=dark` | The variables file in the form field `file` | The variables of that scheme |

A file that is not correct gives the status code 422 and a message. `POST
/folder/save` gives 409 if the file on the disk is not the file that
`revision` identifies. With `force`, it replaces the file. FastAPI
also supplies interactive documentation at <http://localhost:8000/docs>.

### Files

```text
backend/
├── app/
│   ├── main.py                    HTTP routes
│   ├── parser.py                  theme.xml to internal model
│   ├── serializer.py              internal model to theme.xml
│   ├── source_patch.py            changes in the original text
│   ├── theme_folder.py            opens and saves the theme folder
│   ├── values.py                  reads, examines and writes values
│   ├── xml_input.py               opens XML files safely
│   ├── capabilities.py            color scheme list
│   ├── variables.py               variables of a color scheme
│   ├── geometry.py                fractions to pixels, and back
│   └── schema/es_de_elements.py   definition of the elements
├── esth.py                        ESTh as one program
└── tests/
frontend/
├── src/
│   ├── App.tsx                    state and toolbar
│   ├── components/Canvas.tsx      preview and mouse operations
│   ├── components/Inspector.tsx   property panel
│   ├── components/FolderDialog.tsx    selection of the theme folder
│   ├── components/WarningsPanel.tsx   messages of the import
│   ├── api.ts                     requests to the backend, and errors
│   ├── model.ts                   copies of the model, element names
│   ├── schema/types.ts            types and variable replacement
│   ├── geometry.ts                same calculations as geometry.py
│   ├── persistence.ts             project in localStorage
│   ├── assetStorage.ts            images in IndexedDB
│   └── styles.css
├── tests/                         tests of the parts
└── e2e/                           tests in the browser
```

If you change `geometry.py`, make the same change in `geometry.ts`. If you
change the format of `GET /schema`, change `types.ts` too.

### Add an element or a property

1. Find the element in the
   [ES-DE documentation](https://gitlab.com/es-de/emulationstation-de/-/blob/master/THEMES.md).
   Do not use values from memory.
2. Add an `ElementDef` or a `PropertyDef` in `es_de_elements.py`. For a new
   element, also add it to `ELEMENTS`.
3. If ES-DE has no default value for a property, write `default=None`.
4. Update `backend/tests/test_schema.py`, the number of elements in
   `test_main.py`, and the table of elements in this README.
5. Start the backend again. The new item is in the editor.
6. A new element shows as a rectangle. If you want a better preview, add it to
   `ElementVisual` in `Canvas.tsx`.

### Tests

```bash
# Backend, with the Python environment active
cd backend
pip install -r requirements-dev.txt
pytest

# Frontend
cd frontend
npm test
npm run build

# Browser tests: they open the editor and look at the canvas
npx playwright install chromium    # only the first time
npm run e2e
```

`npm run build` also examines the TypeScript types.

`npm run e2e` starts the backend and the frontend. Stop ESTh first, because
the tests use the same ports. The tests move and resize elements, read the
colors of the canvas, and do the
[tutorial](#first-theme-in-10-minutes) of this README. They do not compare the
preview with ES-DE.

GitHub does all these tests after each push. The file
`.github/workflows/ci.yml` contains the steps. One of the tests compares this
README with the program: the tables of elements and requests, the list of
files, the buttons and the links.

### Make an executable

PyInstaller puts Python, the backend and the page in one file. The user of
that file does not need Python or Node.js.

```bash
cd frontend
npm run build
cd ../backend
pip install -r requirements.txt -r requirements-build.txt
pyinstaller --onefile --name esth --add-data "../frontend/dist:frontend" esth.py
python tests/smoke_executable.py dist/esth
```

The last command opens and saves a small theme with the executable. GitHub does
this on Linux and Windows after each push. There is no download of the
executable at this time.

`CLAUDE.md` contains the code rules and the commit message format, in
Portuguese.

## License

This repository does not have a license file.
