# Commons Hover

Hover a Wikimedia Commons `File:` link in an HTML file to see a thumbnail, without leaving the editor.

## Example
`https://commons.wikimedia.org/wiki/File:Grand_Prince_Hotel_Akasaka.jpg`
Hover it and a 330px thumbnail appears.

## How it works
The link is converted to `Special:FilePath/<name>?width=330` and shown in the hover.

## Limits
- HTML files only
- Wikimedia Commons `File:` links only

## Install
- VS Code: search "Commons Hover" in the Extensions view
- Cursor / VSCodium: search "Commons Hover" (Open VSX)
- Manual: download the .vsix from [Releases](https://github.com/ysajang/commons-hover/releases), then Command Palette > `Extensions: Install from VSIX...`
