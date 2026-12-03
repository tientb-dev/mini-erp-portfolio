# Videos

Offline tooling for product videos. Not part of the app runtime or the pnpm workspace (`docs/videos/tools` has its own
`package.json`: ffmpeg-static, ffprobe-static, playwright-core driving the local Edge/Chrome).

```
docs/videos/
  tools/                  capture.mjs · build-video.mjs · concat-video.mjs · prepare-test-data.mjs · lib/session.mjs
                          capture-07.mjs · prepare-07-data.mjs (scene 07: real transactions on Test)
                          templates/motion.css + fonts/ (Be Vietnam Pro, OFL) — shared motion-graphics style
                          templates/art.js — flat people (data-person="hair,prop[,glasses]") and icons (data-icon="…")
  authorization/
    script/               <scene>.vi.md / .en.md — narration and shot list
    references/           BA-approved design references (input only, never used as footage)
    scenes/               <scene>/*.html (motion-graphics pages) · <scene>.json (shots to capture) · <scene>.timeline.json (edit) · <scene>.cues.json (subtitle timing)
                          test-dataset.json (Test data needed for filming)
    source/audio/vi/      original voice files from BA — read only, never re-encoded in place
    source/brand/         Mini ERP mark (copy of apps/web/public/brand/mini-erp-mark.svg)
    source/footage/       captured UI stills, 3840×2160 (1920×1080 @2×), EN UI
    subtitles/            <scene>.vi.srt / .en.srt (generated from cues)
    output/               <scene>.mp4 — 1920×1080, 30 fps, H.264 + AAC, EN subtitles burned in
```

## Build a scene

Filming uses the **Test** environment only (`mini_erp_test`); the tools refuse the Dev API port.

```bash
# 1. Test API + web on spare ports (repo root)
DATABASE_URL=<TEST_DATABASE_URL> API_PORT=3101 CORS_ORIGIN=http://localhost:5191 npx ts-node apps/api/src/main.ts
VITE_API_BASE_URL=http://localhost:3101 npx vite apps/web --port 5191
# 2. tools
cd docs/videos/tools && npm install
node prepare-test-data.mjs ../authorization/scenes/test-dataset.json   # idempotent, create-only (org units, job titles, employees, sample roles)
node capture.mjs ../authorization/scenes/01-intro.json
node build-video.mjs ../authorization/scenes/01-intro.timeline.json
```

Subtitle cues are cut at the pauses of the original audio (`ffmpeg -af silencedetect=noise=-35dB:d=0.25`).
Timeline segments: `card` (title / tag, rendered from HTML), `motion` (an HTML page under `scenes/<scene>/` whose CSS
animations are seeked frame by frame), `image` (captured UI still, optional `overlay` tag). `output` names the MP4.

## Voice

Official voice from AO4.2b: **ElevenLabs · Mark** (VI), files `source/audio/vi/ElevenLabs_Mark_<scene>.mp3` — use it for
every new scene (05 audio is already in place). The earlier MiniMax Serene files, `<scene>.minimax.{timeline,cues}.json`,
`subtitles/<scene>.minimax.*.srt` and the earlier MP4s in `output/` are kept for comparison only.
Scenes 01–04 were re-timed to Mark without editing the motion pages: a motion segment may carry
`warp: [[segment s, page s], …]` (piecewise linear), which maps video time to the page's original animation time.
New scenes time `--d` straight from the Mark audio and need no `warp`. Outputs: `output/<scene>-elevenlabs-mark.mp4`.

## Final video — Authorization (AO4.3)

**Official:** `authorization/output/mini-erp-authorization.mp4` (378.97 s ≈ 6:19, 1920×1080, 30 fps, H.264 High + AAC mono,
EN subtitles burned in) with `mini-erp-authorization.vi.srt` / `.en.srt` (94 cues each, on the final timeline).

| # | Scene (official file in `output/`) | Duration | Starts at |
|---|---|---|---|
| 1 | `01-intro-elevenlabs-mark.mp4` | 21.18 s | 0:00.00 |
| 2 | `02-organization-elevenlabs-mark.mp4` | 36.80 s | 0:21.18 |
| 3 | `03-roles-data-scope-elevenlabs-mark.mp4` | 60.83 s | 0:57.98 |
| 4 | `04-user-assignments-elevenlabs-mark.mp4` | 38.63 s | 1:58.81 |
| 5 | `05-effective-access-v2.mp4` | 54.40 s | 2:37.45 |
| 6 | `06-workflow-configuration-v2.mp4` | 51.00 s | 3:31.85 |
| 7 | `07-business-scenario-v2.mp4` | 116.10 s | 4:22.85 |

