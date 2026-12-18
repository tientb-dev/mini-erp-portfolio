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
| Explains a concept, a process model (e.g. the approval workflow) or a hand-over to the next document | Simple diagram that builds up as the words are spoken (**Explain**) |
| Introduces a feature, document data, approval, who acts, status/progress, validation/control, result, traceability | Real product UI (EN), captured on Test (**Prove**) — often right after the diagram, in the same sentence |
| Shows how it works | Real interaction footage, no login / loading / idle moves |

Visuals explain what is said, not just echo a keyword. Never show capabilities the product does not have. *Product showcase, voice-driven*: the voice decides message, order, visual type and timing; diagrams explain, real UI proves. Do not replace fitting real UI with an infographic, and do not drop an explaining diagram or place evidence where the voice says something else just to raise the UI share (skill `storytelling.md` §Voice-driven; the UI/infographic ratio is a guide, not a gate).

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
- No ffmpeg zoom/pan on stills (`zoompan` judders); camera moves on real UI use the frame-exact CSS transform of a motion page
  (Video 02: `scenes/02-sales-contract/build-ui-pages.mjs`), no decorative effects, no background music. Cross-fades 0.25 s.
- 1920×1080, 30 fps constant frame rate.

**Subtitles** (burned-in language; SRT VI/EN shipped alongside)
- One background per cue, hugging the text (max 1320 px), height by line count, max two lines split by meaning.
- 38 px, weight 500, white, centered; background `#172033` at 78 %, padding 12 × 24 px, radius 8 px; bottom edge
  40 px above the frame bottom.

## Video 02 — Procurement & Inventory Operations (`procurement-inventory/`)

Same pipeline, templates and look as Authorization; folder layout mirrors `authorization/`.

