const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const URL_RE = /https?:\/\/[^\s"'<>`\[\]]+/g;
const LOCAL_RE = /[^\s"'()<>`\[\]=,]+\.(?:jpe?g|png|gif|webp|svg|bmp|avif|ico)(?=$|[\s"'()<>`\]?#,])/gi;
const IMG_EXT = /\.(jpe?g|png|gif|webp|svg|bmp|avif|ico|tiff?)$/i;
const STEPS = [120, 250, 330, 500, 960, 1280];
const LANGS = ['html', 'markdown'];
const MAX_THUMB_BYTES = 5 * 1024 * 1024;

function cfg() { return vscode.workspace.getConfiguration('commonsHover'); }
// >0 = width in pixels (default 400); 0 = original size
function displayWidth() { const w = Number(cfg().get('width', 400)); if (!isFinite(w)) return 400; return w > 0 ? Math.min(2000, Math.max(100, w)) : 0; }
function thumbWidth(w) { return w > 0 ? (STEPS.find(s => s >= w) || STEPS[STEPS.length - 1]) : 960; }
const pageCache = new Map();

function cleanUrl(u) {
  while (/[).,;:!?]$/.test(u)) {
    if (u.endsWith(')') && (u.match(/\(/g) || []).length >= (u.match(/\)/g) || []).length) break;
    u = u.slice(0, -1);
  }
  return u;
}

function wikiFileThumb(u, w = 0) {
  let url;
  try { url = new URL(u); } catch { return null; }
  if (!/(^|\.)(wikipedia|wikimedia)\.org$/i.test(url.hostname)) return null;
  if (!url.pathname.startsWith('/wiki/')) return null;
  let title;
  try { title = decodeURIComponent(url.pathname.slice(6)); } catch { return null; }
  const i = title.indexOf(':');
  if (i <= 0) return null;
  const name = title.slice(i + 1);
  if (!IMG_EXT.test(name)) return null;
  return `https://${url.hostname}/wiki/Special:FilePath/${encodeURIComponent(name)}?width=${thumbWidth(w)}`;
}

function isDirectImage(u) {
  try { return IMG_EXT.test(new URL(u).pathname); } catch { return false; }
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function findPageImage(html, baseUrl) {
  const metas = html.match(/<meta\b[^>]*>/gi) || [];
  const want = ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'];
  let best = null, bestRank = 99;
  for (const tag of metas) {
    const key = (tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const content = (tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!key || !content) continue;
    const rank = want.indexOf(key.toLowerCase());
    if (rank >= 0 && rank < bestRank) { best = content; bestRank = rank; }
  }
  if (!best) return null;
  try { return new URL(decodeEntities(best.trim()), baseUrl).href; } catch { return null; }
}

async function fetchPageImage(u) {
  if (typeof fetch !== 'function') return null;
  const res = await fetch(u, {
    redirect: 'follow',
    signal: AbortSignal.timeout(6000),
    headers: { 'User-Agent': 'Mozilla/5.0 (CommonsHover VS Code extension)', 'Accept': 'text/html,*/*' }
  });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') || '';
  if (type.startsWith('image/')) { try { await res.body?.cancel(); } catch {} return res.url || u; }
  if (!type.includes('html') || !res.body) return null;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let html = '', total = 0;
  while (total < 512 * 1024) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  try { await reader.cancel(); } catch {}
  return findPageImage(html, res.url || u);
}

function resolveLocal(doc, ref) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(ref) || /^(data|mailto):/i.test(ref)) return null;
  if (!doc.uri || doc.uri.scheme !== 'file') return null;
  let p = ref;
  try { p = decodeURIComponent(ref); } catch {}
  const full = path.isAbsolute(p) ? p : path.resolve(path.dirname(doc.uri.fsPath), p);
  try { return fs.statSync(full).isFile() ? full : null; } catch { return null; }
}

function refsInLine(text) {
  const out = [];
  URL_RE.lastIndex = 0;
  let m;
  while ((m = URL_RE.exec(text)) !== null) {
    const u = cleanUrl(m[0]);
    out.push({ start: m.index, end: m.index + u.length, kind: 'url', value: u });
  }
  LOCAL_RE.lastIndex = 0;
  while ((m = LOCAL_RE.exec(text)) !== null) {
    const s = m.index, e = s + m[0].length;
    if (out.some(r => s < r.end && e > r.start)) continue;
    out.push({ start: s, end: e, kind: 'local', value: m[0] });
  }
  return out.sort((a, b) => a.start - b.start);
}

async function resolveForHover(doc, ref, w) {
  if (ref.kind === 'local') { const f = resolveLocal(doc, ref.value); return f ? vscode.Uri.file(f).toString() : null; }
  const u = ref.value;
  const wiki = wikiFileThumb(u, w);
  if (wiki) return wiki;
  if (isDirectImage(u)) return u;
  if (!cfg().get('fetchPageImages', true)) return null;
  if (!pageCache.has(u)) pageCache.set(u, fetchPageImage(u).catch(() => null));
  return pageCache.get(u);
}

function imgMarkdown(src, w) {
  const safe = src.replace(/"/g, '%22').replace(/\s/g, '%20');
  const md = new vscode.MarkdownString(w > 0 ? `<img src="${safe}" width="${w}">` : `<img src="${safe}">`);
  md.supportHtml = true;
  return md;
}

let storageDir = null;
const thumbFiles = new Map();
const decoTypes = new Map();
let active = 0;
const queue = [];

function limit(fn) {
  return new Promise((resolve) => {
    const run = async () => { active++; try { resolve(await fn()); } catch { resolve(null); } finally { active--; if (queue.length) queue.shift()(); } };
    if (active < 4) run(); else queue.push(run);
  });
}

async function downloadThumb(url) {
  if (typeof fetch !== 'function' || !storageDir) return null;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (CommonsHover VS Code extension)' } });
  if (!res.ok) return null;
  const type = res.headers.get('content-type') || '';
  if (!type.startsWith('image/')) return null;
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_THUMB_BYTES) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_THUMB_BYTES) return null;
  const ext = (type.split('/')[1] || 'img').replace('svg+xml', 'svg').replace(/[^a-z0-9]/gi, '').slice(0, 5);
  const file = path.join(storageDir, crypto.createHash('sha1').update(url).digest('hex') + '.' + ext);
  fs.writeFileSync(file, buf);
  return file;
}

