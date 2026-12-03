#!/usr/bin/env node
// Builds one scene MP4 (1920×1080, 30 fps, H.264 + AAC) from a timeline JSON: branded cards rendered from HTML with the
// local Edge/Chrome, motion-graphics pages (HTML/CSS animations seeked frame by frame), captured UI stills shown still (no zoom/pan: zoompan rounds its crop to whole pixels, which made the
// image judder), short cross-fades, the original voice audio (read, never modified) and SRT subtitles (VI/EN written
// next to the video). The burned-in language is a fixed-size caption card, so 1- and 2-line cues share one box and position.
// Usage: node build-video.mjs <topic>/scenes/<scene>.timeline.json
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ffmpeg from 'ffmpeg-static';
import { chromium } from 'playwright-core';

const W = 1920, H = 1080, FPS = 30;
const tlFile = resolve(process.argv[2] ?? '');
const tl = JSON.parse(readFileSync(tlFile, 'utf8'));
const root = resolve(dirname(tlFile), '..');
const at = (p) => resolve(root, p);
const work = join(root, 'output', '.work', tl.id);
mkdirSync(work, { recursive: true });
const mark = readFileSync(at('source/brand/mini-erp-mark.svg'), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// --- subtitles: cue times are audio time; shift by audioOffset -----------------------------------------------------
const cues = JSON.parse(readFileSync(at(tl.cues), 'utf8'));
const ts = (s) => { const ms = Math.round(s * 1000), p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
for (const lang of ['vi', 'en']) {
  const srt = cues.cues.map((c, i) => `${i + 1}\n${ts(c.start + cues.audioOffset)} --> ${ts(c.end + cues.audioOffset)}\n${c[lang]}\n`).join('\n');
  writeFileSync(at(`subtitles/${tl.id}.${lang}.srt`), srt);
}
for (const c of cues.cues) if (c.vi.split('\n').length > 2 || c.en.split('\n').length > 2) throw new Error('a cue has more than two lines');

// --- cards (HTML → PNG) -----------------------------------------------------------------------------------------------
const fonts = [400, 500, 600, 700].map((w) => `@font-face{font-family:'Be Vietnam Pro';font-weight:${w};src:url(${
  pathToFileURL(resolve(import.meta.dirname, `templates/fonts/be-vietnam-pro-latin-${w}-normal.woff2`))})}`).join('');
const base = `<style>${fonts}*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;font-family:"Be Vietnam Pro","Segoe UI",sans-serif;color:#0F172A}</style>`;
const CARDS = {
  title: (c) => `${base}<body style="background:#F5F7FB;display:grid;place-items:center"><div style="text-align:center">
    <div style="width:160px;height:160px;margin:0 auto 40px">${mark.replace('<svg ', '<svg width="160" height="160" ')}</div>
    <div style="font-size:84px;font-weight:700;color:#1F5FC4;letter-spacing:-1px">${esc(c.title)}</div>
    <div style="width:80px;height:4px;background:#1F5FC4;margin:28px auto;border-radius:2px"></div>
    <div style="font-size:44px;font-weight:500">${esc(c.subtitle)}</div></div></body>`,
  diagram: (c) => `${base}<body style="background:#F5F7FB;display:flex;justify-content:center;padding-top:56px">
    <div style="height:fit-content;background:#fff;border-radius:16px;box-shadow:0 8px 40px rgba(15,23,42,.08);padding:24px">
    <img src="${pathToFileURL(at(c.svg))}" style="width:1300px;display:block"></div></body>`,
  // One background for the whole cue: hugs the text (max 1320 px), grows with the line count, bottom edge fixed 40 px up.
  caption: (c) => `${base}<body style="background:transparent"><div style="position:absolute;left:50%;bottom:40px;transform:translateX(-50%);
    width:max-content;max-width:1320px;padding:12px 24px;text-align:center;background:rgba(23,32,51,.78);border-radius:8px;
    color:#fff;font-size:38px;font-weight:500;line-height:1.35">${c.text.split('\n').map(esc).join('<br>')}</div></body>`,
  tag: (c) => `${base}<body style="background:transparent"><div style="position:absolute;${c.position === 'top-right' ? 'right:72px;top:150px' : 'left:96px;top:880px'};display:flex;align-items:center;gap:18px;
    background:rgba(255,255,255,.96);border-left:8px solid #1F5FC4;border-radius:10px;padding:20px 32px;box-shadow:0 10px 30px rgba(15,23,42,.18)">
    ${mark.replace('<svg ', '<svg width="44" height="44" ')}<span style="font-size:40px;font-weight:600">${esc(c.text)}</span></div></body>`,
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const renderCard = async (c, name) => {
  const file = join(work, `${name}.html`), png = join(work, `${name}.png`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8">${CARDS[c.card](c)}`);
  await page.goto(pathToFileURL(file).href); await page.waitForLoadState('networkidle');
  await page.screenshot({ path: png, omitBackground: true });
  return png;
};
// Motion graphics: an HTML page whose CSS animations are paused and seeked to every frame, so motion is frame-exact.
const renderMotion = async (s, name) => {
  const dir = join(work, name);
  mkdirSync(dir, { recursive: true });
  await page.goto(pathToFileURL(at(s.motion)).href); await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready.then(() => document.getAnimations().forEach((a) => a.pause())));
  // Optional `warp` [[segment s, page s], …] re-times a page to a new voice without editing it (piecewise linear).
  const t = (x, w = s.warp) => { if (!w) return x; const j = w.findIndex(([a]) => a >= x), i = j < 1 ? (j ? w.length - 1 : 1) : j;
    const [a, b] = w[i - 1], [c, d] = w[i]; return Math.max(0, b + ((d - b) * (x - a)) / (c - a)); };
  for (let k = 0; k < Math.round(s.duration * FPS); k++) {
    await page.evaluate((ms) => document.getAnimations().forEach((a) => { a.currentTime = ms; }), t(k / FPS) * 1000);
    await page.screenshot({ path: join(dir, `${String(k).padStart(4, '0')}.png`) });
  }
  return join(dir, '%04d.png');
};
const inputs = [];
try {
  for (const [i, s] of tl.segments.entries()) {
    s.src = s.motion ? await renderMotion(s, `seg${i}`) : s.card ? await renderCard(s, `seg${i}`) : at(s.image);
    if (s.overlay) s.overlay.src = await renderCard(s.overlay, `seg${i}-overlay`);
  }
  for (const [i, c] of cues.cues.entries()) c.src = await renderCard({ card: 'caption', text: c[tl.burnSubtitles] }, `cap${i}`);
} finally { await browser.close(); }

// --- ffmpeg graph -----------------------------------------------------------------------------------------------------
const args = ['-y', '-hide_banner', '-loglevel', 'error'];
const f = [];
const still = (src, duration) => { args.push('-loop', '1', '-framerate', String(FPS), '-t', String(duration), '-i', src); return inputs.push(src) - 1; };
let start = 0, last = '';
for (const [i, s] of tl.segments.entries()) {
  const k = s.motion ? (args.push('-framerate', String(FPS), '-i', s.src), inputs.push(s.src) - 1) : still(s.src, s.duration);
  f.push(`[${k}:v]scale=${W}:${H}:flags=lanczos,format=yuv420p,setsar=1[v${i}]`);
  let label = `v${i}`;
  if (s.overlay) {
    const o = s.overlay, to = Math.min(o.to, s.duration);
    f.push(`[${still(o.src, s.duration)}:v]format=rgba,fade=in:st=${o.from}:d=0.25:alpha=1,fade=out:st=${to - 0.25}:d=0.25:alpha=1[o${i}]`,
      `[v${i}][o${i}]overlay=0:0:format=auto,format=yuv420p[vo${i}]`);
    label = `vo${i}`;
  }
  if (i === 0) last = label;
  else {
    start += tl.segments[i - 1].duration - tl.fade;
    f.push(`[${last}][${label}]xfade=transition=fade:duration=${tl.fade}:offset=${start.toFixed(3)}[x${i}]`);
    last = `x${i}`;
  }
}
const total = start + tl.segments.at(-1).duration;
for (const [i, c] of cues.cues.entries()) {
  const a = (c.start + cues.audioOffset).toFixed(3), b = (c.end + cues.audioOffset).toFixed(3);
  f.push(`[${last}][${still(c.src, total)}:v]overlay=0:0:format=auto:enable='between(t,${a},${b})'[c${i}]`);
  last = `c${i}`;
}
f.push(`[${last}]format=yuv420p[vout]`);
args.push('-i', at(tl.audio));
f.push(`[${inputs.length}:a]adelay=${Math.round(cues.audioOffset * 1000)}:all=1,apad,atrim=0:${total.toFixed(3)}[aout]`);
const out = join(root, 'output', `${tl.output ?? tl.id}.mp4`);
args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-r', String(FPS), '-fps_mode', 'cfr', '-c:v', 'libx264',
  '-preset', 'slow', '-tune', 'stillimage', '-crf', '18', '-g', String(FPS * 2), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
  '-movflags', '+faststart', '-t', total.toFixed(3), out);
execFileSync(ffmpeg, args, { stdio: 'inherit' });
console.log(`${relative(process.cwd(), out)} · ${total.toFixed(2)} s`);
