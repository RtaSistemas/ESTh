# ESTh: ES-DE Theme Editor

**Draw your ES-DE theme with the mouse. See the result immediately.**

![ESTh. Draw the theme. See it in ES-DE. Free and open source, for Windows and Linux](docs/images/cover.webp)

ESTh is a visual editor for the themes of [ES-DE](https://es-de.org) (EmulationStation Desktop Edition).
You move, resize and color the parts of the screen. ESTh writes the XML files.
You do not need to know XML, and you do not need ES-DE on your computer to edit a theme.

It is free, it operates on Windows and Linux, and it does not send your files to the internet.

**[Download](https://github.com/RtaSistemas/ESTh/releases)** ·
**[Watch the video](docs/tutorial.mp4)** ·
**[Read the user guide](docs/USERGUIDE.md)**

## What you can do

| | |
|---|---|
| **Start from a layout.** A list, a carousel or a grid. The theme operates in ES-DE immediately. | ![The three layouts of a new theme](docs/images/layouts.webp) |
| **Give each system its own images.** You select one path, and ES-DE finds the image of each console. | ![Four systems with four backgrounds](docs/images/path-systems.webp) |
| **Change a color in one place.** All the elements that use it change at the same time. | ![The same theme with three accent colors](docs/images/colors.webp) |
| **See what ES-DE shows.** We compared the preview with the screen of ES-DE 3.5.0. | ![The preview and ES-DE side by side](docs/images/compare.webp) |

You can also edit a theme that exists. ESTh changes only the values that you edit, keeps all the rest of the
file, and makes a backup before it writes.

## How it operates

A theme is a folder with XML files and images. Without an editor, you change numbers in a file, start ES-DE, look
at the result, and do it again. ESTh shows the result while you edit.

![The editor: the elements on the left, the screen in the center, the properties on the right](docs/images/gamelist.webp)

```mermaid
flowchart LR
    A[("Theme folder")] -->|Open| B["ESTh<br/>move, resize, color"]
    B -->|see the result| B
    B -->|"Save, with a backup"| A
    A --> C["ES-DE<br/>shows the theme"]
```

## Quick start

1. **Download** the file for your computer from the [releases](https://github.com/RtaSistemas/ESTh/releases):

   | Computer | File | Start |
   |---|---|---|
   | Windows 10 or 11 | `ESTh-windows-x64.zip` | Extract the file. Double-click `esth.exe`. |
   | Linux | `ESTh-linux-x64.tar.gz` | Extract the file. In a terminal, start `./esth`. |

2. The editor opens in your browser. Click **New theme**, write a name, select a layout, and click **Create theme**.
3. Drag an element. Change a color. Click **Save**.
4. In ES-DE, open the main menu, then **UI settings**, and select your theme.

If Windows shows "Windows protected your PC", read [the first step of the guide](docs/USERGUIDE.md#1-install-esth).

## Watch the video

[![Watch the video tutorial](docs/images/tutorial.webp)](docs/tutorial.mp4)

From an empty folder to the real ES-DE, in six minutes. It has a voice in English and
[subtitles](docs/tutorial.srt). The page of each [release](https://github.com/RtaSistemas/ESTh/releases) also has the video.

## Documents

| If you want to | Read |
|---|---|
| Make your first theme, step by step | [User guide](docs/USERGUIDE.md) |
| Know what each button, option and element does | [Reference](docs/REFERENCE.md) |
| Know what ESTh cannot do | [Limits](docs/REFERENCE.md#limits) |
| Correct a problem | [Problems and solutions](docs/REFERENCE.md#problems-and-solutions) |
| Know how the program operates inside | [Architecture](docs/ARCHITECTURE.md) |
| Change the program | [Contributing](CONTRIBUTING.md) |

## Related projects

ESTh is one of three programs for a game library:

- [EmuPipeline](https://github.com/RtaSistemas/EVS) prepares the library.
- [box3d](https://github.com/RtaSistemas/box3d) makes the art.
- **ESTh** draws the screen of ES-DE.

You can use each one without the others.

## Before you use it

- **The preview is near the real ES-DE, but not equal.** Look at your theme in ES-DE before you publish it.
- **Keep a copy of your themes.** ESTh makes backups, but it is under development.
- **ESTh does not read your games.** The preview shows sample games, with their own art.
- **On macOS,** there is no download. Start ESTh [from the source](CONTRIBUTING.md#start-esth-from-the-source).

## License

ESTh has the [MIT license](LICENSE). The executable contains programs of other persons, with their
own licenses: the download has them in `THIRD-PARTY-LICENSES.txt`.

The preview, the pictures and the video use art made for ESTh and for [box3d](https://github.com/RtaSistemas/box3d). *Box3D* and
the *Iron Lion* series are not real games.

ESTh is not part of ES-DE. The names of the systems belong to their owners.
