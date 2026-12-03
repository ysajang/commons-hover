# Commons Hover

Hover a link in an HTML or Markdown file to see an image preview, without leaving the editor.

## Supported links
- Wikipedia / Wikimedia Commons file pages in any language (`/wiki/File:...`, `/wiki/파일:...`)
- Direct image URLs (`.jpg`, `.png`, `.gif`, `.webp`, `.svg` ...)
- Web pages: the page's preview image (`og:image`) is shown

## Notes
- For web page links, the start of the page is downloaded when you hover. Turn this off with the setting `commonsHover.fetchPageImages`.
- Pages without a preview image, or sites that block requests, show nothing. In that case copy the image address instead (right-click the image > Copy image address).

## Install
- VS Code: search "Commons Hover" in the Extensions view
- Cursor / VSCodium: search "Commons Hover" (Open VSX)
- Manual: download the .vsix from [Releases](https://github.com/ysajang/commons-hover/releases), then Command Palette > `Extensions: Install from VSIX...`