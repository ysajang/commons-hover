const vscode = require('vscode');

const URL_RE = /https?:\/\/[^\s"'<>`\[\]]+/g;
const IMG_EXT = /\.(jpe?g|png|gif|webp|svg|bmp|avif|tiff?)$/i;
const STEPS = [120, 250, 330, 500, 960, 1280];
const PREVIEW_EXT = 'kisstkondoros.vscode-gutter-preview';
function cfg() { return vscode.workspace.getConfiguration('commonsHover'); }
// 0 = original size (VS Code limits the hover size); >0 = fixed width in pixels
function displayWidth() { const w = Number(cfg().get('width', 0)); return isFinite(w) && w > 0 ? Math.min(2000, Math.max(100, w)) : 0; }
function thumbWidth(w) { return w > 0 ? (STEPS.find(s => s >= w) || STEPS[STEPS.length - 1]) : 960; }
const cache = new Map();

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

async function resolveImage(u, allowFetch, w = 0, skipDirect = false) {
  const wiki = wikiFileThumb(u, w);
  if (wiki) return wiki;
  if (isDirectImage(u)) return skipDirect ? null : u;
  if (!allowFetch) return null;
  if (!cache.has(u)) cache.set(u, fetchPageImage(u).catch(() => null));
  return cache.get(u);
}

function imgMarkdown(src, w) {
  const safe = src.replace(/"/g, '%22').replace(/\s/g, '%20');
  const md = new vscode.MarkdownString(w > 0 ? `<img src="${safe}" width="${w}">` : `<img src="${safe}">`);
  md.supportHtml = true;
  return md;
}

function activate(context) {
  context.subscriptions.push(vscode.languages.registerHoverProvider(['html', 'markdown'], {
    async provideHover(doc, pos) {
      const line = doc.lineAt(pos.line).text;
      URL_RE.lastIndex = 0;
      let m;
      while ((m = URL_RE.exec(line)) !== null) {
        const u = cleanUrl(m[0]);
        const s = m.index, e = s + u.length;
        if (pos.character < s || pos.character > e) continue;
        const w = displayWidth();
        const allowFetch = cfg().get('fetchPageImages', true);
        const skipDirect = !!vscode.extensions.getExtension(PREVIEW_EXT);
        const src = await resolveImage(u, allowFetch, w, skipDirect);
        if (!src) return undefined;
        return new vscode.Hover(imgMarkdown(src, w), new vscode.Range(pos.line, s, pos.line, e));
      }
      return undefined;
    }
  }));
}
function deactivate() {}
module.exports = { activate, deactivate };