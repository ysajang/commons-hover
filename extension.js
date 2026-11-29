const vscode = require('vscode');
const RE = /https?:\/\/commons\.wikimedia\.org\/wiki\/File:([^"'\s<>#?]+)/g;

function activate(context) {
  context.subscriptions.push(vscode.languages.registerHoverProvider('html', {
    provideHover(doc, pos) {
      const line = doc.lineAt(pos.line).text;
      RE.lastIndex = 0;
      let m;
      while ((m = RE.exec(line)) !== null) {
        const s = m.index, e = s + m[0].length;
        if (pos.character >= s && pos.character <= e) {
          const name = m[1].replace(/\(/g, '%28').replace(/\)/g, '%29');
          const url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + name + '?width=330';
          const md = new vscode.MarkdownString('![thumbnail](' + url + ')');
          return new vscode.Hover(md, new vscode.Range(pos.line, s, pos.line, e));
        }
      }
      return undefined;
    }
  }));
}
function deactivate() {}
module.exports = { activate, deactivate };