| # | Scene | Output | Status |
|---|---|---|---|
| 1 | Operations Introduction (refs 08-A, 08-B; voice `ElevenLabs_Mark_01-oparation-intro.mp3`, original file name kept) | `output/01-operations-intro.mp4` (26.83 s) | **BA accepted** (18/12/2026) — do not edit or re-render |
| 2 | Sales Contract Management (refs 09-A/B/C; voice `ElevenLabs_Mark_02-sales-contract.mp3`; real UI of SC-2026-000001) | `output/02-sales-contract.mp4` (31.80 s) | **BA accepted** (18/12/2026, after FB-01…FB-05). **BA accepted** VP05 batch 02 refinement (19/12/2026) ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/02-sales-contract-baseline.mp4`. |
| 3 | Purchase Requisition (no reference, designed in VP02; voice `ElevenLabs_Mark_03-purchase-requisition.mp3`; real UI of PR-2026-000001) | `output/03-purchase-requisition.mp4` (29.82 s) | **BA accepted** (18/12/2026, after the Evidence First revision) — **Golden Reference** for feature scenes. **BA accepted** VP05 batch 03 refinement (19/12/2026); Retrospective Refinement closed (Scenes 01–09 accepted) ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/03-purchase-requisition-baseline.mp4`. |
| 4 | Purchase Order Management | `output/04-purchase-order.mp4` (33.82 s) | Evidence First baseline accepted 18/12/2026. **BA re-accepted** after VP04 UI Context refinement (18/12/2026). **BA accepted** VP05 batch 01 refinement (19/12/2026) ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/04-purchase-order-baseline.mp4`. |
| 5 | Goods Receipt Request | `output/05-goods-receipt-request.mp4` | **BA accepted** after FB01 (28.70 s) — UI Context example. VP05 batch 02 not accepted; **BA accepted VP05 FB01** (19/12/2026; whole document at 1:1) — context-preserving UI reference with Scene 09 FB01 ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/05-goods-receipt-request-baseline.mp4`, batch 02 build `…-batch02.mp4`. |
| 6 | [Goods Receipt & Serial Numbers](procurement-inventory/script/06-goods-receipt.vi.md) | [MP4](procurement-inventory/output/06-goods-receipt.mp4) (34.30 s) | VP04, BA accepted on first review. **BA accepted** VP05 batch 01 refinement (19/12/2026) ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/06-goods-receipt-baseline.mp4`. |
| 7 | [Inventory & Stock Availability](procurement-inventory/script/07-inventory.vi.md) | [MP4](procurement-inventory/output/07-inventory.mp4) (35.90 s) | VP04, **BA accepted on first review** (18/12/2026). **BA accepted** VP05 batch 02 refinement (19/12/2026) ([review](procurement-inventory/vp05-review.vi.md)); baseline `output/.work/vp05-baseline/07-inventory-baseline.mp4`. |
| 8 | [Goods Issue Request](procurement-inventory/script/08-goods-issue-request.vi.md) | [MP4](procurement-inventory/output/08-goods-issue-request.mp4) (34.50 s) | VP04, **BA accepted FB01** (18/12/2026) — do not edit or re-render |
| 9 | [Goods Issue & Stock Allocation](procurement-inventory/script/09-goods-issue.vi.md) | [MP4](procurement-inventory/output/09-goods-issue.mp4) (36.40 s) | VP04, **BA accepted FB01** — context-preserving UI reference, do not edit or re-render |
| 10 | [End-to-End Traceability](procurement-inventory/script/10-traceability.vi.md) | [MP4](procurement-inventory/output/10-traceability.mp4) (37.40 s) | FB01 device-centric redesign, **BA accepted FB01** (19/12/2026), no further refinement — do not edit or re-render (v1 not accepted; baseline `output/.work/vp05-baseline/10-traceability-v1.mp4`). Evidence recaptured read-only as `pm` (`source/footage/10-traceability/`). |
| 11 | [Product Summary & Public Demo](procurement-inventory/script/11-product-summary.vi.md) | [MP4](procurement-inventory/output/11-product-summary.mp4) (25.60 s) | Closing scene: connected teams, Flexible · Controlled · Traceable, real-UI showcase, brand close with real QR to erp.destinylabs.io.vn (`scenes/11-product-summary/qr.svg`). **BA accepted** (19/12/2026); minor correction after acceptance: Controlled caption "Limit 4 · no over-ordering" (was "no over-receipt"), re-rendered, QR re-verified. |

Scene 03 remains the Golden Reference for storytelling. Scene 08 FB01 illustrates complex business rules. Scene 09 FB01 and Scene 05 VP05 FB01 are the references for [VP05 context-preserving UI](../../.agents/skills/mini-erp-video-production/references/ui-evidence.md#ui-context). See the [Scene 02–08 retrospective](procurement-inventory/vp05-review.vi.md) for proposed changes pending BA scope approval. See [Scene 05 storyboard](procurement-inventory/script/05-goods-receipt-request.vi.md) for the evidence map. Historical Test stills in `source/footage/dataset/` predate English display names. Check framing before reuse. Scene 03 stepper labels are small on phones (accepted).

BA decisions on scene 01: card 4 of 08-A is *Accounting* (as voiced); tagline "One customer need, many departments working together.";
title card 1.75 s. Test dataset: `procurement-inventory/scenes/test-dataset.md` (BA approved with adjustments; accepted for Video 02).

Historical BA feedback on scene 02, resolved before acceptance under the earlier guidance: FB-01 camera on real UI (full view, then zoom/pan to the area voiced) ·
FB-02 semantic highlighting ("commercial terms" = signed contract file) · FB-03 diagram accuracy (the PR is raised from the SC directly,
not from the three capabilities; reference 09-C is not followed there) · FB-04 quantities shown with their unit as in the dataset
("20 boxes", not just "20") · FB-05 connectors anchored to the real card boxes, under the cards, no border overlap
(`tools/templates/wire.js`).

**Video 02 backlog** (BA 18/12/2026; fix in the Video 02 finishing pass, not now) — scene 02: EN cue at 0:16.75–0:19.0 leaves "customer,"
alone on line 2; Items shot (~0:14.4–0:16.5) the document title touches/is cut by the top edge and the table runs to the right edge;
contract-file shot (~0:13) the highlight box has no padding around "Contract file" / "26 KB" and the field on the left is cut in half.

**Video 02 look** (on top of the shared look above): document tiles with a folded corner carry the document code (SC, PR, PO, GRR, GR,
GIR, GI); one colour family per phase — sales/purchasing blue `#1F5FC4` (border `#C9DAF4`), inbound green `#15803D` (`#BFE2CB`),
outbound amber `#C27803` (`#F2D9A8`); the platform is a dark-blue gradient pill (`#2A6DD6` → `#1A55B5`, white text) under the
departments / documents. Per-scene reference images are optional: without one the agent designs the scene itself (skill
`visual-creation.md`).

## Final video — Procurement & Inventory (Video 02)

**Official:** `procurement-inventory/output/mini-erp-procurement-inventory.mp4` (355.12 s ≈ 5:55, 63.3 MB, 1920×1080, 30 fps, H.264 High
+ AAC LC 44.1 kHz mono, EN subtitles burned in) with `mini-erp-procurement-inventory.vi.srt` / `.en.srt` (101 cues each, on the final
timeline). Status: **Accepted & Backed Up — BA Final Acceptance 19/12/2026** (realtime playback with sound and QR scan on a real phone done by BA; no further changes). Video 02 production is closed: do not edit or re-render.

Built by `node concat-video.mjs ../procurement-inventory/scenes/final.json`: the eleven official scene MP4s in `output/` (01–11, table above;
never `output/.work` baselines), hard cuts, stream copy (no re-encode: all sources share codec, profile, resolution, fps, time base and audio
format). Scene starts: 0:00.00 · 0:26.83 · 0:58.63 · 1:28.47 · 2:02.30 · 2:31.00 · 3:05.30 · 3:41.20 · 4:15.70 · 4:52.10 · 5:29.50.

