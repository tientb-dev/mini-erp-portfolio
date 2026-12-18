#!/usr/bin/env node
// Builds the real-UI pages of scene 04 (VP04 UI Context) with the Golden Reference method of scene 03
// (scenes/03-purchase-requisition/build-ui-pages.mjs): context band on top, camera framed on the area the voice names, one spotlight at a time.
// Test detail1/detail2 establish the document. Only dataset/11-po01-done shows the historical
// balance of 2 before PO 02. Keep its fixture names outside the frame throughout the move.
// Timing: silencedetect (−30 dB, 0.06 s) of the approved audio; video = audio + 0.3; --d = video − segment start.
// Usage: node build-ui-pages.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const W = 1920, H = 1080, T = { x: 40, y: 136, w: 1840, h: 712 }; // under the band (0–112), above the subtitles (≥ 860)
const R = (x0, y0, x1, y1) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
const scale = (r) => Math.min(T.w / r.w, T.h / r.h);
const cam = (r) => {
  const s = scale(r);
  const clamp = (v, size) => Math.min(0, Math.max(size - size * s, v));
  const tx = clamp(T.x + (T.w - s * r.w) / 2 - s * r.x, W), ty = clamp(T.y + (T.h - s * r.h) / 2 - s * r.y, H);
  return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s.toFixed(4)})`;
};
const css = `body{background:#F5F7FB}.cam{position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0}
.cam img{position:absolute;left:0;top:0;width:${W}px;height:${H}px;display:block}
.spot{position:absolute;border-radius:8px;box-shadow:0 0 0 2px #1F5FC4,0 0 0 4px rgba(31,95,196,.18),0 0 0 4000px rgba(15,23,42,.34)}
.band{position:absolute;left:0;top:0;width:${W}px;height:112px;background:#fff;border-bottom:1px solid #D8E0EC;box-shadow:0 8px 28px rgba(15,23,42,.10);
  display:flex;align-items:center;padding:0 56px;gap:24px;font-family:inherit}
.chip{width:64px;height:64px;border-radius:14px;background:#1F5FC4;color:#fff;display:grid;place-items:center;font-size:26px;font-weight:800;letter-spacing:1px;flex:none}
.txt{position:relative;flex:1;height:84px}
.k{font-size:26px;font-weight:600;color:#64748B;line-height:30px}
.m{position:absolute;left:0;top:34px;font-size:40px;font-weight:700;color:#0F172A;line-height:48px;white-space:nowrap}
.m em{font-style:normal;color:#1F5FC4}`;
const spot = (b, pad) => `<div class="spot" style="left:${b.x-pad}px;top:${b.y-pad}px;width:${b.w+2*pad}px;height:${b.h+2*pad}px"></div>`;
const band = (k, message) => `<div class="band"><div class="chip">${k.startsWith("Purchase requisition") ? "PR" : "PO"}</div>
<div class="txt"><div class="k">${k}</div><div class="m">${message}</div></div></div>`;

// Stagger the strip text within the pipeline dissolve so adjacent messages never overlap.
const {segments, fade} = JSON.parse(readFileSync(new URL('../04-purchase-order.timeline.json', import.meta.url)));
const ui = new Set(['a-ui-po','b-linked','c-demand','c-orders','d-ui-tracking','e-balance','f-ui-done']);
const isUI = s => ui.has(s?.motion.split('/').pop().split('.')[0]);
// Camera coordinates are CSS px on the original 1920 x 1080 viewport.
const wide = R(40,136,1880,848)
// VP05 batch 01: one frame keeps the PR node, the branch and both PO nodes together.
const demand = R(400,320,1540,715)
const allocation = demand
// VP05 batch 01: Part number to Order qty, so the Dell row, its column labels and both numbers read together.
const balance = R(420,600,1420,860)
const title = R(65,102,985,288)
const detail = '04-purchase-order/detail'
const pr = 'Purchase requisition PR-2026-000001'
const trace = '04-purchase-order/pr'
const page = (file,still,start,end,delay,duration,spots,over,{strip=0,dim=false,follow}={}) => {
  const i = segments.findIndex(s => s.motion.endsWith('/'+file+'.html'))
  const animations = []
  if (isUI(segments[i-1])) animations.push('showText .13s ease .125s both')
  // ffmpeg rounds each absolute xfade offset to a frame. Use the same clock for
  // both pages of a continuous pan, including fractional-second segment lengths.
  const frameAt = index => Math.round(30 * segments.slice(0,index).reduce((t,s)=>t+s.duration-fade,0))
  const exit = (frameAt(i+1)-frameAt(i))/30
  const panAt = exit + (follow?.offset || 0)
  if (isUI(segments[i+1])) animations.push('fadeout .12s ease '+exit+'s forwards')
  const move = (name,a,b) => '@keyframes '+name+'{from{transform:'+cam(a)+'}to{transform:'+cam(b)+'}}'
  const ease = 'cubic-bezier(.45,0,.25,1)'
  const pan = follow ? ',next '+follow.duration+'s '+ease+' '+panAt+'s forwards' : ''
  const reveal = file==='f-ui-done' ? .20 : Math.max(.04,delay+duration-.25)
  writeFileSync(new URL(file+'.html',import.meta.url),`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="../../../tools/templates/motion.css">
<style>${css}
@keyframes focusLeft {from{color:#0F172A}to{color:#1F5FC4}}
.m .ordered {animation:focusLeft .22s ease 2.42s reverse both}
.m .remaining {animation:focusLeft .22s ease 2.42s both}
@keyframes showText {from{opacity:0}to{opacity:1}}
.band > * {animation:${animations.join(',') || 'none'}}
.band {animation:showText .2s ease ${strip}s both}
${move('focus',start,end)}
${follow ? move('next',end,follow.frame) : ''}
.cam {transform:${cam(start)};animation:focus ${duration}s ${ease} ${delay}s forwards${pan}}
${dim?'':'.spot{box-shadow:0 0 0 2px #1F5FC4,0 0 0 5px #1F5FC422}'}
.mark {animation:showText .25s ease ${reveal}s both,fadeout .14s ease ${panAt}s forwards}
</style>
<!-- Generated by build-ui-pages.mjs -->
<body><div class="cam"><img src="../../source/footage/${still}.png">
<div class="mark">${spots}</div></div>
${file==='d-ui-tracking'?'<div style="position:absolute;inset:660px 0 0;background:linear-gradient(transparent,#f5f7fb 62px)"></div>':''}
${over}
</body>`)
}

page('a-ui-po',detail+'1',wide,R(253,140,1203,385),.87,.48,
  spot(R(281,318,818,377),7),
  band('Purchase order PO-2026-000001','Supplier: <em>Viet Tin Distribution</em>'),{strip:.87})
page('b-linked','03-purchase-requisition/c-pr-done',wide,R(114,635,1034,810),.22,.46,
  spot(R(277,692,682,748),7),band(pr+' · General','One requisition, <em>two linked orders</em>'),{strip:.22})
page('c-demand',trace,wide,demand,.2,.46,
  spot(R(984,335,1262,383),4),band(pr+' · Trace PR line','Dell PowerEdge R760 · <em>4 servers requested</em>'),
  {follow:{frame:allocation,duration:.71}})
// Match the pan on both sides of the dissolve so the trace tree does not double.
const orders = [463,653].map(y => 'M425 '+y+' h290 v55 h-290 Z').join(' ')
const parent = 'M978 330 h290 v58 h-290 Z' // keep the PR node lit as the anchor of the split
page('c-orders',trace,demand,allocation,0,.71,
  '<svg width="1920" height="1080" style="position:absolute"><path fill="rgba(15,23,42,.45)" fill-rule="evenodd" d="M0 0H1920V1080H0Z '+orders+' '+parent+'"/><path stroke="#1F5FC4" stroke-width="2" fill="none" d="'+orders+'"/></svg>',
  band(pr+' · Trace PR line','Dell PowerEdge R760 · <em>2 servers on each order</em>'))

const qty=spot(R(428,689,1410,776),5)
page('d-ui-tracking','dataset/11-po01-done',R(450,640,1650,828),balance,.52,.66,qty,
  band('Purchase order PO-2026-000001 · Dell PowerEdge R760',
    'First order: <em class="ordered">2 ordered</em>, <em class="remaining">2 left to order</em>'))
page('e-balance',detail+'2',wide,balance,.47,.59,qty,
  band('Purchase order PO-2026-000002 · Dell PowerEdge R760','Second order: <em>2 more ordered, 0 left to order</em>'),
  {strip:.47,dim:true,follow:{frame:title,duration:17/30,offset:-4/30}})
page('f-ui-done',detail+'2',balance,title,-4/30,17/30,
  spot(R(262,140,770,180),5),band('Purchase order PO-2026-000002','Approved and confirmed: <em>Done</em>'))
