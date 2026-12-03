#!/usr/bin/env node
// Joins the official scene MP4s of a topic into one video, in order, with hard cuts (every scene already opens on its full layout and
// ends on a short voice pause, so no cross-fade is added). Streams are copied — no re-encode — and the scene SRTs (VI/EN) are shifted by
// the measured start of each scene. Usage: node concat-video.mjs <topic>/scenes/final.json
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import ffprobe from 'ffprobe-static';

const cfgFile = resolve(process.argv[2] ?? '');
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
const root = resolve(dirname(cfgFile), '..');
const work = join(root, 'output', '.work', cfg.output);
mkdirSync(work, { recursive: true });
const probe = (f) => Number(execFileSync(ffprobe.path, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString());

const ms = (t) => { const [h, m, s] = t.replace(',', '.').split(':'); return Math.round((+h * 3600 + +m * 60 + +s) * 1000); };
const ts = (v) => { const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(v / 3600000))}:${p(Math.floor(v / 60000) % 60)}:${p(Math.floor(v / 1000) % 60)},${p(v % 1000, 3)}`; };

let start = 0;
const srt = { vi: [], en: [] }, rows = [];
for (const s of cfg.scenes) {
  const file = join(root, 'output', s.video), duration = probe(file);
  rows.push({ scene: s.video, start: +start.toFixed(3), duration });
  for (const lang of ['vi', 'en'])
    for (const block of readFileSync(join(root, 'subtitles', `${s.subtitles}.${lang}.srt`), 'utf8').trim().split(/\r?\n\r?\n/)) {
      const [, time, ...text] = block.split(/\r?\n/), [a, b] = time.split(' --> ').map(ms), off = Math.round(start * 1000);
      if (b / 1000 > duration) throw new Error(`${s.subtitles}.${lang}: cue ends after the scene`);
      srt[lang].push(`${srt[lang].length + 1}\n${ts(a + off)} --> ${ts(b + off)}\n${text.join('\n')}\n`);
    }
  start += duration;
}
for (const lang of ['vi', 'en']) writeFileSync(join(root, 'output', `${cfg.output}.${lang}.srt`), srt[lang].join('\n'));

const list = join(work, 'list.txt');
writeFileSync(list, cfg.scenes.map((s) => `file '${join(root, 'output', s.video).replace(/\\/g, '/')}'`).join('\n'));
const out = join(root, 'output', `${cfg.output}.mp4`);
execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.table(rows);
console.log(`${out} · ${probe(out).toFixed(2)} s (scenes ${start.toFixed(2)} s)`);
