// One-off AO4.2b: retime MiniMax timelines/cues onto ElevenLabs Mark audio via piecewise-linear anchors (old audio s → new audio s).
// Writes <id>.minimax.{timeline,cues}.json (frozen copies) and rewrites <id>.{timeline,cues}.json for Mark.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
// [old, new] pairs: cue-boundary pause edges + matched in-sentence pauses + speech start/end (silencedetect maps, see report).
const A = {
  '01-intro': [[0,0.08],[0.77,0.66],[1.13,1.05],[4.39,4.13],[4.89,4.65],[8.21,7.72],[8.52,8.10],[11.54,10.80],[12.11,11.68],[16.06,16.10],[16.42,16.40],[16.92,16.92],[17.22,17.17],[17.97,17.98],[18.24,18.30],[20.27,19.75]],
  '02-organization': [[0,0.07],[3.34,2.82],[3.90,3.81],[6.77,6.71],[7.20,6.90],[10.27,9.71],[10.82,10.55],[14.51,14.14],[14.79,14.32],[16.31,15.79],[16.75,16.59],[19.34,19.00],[19.98,19.76],[23.90,23.56],[24.41,24.26],[24.81,24.67],[25.23,24.94],[26.62,26.24],[26.92,26.52],[29.39,29.08],[29.93,30.00],[32.07,32.22],[32.38,32.32],[36.40,36.29]],
  '03-roles-data-scope': [[0.19,0.07],[1.54,1.27],[1.97,1.56],[5.87,5.58],[6.36,6.15],[8.07,8.02],[8.44,8.15],[9.51,9.45],[9.91,9.74],[10.88,10.67],[11.15,10.89],[12.30,11.85],[12.78,12.48],[16.90,16.88],[17.19,16.98],[18.61,18.17],[19.17,18.94],[22.76,22.67],[23.30,23.27],[24.12,24.04],[24.43,24.32],[26.88,26.88],[27.18,27.19],[31.35,31.28],[31.86,32.04],[32.21,32.39],[32.54,32.69],[35.13,35.47],[35.58,35.85],[38.28,38.83],[38.55,38.96],[39.50,39.99],[40.05,40.80],[43.67,44.57],[44.17,45.20],[46.55,47.60],[47.03,47.95],[49.95,50.66],[50.49,51.31],[51.39,52.21],[51.67,52.49],[54.68,55.80],[54.97,56.11],[58.15,59.37]],
  '04-user-assignments': [[0.2,0.06],[2.83,2.79],[3.20,2.94],[5.69,5.44],[6.22,6.12],[7.28,7.13],[7.67,7.53],[9.51,9.36],[9.86,9.72],[12.01,12.09],[12.53,13.00],[15.74,16.28],[16.06,16.76],[18.53,18.97],[19.00,19.96],[20.07,21.08],[20.39,21.31],[23.26,24.44],[23.58,24.92],[24.92,26.39],[25.47,27.14],[26.65,28.32],[26.93,28.64],[31.45,32.78],[32.01,33.81],[35.71,37.63]],
};
const lerp = (pts, x) => { // piecewise linear, slope 1 outside
  if (x <= pts[0][0]) return pts[0][1] + x - pts[0][0];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); }
  const [a, b] = pts.at(-1); return b + x - a;
};
const r = (x) => Math.round(x * 1000) / 1000;
for (const [id, P] of Object.entries(A)) {
  for (let i = 1; i < P.length; i++) if (!(P[i][0] > P[i - 1][0] && P[i][1] > P[i - 1][1])) throw new Error(`${id}: anchors not monotonic at ${i}`);
  const inv = P.map(([a, b]) => [b, a]);
  const tlF = `${dir}/${id}.timeline.json`, cuF = `${dir}/${id}.cues.json`;
  const tmF = `${dir}/${id}.minimax.timeline.json`, cmF = `${dir}/${id}.minimax.cues.json`;
  if (!existsSync(tmF)) { copyFileSync(tlF, tmF); copyFileSync(cuF, cmF); }
  const tl = JSON.parse(readFileSync(tmF, 'utf8')), cu = JSON.parse(readFileSync(cmF, 'utf8'));
  writeFileSync(tmF, JSON.stringify({ ...tl, cues: `scenes/${id}.minimax.cues.json` }, null, 2) + '\n');
  const off = cu.audioOffset, f = tl.fade, M = (v) => lerp(P, v - off) + off, Mi = (v) => lerp(inv, v - off) + off;
  // old segment starts, then map crossfade midpoints
  const S = [0]; tl.segments.forEach((s, i) => i && S.push(S[i - 1] + tl.segments[i - 1].duration - f));
  const n = S.length, T = S[n - 1] + tl.segments[n - 1].duration;
  const S2 = S.map((x, i) => (i ? M(x + f / 2) - f / 2 : 0)), T2 = M(T);
  const segs = tl.segments.map((s, i) => {
    const d = r((i < n - 1 ? S2[i + 1] + f : T2) - S2[i]);
    const o = { ...s, duration: d };
    if (s.motion) { // local new τ' → old τ, sampled at every anchor inside the window
      const ts = [0, d, ...P.map(([, b]) => b + off - S2[i]).filter((t) => t > 0 && t < d)].sort((a, b) => a - b);
      o.warp = ts.map((t) => [r(t), r(Mi(S2[i] + t) - S[i])]);
    }
    if (s.overlay) o.overlay = { ...s.overlay, from: r(Math.max(0, M(S[i] + s.overlay.from) - S2[i])), to: r(Math.min(d, M(S[i] + s.overlay.to) - S2[i])) };
    return o;
  });
  const audio = tl.audio.replace('MiniMax_Serene_', 'ElevenLabs_Mark_');
  writeFileSync(tlF, JSON.stringify({ ...tl, output: `${id}-elevenlabs-mark`, audio, segments: segs }, null, 2) + '\n');
  writeFileSync(cuF, JSON.stringify({ ...cu, note: cu.note + ' Retimed to ElevenLabs Mark (AO4.2b) on the new silence map.',
    cues: cu.cues.map((c) => ({ ...c, start: r(lerp(P, c.start)), end: r(lerp(P, c.end)) })) }, null, 2) + '\n');
  console.log(id, 'old', r(T), 'new', r(T2), segs.map((s, i) => `${tl.segments[i].duration}→${s.duration}`).join(' '));
}