Every other MP4 in `output/` (`01-intro.mp4`, `-v2/-v3/-v4`, MiniMax-voice builds, `05-effective-access.mp4`,
`06-workflow-configuration.mp4`, `07-business-scenario.mp4` v1, …) is an earlier version kept for comparison only.

Rebuild (after any scene rebuild):
```bash
cd docs/videos/tools
node concat-video.mjs ../authorization/scenes/final.json
```
`scenes/final.json` lists the scenes in order with their subtitle names. Scenes are joined with hard cuts and stream copy (no re-encode):
each scene already opens on its full layout and ends on a short voice pause, and adjacent scenes 01→02 and 05→06 continue on the same
screen, so no cross-fade is added. SRTs are shifted by the measured start of each scene. Voice loudness per scene −16.4 … −17.6 LUFS
(final −16.9 LUFS), left as built.

Scene 07 is filmed on real Test data created through the UI by the real accounts (minh.anh / sales-head / purchaser):
contract SC-2026-000001, PR-2026-000001 — see `authorization/scenes/07-business-scenario.data.md`
(re-capture: `tools/prepare-07-data.mjs`, `tools/capture-07.mjs`). Scenes 02–06 use `scenes/test-dataset.json`.

## Visual guideline

**Pick the visual by what the voice does**

| Voice | Visual |
|---|---|
| States a problem | Own illustration (motion page): people, documents, states — no product UI |
| Explains a concept | Simple diagram that builds up as the words are spoken |
| Introduces a feature | Real product UI (EN), captured on Test |
| Shows how it works | Real interaction footage, no login / loading / idle moves |

Visuals explain what is said, not just echo a keyword. Never show capabilities the product does not have.

**Look**
- Enterprise and minimal. Page background `body.soft` (soft blue gradient), white cards (radius 20–26, light shadow),
  primary `#1F5FC4`, pale blue fills `#DCE7F8` / `#E3ECFA`, success `#15803D`, muted grey `#9AA5B4`.
  Font Be Vietnam Pro (the app theme). All on-screen text in EN.
- Page layout: brand line (official Mini ERP mark + name, top 38 px) → one headline (76 px, 700; the key half in
  `<em>` blue or underlined) → one diagram. Body labels ≥ 34 px.
- People are the shared flat figures from `art.js` (blue clothing, light-blue disc behind); actions are pills with a
  line icon (Create = document +, Approve = check circle, Receive = PR in-tray, not a parcel: no warehouse meaning).
- Everything stays above y = 860: the bottom 220 px are the subtitle safe area.
- Title card: Mini ERP mark + name + video title; voice starts ~0.4 s in, over the title.

**Motion**
- The full layout is on screen from the first frame of the segment: never a lone headline waiting for content.
- Animate only meaning: highlight the element the voice is naming (`.flash` with `--d` in / `--o` out, seconds
  from the segment start; omit `--o` to keep it). Typical highlight = blue ring on the card + filled blue pill +
  blue disc. A final summary state may highlight everything at once and emphasise the result (`.glow`, `.draw` on
  connectors) — then hold it ≥ 1 s.
- **Hierarchy** (Organization v2): one colour per level (L1 blue, L2 teal, L3 amber); a parent stays highlighted while its
  children light up, and parent→child connectors (`.draw`) follow the real tree rows / nodes.
- **Permission vs Data scope** (scene 03+): Permission = `#1F5FC4` (blue ring / filled pill), Data scope = `#15803D` on
  `#E8F5EC` (green ring / pill), neutral and out-of-scope = `#64748B` / grey with a minus mark; in-scope results are green
  with a tick. No lime or bright teal for Data scope. Exception: the "Flexible data scopes" groups keep the reference
  colours (person-based blue, organization-based green, enterprise-wide neutral).
- On real UI, link each pair: blue box on the permission, green box on its scope chip, joined by a blue→green line — show
  the relation, not just a circled area. Labels next to the UI are white notes with a blue/green left bar (`ui.css`).
- Time `--d` from the audio's silence map to the word that names the element.
- No zoom/pan on stills (`zoompan` judders), no decorative effects, no background music. Cross-fades 0.25 s.
- 1920×1080, 30 fps constant frame rate.

**Subtitles** (burned-in language; SRT VI/EN shipped alongside)
- One background per cue, hugging the text (max 1320 px), height by line count, max two lines split by meaning.
- 38 px, weight 500, white, centered; background `#172033` at 78 %, padding 12 × 24 px, radius 8 px; bottom edge
  40 px above the frame bottom.
