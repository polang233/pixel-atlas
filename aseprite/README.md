# Pixel Atlas for Aseprite

[简体中文](README.zh-CN.md) · [Discuss on Aseprite Community](https://community.aseprite.org/t/pixel-atlas-for-aseprite-free-offline-sprite-search-in-english-and-chinese/29399) · [Compare the three picks](https://pixelatlas.org/en/?utm_source=github&lesson=swap#aseprite) · [Aseprite extension guide](https://aseprite.org/docs/extensions/)

Find a treasure chest, preview it with the colors of your scene, and double-click to add it to a new layer. The starter set and the optional full library work offline. No helper app, account, Node.js or API key is required.

![7× sprite and canvas target in the same browser](../public/aseprite-shots/en-target.png)

## Install

Both files are free on [itch.io](https://polang233.itch.io/pixel-atlas-for-aseprite). Install **Starter extension** first. **Full library** is an optional add-on.

1. Download [Pixel-Atlas.aseprite-extension](https://github.com/polang233/pixel-atlas/releases/download/aseprite-v1.0.0/Pixel-Atlas.aseprite-extension) (11.8 MiB, about 22 MiB installed). It includes 53,648 sprites across all 6,194 subjects. Use a recent Aseprite 1.3 release. Tested with a macOS arm64 build of 1.3.18.7.
2. Double-click the file and confirm installation. If the system does not recognize it, choose **Edit → Preferences → Extensions → Add Extension** and select the file. Keep it compressed.
3. Choose **File → Pixel Atlas…**. Allow read access to the extension’s own `atlas.dat` when prompted. You can remember that choice. Full trust and command execution are unnecessary.

The panel stays open while you draw. Open **File → Pixel Atlas…** again to close it. To use all 1,409,404 sprites, also install [Pixel-Atlas-Library.aseprite-extension](https://github.com/polang233/pixel-atlas/releases/download/aseprite-v1.0.0/Pixel-Atlas-Library.aseprite-extension) (230 MiB download, 492 MiB installed). Reopen the panel and check **About → Full library**. This separate data pack also adds the Atlas Night palette.

## Try a swap

1. Open the [vault sample](../public/aseprite-shots/vault.aseprite). Select the `treasure chest #28760` layer on the timeline, search for `treasure chest` and click a thumbnail. The 7× image shows the asset. The lower preview shows the current frame, layer name and surrounding artwork. Gold corners mark the 16×16 target.
2. Click that lower preview, choose **Swap** or press **R** with the grid focused. Use Left, Right, the wheel or the thumbnail strip to see each option in your scene.
3. Press **F** or click **Pin** to keep the current preview in the next open slot. Click an empty slot to choose its number. Up to three picks stay side by side with the original and live preview.
4. Press **1**, **2** or **3** or click a pick to bring it back to the canvas. Right-click a pick to remove it. The others keep their numbers. Space toggles the original. Picks clear when you leave the swap window.
5. Press **Enter** to keep what you see. With the original visible, Enter leaves it unchanged. Esc or closing the picker cancels the swap. If the window would cover the target, the canvas may pan temporarily. Its view is restored when you finish. One undo reverses a confirmed change.

![Switching between three pinned chests and the original in Aseprite](../docs/screenshots/aseprite/en-swap.gif)

A small image cel up to 16×16 is replaced as a unit, retaining layer opacity and centering trimmed images on their previous location. For a larger cel, select a solid 16×16 square inside its image. The preview follows changes to the selection, layer and frame. Pixels outside the square stay intact. Show and unlock the layer and its parent groups first. Unlink shared cels to protect other frames. Background, reference and tilemap layers are excluded.

## Update

Open **About → Releases**, find the newest `aseprite-v` tag on [GitHub](https://github.com/polang233/pixel-atlas/releases) and compare it with the installed version. Close the panel and open the new `Pixel-Atlas.aseprite-extension`. Confirm the in-place update to keep favorites, language and thumbnail size. Uninstalling first can remove those preferences. Only update the full library if the release notes call for it. Reopen **About** to verify the version and sprite count.

Updates are manual. The extension makes no background network requests. The logo opens the homepage. **About** links to GitHub, the Hugging Face collection and the guide.

![Version, library status and project links](../public/aseprite-shots/en-about.png)

## Try it

Open **Get → Aseprite extension & guide** on the Pixel Atlas website. Select **Make a sprite sheet**, mix up to 24 items across four sets and save the PNG. Open it in the extension with **Open PNG → All to sheet**. Empty cells, including trailing rows, retain their original positions.

If you only need one result, paste a Pixel Atlas share link or its original dataset ID (for example `#28760`) into the extension search box. The lookup is offline. For a missing result, install the full library or download the PNG on the website and use Open PNG.

| Action | What happens |
| --- | --- |
| Search for `slime`, `史莱姆` or `blue mushroom` | Choose 1×, 2× or 3× for 96, 24 or 12 results per page. Filter by one of 17 suggested styles or choose Adventure, Mine or Farm. |
| Click a thumbnail | Inspect the 7× preview. Click the large image to cycle between dark and light backgrounds. Click a swatch to set the foreground color. |
| Match FG | Sort results by distance to your foreground color. Click Clear FG to undo the sort. |
| Use palette | Preview the original sprite remapped to a snapshot of your current document’s palette. Original restores its colors. Switching documents or frames clears the palette preview. |
| Double-click or choose + Layer | Insert at the center of the current selection or canvas on the active frame. Without a document, create a new 16×16 sprite. One undo removes an insertion into an existing document. |
| Similar | Find other sprites with the same subject, ranked by silhouette and color. Back or Backspace restores the previous search, page and selection. |
| Right-click or choose Save | Keep up to 256 favorites between sessions. Saved → All to sheet creates an editable layer per sprite. |
| Page to sheet | Export the current page in 12, 6 or 4 columns to match your thumbnail size. |
| Open PNG | Browse a local grid of 16×16 tiles, including a PNG extracted from a Pixel Atlas download. Use an unpadded grid of at most 1,024 cells. Empty cells do not create a layer. The grid keeps its spacing. |
| Web | Open the selected atlas cell on pixelatlas.org in the default browser. Local files and artwork stay on your machine. |

With focus in the grid, use the arrow keys, Page Up / Page Down, Space to save, or Enter to insert. The wheel changes pages. Here 1, 2 and 3 change thumbnail size. After pressing R, those keys recall the three picks instead. Switch interface language with **中文 / EN**.

| Color and shape variants | Local collection |
| --- | --- |
| ![Slime search](../public/aseprite-shots/en-slime.png) | ![Three saved slimes](../public/aseprite-shots/en-saved.png) |

![Browsing 96 thumbnails at 1×](../public/aseprite-shots/en-dense.png)

![A 24-layer adventure sheet in Aseprite](../docs/screenshots/aseprite/sheet.png)

The offline search uses bilingual subjects, aliases and a compact text vocabulary. It does not run the optional website V3 model. Style labels are estimates. Existing indexed documents use their own palette and transparent index, and grayscale documents convert colors to luminance. Use an RGB document to retain the original colors. The source art is AI-generated.

## Credits and source

Independent community extension by polang233. Aseprite belongs to Igara Studio S.A. The mark on the website comes from [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/aseprite.svg).

[Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance) generated the sprites with Krea 2 and offers CC0 to the extent of the rights they can waive. Review Krea's terms and third-party rights before commercial use. Extension code is MPL-2.0. Pixel Atlas contributions to the catalog are CC BY 4.0. See [credits](src/CREDITS.txt) and [project licences](../README.md#licences).

## Build from source

For maintainers only. The repository excludes generated data. Use a matching [local atlas](../hf/README.md), Node 24+, Chromium for Playwright, and Info-ZIP. The builder reads lossless L2 tiles, captions, semantic vocabulary and style masks. The installed extension reads only the header and index upfront, then seeks to individual images on demand.

```sh
npm ci
npm ci --prefix cli
node aseprite/tools/catalog.mjs
node aseprite/tools/brand.mjs
node aseprite/tools/font.mjs
sh aseprite/tools/pack.sh
node aseprite/test/verify-catalog.mjs
mkdir -p .local/aseprite/qa
aseprite -b --script aseprite/test/smoke.lua
aseprite -b --script aseprite/test/swap.lua
aseprite -b --script aseprite/test/starter.lua
aseprite -b --script aseprite/tools/samples.lua
aseprite -b --script aseprite/tools/vault.lua
```

Run from the project root. For code-only rebuilds use `sh aseprite/tools/pack.sh --core-only`. To verify each installed catalog, pass its directory as an argument to verify-catalog.mjs or add `--script-param extension=/path/to/pixel-atlas` before `--script`. The smoke test writes files to `.local/aseprite/qa/`. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if Chromium is outside the Playwright cache.
