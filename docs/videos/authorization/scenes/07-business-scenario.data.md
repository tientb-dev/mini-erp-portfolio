# 07 · Business scenario — Test data and accounts (AO4.2b.6)

Environment: **Test only** (`mini_erp_test`, API 3101 / web 5191). No DB reset; Dev/UAT untouched; no role, permission or workflow change.

## Accounts that performed the business actions (real UI, own session)

| Role in scenario | Account | Employee | Roles | Action on film |
|---|---|---|---|---|
| Sales | `minh.anh` | E1001 · Nguyen Minh Anh | SALES, SALES_MANAGER | Create + activate contract, create + submit PR |
| Sales approver | `sales-head` | SALES_HEAD · Trưởng bộ phận Sales | SALES_HEAD | Approve PR (only member of *PR approval – Sales route*) |
| Purchasing | `purchaser` | PURCHASING · Nhân viên mua hàng | PURCHASING | Receive PR (only member of *PR receiving*) |

Responsible PM on the contract: `pm` · Quản lý dự án (PM) (member of *SC responsible PM* via role PM). ADMIN only created catalog data.

Credentials: minh.anh was re-issued by admin reset + first sign-in change (BA approved, 03/12/2026); the new password is kept outside
the repo. sales-head / purchaser use the existing Test fixture password (BA approved); passwords never appear in the repo, logs or footage
(sessions are injected tokens, no login screen is filmed).

## Documents (created through the UI)

| Document | Status | Detail |
|---|---|---|
| Sales contract **SC-2026-000001** | Active | No. HD-ANP-2026-118 · An Phat Engineering JSC · Sales minh.anh · PM pm · 3 lines · file `HD-ANP-2026-118-signed.pdf` (fictitious sample) |
| Purchase requisition **PR-2026-000001** | Done | Sales goods · creator route SALES · 3 lines, each linked to its contract line (R760 ×4 → line 1, ME5024 ×2 → line 2, S5248F ×2 → line 3) · 2,096,000,000 VND |

PR history (real): Submitted — Nguyen Minh Anh (16:29) → Approved — Trưởng bộ phận Sales (16:38) → Received — Nhân viên mua hàng (16:39), 03/12/2026.

## Catalog data created (admin API, `tools/prepare-07-data.mjs`, create-only)

Customer `CUS-ANP` · brand `DELL` · supplier `SUP-VTD` (mapped to DELL — PR lines require a supplier of the brand) · products
`DELL-R760`, `DELL-ME5024`, `DELL-S5248F` · dossier type `SIGNED-CONTRACT` + SALES_CONTRACT dossier configuration.

## Reproduce

```
cd docs/videos/tools
node prepare-07-data.mjs
E1001_PASSWORD_FILE=… ROLE_USERS_PASSWORD_FILE=… node capture-07.mjs contract|pr|pending|approve|receive|compare
node ../authorization/scenes/07-business-scenario/build-pages.mjs
node build-video.mjs ../authorization/scenes/07-business-scenario.timeline.json
```
`contract` / `pr` / `approve` / `receive` perform real transactions: run each once. State (contract / PR URLs) is kept in
`source/footage/07-business-scenario/run-state.json`.
