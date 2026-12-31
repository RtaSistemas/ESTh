ESTh is a visual editor for ES-DE themes. You move the parts of the screen with the mouse, and ESTh writes the XML files.

| Computer | File |
|---|---|
| Windows 10 or 11 | `ESTh-windows-x64.zip` |
| Linux | `ESTh-linux-x64.tar.gz` |

Extract the file and start `esth`. The editor opens in your browser. You do not need Python or Node.js. Keep a copy of your themes.

**New in this version**

This version has no new functions. It makes the preview agree with ES-DE 3.5.0 in more places:

- The preview of lists, grids, texts, images, ratings, badges, dates, the clock, the game counter and the help bar. We compared them with the screen of ES-DE.
- A grid with `-1` in `itemSize` does not stop the preview.
- ES-DE does not show an image without a size. The preview does the same, and the panel tells you.
- A text with only `&#160;` shows its background, and does not give an incorrect warning.

Themes from versions 0.1 and 0.2 open without changes.

**Guide and video**

- [User guide](https://github.com/RtaSistemas/ESTh/blob/HEAD/docs/USERGUIDE.md)
- Video: `tutorial.mp4`, below. It has a voice in English. `tutorial.srt` has the subtitles.

Windows can show "Windows protected your PC", because the program has no paid digital signature. Click **More info** and then **Run anyway**.

Known limits: the preview is near the real ES-DE, but not equal. Look at your theme in ES-DE before you publish it. The [reference](https://github.com/RtaSistemas/ESTh/blob/HEAD/docs/REFERENCE.md#limits) has the full list.