Final review (19/12/2026): 10 653 frames = sum of scenes, video/audio 355.12 s; full decode without errors; no black frames (blackdetect 0.1 s),
no silence > 1.5 s; −17.1 LUFS integrated, LRA 2.4 LU, true peak −0.4 dBFS (no clipping); SRT VI/EN without overlaps, ≤ 2 lines; frames on
both sides of all ten cuts checked; QR on the last frame decodes to https://erp.destinylabs.io.vn. Not checked: realtime playback with
sound, scanning the QR from a screen with a real phone. Known: scenes 01/03/04 have ~14 ms more video than audio (kept, inaudible);
scene 10 opens on a short pop-in of its hero (accepted content). UI shows demo account names (Sales Executive, pm, warehouse, admin) only.

**Release.** SHA-256 of the three release files, the eleven scene MP4s and the eleven original voices:
`procurement-inventory/output/mini-erp-procurement-inventory.sha256` (in Git; check with `cd procurement-inventory/output && sha256sum -c mini-erp-procurement-inventory.sha256`).
MP4 `555bc14e…6a43`, VI SRT `36e4d7f7…4c74`, EN SRT `77eea7ae…f3a4`.

**Kept outside Git** (`.gitignore`, same rule as Video 01 in [ao4-closure](../runbooks/ao4-closure.md)); back up to the BA's external storage, folder
`video-02-procurement-inventory/` separate from Video 01:

| Asset | Path (under `procurement-inventory/`) | Size | Notes |
|---|---|---|---|
| Final video | `output/mini-erp-procurement-inventory.mp4` | 61 MB | release |
| Scene MP4s 01–11 | `output/0*.mp4`, `output/1*.mp4` | 61 MB | official versions (table above) |
| Original voices | `source/audio/vi/ElevenLabs_Mark_*.mp3` | 5.5 MB | cannot be regenerated identically |
| UI evidence | `source/footage/` | 27 MB | Test stills 4K; `dataset/` and scenes 04–10 tie to Test transactions that have moved on (e.g. serial states before issue, GRR/GR drafts, GI-2026-000002 pending) — cannot be recaptured identically |
| Design references | `references/` | 23 MB | BA references and golden frames |
| Comparison baselines | `output/.work/vp05-baseline/`, `output/.work/08-goods-issue-request-before-FB01/` | 53 MB + 210 MB | not regenerable; history only |

Regenerable (may be dropped, not deleted now): the rest of `output/.work/` (3.8 GB of frames and intermediate renders), `tools/node_modules/`
(`npm install`). Recording passwords stay in files outside the repo, never with the media.

**Backup (19/12/2026):** BA's backup storage, folder `mini-erp-video-backup/video-02-procurement-inventory/` (separate from Video 01) —
`release/` (MP4, SRTs, `.sha256`), `output/` (11 scene MP4s), `source/audio/vi/`, `source/footage/`, `references/`, `baselines/`
(`vp05-baseline/`, `08-goods-issue-request-before-FB01/`) and `MANIFEST.tsv` (repo path, backup path, bytes, SHA-256 per file).
1 401 files, 454 963 599 bytes (≈ 437 MB) + manifest; SHA-256 source = backup for all 1 401; release `.sha256` 25/25 OK in the repo and in the backup.
Intermediate renders and `node_modules` are not backed up (regenerable).

**Restore:** copy back by `MANIFEST.tsv` (column 2 → column 1, under `docs/videos/procurement-inventory/`): `output/*` and `release/*.mp4` → `output/`,
`source/` and `references/` 1:1, `baselines/*` → `output/.work/`; then `sha256sum -c` with the manifest or `output/mini-erp-procurement-inventory.sha256`.

**Reproduce:** restore the media above into place → `cd tools && npm install` → per scene `node build-video.mjs ../procurement-inventory/scenes/<scene>.timeline.json`
(pages generated by each `scenes/<scene>/build-*.mjs` where present) → `node concat-video.mjs ../procurement-inventory/scenes/final.json`. Storyboards and
evidence maps: `procurement-inventory/script/`; review history: `procurement-inventory/vp05-review.vi.md`.

## Video Production Quality

Design, implementation and self-review of every new scene follow the skill
[mini-erp-video-production](../../.agents/skills/mini-erp-video-production/SKILL.md) (Claude Code and Codex). The BA-agreed quality gate,
formerly *Video Production Quality Guidelines* here, is **VQ-01…VQ-13** (VQ-13 composition, polish and subtitle line breaking: BA accepted VP01.1) in the skill's
[quality-review.md §4](../../.agents/skills/mini-erp-video-production/references/quality-review.md#4-quality-gate-ba-agreed--vq).
**VP04 UI Context was accepted by BA on 18/12/2026.** The skill itself (VP01, VP01.1 independent visual creation, VP02.1 connector design, Evidence First update, **VP03 Golden Reference update**: voice-driven storytelling, Explain & Prove, UI evidence presentation, semantic synchronization, preserving accepted strengths) is BA accepted (18/12/2026); first used without a reference on Video 02 Scene 03 (VP02). It applies from Video 02 Scene 02 on; not retroactive to Authorization or Video 02 Scene 01. This README keeps the pipeline, media layout
and house style above and does not repeat the gate.
