# ESTh user guide

This guide starts without a theme, and ends with your own theme in ES-DE. You do not need to know XML.
Do the steps in sequence. Each one adds one thing to the same theme.

[![Watch the video tutorial](images/tutorial.webp)](tutorial.mp4)

**[Watch the video](tutorial.mp4)**. It makes the same theme as this guide, with a voice in English. The text is also at
the bottom of the picture and in a [subtitle file](tutorial.srt).

```mermaid
flowchart LR
    A["1–2<br/>Install<br/>Know the words"] --> B["3–4<br/>Make a theme<br/>Know the window"]
    B --> C["5–7<br/>Colors<br/>Images<br/>Backgrounds"]
    C --> D["8–11<br/>Move, animate<br/>Games screen<br/>Align"]
    D --> E["12–14<br/>Transitions<br/>Save<br/>See it in ES-DE"]
```

| Step | You learn |
|---|---|
| [1. Install ESTh](#1-install-esth) | Download and start the program |
| [2. Learn five words](#2-learn-five-words) | Theme, screen, element, property, variable |
| [3. Make a theme](#3-make-a-theme) | A theme that operates, in one minute |
| [4. Know the window](#4-know-the-window) | The six areas of the editor |
| [5. Change the colors](#5-change-the-colors) | One change, many elements |
| [6. Add your images](#6-add-your-images) | A logo and a background for each system |
| [7. Show the backgrounds](#7-show-the-backgrounds) | One path for all the systems |
| [8. Move and resize](#8-move-and-resize) | The mouse, the keys and the numbers |
| [9. Add an animation](#9-add-an-animation) | An element that moves |
| [10. Edit the screen of the games](#10-edit-the-screen-of-the-games) | The question about a variable |
| [11. Add, align and remove elements](#11-add-align-and-remove-elements) | More elements, in line |
| [12. Select the transitions](#12-select-the-transitions) | How the screens change |
| [13. Save](#13-save) | What goes to the disk |
| [14. See the theme in ES-DE](#14-see-the-theme-in-es-de) | The real result |
| [15. Open the theme again](#15-open-the-theme-again) | Continue later |

After that: [edit a theme of another person](#edit-a-theme-of-another-person) and
[what to do if there is a problem](#if-there-is-a-problem).

## 1. Install ESTh

Go to the [page of the releases](https://github.com/RtaSistemas/ESTh/releases) and
download the file for your computer. You do not need Python or Node.js.

| Computer | File | Start |
|---|---|---|
| Windows 10 or 11 | `ESTh-windows-x64.zip` | Extract the file. Double-click `esth.exe`. |
| Linux | `ESTh-linux-x64.tar.gz` | Extract the file. In a terminal, start `./esth`. |

On macOS, or if you want to change the program, start it
[from the source](../CONTRIBUTING.md#start-esth-from-the-source).

Two windows open:

```mermaid
flowchart LR
    A["Dark window<br/>the program.<br/><b>Keep it open</b>"] <--> B["Page in your browser<br/>the editor"]
    A <--> C[("Folder of<br/>the theme")]
```

ESTh operates only on your computer. It does not send your files to the internet.
To stop it, close the dark window.

> **Windows can show "Windows protected your PC".** The program has no paid digital
> signature. If you downloaded it from the page above, click **More info** and then
> **Run anyway**. The page has the file `SHA256SUMS.txt`, with which you can check the
> download.

## 2. Learn five words

**Theme.** A folder that tells ES-DE how to look. It contains XML files, images and fonts.

**Screen.** ES-DE has two, and a theme draws each one. In the files, their names are `system` and `gamelist`:

![The screen of the systems and the screen of the games](images/screens.webp)

**Element.** One part of a screen. Each element has a type, for example `image`, `text` or `clock`:

![The elements of the screen of the games, with their types](images/elements.webp)

**Property.** One setting of an element, for example its position or its color.

**Variable.** A name for a value. If ten elements use the color `accentColor`, you change it one time.

```mermaid
flowchart TD
    T["Theme<br/><i>buttons</i>"] --> S["Screen<br/><i>system</i>"]
    T --> G["Screen<br/><i>gamelist</i>"]
    G --> E1["Element<br/><i>game-list</i>"]
    G --> E2["Element<br/><i>game-image</i>"]
    G --> E3["..."]
    E1 --> P1["Property<br/><i>position</i>"]
    E1 --> P2["Property<br/><i>color of the selected line</i>"]
    V["Variable<br/><i>accentColor = orange</i>"] -.->|gives the value| P2
```

## 3. Make a theme

When you start ESTh, it asks what you want to do:

![The start screen](images/start.webp)

1. Click **New theme**. If a theme is open, this command is in the **Theme** menu.
2. Write a name, for example `buttons`.
3. Select how the theme shows the games: **List**, **Carousel** or **Grid**.
4. Look at the folder. If ESTh finds the themes folder of ES-DE, it is already selected.
5. Click **Create theme**.

![The window New theme](images/new-theme.webp)

The three layouts look like this:

![A list, a carousel and a grid](images/layouts.webp)

The theme operates in ES-DE immediately. All the next steps are changes to it.

## 4. Know the window

![The areas of the editor, with numbers](images/areas.webp)

| Area | What it does |
|---|---|
| **1** Top | The **Theme** menu, undo, redo, and **Save**. The keyboard button shows all the keys. |
| **2** Elements | All the elements of the screen. The first one is in front of the others. |
| **3** Preview options | The two screens, and the system that the preview shows. |
| **4** Preview | Click an element to select it. Drag it to move it. |
| **5** Tools of the preview | The grid, the guides and the zoom. |
| **6** Properties | The values of the selected element. The other tab has the variables. |

ESTh does not read your games. The preview shows sample games: four have images, and the others show a gray box.
These images are only in the preview. They do not go into your theme, and ES-DE shows your games there.

## 5. Change the colors

A new theme has five colors, and each one is a variable.

1. On the right, click **Variables**.
2. Change `accentColor`, for example to `D9480F`.

![The tab Variables](images/variables.webp)

All the elements that use the color change at the same time. Here, they are the selected game and the stars:

![The same theme with three accent colors](images/colors.webp)

A color is a code with six characters: two for red, two for green and two for blue. You do not have to know the
code. Click the color to select it with the mouse.

## 6. Add your images

The images stay in the folder of the theme. ES-DE finds the image of a system by the **name of the file**, and each
system has a short name. ESTh knows these names, and writes them for you:

![Super Nintendo.jpg becomes snes.jpg](images/names.webp)

1. In the **Theme** menu, click **Images of the theme**.
2. Click **Add images** and select your files. You can select many files at one time.
3. In **Copy to**, select **A logo for each system** (PNG files) or **A background for each system** (JPG files).
4. Look at the system of each image. If ESTh did not find it, select it.
5. Click **Copy**.

![The window Add images](images/add-images.webp)

Do these steps two times: one for the logos and one for the backgrounds.

- ESTh does not change your files, and it does not convert images.
- A copied image is in the theme immediately, before you click **Save**. **Undo** does not remove it.
- Use images that you made or that you have permission to use, mainly if you will publish the theme.

**The logos appear immediately**, because the new theme already looks for them. A system without a logo shows its
name as text. The backgrounds need one more step.

**Which systems have no image?** The window **Images of the theme** shows them. The tab **Size** shows the images that
are smaller than the others.

![The systems with and without an image](images/images.webp)

## 7. Show the backgrounds

1. Click **system** above the preview.
2. In the list on the left, select `background`.
3. On the right, click the folder button of `path`.
4. Select `images/art/${system.theme}.jpg` and click **Use**.

![The window to select a path](images/path.webp)

`${system.theme}` is a variable of ES-DE. It becomes the short name of each system, so one path shows many images:

![Four systems with four backgrounds](images/path-systems.webp)

**The image is dark.** The element `background` has a dark color, and ES-DE mixes the color with the image. To see
the real image, click the **?** near `color`, then **Remove the value**:

![The explanation of a property](images/help.webp)

The **?** explains each property. Use it when you do not know what a property does.

Now use the **System** list above the preview to see other systems.

## 8. Move and resize

Drag the element. Pink lines show that it is in line with another element or with the screen:

![Lines show when an element is in line](images/guides.webp)

| To do this | Do this |
|---|---|
| Move | Drag the element. With `Shift`, it moves in one direction only. |
| Move without the lines | Hold `Alt` when you drag. |
| Move 1 pixel | Push an arrow key. With `Shift`, 10 pixels. |
| Resize | Drag a white square. With `Shift`, the shape stays the same. |
| Put it at a side or in the center of the screen | Use the buttons of **Align to the screen**, on the right. |
| Set an exact position | Write the numbers in `pos` and `size`, on the right. |

`pos` is the place of the element, and `size` is its width and height:

![How pos and size operate](images/position.webp)

### What is in front?

The elements are in layers, like sheets of paper. The number `zIndex` gives the sequence:

![Three layers of a screen](images/layers.webp)

If an element does not appear, it can be behind a different one. Select it in the list on the left and click
**To front**, the first arrow near `zIndex`. You can also click the preview with the right button: a menu shows
all that is under the mouse.

![The menu of the right button](images/context.webp)

### Three things that can surprise you

- **A padlock** in the list shows a locked element: the mouse does not move it. `background` starts locked. You can
  still change its properties on the right. The **eye** hides an element, but only in the editor.
- **Hard edges.** If an image is larger than its file, ES-DE shows it with hard edges, and the preview does the same.
  Click **Make it smooth** on the right, or use a larger file.
- **A property is not there.** The right side shows the usual ones first. The others are in **More properties**.

![An image with hard edges and with smooth edges](images/edges.webp)

## 9. Add an animation

1. Copy a GIF or a Lottie file (`.json`) into the folder of the theme, for example into `images`.
2. Click **system**. Click **+** and select `animation`.
3. Click the folder button of `path`, select the file and click **Use**.
4. Set `pos` and `size`. If the second number of `size` is `0`, the animation keeps its shape.
5. Click **Play** below the preview to see it move.

![An animation on the screen of the systems](images/animation.webp)

If you use Lottie, use only one file in the theme. ES-DE 3.5.0 shows the first file in the place of the others.
You can use many GIF files.

## 10. Edit the screen of the games

1. Click **gamelist** above the preview.
2. Select `background` and select the same `path` as before.
3. Click `color` and select a dark gray. Thus the text is easy to read.

The color of `background` comes from a variable, so ESTh asks where to make the change:

![The question about a variable](images/question.webp)

```mermaid
flowchart TD
    Q{"Where do you want<br/>the new color?"}
    Q -->|"In all the places<br/>that use the variable"| A["<b>Change backgroundColor</b>"]
    Q -->|"Only in this element"| B["<b>Change only here</b>"]
```

Here, click **Change only here**.

![The screen of the games](images/gamelist.webp)

The image is from a sample game. ES-DE shows your images there. Drag a corner to change its size.
To show a different image, for example the front of the box, select the element and click the button of `imageType`.

## 11. Add, align and remove elements

Click **+** above the list. This window shows the types:

![The types of elements](images/add.webp)

| Type | Shows |
|---|---|
| `image` | A picture, or a color area. |
| `text` | A fixed text, or data of the game such as its name. |
| `video` | The video of the game. `delay` is the time before it starts. |
| `animation` | A GIF or Lottie file that moves. |
| `rating` | The stars. |
| `datetime` | A date, for example the release date. |
| `badges` | Small icons, for example for a favorite game. |
| `helpsystem` | The buttons that you can push. |

To put two elements in line, hold `Shift` and click them. Then click a button on the right, for example **Top**:

![Two texts before and after the button Top](images/align.webp)

- **Selection** aligns the elements with each other, and **Screen** with the screen.
- With three or more, **Across** and **Down** make the spaces between them equal.
- With many elements selected, a change on the right applies to all of them.

| To do this | Do this |
|---|---|
| Make a copy | `Ctrl+D`. `Ctrl+C` and `Ctrl+V` also copy from one screen to the other. |
| Change the name | Select the element and push `F2`. The name is only for you. |
| Remove | Select the element and push `Delete`. |
| Correct a mistake | `Ctrl+Z`. You can go back many steps. |

## 12. Select the transitions

A transition is how ES-DE goes from one screen to another.

1. In the **Theme** menu, click **Transitions**.
2. Click **New profile** and write a label. ES-DE shows it in its menu.
3. Select **Instant**, **Slide** or **Fade** for all the changes of screen, or for each one.
4. Click **Apply**.

![The window Transitions](images/transitions.webp)

| Transition | What you see |
|---|---|
| Instant | The new screen appears immediately. |
| Slide | The new screen pushes the previous one. Some lists look wrong with it. |
| Fade | The screen becomes black, and then the new one appears. |

The preview does not show this movement.

## 13. Save

Click **Save**. ESTh writes only the files that you changed. Before that, it copies the previous
files to the folder `.esth-backup`, in the folder of the theme.

```mermaid
flowchart LR
    A["You click Save"] --> B["The previous files go to<br/>.esth-backup"]
    B --> C["ESTh writes the files<br/>that you edited"]
    C --> D["The top shows<br/>Saved"]
```

## 14. See the theme in ES-DE

1. If the theme is not in the themes folder of ES-DE, copy it there. Usually, this is the folder
   `ES-DE/themes` in your user folder.
2. Start ES-DE again.
3. Open the main menu, then **UI settings**, and select the theme.

![UI settings, in the menu of ES-DE](images/es-de-menu.webp)

This is the theme of this guide in ESTh and in ES-DE:

![The preview and ES-DE side by side](images/compare.webp)

The preview is near the real result, but not equal. Look at the theme in ES-DE before you
publish it. If the clock does not appear, activate it in the menu of ES-DE. The transitions of your theme apply when
**Theme transitions**, in the same menu, is **Automatic**.

## 15. Open the theme again

ESTh shows your last themes on the start screen. Click one to open it.

![The start screen with a recent theme](images/recent.webp)

If your last work is not saved, ESTh opens it, and not the start screen. Thus you can continue. To change from one
theme to another, use **Recent themes** in the **Theme** menu.

Push `?` to see all that the keyboard and the mouse can do:

![The list of the keys](images/keys.webp)

## Edit a theme of another person

1. Make a copy of the folder of the theme.
2. On the start screen of ESTh or in the **Theme** menu, click **Open theme folder** and select the copy.
3. Select the variant, the colors and the screen shape above the preview.

ESTh keeps all the parts of the files that you do not change. Read the license of the theme
before you publish your version.

A large theme can define one element in many files. The line below the name of the element shows the file that you
change. Read [where a change goes](REFERENCE.md#where-a-change-goes) before you start.

## If there is a problem

| Problem | Solution |
|---|---|
| The browser does not open. | Read the address in the dark window, for example `http://localhost:8000`, and open it. |
| A theme in the list has the message "The folder is not there." | You moved the folder or changed its name. Open it with **Open theme folder**. |
| "The backend does not respond." | The dark window is closed. Start ESTh again. |
| An image does not appear. | Look at the name of the file. On Linux, `SNES.png` and `snes.png` are different. |
| "ES-DE looks for .jpg files here." | The image has a different format. Convert it, or select a different place in **Copy to**. |
| ES-DE does not use the transitions of the theme. | In the menu of ES-DE, **UI settings**, set **Theme transitions** to **Automatic**. |
| `maxSize` has no effect. | Remove the value of `size`. ES-DE uses `size` first. |
| ES-DE does not show the theme. | Make sure that `theme.xml` is directly in the folder of the theme, not in one more folder. |

The [reference](REFERENCE.md#problems-and-solutions) has more solutions, and the [limits](REFERENCE.md#limits) of ESTh.
To tell us about a different problem, [write an issue](https://github.com/RtaSistemas/ESTh/issues).
Include the version of ESTh, your system, and what you did.

**Next:** the [reference](REFERENCE.md) explains all the functions, such as [variants](REFERENCE.md#make-a-variant-or-a-file)
and [variables](REFERENCE.md#make-a-variable).
