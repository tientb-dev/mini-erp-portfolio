#!/usr/bin/env node
// Builds docs/user-guides/pdf/admin-guide-{vi,en}.pdf from the Markdown guides with a local Chromium browser
// (Edge or Chrome, headless --print-to-pdf). No npm dependency: the converter below covers only the Markdown the guides
// use (headings, paragraphs, lists, tables, blockquotes, code blocks, figures, inline code/bold/italic/links).
// Usage: node docs/user-guides/tools/build-pdf.mjs [vi|en]   ·   CHROME_PATH=<browser exe> to choose the browser.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'pdf');

const META = {
  vi: { title: 'Hướng dẫn quản trị', subtitle: 'Tổ chức và Phân quyền', product: 'Mini ERP', module: 'Phân hệ Organization & Authorization Management',
    audience: 'Dành cho quản trị viên hệ thống', version: 'Phiên bản AO4.1', page: 'Trang', of: '/', toc: 'Mục lục', lang: 'vi' },
  en: { title: 'Administrator Guide', subtitle: 'Organization and Authorization', product: 'Mini ERP', module: 'Organization & Authorization Management module',
    audience: 'For system administrators', version: 'Version AO4.1', page: 'Page', of: 'of', toc: 'Contents', lang: 'en' },
};

const BROWSERS = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// GitHub-style heading anchor, so the guides' own TOC links work in the PDF.
export const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-');

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  s = esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, href) => `<a href="${href.endsWith('.md') ? '#' : href}">${t}</a>`);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function markdown(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\|?\s*:?-{3,}/.test(l ?? '');
  const cells = (l) => l.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) {
      const body = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]);
      i++; out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`); continue;
    }
    const h = l.match(/^(#{1,4}) (.*)$/);
    if (h) { out.push(`<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^---+$/.test(l)) { i++; continue; } // section rules: page breaks before h2 replace them
    const img = l.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (img) {
      i++;
      let caption = '';
      if (/^\*.+\*$/.test(lines[i] ?? '')) caption = lines[i++].slice(1, -1);
      out.push(`<figure><img src="${img[2]}" alt="${esc(img[1])}">${caption ? `<figcaption>${inline(caption)}</figcaption>` : ''}</figure>`);
      continue;
    }
    if (l.startsWith('|') && isTableSep(lines[i + 1])) {
      const head = cells(l); i += 2;
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
      out.push(`<table${head.length >= 7 ? " class=\"wide\"" : ""}><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (l.startsWith('>')) {
      const body = [];
      while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^> ?/, ''));
      out.push(`<blockquote>${markdown(body.join('\n'))}</blockquote>`); continue;
    }
    if (/^\s*(\d+\.|-) /.test(l)) { // lists, nested by indentation
      const items = [];
      while (i < lines.length && (/^\s*(\d+\.|-) /.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) items.push(lines[i++]);
      out.push(list(items)); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|```|\||>|!\[|\s*(\d+\.|-) )/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

function list(items) {
  const indent = (l) => l.match(/^\s*/)[0].length;
  const base = indent(items[0]);
  const ordered = /^\s*\d+\./.test(items[0]);
  const html = [];
  for (let k = 0; k < items.length;) {
    const text = items[k].trim().replace(/^(\d+\.|-) /, '');
    const children = [];
    k++;
    while (k < items.length && indent(items[k]) > base) children.push(items[k++]);
    html.push(`<li>${inline(text)}${children.length ? list(children) : ''}</li>`);
  }
  return ordered ? `<ol>${html.join('')}</ol>` : `<ul>${html.join('')}</ul>`;
}

const CSS = (m) => `
@page { size: A4; margin: 20mm 16mm 20mm 16mm;
  @top-right { content: "${m.product} · ${m.title}"; font: 8pt 'Segoe UI', Arial, sans-serif; color: #5A6878; }
  @bottom-right { content: "${m.page} " counter(page) " ${m.of} " counter(pages); font: 8pt 'Segoe UI', Arial, sans-serif; color: #5A6878; } }
@page cover { margin: 0; @top-right { content: none; } @bottom-right { content: none; } }
html { font: 10pt/1.5 'Segoe UI', Arial, sans-serif; color: #18222F; }
body { margin: 0; }
.cover { page: cover; height: 100vh; box-sizing: border-box; padding: 60mm 22mm 24mm; display: flex; flex-direction: column;
  background: linear-gradient(160deg, #1F5FC4 0%, #163F82 100%); color: #fff; break-after: page; }
.cover .product { font-size: 14pt; font-weight: 600; opacity: .85; letter-spacing: .5px; }
.cover h1 { font-size: 32pt; line-height: 1.15; margin: 10mm 0 3mm; color: #fff; border: 0; }
.cover .subtitle { font-size: 18pt; font-weight: 300; }
.cover .meta { margin-top: auto; font-size: 10.5pt; line-height: 1.8; border-top: 1px solid rgba(255,255,255,.35); padding-top: 6mm; }
h1 { display: none; }
h2 { font-size: 17pt; color: #1F5FC4; break-after: avoid; margin: 12mm 0 4mm; padding-bottom: 2mm; border-bottom: 2px solid #1F5FC4; }
h3 { font-size: 12.5pt; margin: 6mm 0 2mm; break-after: avoid; }
h4 { font-size: 11pt; margin: 4mm 0 2mm; break-after: avoid; }
/* Chapters flow on; only the TOC has its own page. A heading never ends a page: it stays with what follows. */
h2.toc-title { break-before: page; margin-top: 0; }
ol.toc { break-after: page; }
h2 + *, h3 + *, h4 + * { break-before: avoid; }
p:has(> strong:only-child) { break-after: avoid; }
p, li { orphans: 3; widows: 3; }
a { color: #1F5FC4; text-decoration: none; }
code { font: 8.5pt Consolas, 'Courier New', monospace; background: #EEF2F7; padding: 0 3px; border-radius: 3px; }
pre { background: #F4F6F9; border: 1px solid #DCE2E9; border-radius: 4px; padding: 3mm; font-size: 8.5pt; break-inside: avoid; white-space: pre; }
pre code { background: none; padding: 0; }
table { width: 100%; border-collapse: collapse; margin: 3mm 0 4mm; font-size: 8.5pt; line-height: 1.4; }
thead { display: table-header-group; }
th { background: #E8EEF6; text-align: left; font-weight: 600; }
th, td { border: 1px solid #DCE2E9; padding: 1.6mm 2mm; vertical-align: top; }
tr { break-inside: avoid; }
/* Matrices: equal columns, long codes may wrap, so no column collapses to one word per line. */
table.wide { table-layout: fixed; }
table.wide code { overflow-wrap: anywhere; }
blockquote { margin: 3mm 0; padding: 2mm 4mm; background: #F2F6FC; border-left: 3px solid #1F5FC4; break-inside: avoid; }
blockquote p { margin: 1mm 0; }
figure { margin: 4mm 0 5mm; break-inside: avoid; text-align: center; }
figure img { max-width: 100%; max-height: 150mm; border: 1px solid #DCE2E9; border-radius: 3px; }
ol.toc { list-style: none; padding: 0; margin: 2mm 0; font-size: 10.5pt; }
ol.toc li { display: flex; align-items: baseline; gap: 2mm; padding: 1.3mm 0; }
ol.toc .leader { flex: 1; border-bottom: 1px dotted #9AA6B5; }
ol.toc .pg { min-width: 8mm; text-align: right; color: #5A6878; }
figcaption { font-size: 8.5pt; color: #5A6878; font-style: italic; margin-top: 1.5mm; }
`;

const document = (m, src, inner, cover = '') => `<!doctype html><html lang="${m.lang}"><head><meta charset="utf-8">
<base href="${pathToFileURL(src).href}"><title>${m.product} · ${m.title} · ${m.subtitle}</title><style>${CSS(m)}</style></head>
<body>${cover}${inner}</body></html>`;

const cover = (m, date) => `<section class="cover"><div class="product">${m.product}</div><h1 style="display:block">${m.title}</h1>
<div class="subtitle">${m.subtitle}</div><div class="meta">${m.module}<br>${m.audience}<br>${m.version} · ${date}</div></section>`;

const toc = (m, entries) => `<h2 id="${slug(m.toc)}" class="toc-title">${m.toc}</h2><ol class="toc">${entries.map((e) =>
  `<li><a href="#${e.id}">${e.title}</a><span class="leader"></span><span class="pg">${e.page}</span></li>`).join('')}</ol>`;

function browser() {
  const found = BROWSERS.find((p) => existsSync(p));
  if (!found) throw new Error('No Chromium browser found. Set CHROME_PATH to Edge or Chrome.');
  return found;
}

function print(dir, name, html, pdf, outline = false) {
  const file = join(dir, `${name}.html`);
  writeFileSync(file, html);
  execFileSync(browser(), ['--headless', '--disable-gpu', '--no-pdf-header-footer', '--allow-file-access-from-files',
    ...(outline ? ['--generate-pdf-document-outline'] : []), `--user-data-dir=${join(dir, 'profile')}`, `--print-to-pdf=${pdf}`,
    pathToFileURL(file).href], { stdio: 'ignore', timeout: 120000 });
  return pdf;
}

const pageCount = (pdf) => (readFileSync(pdf, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

/** Page number (1-based) of every element id Chromium exported as a named destination: catalog /Dests → page object. */
function destinations(pdf) {
  const s = readFileSync(pdf, 'latin1');
  const obj = (n) => s.match(new RegExp(`(?:^|\\n)${n} 0 obj\\n([\\s\\S]*?)\\nendobj`))?.[1] ?? '';
  const catalog = s.match(/\/Type \/Catalog\s*\/Pages (\d+) 0 R\s*\/Dests (\d+) 0 R/);
  if (!catalog) throw new Error('No named destinations in the PDF');
  const order = [];
  const walk = (n) => {
    const body = obj(n);
    if (!/\/Type \/Pages/.test(body)) { order.push(n); return; }
    for (const [, kid] of body.match(/\/Kids \[([^\]]*)\]/)[1].matchAll(/(\d+) 0 R/g)) walk(kid);
  };
  walk(catalog[1]);
  const pages = {};
  for (const [, name, ref] of obj(catalog[2]).matchAll(/\/(\S+) \[(\d+) 0 R/g)) {
    // Names are URL-encoded ids written with PDF #xx escapes.
    const id = decodeURIComponent(name.replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
    pages[id] = order.indexOf(ref) + 1;
  }
  return pages;
}

export function build(lang) {
  const m = META[lang];
  const src = join(ROOT, lang, 'admin-guide.md');
  const date = new Date().toISOString().slice(0, 10);
  // The guide's own title line is replaced by the cover page, and its Markdown TOC by a TOC with page numbers.
  const chunks = markdown(readFileSync(src, 'utf8').replace(/^# .*\n+\*\*.*\n/, '')).split(/(?=<h2 )/);
  const heads = chunks.map((c) => c.match(/^<h2 id="([^"]+)">(.*?)<\/h2>/)).map((h) => h && { id: h[1], title: h[2] });
  const tocAt = heads.findIndex((h) => h?.title === m.toc);
  if (tocAt < 0) throw new Error(`TOC heading not found: ${m.toc}`);
  const entries = heads.map((h, i) => (h && i !== tocAt ? { ...h, i, page: '00' } : null)).filter(Boolean);
  mkdirSync(OUT, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), 'admin-guide-'));
  try {
    chunks[tocAt] = toc(m, entries);
    // Pass 1 prints the guide with placeholder numbers and reads where Chromium put each heading (the PDF's named
    // destinations); pass 2 prints the real numbers. The TOC keeps its height, so the second read must agree.
    const full = () => document(m, src, chunks.join('\n'), cover(m, date));
    const draft = destinations(print(dir, 'draft', full(), join(dir, 'draft.pdf')));
    for (const e of entries) e.page = draft[e.id];
    chunks[tocAt] = toc(m, entries);
    const pdf = print(dir, 'guide', full(), join(OUT, `admin-guide-${lang}.pdf`), true);
    const final = destinations(pdf);
    const off = entries.filter((e) => final[e.id] !== e.page);
    if (off.length) throw new Error(`TOC page numbers moved: ${off.map((e) => e.id).join(', ')}`);
    const total = pageCount(pdf);
    console.log(`${pdf} (${total} pages, ${Math.round(statSync(pdf).size / 1024)} KB)`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const langs = process.argv.slice(2).length ? process.argv.slice(2) : ['vi', 'en'];
  for (const lang of langs) {
    if (!META[lang]) throw new Error(`Unknown language: ${lang}`);
    build(lang);
  }
}