function thumbFor(doc, ref) {
  if (ref.kind === 'local') return Promise.resolve(resolveLocal(doc, ref.value));
  const wiki = wikiFileThumb(ref.value, 120);
  const url = wiki || (isDirectImage(ref.value) ? ref.value : null);
  if (!url) return Promise.resolve(null);
  if (!thumbFiles.has(url)) thumbFiles.set(url, limit(() => downloadThumb(url)));
  return thumbFiles.get(url);
}

function decoFor(file) {
  if (!decoTypes.has(file)) decoTypes.set(file, vscode.window.createTextEditorDecorationType({ gutterIconPath: vscode.Uri.file(file), gutterIconSize: 'contain' }));
  return decoTypes.get(file);
}

async function updateGutter(editor) {
  if (!editor || !LANGS.includes(editor.document.languageId)) return;
  const doc = editor.document;
  const version = doc.version;
  const perFile = new Map();
  if (cfg().get('gutterThumbnails', true)) {
    const lines = Math.min(doc.lineCount, 5000);
    const jobs = [];
    for (let i = 0; i < lines; i++) {
      const refs = refsInLine(doc.lineAt(i).text);
      if (!refs.length) continue;
      jobs.push((async () => {
        for (const r of refs) {
          const f = await thumbFor(doc, r);
          if (f) { if (!perFile.has(f)) perFile.set(f, []); perFile.get(f).push(new vscode.Range(i, 0, i, 0)); return; }
        }
      })());
    }
    await Promise.all(jobs);
  }
  if (doc.version !== version) return;
  for (const [file] of perFile) decoFor(file);
  for (const [file, type] of decoTypes) editor.setDecorations(type, perFile.get(file) || []);
}

function activate(context) {
  storageDir = path.join(context.globalStorageUri.fsPath, 'thumbs');
  try { fs.mkdirSync(storageDir, { recursive: true }); } catch {}

  context.subscriptions.push(vscode.languages.registerHoverProvider(LANGS, {
    async provideHover(doc, pos) {
      const refs = refsInLine(doc.lineAt(pos.line).text);
      const ref = refs.find(r => pos.character >= r.start && pos.character <= r.end);
      if (!ref) return undefined;
      const w = displayWidth();
      const src = await resolveForHover(doc, ref, w);
      if (!src) return undefined;
      return new vscode.Hover(imgMarkdown(src, w), new vscode.Range(pos.line, ref.start, pos.line, ref.end));
    }
  }));

  const timers = new Map();
  const schedule = (editor) => {
    if (!editor) return;
    const key = editor.document.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { updateGutter(editor).catch(() => {}); }, 400));
  };
  vscode.window.visibleTextEditors.forEach(schedule);
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors(eds => eds.forEach(schedule)),
    vscode.workspace.onDidChangeTextDocument(e => vscode.window.visibleTextEditors.filter(ed => ed.document === e.document).forEach(schedule)),
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('commonsHover')) vscode.window.visibleTextEditors.forEach(schedule); }),
    { dispose() { for (const t of decoTypes.values()) t.dispose(); decoTypes.clear(); } }
  );
}
function deactivate() {}
module.exports = { activate, deactivate };