# Commons Hover

Hover a link in an HTML or Markdown file to see an image preview, without leaving the editor.

## Supported links
- Wikipedia / Wikimedia Commons file pages in any language (`/wiki/File:...`, `/wiki/파일:...`)
- Direct image URLs (`.jpg`, `.png`, `.gif`, `.webp`, `.svg` ...)
- Web pages: the page's preview image (`og:image`) is shown

## Settings
- `commonsHover.width` (default 0): 0 shows the image at its original size, fitted to the hover by VS Code. Set a number (for example 300) if the preview covers too much code.
- `commonsHover.fetchPageImages` (default on): for web page links, the start of the page is downloaded when you hover. Turn off to avoid requests to those sites.
- VS Code's own `editor.hover.delay` and `editor.hover.above` also control when and where the preview appears.

## Notes
- If the Image Preview extension (kisstkondoros.vscode-gutter-preview) is installed, direct image URLs are left to it so the same image is not shown twice.
- Pages without a preview image, or sites that block requests, show nothing. In that case copy the image address instead (right-click the image > Copy image address).

## Install
- VS Code: search "Commons Hover" in the Extensions view
- Cursor / VSCodium: search "Commons Hover" (Open VSX)
- Manual: download the .vsix from [Releases](https://github.com/ysajang/commons-hover/releases), then Command Palette > `Extensions: Install from VSIX...`