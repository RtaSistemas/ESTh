# Architecture of ESTh

This document is for the persons who change ESTh. It explains how the program operates inside, and why. To install the
tools and do the tests, read [Contributing](../CONTRIBUTING.md).

ESTh has two programs. The **backend** (Python) reads and writes the files. The **frontend** (TypeScript) is the page in
the browser. In the download, the two are one executable: `backend/esth.py` also gives the page.

| Section | Question |
|---|---|
| [The parts](#the-parts) | Which file does what? |
| [What occurs when you edit](#what-occurs-when-you-edit) | Who speaks to whom? |
| [How the export protects the file](#how-the-export-protects-the-file) | Why does ESTh not write the XML again? |
| [How the save operates](#how-the-save-operates) | Why is no work lost? |
| [How the preview makes the full theme](#how-the-preview-makes-the-full-theme) | In which sequence does ES-DE read a theme? |
| [Internal model](#internal-model) | Which data do the two programs exchange? |
| [API](#api) | Which requests are there? |
| [Files](#files) | Where is the code? |

## The parts

```mermaid
flowchart LR
    subgraph Browser["Browser: React + TypeScript"]
        APP[App.tsx<br/>state, undo, import, export]
        CAN[Canvas.tsx<br/>drag, resize]
        REN[render/<br/>drawing of the elements]
        INS[Inspector.tsx<br/>properties]
        STO[(localStorage<br/>IndexedDB)]
        APP --> CAN
        CAN --> REN
        APP --> INS
        APP <--> STO
    end
    subgraph Server["Backend: Python + FastAPI"]
        API[main.py]
        PAR[parser.py]
        SER[serializer.py]
        PAT[source_patch.py]
        FOL[theme_folder.py]
        COM[compose.py<br/>full theme]
        CFG[capabilities.py<br/>variables.py]
        SCH[es_de_elements.py<br/>schema]
        API --> PAR
        API --> SER
        API --> FOL
        FOL --> PAR
        FOL --> SER
        FOL --> CFG
        FOL --> COM
        COM --> SCH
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

## What occurs when you edit

```mermaid
sequenceDiagram
    actor U as You
    participant P as Page
    participant B as Backend
    participant D as Theme folder
    U->>P: Open theme folder
    P->>B: POST /folder/open
    B->>D: read
    B-->>P: model, revisions, options
    loop each change
        U->>P: drag, type, select
        P->>P: change the model, add an Undo step
        P->>B: POST /folder/preview, with the model
        B-->>P: the full theme, and the file of each value
        P->>P: draw the canvas
    end
    U->>P: Save
    P->>B: POST /folder/save, with the model and the revisions
    B->>D: backup, then write
    B-->>P: new revisions
```

The page has all the state. The backend does not know which theme is open.

## How the export protects the file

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

## How the save operates

`theme_folder.py` is the only file that writes in the folder of a theme.

```mermaid
flowchart TD
    A["POST /folder/save"] --> B["Make each new text,<br/>read it again and compare it"]
    B -->|Different| C["422. Nothing is written"]
    B -->|Equal| D{"Is each file on the disk<br/>the one of revisions?"}
    D -->|No| E["409. The page asks the user.<br/>With force, the request comes again"]
    D -->|Yes| F["Copy the current files<br/>to .esth-backup"]
    F --> G["Write each new file beside the old one,<br/>then replace it with os.replace"]
    G -->|Error| H["Put the previous files back"]
    G -->|All correct| I["New revisions"]
```

## How the preview makes the full theme

`compose.py` obeys the rules of `ThemeData.cpp` in ES-DE. In each file, the
sequence is: variables, color schemes, font sizes, includes, views, variants
and aspect ratios. An include does all these steps before the next step of the
file that contains it. A variable has the value of the moment when ES-DE reads
the property.

```mermaid
flowchart LR
    A[variables] --> B[color schemes] --> C[font sizes] --> D[includes] --> E[views] --> F[variants] --> G[aspect ratios]
    D -.->|"each included file:<br/>the same sequence"| A
```

If two steps set the same property, the last one applies.

The page sends the model, also with the changes that you did not save. Thus the
preview does not need a file on the disk for each change. `compose.py` does not
read a file that is not in the theme folder.

## Internal model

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

`files` is not in this example. It contains the edits of the values that are not
in `views`: the included files, and the blocks of `theme.xml`. For each file, it
has the original text (`source`), the new values (`edits`), by the position of
the element in the file, and the new values of variables (`variables`), by their position.
It also has the positions of the elements that you removed (`removed`) and the new
elements (`added`), the new variables (`newVariables`), and the changed names
(`names`). All positions are those of the original text.

A new variant or file changes the text itself. Then `source` is the new text,
without edits, and `revision` identifies the version on the disk. An empty
`revision` is a file that is not on the disk. `capabilities.xml` is in `files` only
in this condition.

`warnings` contains one message for each item that the preview does not show.
The panel below the canvas shows them. You can also call the API:

```bash
curl -F "file=@theme.xml" http://localhost:8000/theme/parse
```

## API

| Request | Input | Output |
|---|---|---|
| `GET /schema` | none | The elements, properties and reference resolution |
| `POST /theme/parse` | `theme.xml` in the form field `file` | The internal model |
| `POST /theme/serialize` | The internal model as JSON | `theme.xml` |
| `GET /folders?path=` | A folder, or nothing for the themes folder of ES-DE or the home folder | Its subfolders |
| `POST /folder/open` | JSON with `path` | The model, the `revision` of the file and the color schemes |
| `POST /folder/new` | JSON with `parent`, `name` and `layout` (`list`, `carousel` or `grid`) | The same as `POST /folder/open` |
| `POST /folder/save` | JSON with `model`, `revisions` (one for each file) and `force` | The new `revisions` and the paths of the backups |
| `POST /folder/preview` | JSON with `model` and `options` | The full theme: the elements, the file of each property, and the available options |
| `POST /element/rename` | JSON with `model`, `view`, `type`, `name` and `newName` | The changed model, and the number of changes in each file |
| `POST /element/move` | JSON with `model`, `options`, `view`, `type`, `name`, `file`, `container`, `copyIt` and `toView` (another view for the copy, or nothing) | The changed model, the name of the element, and the properties that got a different value |
| `POST /variable/create` | JSON with `model`, `options`, `name`, `value`, `scope` and `link` (the property that uses it, or nothing) | The changed model |
| `POST /variable/use` | JSON with `model`, `options`, `name` and `link` | The changed model |
| `POST /theme/option` | JSON with `model`, `options`, `kind` (`variant`, `colorScheme`, `fontSize` or `aspectRatio`), `name`, `label` and `source` (the option to copy, or nothing) | The changed `model`, and `originals`: the previous text of the files that were not in `files` |
| `POST /theme/file` | JSON with `model`, `options`, `path`, and the place that includes it (`file` and `container`) | The same as `POST /theme/option` |
| `POST /theme/transitions` | JSON with `model`, `options`, `profiles` (the first one is the one that ES-DE uses), `removed` and `hidden` (the profiles of ES-DE) | The same as `POST /theme/option` |
| `GET /folder/assets?folder=&kind=` | The theme folder, and `image`, `font`, `video` or `animation` | The files, and the paths that have one file for each system |
| `GET /folder/images?folder=` | The theme folder | The sets of images: the systems of each one, the images that are smaller than the others, and the names that are almost correct |
| `POST /folder/images` | Form fields `folder`, `pattern` (the path with `${system.theme}`), `files`, `systems` (one for each file) and `replace` (the systems whose image can be replaced) | The new files and the paths of the backups |
| `GET /folder/image?folder=&path=` | The theme folder and the path in the theme | The image |
| `GET /folder/font?folder=&path=` | The theme folder and the path in the theme | The font |
| `GET /folder/animation?folder=&path=` | The theme folder and the path in the theme | The GIF or Lottie file |
| `POST /capabilities/parse` | `capabilities.xml` in the form field `file` | The list of color schemes |
| `POST /variables/parse?scheme_name=dark` | The variables file in the form field `file` | The variables of that scheme |

A file that is not correct gives the status code 422 and a message. `POST
/folder/save` gives 409 if a file on the disk is not the file that `revisions`
identifies. With `force`, it replaces the file. FastAPI
also supplies interactive documentation at <http://localhost:8000/docs>.

## Files

```text
backend/
├── app/
│   ├── main.py                    HTTP routes
│   ├── parser.py                  theme.xml to internal model
│   ├── serializer.py              internal model to theme.xml
│   ├── source_patch.py            changes in the original text
│   ├── change_element.py          name of an element, and its place in the theme
│   ├── transitions.py             changes how ES-DE goes from one screen to another
│   ├── theme_structure.py         makes variants, color schemes, screen shapes, font sizes and files
│   ├── new_variable.py            makes a variable, and connects a property to it
│   ├── theme_folder.py            opens and saves the files of the theme
│   ├── theme_images.py            finds systems without an image, and small images
│   ├── image_size.py              reads the size and the format of an image
│   ├── theme_assets.py            finds the files that a path can use
│   ├── new_theme.py               files of a new theme
│   ├── values.py                  reads, examines and writes values
│   ├── xml_input.py               opens XML files safely
│   ├── capabilities.py            options that the theme supplies
│   ├── compose.py                 full theme, with includes and variants
│   ├── systems.py                 names of the game systems of ES-DE
│   ├── variables.py               variables of a color scheme
│   ├── geometry.py                fractions to pixels, and back
│   └── schema/
│       ├── es_de_elements.py       definition of the elements
│       └── property_help.py        explanation of each property
├── esth.py                        ESTh as one program
├── package.py                     puts the executable and the licenses in one download
├── set_version.py                 gives the version of a tag to the program
└── tests/
frontend/
├── src/
│   ├── App.tsx                    state and toolbar
│   ├── items.ts                   elements to show, and what you can edit
│   ├── arrange.ts                 aligns elements, and makes equal spaces
│   ├── variables.ts               variables: their values and their use
│   ├── usePreview.ts              requests the full theme after each change
│   ├── keys.ts                    names of the keyboard shortcuts
│   ├── components/ElementList.tsx  list of the elements
│   ├── components/Viewport.tsx    zoom and grid controls
│   ├── components/Canvas.tsx      canvas and mouse operations
│   ├── components/CanvasMarks.tsx  guides, area and highlight, over the canvas
│   ├── components/ContextMenu.tsx  menu of a right-click
│   ├── components/DraftInput.tsx  field that keeps text that is not complete
│   ├── components/Menu.tsx        Theme menu
│   ├── components/StartScreen.tsx  start screen and recent themes
│   ├── components/ShortcutsDialog.tsx  list of the keys and of the mouse
│   ├── recent.ts                  list of recent themes, with their pictures
│   ├── components/Icon.tsx        symbols of the buttons and types
│   ├── components/AddDialog.tsx   type and place of a new element
│   ├── components/DestinationList.tsx     places of the theme, to select one
│   ├── components/RenameDialog.tsx    new name of an element
│   ├── components/MoveDialog.tsx  move or copy an element
│   ├── components/UseVariableDialog.tsx  connects a property to a variable
│   ├── components/PathDialog.tsx  selection of a file for a path
│   ├── components/ImagesDialog.tsx  check of the images of the theme
│   ├── components/AddImagesDialog.tsx  copy of images into the theme, one for each system
│   ├── components/SuggestionField.tsx  text field with the values that ES-DE knows
│   ├── paths.ts                   paths that a property can use
│   ├── components/TransitionsDialog.tsx  the profiles of the transitions
│   ├── components/CreateDialog.tsx  makes a variant, another option or a file
│   ├── components/NewVariableForm.tsx  name, value and scope of a new variable
│   ├── components/RemoveDialog.tsx    places to remove an element from
│   ├── components/Inspector.tsx   property panel
│   ├── components/ArrangePanel.tsx  buttons to align elements
│   ├── components/PropertyHelp.tsx  explanation of a property
│   ├── components/ColorField.tsx  color, code and opacity
│   ├── components/AnchorPicker.tsx  the nine points of `origin`
│   ├── components/FolderDialog.tsx    selection of the theme folder
│   ├── components/FolderPicker.tsx    list of folders
│   ├── components/NewThemeDialog.tsx  name, layout and place of a new theme
│   ├── components/PreviewOptionsBar.tsx   variant, colors, system
│   ├── components/VariablesPanel.tsx  list of the variables
│   ├── components/VariableDialog.tsx  question before a variable changes
│   ├── components/WarningsPanel.tsx   messages of the import
│   ├── render/elements.ts         drawing of each type of element
│   ├── render/carousel.ts         the place, size and order of the items of a carousel
│   ├── render/image.ts            size, tile, color and corners of images
│   ├── render/text.ts             lines and position of text
│   ├── render/iconFont.ts         the star and the gamepad that ES-DE writes in a text
│   ├── render/color.ts            colors of ES-DE
│   ├── render/sample.ts           sample games, their art, and dates
│   ├── render/assets.ts           loads images, fonts and animations
│   ├── render/animation.ts        reads GIF and Lottie files, and tells the frame to show
│   ├── api.ts                     requests to the backend, and errors
│   ├── model.ts                   copies of the model, element names
│   ├── schema/types.ts            types and variable replacement
│   ├── geometry.ts                same calculations as geometry.py, and pixels or percent
│   ├── group.ts                   some elements in the Inspector as if they were one
│   ├── persistence.ts             project in localStorage
│   ├── assetStorage.ts            images in IndexedDB
│   └── styles.css
├── public/sample/                 art of the sample games, made with box3d
├── tests/                         tests of the parts
└── e2e/                           tests in the browser
```

If you change `geometry.py`, make the same change in `geometry.ts`. If you
change the format of `GET /schema`, change `types.ts` too.
