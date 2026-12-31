# ESTh user guide

This guide shows how to make a theme for ES-DE with ESTh, from the download to the
theme on your screen. You do not need to know XML.

[![Watch the video tutorial](images/tutorial.jpg)](tutorial.mp4)

**[Watch the video](tutorial.mp4)**. It has no sound: the text at the bottom explains
each step. It makes the same theme as this guide.

- [1. Install](#1-install)
- [2. The window](#2-the-window)
- [3. Make a theme](#3-make-a-theme)
- [4. Change the colors](#4-change-the-colors)
- [5. Add your images](#5-add-your-images)
- [6. Move and resize](#6-move-and-resize)
- [7. Edit the screen of the games](#7-edit-the-screen-of-the-games)
- [8. Add, align and remove elements](#8-add-align-and-remove-elements)
- [9. Add an animation](#9-add-an-animation)
- [10. Select the transitions](#10-select-the-transitions)
- [11. Save](#11-save)
- [12. See the theme in ES-DE](#12-see-the-theme-in-es-de)
- [13. Open the theme again](#13-open-the-theme-again)
- [Edit a theme of another person](#edit-a-theme-of-another-person)
- [If there is a problem](#if-there-is-a-problem)

## 1. Install

Go to the [page of the releases](https://github.com/RtaSistemas/ESTh/releases) and
download the file for your computer. You do not need Python or Node.js.

| Computer | File | Start |
|---|---|---|
| Windows 10 or 11 | `ESTh-windows-x64.zip` | Extract the file. Double-click `esth.exe`. |
| Linux | `ESTh-linux-x64.tar.gz` | Extract the file. In a terminal, start `./esth`. |

On macOS, or if you want to change the program, use the
[installation from the source](../README.md#install-and-start).

**Windows can show "Windows protected your PC".** The program has no paid digital
signature. If you downloaded it from the page above, click **More info** and then
**Run anyway**. The page has the file `SHA256SUMS.txt`, with which you can check the
download.

Two windows open:

- a dark window with text. This is the program. **Keep it open.**
- a page in your browser. This is the editor.

ESTh operates only on your computer. It does not send your files to the internet.
To stop it, close the dark window.

## 2. The window

When you start ESTh, it asks what you want to do:

![The start screen](images/start.png)

When a theme is open, the window has these parts:

![The ESTh window with a theme open](images/editor.png)

| Area | What it does |
|---|---|
| Top | The **Theme** menu, undo, redo, and **Save**. The keyboard button shows all the keys. |
| Left | The elements of the screen. The ones at the top of the list are in front. |
| Center | The preview. Click an element to select it. |
| Above the preview | The two screens, and the system that the preview shows. |
| Below the preview | The grid, the guides and the zoom. |
| Right | The properties of the selected element, and the variables. |

ES-DE has two screens. In ESTh, their names are:

- **system**: you select a console.
- **gamelist**: you select a game.

The preview shows sample games. ESTh does not read your games.

## 3. Make a theme

1. On the start screen, click **New theme**. If a theme is open, it is in the **Theme** menu.
2. Write a name, for example `buttons`.
3. Select how the theme shows the games: **List**, **Carousel** or **Grid**.
4. Examine the folder. If ESTh finds the themes folder of ES-DE, it is already selected.
5. Click **Create theme**.

![The window New theme](images/new-theme.png)

The theme operates in ES-DE immediately. All the next steps are changes to it.

## 4. Change the colors

A **variable** is a name for a value. A new theme has five colors, and each one is a variable.

1. On the right, click **Variables**.
2. Change `accentColor`, for example to `D9480F`.

![The tab Variables](images/variables.png)

All the elements that use the color change at the same time: here, the selected game and the stars.

## 5. Add your images

The images stay in the folder of the theme. ESTh copies them there with the names that ES-DE reads.

1. In the **Theme** menu, click **Images of the theme**.
2. Click **Add images** and select your files. You can select many files at one time.
3. In **Copy to**, select **A logo for each system** (PNG files) or **A background for each system** (JPG files).
4. Examine the system of each image. ESTh finds it in the name of the file, for example `Super Nintendo.png`.
   If it does not find the system, select it.
5. Click **Copy**.

![The window Add images](images/add-images.png)

ESTh does not change your files, and it does not convert images. A copied image is in the theme immediately,
before you click **Save**, and **Undo** does not remove it.

**Logos.** The new theme already looks for them in `images/logos`. Thus they appear immediately. A system
without a logo shows its name as text.

**A background for each system:**

1. Click **system** above the preview.
2. In the list on the left, select `background`.
3. On the right, click the folder button of `path`. Select `images/art/${system.theme}.jpg` and click **Use**.
   ES-DE replaces `${system.theme}` with the name of each system.

   ![The window to select a path](images/path.png)

4. The image is dark because `background` has a dark color, and ES-DE mixes the two. Click
   the **?** near `color`, then **Remove the value**.

   ![The explanation of a property](images/help.png)

5. Use the **System** list above the preview to see other systems.

![The screen of the systems with a background image](images/system.png)

**Which systems have no image?** Open **Images of the theme** again. The tab **By system** shows the systems
with and without an image. The tab **Size** shows the images that are smaller than the others.

Use images that you made or that you have permission to use, mainly if you will publish the theme.

## 6. Move and resize

| To do this | Do this |
|---|---|
| Move | Drag the element. With `Shift`, it moves in one direction only. |
| Move 1 pixel | Push an arrow key. With `Shift`, 10 pixels. |
| Resize | Drag a white square. With `Shift`, the shape stays the same. |
| Put it at a side or in the center of the screen | Use the buttons of **Align to the screen**, on the right. |
| Set an exact position | Write the numbers in `pos` and `size`, on the right. |

When you drag, lines show that the element is in line with a different one or with the screen. Hold `Alt` to move
it without them.

The numbers are pixels of a screen of 1920 × 1080. Click **%** to see parts of the screen: `50 50` is the center, on all screens.

If an element does not appear, it can be behind a different one. Select it in the list on the left and click
**To front**, the first arrow near `zIndex`. **To back**, the last one, puts it behind the others. You can also
click an element with the right button: a menu shows all that is under the mouse.

A **padlock** in the list shows a locked element: the mouse does not move it. `background` starts locked. You can change its
properties on the right. The **eye** hides an element, but only in the editor.

The right side shows the usual properties first. The others are in **More properties**. Click the **?** of a
property to read what it does.

An image that is larger than its file has hard edges in ES-DE. The preview shows them too. Click
**Make it smooth** on the right, or use a larger file.

## 7. Edit the screen of the games

1. Click **gamelist** above the preview.
2. Select `background` and select the same `path` as before.
3. Click `color` and select a dark gray. The text continues to be easy to read.

The color of `background` comes from a variable. Thus ESTh asks where to make the change:

![The question about a variable](images/question.png)

- **Change backgroundColor** changes all the places that use the variable.
- **Change only here** changes only this element.

Here, click **Change only here**.

![The screen of the games](images/editor.png)

The gray box is the place of the image of the game. ES-DE shows your images there. To show a different image, for
example the front of the box, select the element and click the button of `imageType`.

## 8. Add, align and remove elements

- **Add:** click **+** above the list and select a type. Then set its properties on the right.
  A new `text` gets the color of another text on the screen.
- **Align:** hold `Shift` and click two or more elements. Then click a button on the right, for example **Top**.
  **Selection** aligns them with each other, and **Screen** with the screen. With three or more, **Across** and **Down**
  make the spaces between them equal.
- **Change many at one time:** with many elements selected, a change on the right applies to all of them.
- **Make a copy:** push `Ctrl+D`. `Ctrl+C` and `Ctrl+V` also copy from one screen to the other.
- **Rename:** select the element and push `F2`. The name is only for you. The two screens can use the same name.
- **Remove:** select the element and push `Delete`.
- **A mistake:** push `Ctrl+Z`. ESTh keeps many steps.

![Two texts in line](images/align.png)

![The types of elements](images/add.png)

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

## 9. Add an animation

1. Copy a GIF or a Lottie file (`.json`) into the folder of the theme, for example into `images`.
2. Click **system**. Click **+** and select `animation`.
3. Click the folder button of `path`, select the file and click **Use**.
4. Set `pos` and `size`. If the second number of `size` is `0`, the animation keeps its shape.
5. Click **Play** below the preview to see it move.

![An animation on the screen of the systems](images/animation.png)

If you use Lottie, use only one file in the theme. ES-DE 3.5.0 shows the first file in the place of the others.
You can use many GIF files.

## 10. Select the transitions

A transition is how ES-DE goes from one screen to another.

1. In the **Theme** menu, click **Transitions**.
2. Click **New profile** and write a label. ES-DE shows it in its menu.
3. Select **Instant**, **Slide** or **Fade** for all the changes of screen, or for each one.
4. Click **Apply**.

![The window Transitions](images/transitions.png)

| Transition | What you see |
|---|---|
| Instant | The new screen appears immediately. |
| Slide | The new screen pushes the previous one. Some lists look wrong with it. |
| Fade | The screen becomes black, and then the new one appears. |

The preview does not show this movement. ES-DE uses the first profile when **Theme transitions**, in its
menu, is **Automatic**. With Slide, an element with `stationary` set to `always` stays in its place.

## 11. Save

Click **Save**. ESTh writes only the files that you changed. Before that, it copies the previous
files to the folder `.esth-backup`, in the folder of the theme.

## 12. See the theme in ES-DE

1. If the theme is not in the themes folder of ES-DE, copy it there. Usually, this is the folder
   `ES-DE/themes` in your user folder.
2. Start ES-DE again.
3. Open the main menu, then **UI settings**, and select the theme.

The preview is near the real result, but not equal. Look at the theme in ES-DE before you
publish it. If the clock does not appear, activate it in the menu of ES-DE.

## 13. Open the theme again

ESTh shows your last themes on the start screen. Click one to open it.

![The start screen with a recent theme](images/recent.png)

If your last work is not saved, ESTh opens it, and not the start screen. Thus you can continue. To change from one
theme to another, use **Recent themes** in the **Theme** menu.

Push `?` to see all that the keyboard and the mouse can do:

![The list of the keys](images/keys.png)

## Edit a theme of another person

1. Make a copy of the folder of the theme.
2. On the start screen of ESTh or in the **Theme** menu, click **Open theme folder** and select the copy.
3. Select the variant, the colors and the screen shape above the preview.

ESTh keeps all the parts of the files that you do not change. Read the license of the theme
before you publish your version.

Read [Edit a theme that exists](../README.md#edit-a-theme-that-exists) for the details.

## If there is a problem

| Problem | Solution |
|---|---|
| The browser does not open. | Read the address in the dark window, for example `http://localhost:8000`, and open it. |
| A theme in the list has the message "The folder is not there." | You moved the folder or changed its name. Open it with **Open theme folder**. |
| "The backend does not respond." | The dark window is closed. Start ESTh again. |
| An image does not appear. | Examine the name of the file. On Linux, `SNES.png` and `snes.png` are different. |
| "ES-DE looks for .jpg files here." | The image has a different format. Convert it, or select a different place in **Copy to**. |
| ES-DE does not use the transitions of the theme. | In the menu of ES-DE, **UI settings**, set **Theme transitions** to **Automatic**. |
| `maxSize` has no effect. | Remove the value of `size`. ES-DE uses `size` first. |
| ES-DE does not show the theme. | Make sure that `theme.xml` is directly in the folder of the theme, not in one more folder. |

To tell us about a different problem, [write an issue](https://github.com/RtaSistemas/ESTh/issues).
Include the version of ESTh, your system, and what you did.

The [README](../README.md) has the full reference: all the elements, the variants, the
[limits](../README.md#limits) and [more solutions](../README.md#problems-and-solutions).
