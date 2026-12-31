# ESTh: ES-DE Theme Editor

ESTh is a visual editor for ES-DE themes. You open a theme file, move and
resize the parts of the screen with the mouse, and save the file again.
You do not need ES-DE on your computer to use ESTh.

![The ESTh window: list of elements on the left, canvas in the center, Inspector on the right](docs/images/editor.png)

> **Status:** ESTh is under development. If you open the folder of a theme, the
> preview shows the full theme: includes, variants, color schemes and fonts.
> ESTh changes only the values that you edit, in the file that contains them.
> Read [Limits](#limits) before you edit a complex theme.

**New here?** [Download ESTh](https://github.com/RtaSistemas/ESTh/releases) and read the
[user guide](docs/USERGUIDE.md). It has a [video](docs/tutorial.mp4). This README is the full reference.

## Contents

- [What problem ESTh solves](#what-problem-esth-solves)
- [Words that you must know](#words-that-you-must-know)
- [Install and start](#install-and-start)
- [First theme in 10 minutes](#first-theme-in-10-minutes)
- [The screen](#the-screen)
- [How position and size operate](#how-position-and-size-operate)
- [Edit a theme that exists](#edit-a-theme-that-exists)
- [Preview options](#preview-options)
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
folder, it changes only the XML files that you edited, and only when you click
**Save**.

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
| **Include** | A tag in a theme file that reads one more file. Most large themes use it. |
| **Variant** | A different layout of the same theme, for example "list" or "grid". |
| **Color scheme** | A set of variable values, for example "Dark" or "Light". |
| **Canvas** | The area of ESTh that shows the view. |
| **Inspector** | The panel on the right that shows the properties of the selected element. |

## Install and start

**To use ESTh,** download it from the
[page of the releases](https://github.com/RtaSistemas/ESTh/releases), for Windows or Linux.
You do not need Python or Node.js. The [user guide](docs/USERGUIDE.md#1-install) shows the steps.

**To change ESTh, or to use it on macOS,** start it from the source. The rest of this section
shows how.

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

Open <http://localhost:5173>. The [start screen](#start-screen) shows.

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

This procedure makes a theme from the start. You do not need images or fonts.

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
`images/logos`. You can also use [Images of the theme](#images-of-the-theme). In ESTh, click **system** above the canvas. The image replaces the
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

## The screen

### Start screen

When no theme is open, ESTh asks what you want to do:

- **New theme** makes a [new theme](#make-a-new-theme).
- **Open theme folder** opens a [theme that exists](#edit-a-theme-that-exists).
- **Recent themes** has the last six themes that you opened, each with a picture. Click one to open it. If its folder
  is not there, a message tells you. The cross removes the theme from the list. It does not change the folder.
- **Import theme.xml** opens only one file, without its folder.

When you open ESTh again, this screen shows if all your work is saved in the folder of the theme. If not, your
work shows, and you can continue. A reload of the page keeps the open theme. The list of recent themes stays in this browser.

### The editor

The screen has the list of elements on the left, the canvas in the center, and
the properties on the right. The bar at the top shows the name of the theme
folder, and "Saved" or "Not saved". Put the pointer on the
name to read the full path.

A button that shows only a symbol has a name. Put the pointer on it to read it.

### Toolbar

| Button | Function |
|---|---|
| **Theme** | Opens the menu below. |
| **Undo** / **Redo** | Undo / redo. If you type a number, or push an arrow key many times without a pause, that is one step. |
| The two panels | Close or open the list of elements and the panel of the properties. The canvas gets their space. |
| The keyboard | Shows all that the [keyboard](#keyboard) and the mouse do. The key `?` does the same. |
| **Save** | Writes the files that you edited in the folder of the theme. ESTh keeps the previous versions. |

The **Theme** menu has three groups. The first one is for the theme as a whole:

| Item | Function |
|---|---|
| **New theme** | Makes the folder of a [new theme](#make-a-new-theme) and opens it. |
| **Open theme folder** | Opens a theme from its folder, with its images and color schemes. It replaces the current theme. You can undo it. |
| **Recent themes** | Shows the other themes that you opened. Click one to open it. If the current theme is not saved, a message tells you, and **Undo** goes back to it. |
| **Save** | The same as the button. |

**Change this theme** shows only for a theme that you opened from its folder. The last two items are there only when
the canvas shows the full theme:

| Item | Function |
|---|---|
| **Images of the theme** | Shows [the images of each system](#images-of-the-theme), and copies new ones into the theme. |
| **Transitions** | Selects [how ES-DE goes from one screen to another](#transitions). |
| **Create variant or file** | Makes a [new part of the theme](#make-a-variant-or-a-file). |

**One file, without its folder**:

| Item | Function |
|---|---|
| **Import theme.xml** | Opens a theme file. It replaces the current theme. You can undo it. |
| **Export theme.xml** | Downloads the theme file. |
| **Import capabilities.xml** | Loads the list of color schemes. |
| **Import variables** | Loads the variable values for the selected color scheme. |
| **Import assets folder** | Loads the images from a folder. |

The last three items do not show if ESTh gets that data from the folder.

### List of elements

The two buttons above the canvas select the view: `system` or `gamelist`. The
list shows all the elements of that view. The first one is in front of the others. Write a
name, a type or a file in the search field to find an element.

Click an element to select it. The canvas shows a line of dashes around the element that is under
the pointer in the list. A click on the canvas selects the element in front. For one that is behind it,
use the list or a [right-click](#canvas).

- Below the name is the file or the block that contains the element. "and 2 more" means
  that two other places define it too. If the theme has only one place for
  elements, the line shows the type. Put the pointer on the line to read all of them.
- "menu only" and "hidden" identify an element
  that ES-DE does not show on this screen. If you select it, the canvas shows
  its outline.

| Button | Function |
|---|---|
| **Add element** (+) | Opens a window. You select where the element goes, and its type. |
| **Duplicate selected** (two squares) | Makes a copy of the selected elements, a small distance from them. Read [Copies](#copies). |
| **Remove selected** (trash) | Removes the selected elements. |

**Lock and hide.** Put the pointer on a line of the list to see two more buttons. They have an effect
only in ESTh. The theme does not change.

- **The lock:** the mouse does not select or move the element on the canvas. A click goes to what is behind it.
  You can still select it in the list and change its properties. An element that fills the
  screen, such as a background, is locked at the start. Click the lock to unlock it. A list, a carousel or a grid is not locked.
- **The eye:** the canvas does not show the element. ES-DE still shows it.

ESTh keeps these marks in this browser, for each theme.

**Where a new element goes.** The window shows the places in the theme that apply
to the options that you see: the primary part of `theme.xml`, a variant, an aspect
ratio or an included file. An element in a variant shows only with that variant.
If you do not know which place to use, keep "Main part of the theme".

#### Copies

**Duplicate selected** and `Ctrl+D` put the copies in the same view. With `Ctrl+C` and `Ctrl+V`
you can also put them in the other view: copy, select the view, and paste.

- The copy goes to the same file and block as the position of the element. If that block is only for one
  screen shape, the copy shows only on that shape. A message tells you the place. To change it, use **Move or copy**.
- The copy keeps the variables. If `pos` is a variable, the copy is exactly over the first element.
- ES-DE permits only one `carousel`, `grid` or `textlist` in a view, so ESTh does not copy them there.
- The copied elements stay in ESTh. You cannot paste them in a different program, or after you removed them.

**What the removal changes.** A theme can define one element in many places. If
the element is not only in the primary part, ESTh shows all the places and you
select the ones to remove. If you keep one, the element stays with the values of
that place. ESTh also tells you which other elements use the same text and go
with it. You can undo the removal.

### Canvas

- **Select one element:** click it.
- **Select more elements:** hold `Shift` and click each element. Or drag from an empty place: ESTh selects
  all that the area touches. A locked background counts as an empty place. With `Shift`, the area adds to the selection.
- **Open the menu:** click with the right button. The top of the menu shows all the elements under the pointer, from
  front to back. Click one to select it. The other lines change the selected elements: copy, order, lock, hide, rename and remove.
- **Move:** drag an element. If you selected a group, all its elements move. Hold `Shift`
  to move only across or only down.
- **Resize:** drag a corner, or the middle of a side to change only the width or the height.
  Hold `Shift` to keep the ratio. A group keeps its proportions between elements. An element
  with `rotation` has no handles: write its `size`.

The bar at the bottom of the canvas has these controls:

- **Grid** shows lines. The number is the distance between them, as a
  fraction of the screen. When you drag an element, its top left corner goes to
  the nearest line. When you resize, the corner that you drag goes there.
- **Guides** helps you to align. When a side or the center of what you drag is near a side or the center of another
  element, or of the screen, it goes there and a pink line shows. Hold `Alt` to move freely. With
  a grid, only the grid applies.
- **Play** moves the elements of the type `animation`. The button shows only if the screen has one.
- **−** and **+** change the zoom. **Fit** shows the full screen again.
  You can also hold `Ctrl` and turn the mouse wheel. 100% is the real size.

The two panel buttons at the top close the list of elements and the panel of the properties. The
canvas gets their space. `Ctrl+\` closes or opens the two.

With the full theme, only a selected element has a label. In the other mode,
each element has a label with its type and name, for example `image:frame1`.


An element with a **dashed line** and the text `no real pos` has no position in the file that you imported. ESTh puts it near
the top left corner so that you can select it. That is not its position in
ES-DE. Drag the element to give it a position.

### Inspector

The Inspector shows the properties of the selected element. First come the usual ones and
those that have a value. **More properties** contains all the others: click it to open it. Click
the title of a group to close it. A change has an immediate effect on the canvas
when the preview supports that property. A gray value is the default of ES-DE:
the theme does not set it.

**What does a property do?** Click the **?** near its name. A window explains the property, tells
you when it has an effect, and shows the text that is in the file. It also has the buttons
**Use a variable** and **Remove the value**.

**Pixels or percent.** The buttons **px** and **%** select how the Inspector shows positions and sizes. The pixels are
those of the screen shape that you see, for example 1920 × 1080. The file does not change: it always has
parts of the screen, from `0` to `1`. Properties that are not parts of the screen, such as `opacity`, stay as they are.

**More than one element.** Select elements with `Shift` and a click. The Inspector shows the properties
that all of them have, and a change goes to all of them. It is one Undo step.

- **Mixed** means that the elements have different values. If you write a value, all of them get it.
- `pos` and `size` have two numbers. If you change only one, each element keeps its other number.
- `path` does not show if the files that contain the elements are in different folders, because the
  same path would be a different file.
- Properties that contain a variable work as with one element. ESTh asks one time for all of them.

The text below the name of the element shows the file and the block that contain
most of its values, for example `theme.xml › variant "list"`. If a value comes
from a different place, the text is below that property. Put the pointer on the
property to read more. Read
[Where a change goes](#where-a-change-goes) before you edit these values.

The two buttons near the name change the element itself:

- **Rename** changes the name of the element in all the theme. This
  includes the variants and the files that you do not see now, because ES-DE uses
  the view, the type and the name to join the definitions of an element. The change
  can edit many files. An element in the `system` view and one in the `gamelist`
  view can have the same name: they are different elements, and only the one that you
  selected changes. But if the theme has a `<view name="system, gamelist">` with the
  element, the name changes in the two views. If two elements have the same `zIndex`, ES-DE draws them in the
  sequence of their type and name, so a new name can change which one is in front.
- **Move or copy** changes the place in the theme that contains
  the element. It does not change its position on the screen. Read
  [Move or copy an element](#move-or-copy-an-element).

Some properties have a button that helps you:

- The arrows near `zIndex` change what is in front. **To front** and **To back** put the element in front of all the others, or behind them.
  **One up** and **One down** move it past the next element only.
- The nine points of `origin` select the point of the element that is at `pos`. The element stays in
  its place, because `pos` changes too. This is also true if you write the numbers. If you
  want `pos` with a special value, change `origin` first.
- A color has three parts: the color chooser, the code (`RRGGBB` or `RRGGBBAA`) and the opacity from 0 to 100.
  If you select a color for something with the opacity 0, it becomes visible.
- The folder button of a `path` shows the files of the theme. Select one file, or one path with
  `${system.theme}` for the images of all the systems. ESTh writes the path correctly for the file that contains the value.
- The button of `imageType` shows the values that ES-DE knows. ES-DE uses the first one that the game has.

An image that is larger than its file has hard edges in ES-DE, and also in the preview. The
Inspector then shows **Make it smooth**, which sets `interpolation` to `linear`.

ES-DE does not show an image that has no `size`, `maxSize` or `cropSize`. The preview also does
not show it, and the Inspector tells you.

At the top, the Inspector has buttons to align the selected elements:

| Button | Function |
|---|---|
| **Left** / **Center** / **Right** | Aligns the elements from side to side. |
| **Top** / **Middle** / **Bottom** | Aligns the elements from top to bottom. |
| **Selection** / **Screen** | Selects if the edges are those of the selected elements or of the screen. One element always aligns to the screen. |
| **Across** / **Down** | Makes the spaces between three or more elements equal. The first and the last one stay. |

An element with `rotation` aligns by the area that it fills. Many themes have a different position for each screen
shape. Then the buttons change only the shape that you see, and a text near them tells you which one.
Select another shape in the **Screen** list above the preview, and align again.

If a tool cannot change an element, a yellow message above the preview tells you which one and why. If
the elements use different variables, ESTh asks one time for all of them.

### Keyboard

| Keys | Function |
|---|---|
| Arrow keys | Move the selected elements by 1 pixel of the ES-DE screen. With `Shift`, 10 pixels. |
| `Ctrl+A` | Selects all the elements that the canvas shows, but not the locked ones. |
| `Ctrl+D` | Duplicates the selected elements. |
| `Ctrl+C` / `Ctrl+V` | Copies the selected elements / puts the copies in the view that you see. |
| `Ctrl+]` / `Ctrl+[` | Puts the element in front of the next one / behind it. |
| `F2` | Changes the name of the selected element. |
| `Delete` or `Backspace` | Removes the selected elements. |
| `Esc` | Selects nothing. |
| `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` | Undo / redo. |
| `Ctrl+S` | Saves. |
| `Ctrl+\` | Closes or opens the two panels. |
| `+` / `-` / `0` | Increase the zoom / decrease it / show the full screen. |
| `?` | Shows the list of the keys and of the mouse. |

On macOS, use `Cmd` in place of `Ctrl`. When you type in a field, the arrow keys,
`Delete`, `Esc` and the zoom keys do not change the theme.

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

The canvas has the 16:9 shape. If a theme supplies other shapes, you can select
one in the **Screen** list. The shorter side has always 1080 pixels.

## Make a new theme

Click **New theme**, write a name, and select how the theme shows the games:

| Layout | Screen of the games |
|---|---|
| **List** | The names on the left. The image and the description on the right. |
| **Carousel** | A row of covers. The description below. |
| **Grid** | Many covers on the left. The description on the right. |

ESTh makes a folder with that name in the folder that the window shows. If a folder with that name
exists, ESTh does not change it. The theme contains no images or fonts of
other persons, and you can publish it.

The new theme is small on purpose. It has one screen shape, one set of colors and no
variants. Each element is in one place in `theme.xml`, and each color is in
`colors.xml`. ES-DE adapts it to the shape of the screen. Add
[variants, colors or screen shapes](#make-a-variant-or-a-file) only when you need
them.

## Edit a theme that exists

**1.** On the start screen or in the **Theme** menu, click **Open theme folder**. Go to the folder that
contains `theme.xml`, or write its full path. Click **Open
this theme**.

**2.** Edit the theme.

**3.** Click **Save**. The bar at the top shows "Saved"
when all your changes are in the files, and "Not
saved" when they are not.

ESTh keeps your original file. It changes only the values that you
edited. Comments, spaces, `<include>`, `<variant>` and all other data stay as
they were. If you change nothing, the exported file is the same as the
original, byte for byte.

Before it writes, ESTh reads the new file again and compares it with the
canvas. If the two are different, or if a value is not correct, ESTh does not
write. A message tells you the cause.

**Backups.** Before each change, ESTh puts the previous version of the file in
the folder `.esth-backup`, in the theme folder. The name contains the date and
the time, for example `theme-20261230-101500.xml`. A file from a subfolder goes
to the same subfolder in `.esth-backup`. To go back, copy the backup over the
file and open the folder again. ESTh does not delete backups. A file that you
made in ESTh has no previous version, so its first save makes no backup.

**More than one file.** ESTh examines all the files before it writes the first
one. If it cannot write one of them, it puts the previous versions back.

**Changes by other programs.** If another program changed a file after you
opened it, ESTh asks you before it replaces the file. The version of the other
program goes to `.esth-backup`.

You can also work without the folder. **Import theme.xml** opens one file,
and **Export theme.xml** downloads the result. Then you must import the
images yourself, and copy the new file into the theme folder.

> **Caution:** ESTh is under development. Make a copy of the theme first, and
> test the new file in ES-DE.

```mermaid
flowchart TD
    A[Copy the theme folder] --> B[Open the copy in ESTh]
    B --> E[Select the variant, colors<br/>and system to see]
    E --> F[Edit system and gamelist]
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

**Messages.** A panel below the canvas shows messages. With the full theme, they
tell you about errors in the files of the theme. For one file, they tell you
what the preview cannot show. For example, "the editor does not support the
<include> block yet". The export keeps these items.

**Elements in two views.** A theme can use one block for two views, such as
`<view name="system,gamelist">`. If you change an element in only one of the
views, ESTh takes the element out of the shared block. It then writes one copy
for each view, immediately after the block.

**Values that are not correct.** ESTh does the same as ES-DE. It limits a
number to the permitted range, and it uses the default for other values. The
file keeps the initial value until you edit that property.

## Preview options

When you open a theme from its folder, the bar above the canvas shows these
lists. They change only the preview. They do not change the theme.

| List | Function |
|---|---|
| **Show** | **Full theme** reads all the files of the theme, in the same sequence as ES-DE. **Only theme.xml** shows only the elements of that file. |
| **Variant** | The variant of the theme. |
| **Colors** | The color scheme. |
| **Font** | The font size. |
| **Screen** | The shape of the screen. |
| **System** | The game system, for example Super Nintendo. Many themes have different images and text for each system. |

A list does not show if the theme has fewer than two choices for it: there is nothing
to select. It comes into view when you [make the second one](#make-a-variant-or-a-file). ESTh gets the
options from `capabilities.xml`.

### Where a change goes

A theme can set one property in more than one place, and the last value is the
one that ES-DE uses. ESTh finds the place of each value and writes your change
there:

```mermaid
flowchart TD
    A[You change a property] --> B{Does a file<br/>of the theme set it?}
    B -->|"theme.xml, in a view"| C[ESTh changes<br/>that value]
    B -->|"theme.xml, in a variant<br/>or an aspect ratio"| D[ESTh changes that value.<br/>All that use the block change]
    B -->|"It is a variable"| G[ESTh asks you<br/>what to change]
    B -->|A different file| E[ESTh changes that value.<br/>All that use the file change]
    B -->|No file| F[ESTh adds it to the element,<br/>in theme.xml if it is there]
```

> **Caution:** A file or a block can apply to many systems or variants. For
> example, if you move an element while **Screen** is 4:3, the change can go to a
> file that only 4:3 screens use. If the file applies to all systems, the
> element moves in all of them. Look at the text below the property, and use the
> lists above to examine the result with other options.

### Move or copy an element

For example, a clock is only in the variant `list`, and you want it in all the
variants. Select the clock, click **Move or copy**, and select the primary
part of the theme.

- **Move** collects all the definitions that the element has with the
  options that you see, and writes one definition in the new place. Definitions
  in other variants stay where they are.
- **Copy** makes a second element with a new name, such as `clock2`. The
  first one does not change.
- The window also shows the variants and aspect ratios that you do not see now.
  To see the element there, change the option above the canvas.

ESTh keeps the variables, and it corrects the paths of images and fonts for the
new file. It does not move comments that are in the element. If a property gets a
different value in the new place, for example because a variable has a different
value there, ESTh tells you before it makes the change. If a variable has no value
there, ESTh does not make the change, because ES-DE would reject the theme.

### Values that are variables

A theme can write `${mainColor}` in place of a color. The value of `mainColor` is
in a different place, often one value for each color scheme. If you change such a
property, ESTh asks you what to change:

- **Change mainColor**: changes the variable. All the
  properties that use it change. If the variable is in the block of a color
  scheme, the other schemes do not change. But one block can have the names of
  many schemes, and then all of them change. ESTh shows the names. If the
  variable uses a second variable, ESTh lets you select one of them.
- **Change only here**: writes a fixed value in place of the
  variable. Then this property has the same value in all the color schemes.

For a number, ESTh asks when you push `Enter` or go out of the field.

If you select a variable, ESTh does not ask again for it. To get the question
again, click **Ask again** below the property.

A text or a path is different. Its field shows the text of the file, with the
variable, and you change that text. To change the variable, use the
**Variables** tab.

### Remove a value

Some properties have an effect only when a different one has no value. For
example, ES-DE uses `maxSize` of an image only if the image has no `size`.

1. Click the **?** near the name of the property.
2. Click **Remove the value**.

The property goes out of the file, and ES-DE uses its default value. **Undo**
brings it back.

If a value has no effect because of a different property, the panel tells you what
it needs. For example, ES-DE does not use `itemRotation` if the `type` of the
carousel is `horizontal`.

### Make a variable

If many elements have the same color, a variable lets you change all of them at
the same time. You can also give the variable a different value in each color
scheme.

1. Select an element and click the **?** near the property, for example `color`.
2. Click **Use a variable**.
3. Click **From the theme** to select a variable that exists. Or click
   **New**, write a name, and click **Create and use**.

A new variable starts with the value of the property. You select how many values
it has:

- **One value for the whole theme**.
- **One value for each color scheme**. All of them start with the same value. To change one, select the scheme in the
  **Colors** list and use the **Variables** tab. Some themes have one block for
  many schemes, and those schemes have the same value.
- **One value for each font size**: the same, for the font sizes.

ES-DE does not load a theme if a property uses a variable that has no value. Thus
ESTh examines the theme with each variant, color scheme, font size, aspect ratio
and, when necessary, system. It changes one option at a time and does not examine
all the combinations. If the variable has no value with one of them, ESTh does
not make the change, and tells you which one.

### Make a variant or a file

The options of a theme are the variants, the color schemes, the screen shapes and
the font sizes. The user selects them in the menu of ES-DE. To make one:

1. Open the theme from its folder. In the **Theme** menu, click **Create variant
   or file**.
2. Select the type: **Variant**, **Colors** (color scheme), **Screen** (screen
   shape) or **Font** (font size).
3. Write a name without spaces. The **Label** is the text in the menu of
   ES-DE. For a screen shape or a font size, select one from the list, because
   ES-DE accepts only those.
4. Select how it starts:
   - **With a copy of**: it looks the same as an option that
     exists. Then change it.
   - **Empty**: it has only what the theme shows with all options.
5. Click **Create**. The canvas shows the new option.

ESTh writes the name in `capabilities.xml` also. Without it, ES-DE does not load
the theme.

**A copy shares the included files.** ESTh copies the blocks of the option in all
the files of the theme. If a block includes a file, the two options use the same
file. A change in that file changes the two.

**An empty option can break a theme.** For example, a color scheme without values
leaves the colors without a value. ESTh examines the theme with the new option and
each value of the other options, one at a time. If ES-DE would not load the
theme, ESTh does not make the option. Start with a copy.

To divide the theme into smaller parts, select **File**. Write the path
from the theme folder, for example `parts/clock.xml`, and select the part of the
theme that includes it. The file has no elements. It is then in the list of places
when you add, move or copy an element.

Nothing goes to the disk until you save. If you undo a new file after you saved it,
the theme does not include it, but the file stays in the folder. ESTh does not
delete files.

### The Variables tab

Click **Variables** at the top of the right panel. It shows each
variable that the selected options use, by file and block, and the number of
values in the preview that use it. Change the text, or click the color. To edit
a different color scheme, select it in the **Colors** list first. The button
**New variable** makes a variable that no property uses yet.

If the value of a variable is a different variable, its color is locked. Change
the color of that other variable.

If you edit a file in a text editor and go back to ESTh, the preview reads the
files again.

### Images of the theme

In the **Theme** menu, **Images of the theme** shows each group of images that has one file for each system.

- **By system** shows the systems that have an image and the systems that do not. A theme can leave
  systems out, so this is information and not an error. It also shows a file with a name that is almost the
  name of a system, for example `mega-drive.png`. ES-DE does not read that file.
- **Size** shows the images that are much smaller than the others of the group.
- **Add images** copies files from your computer. ESTh finds the system in the name of each file, and you can
  change it. The copy gets the name that ES-DE reads.

ESTh does not change the size or the format of an image. The copies go into the theme immediately, not when you click
**Save**. **Undo** does not remove them. If you replace an image, the previous one goes to `.esth-backup`.

### Transitions

In the **Theme** menu, **Transitions** shows the profiles of the theme. A profile gives **Instant**, **Slide** or
**Fade** to each of the six changes of screen. ESTh writes them in `capabilities.xml`.

- ES-DE uses the first profile. **Use this one** puts a profile in the first place.
- A variant, or an included file, can select a different profile. ESTh shows it, but you cannot change that here.
- The user can select a profile in the ES-DE menu. That one applies in place of the one of the theme.
- ES-DE has three profiles of its own. You can remove them from its menu, for example if your theme looks wrong with Slide.

With Slide, the property `stationary` keeps an element in its place while the screen moves.

## Colors and variables

With the full theme, ESTh finds the values of the variables, and you can ignore
this section. It is for a theme that you opened as one file, and for the
**Only theme.xml** mode.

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
| `carousel` | both | 1 | The systems of the theme, or sample games |
| `grid` | both | 1 | The systems of the theme, or sample games |
| `textlist` | both | 1 | The systems, or sample game names |
| `image` | both | no limit | The real image. For the image of a game, a gray box with the type of the image |
| `text` | both | no limit | The real text, or data of a sample game |
| `video` | both | no limit | A gray box, or the image in `defaultImage`. It does not play the video |
| `animation` | both | no limit | The real GIF or Lottie animation. It is still until you click **Play** below the canvas |
| `badges` | `gamelist` | no limit | Four sample badges, with the icons of the theme |
| `rating` | `gamelist` | no limit | A sample rating of 4.5 stars |
| `datetime` | `gamelist` | no limit | A sample date, in the format of the theme |
| `gamelistinfo` | `gamelist` | no limit | A sample counter |
| `helpsystem` | both | no limit | The usual buttons, with the icons of the theme |
| `clock` | both | no limit | The time 14:32, in the format of the theme |
| `systemstatus` | both | no limit | Wi-Fi and battery |

The Inspector has all the properties of these elements, except the attributes that give an icon to one badge,
controller or button, and those of `gameselector`. ESTh keeps them in the file. The preview does not show the effect of all the properties: the **?** of a
property tells you. For the full description, refer to the
[ES-DE theme documentation](https://gitlab.com/es-de/emulationstation-de/-/blob/master/THEMES.md).

## Where ESTh keeps your work

ESTh saves the project automatically in your browser, on your computer. When
you load the page again, the theme, the color schemes and the images return. If all is saved in the folder of
the theme, a new visit starts with the [start screen](#start-screen).
The undo history does not return.

The project is not in a file until you save or export it. If you clear the
browser data, or use a different browser or computer, the project is not
there. Save frequently.

## Limits

**The preview does not read your games.** It shows sample games, dates and
counters. A gray box shows where the image or the video of a game goes. The
real image can have a different shape. The time, the fade and the other properties of a `video` have
an effect only in ES-DE.

**Variants and files.** You can make a variant, a color scheme, a screen shape,
a font size and a file. You cannot remove or rename them after you save. A new label has no translations. You also
cannot change the custom icons of a theme.

**Variables.** You can make a variable, use it and change its value. You cannot
remove or rename a variable that you saved.
To make a variable, open the theme from its folder. The **Variables** tab shows only the
variables that the selected options use.

**Export.** **Export theme.xml** gives you only that file. If you changed other
files, use **Save**.

**The preview does not show:**

- `<view name="all">`, and the `sound` and `gameselector` elements.
- That ES-DE 3.5.0 can show only one Lottie file in each theme: it shows the first one
  in the place of all. The Inspector tells you. Use GIF files for the others.
- The movement of the transitions, moving text and the movement of the lists. The
  first game is always the selected game. To select the transitions, use
  **Transitions** in the **Theme** menu.
- Elements that ES-DE shows only when its menu is open (`scope` is `menu`). The
  list of elements shows them, and you can edit their properties.
- The languages of a theme. The preview does not apply `<language>` blocks.
- Properties that ESTh does not support. The **?** of each property tells you.

**The preview shows with a difference:**

- **Text without a font of the theme.** ES-DE has its own font. ESTh uses a
  standard font of your computer.
- **Icons without an image of the theme.** ES-DE has its own images for the
  buttons, badges and system status. ESTh draws simple symbols.
  The `controller` badge shows without the picture of the controller, which
  ES-DE puts on top.
- **Text width.** The browser and ES-DE draw text in different ways. The width
  can be different by one or two percent, so a long line can break at a
  different word.
- **Systems in the list.** ESTh shows the systems nearest to the selected one
  that have an image in the theme. ES-DE shows the systems that you have.

**When you import only one file,** the preview cannot read the other files,
images or fonts of the theme. Open the folder if it is possible.

**Comparison with ES-DE.** We compared the preview with three screenshots of
one theme, [Iconic](https://github.com/Siddy212/iconic-es-de), that its page in
the ES-DE theme list shows. We used the version of the theme from April 2024.
The panels, images, text, lists and grid are in the same positions, and the
colors agree. The differences are those in the list above. We examined it by
eye. Four other themes (Slate, Modern, Art Book Next and Epic Noir Next) open
and show, but we did not compare them with ES-DE. Test your theme in ES-DE.

We also compared the carousel with the screen of ES-DE 3.5.0, with 24 different
settings: the four types, alignment, space, scale, order, rotation, reflections and
text. The items are in the same positions. At most 0.5% of the pixels are different,
at the edges of images and letters. The carousels of four themes (Linear, Modern,
Slate and Art Book Next) also agree. The comparison does not include movement.

We made the same comparison for the other elements, with 46 more screens: list, grid,
text, image, rating, badges, date, clock, game counter and help bar. The items, the
lines of text and the colors agree. At most 3.1% of the pixels are different, at the edges of
letters and images. We did not compare `systemstatus` and `video`.

## Problems and solutions

| Problem | Cause | Solution |
|---|---|---|
| The page continues to show "Loading the schema from the backend...". | The page cannot connect to the backend. | Start the backend on port 8000. Open the page at `http://localhost:5173`, not `127.0.0.1`. |
| `npm run dev` shows port 5174 or a different port. | A different program uses port 5173. | Stop that program and start the frontend again. The backend does not accept other ports. |
| An image shows as a blue rectangle. | The path in the theme does not match a loaded file, or it contains a variable with no value. | Open the theme from its folder. If you import one file, import also the folder that contains `theme.xml`. Compare the `path` property with the file names. |
| Text is gray. | The color is a variable with no value. | Import `capabilities.xml`, select a scheme, and import the variables file. |
| One change moved an element in other systems or variants too. | They use the same file or block. | Click **Undo**. Read [Where a change goes](#where-a-change-goes). |
| A property has the symbol 🔒 and you cannot change it. | The file changed on the disk after you edited it, or it uses an encoding that ESTh cannot write. | Open the folder again. If the symbol stays, save that file as UTF-8 in a text editor. |
| "The preview was not updated". | A value is not correct, or ESTh cannot read the theme folder. | Read the cause in the message. The canvas shows the last correct preview. |
| "The theme was not imported." | The file is not correct XML, its first tag is not `<theme>`, or it contains a `DOCTYPE`. | Read the cause in the message and correct the file. |
| "Internal error in the backend." | A defect in ESTh. | Look at the terminal of the backend. The last lines give the cause. |
| "The theme was not saved." | A value is not correct, the disk is full, or you do not have permission to write. | Read the cause in the message. If the theme is in a system folder, copy it to your themes folder first. |
| "The theme was not exported." | A value is not correct, or the backend does not operate. | The message gives the element, the property and the permitted range. Correct the value in the Inspector. |
| The export of a theme has less data than the original. | You imported it with an older version of ESTh, which did not keep the original file. | Import the original `theme.xml` again. |
| "The backend does not respond." | The backend is not started, or it stopped. | Start it. The page then continues without a reload. |
| "The browser cannot keep this work." | The browser has no space for the project, or does not permit storage. | Save the theme, or export `theme.xml`, before you close the page. |
| A type is gray in the window to add an element. | The view already has that `carousel`, `grid` or `textlist`. | Edit the element that exists, or remove it first. |

## For developers

### Architecture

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

### How the preview makes the full theme

`compose.py` obeys the rules of `ThemeData.cpp` in ES-DE. In each file, the
sequence is: variables, color schemes, font sizes, includes, views, variants
and aspect ratios. An include does all these steps before the next step of the
file that contains it. A variable has the value of the moment when ES-DE reads
the property.

The page sends the model, also with the changes that you did not save. Thus the
preview does not need a file on the disk for each change. `compose.py` does not
read a file that is not in the theme folder.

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

### API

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

### Files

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
│   ├── render/sample.ts           sample game and dates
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
   `DRAW` in `render/elements.ts`.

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
this on Linux and Windows after each push.

If no port is given, `esth` uses the first free port from 8000. With a second ESTh open, it is 8001.

### Publish a version

Change the version in `backend/app/main.py` and `frontend/package.json`, and the text in
`docs/release-notes.md`. After the push, make a tag with the same version, for example `v0.2.0`: with
`git push`, or on the **Releases** page of GitHub. As an alternative, open the **Actions** tab, select
**Release**, and click **Run workflow**. This makes the tag too.

`.github/workflows/release.yml` makes the executables, tests them, adds the licenses
(`backend/package.py`) and publishes them. It stops if the tag and the version of the program are different.
A version with a suffix, for example `v0.2.0-beta`, becomes a pre-release.

`CLAUDE.md` contains the code rules and the commit message format, in
Portuguese.

## License

ESTh has the [MIT license](LICENSE). The executable contains programs of other persons, with their
own licenses: the download has them in `THIRD-PARTY-LICENSES.txt`.

ESTh is not part of ES-DE. The names of the systems belong to their owners.
