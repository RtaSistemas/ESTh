# Contributing to ESTh

This document shows how to start ESTh from its source, change it, do the tests and publish a version.
Read [Architecture](docs/ARCHITECTURE.md) to know how the program operates.

```mermaid
flowchart LR
    A["Start from<br/>the source"] --> B["Write a test<br/>and see it fail"]
    B --> C["Change<br/>the code"]
    C --> D["Do all<br/>the tests"]
    D --> E["Compare the<br/>preview with ES-DE"]
    E --> F["Push. GitHub does<br/>the tests again"]
```

- [Start ESTh from the source](#start-esth-from-the-source)
- [The rules](#the-rules)
- [Add an element or a property](#add-an-element-or-a-property)
- [Tests](#tests)
- [The test tutorial](#the-test-tutorial)
- [Make an executable](#make-an-executable)
- [Publish a version](#publish-a-version)
- [Change the guide and the video](#change-the-guide-and-the-video)

## Start ESTh from the source

This is also the procedure for macOS, which has no download.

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

Open <http://localhost:5173>. The start screen shows.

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

## The rules

- **The file of the user is not lost.** ESTh changes only the text that the user edited. Do not write the XML of an
  imported theme again.
- **One definition of the elements.** Only `backend/app/schema/es_de_elements.py` knows which elements and properties exist.
- **ES-DE is the reference.** The rules for the drawing come from the C++ code of ES-DE, not from memory. Compare the
  result with the real ES-DE.
- **The editor is for all themes.** The code must not depend on the name of a file, a variant or an element of one theme.
- **See a new test fail** before you make the correction.
- **Simple English** in the program and in the documents.

`CLAUDE.md` contains all the code rules and the format of the commit messages, in Portuguese.

## Add an element or a property

1. Find the element in the
   [ES-DE documentation](https://gitlab.com/es-de/emulationstation-de/-/blob/master/THEMES.md).
   Do not use values from memory.
2. Add an `ElementDef` or a `PropertyDef` in `es_de_elements.py`. For a new
   element, also add it to `ELEMENTS`.
3. If ES-DE has no default value for a property, write `default=None`.
4. Update `backend/tests/test_schema.py`, the number of elements in
   `test_main.py`, and the table of elements in
   [the reference](docs/REFERENCE.md#supported-elements).
5. Start the backend again. The new item is in the editor.
6. A new element shows as a rectangle. If you want a better preview, add it to
   `DRAW` in `render/elements.ts`.

## Tests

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
[tutorial](#the-test-tutorial) of this document. They do not compare the
preview with ES-DE.

GitHub does all these tests after each push. The file
`.github/workflows/ci.yml` contains the steps. One of the tests compares the
documents with the program: the tables of elements and requests, the list of
files, the buttons and the links.

## The test tutorial

This short procedure makes a theme from the start, without images or fonts. Do it after a change, to see that the program
operates. A [browser test](frontend/e2e/new-theme.spec.ts) does the same steps, and compares the files with this text.

**1. Make the theme.** On the start screen, click **New theme**. Write the name
`my-theme` and select **List**. The window shows the themes folder of ES-DE, if ESTh finds
it. If not, go to the folder that you want. Click **Create theme**. ESTh makes this folder:

```text
my-theme/
├── capabilities.xml      name and options of the theme
├── colors.xml            the colors, in one place
├── theme.xml             the elements of the two screens
└── images/
    ├── logos/            put the logos of the systems here
    └── white.png         one white point, for the color areas
```

**2. Change a color.** On the right, click **Variables**. Change `accentColor` to
`FF8800`. The selected game and the stars become orange.

**3. Move an element.** Click the gray box of the game image and drag it. The
**Element** tab shows its properties. The `pos` values change.

**4. Change the size of an element.** Drag one of the white squares around it.

**5. Add an element.** At the top of the list of elements, click the **+** button
(**Add element**). A window shows the types. Click `text`. In the
Inspector, set `pos` to `960` and `972` pixels. The file keeps them as parts of the screen, `0.5` and `0.9`. Write `Hello` in the property `text`, in place of `New text`.

**6. Correct an error.** At the top, click the left arrow (**Undo**) or
the right arrow (**Redo**).

**7. Add a logo.** Put a PNG image with the name `snes.png` in the folder
`images/logos`. You can also use [Images of the theme](docs/REFERENCE.md#images-of-the-theme). In ESTh, click **system** above the canvas. The image replaces the
name of the system. The systems without an image continue to show their names.

**8. Save.** Click **Save**. The file `theme.xml` contains the new element:

```xml
<text name="text1">
  <pos>0.50000 0.90000</pos>
  <size>0.30000 0.20000</size>
  <text>Hello</text>
  <color>${textColor}</color>
</text>
```

ES-DE writes in black if a text has no color. Thus ESTh gives a new text the color of another
text on the screen. Here it is `textColor`, one of the colors in `colors.xml`.

The file contains only the properties that are necessary and the ones that you
set. ES-DE uses its default values for the others.

**9. See it in ES-DE.** If the theme is not in the themes folder of ES-DE, copy it there. Start ES-DE
again. In its main menu, open **UI settings** and select the theme.

## Make an executable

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
this on Linux and Windows after each push.

If no port is given, `esth` uses the first free port from 8000. With a second ESTh open, it is 8001.

## Publish a version

1. Write what is new in `docs/release-notes.md`, and push it to `main`.
2. On the **Releases** page of GitHub, make a release with a new tag, for example `v0.3.0`, and publish it.

GitHub then does the rest. `.github/workflows/release.yml` makes the executables, tests them, adds the licenses
(`backend/package.py`) and puts them in the release, with the video. This takes some minutes. If you do not write a
text for the release, it gets the one of `docs/release-notes.md`.

```mermaid
flowchart LR
    A["You publish<br/>the release v0.3.0"] --> B["GitHub makes the executables<br/>with the version 0.3.0"]
    B --> C["It tests them"]
    C --> D["The files go<br/>into the release"]
```

- The tag gives the version to the program (`backend/set_version.py`). You do not have to change it in the code.
- The tag must be `v` and three numbers. With a suffix, for example `v0.3.0-beta`, it becomes a pre-release.
- `git push` of a tag does the same, and makes the release too.
- If you delete a release to make it again, delete its tag too. If not, the files come from the old code.

## Change the guide and the video

If you change the screen, look at the pictures in `docs/images` and at the video. Use only art that was made for ESTh or
box3d, because the repository is public. The test `backend/tests/test_docs.py` makes sure that the links, the pictures and
the names of the buttons exist.
