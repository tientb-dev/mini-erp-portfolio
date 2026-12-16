# PROD5 — PROD Readiness Review

> Checkpoint chỉ gồm discovery, audit và tài liệu. Không sửa code/cấu hình, không deploy, không kết nối VPS.
> Ngày review: 16/12/2026. Nguồn: repository (runbook PROD2/PROD4, INV5.6 §4, `deploy/`, `.github/workflows/`) và GitHub Actions.
> Runbook thực thi PROD3 (`prod3-execution.md`) là file local chưa track; review chỉ đọc file này để đối chiếu và không đưa thông tin máy chủ vào tài liệu này.

**Kết luận: CONDITIONAL GO.** Được chuyển sang bước chuẩn bị deployment, với điều kiện xử lý xong các blocker B-01…B-04 (§5) trước khi cutover.
PO đã chấp nhận kết luận này. Quyết định PO/BA ở §10, kết quả PROD5.1 ở §11. `ccf7780` không còn là SHA release cuối cùng sau khi PROD5.1 được merge.

## 1. Entry Gate

| Kiểm tra | Kết quả | Evidence |
|---|---|---|
| local `main` = `origin/main` | PASS | `git rev-parse HEAD origin/main` → cùng `ccf7780` (#74) sau `git fetch` |
| CI trên `main` | PASS | Run CI `49598271064` của `ccf7780` (push main): `completed success`. Lúc bắt đầu review run còn `in_progress`; đã kiểm lại trước khi kết thúc |
| Working tree | PASS | Chỉ hai file chưa track ngoài phạm vi: `docs/runbooks/prod3-execution.md`, `docs/screenshots/com2-3/f04-gir-to-gi-dialog-1366.png`. Không chạm |

## 2. Baseline

| Baseline | SHA | Ý nghĩa |
|---|---|---|
| Rehearsal PROD2 (local) + PROD3 (Ubuntu, cô lập) | `8905623` (#32) | Image đã nghiệm thu trong PROD3. Bootstrap PROD lần đầu và PROD UAT (R01–R15, PROD3-DEF-001) chạy trên image này |
| Image đã publish lên GHCR | `8905623`, `2811a30`, `fac8a60`, `8df89e3` | Lần chạy **Images** gần nhất: `8df89e3` (08/12). Chưa có image nào sau PROD4.1 |
| Rehearsal nâng cấp INV5.6 (container cô lập) | `a7b8ff3` (#70) | Upgrade path `8905623` → HEAD lúc đó: 21 migration, seed `--production`, smoke Outbound, rollback ([INV5.6 §4](inv5.6-outbound-integration-readiness.md#4-migration--deployment-readiness)) |
| Release đề xuất | `ccf7780` (#74, `main` hiện tại) | |
| Image đang chạy trên PROD | **NOT VERIFIED** | Repository không ghi SHA đang chạy sau PROD UAT. Phải đọc trên VPS (`docker inspect`) ở bước preflight |

## 3. Delta analysis

### 3.1 `8905623` → `ccf7780` (42 commit)

| Nhóm | Thay đổi | Ảnh hưởng triển khai |
|---|---|---|
| Migration | +22 file (45 → 67), không sửa/xóa migration cũ. `WarehouseBranchRequired` (M2d) chủ động không đăng ký → 66 đăng ký | Có migration → bắt buộc quy trình PROD2 §5 (stop api → backup → migrate). Rollback sau migration = restore |
| Seed `--production` | Thêm role `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO`, quyền xem giá, cột `branch_scoped` của nhóm ứng viên, Nhóm kho dự án `PROJECT` (INV5.1a) | Seed lại sau migrate (idempotent). Seed **không** sửa role đã có trên PROD: quyền mới của role có sẵn cấp qua UI/migration theo từng checkpoint (đã rehearsal ở INV5.6: `role_permissions` 107 → 194) |
| `deploy/compose.prod.yml`, `.env.prod.example` | Thêm biến `PUBLIC_DEMO_*` (mặc định tắt, fail closed) | `.env.prod` trên server cần bổ sung khi bật demo. Không đổi network, volume, port |
| `deploy/restore.sh` | Cho hết hạn mọi session sau restore (PROD4) | Hành vi restore đổi: sau restore mọi người đăng nhập lại. **Chưa rehearsal trên Ubuntu** |
| `deploy/*.Dockerfile`, Caddyfile, `backup.sh` | Không đổi | Kết luận PROD2/PROD3 về image, header, backup còn hiệu lực |
| `ci.yml` | Tách `api-test`, `web-test-build`, gate `test-build` giữ tên | Images vẫn kiểm `test-build` → gate còn hiệu lực |
| API mới | Public Demo (`/auth/demo-*`), provisioning script, Inventory, Outbound (GIR/GI) | Script `provision-demo.js` nằm trong image. Cần smoke mở rộng (§7) |

### 3.2 `a7b8ff3` → `ccf7780` (#71–#74)

Không có migration, không đổi `apps/api/src/database`, `deploy/`, workflow. Chủ yếu là frontend và availability backend (COM1–COM3, Pre-PROD UI). Rehearsal nâng cấp INV5.6 **về schema** vẫn hiệu lực cho release này; build/image thì phải làm lại.

## 4. Readiness matrix

### A. Release & CI

| # | Hạng mục | Kết quả | Evidence / ghi chú |
|---|---|---|---|
| A1 | CI của SHA release | PASS | Run `49598271064` `success` (§1) |
| A2 | Build + image theo SHA | NOT VERIFIED | Chưa có image `ccf7780` trên GHCR (Images chưa chạy cho SHA này) |
| A3 | Tag theo SHA, không tag trôi | PASS | `images.yml` tag `:<github.sha>`, không `latest` |
| A4 | Tái tạo release đúng SHA | PASS (có điều kiện) | `workflow_dispatch` build `github.sha` = đầu nhánh lúc bấm. Nếu `main` đã có commit mới thì image không phải `ccf7780` → R-04 |
| A5 | Migration mới kể từ rehearsal | PASS | 22 migration, đã rehearsal upgrade ở INV5.6 §4; không có migration sau `a7b8ff3` |

### B. Database

| # | Hạng mục | Kết quả | Evidence / ghi chú |
|---|---|---|---|
| B1 | Thứ tự và tương thích migration | PASS | INV5.6 §4: 21 migration chạy trên dữ liệu legacy, số liệu không đổi, reconcile rỗng. Fresh install: full API suite dựng DB từ migration + seed |
| B2 | Rollback migration | PASS (giới hạn) | `GoodsIssueCommonWorkflow` không revert khi đã có PXK → rollback = restore backup trước migrate (PROD2 §6) |
| B3 | Init/seed/master data PROD | PASS | `seed --production` không tạo master data, chứng từ hay user nào khác ngoài tài khoản ADMIN ban đầu (chỉ khi chưa có, xem §11.3); test `production-bootstrap.int.spec.ts`. *Sửa ở PROD5.1: bản đầu ghi "không tạo user" là chưa chính xác* |
| B4 | Fixture/Test data không vào PROD | PASS (PROD5.1) | Trước: `seed-grr-uat.js` có trong API image (có `assertTestDatabase` nên không chạy được trên PROD). PROD5.1 đã loại, xem §11.1 |
| B5 | Public Demo data & account | PASS (quy trình) | PROD4 §2: `provision-demo` dry run → apply, một transaction. Điều kiện trước cho Outbound (Chi nhánh, Nhóm kho, `GIR_APPROVE`/`GI_APPROVE`) theo INV5.6 §4 |
| B6 | Backup/restore | PASS (cần lặp lại một phần) | PROD3 E (Ubuntu): backup, restore, negative case thiếu file. `restore.sh` đổi sau đó (hết hạn session) → B-03 |
| B7 | Dữ liệu legacy trên PROD (lô `exchange_rate` NULL, GIR/GI, kho chưa có Chi nhánh/Nhóm kho) | NOT VERIFIED | Rehearsal dùng dữ liệu tổng hợp. Gate INV5.6 §4 bắt đọc dữ liệu PROD thật trước migrate (D2 đã được BA chấp nhận) |

### C. Deployment & Infrastructure

| # | Hạng mục | Kết quả | Evidence / ghi chú |
|---|---|---|---|
| C1 | Compose: network, volume, không publish port | PASS | `compose.prod.yml`: `db` chỉ ở `internal` (`internal: true`); `api`/`web` vào `edge` qua alias |
| C2 | Biến môi trường bắt buộc | PASS | `:?` cho `IMAGE_TAG`, `POSTGRES_*`, `JWT_ACCESS_SECRET`, `TRUST_PROXY`; API tự từ chối cấu hình sai (`productionConfigErrors`) |
| C3 | Caddy, HTTPS, reverse proxy, header | PASS (lịch sử) | `Caddyfile.erp.example` không đổi từ `8905623`; PROD3 G kiểm HSTS/CSP/nosniff. Gateway chung đang chạy: NOT VERIFIED trong checkpoint này |
| C4 | DB/API không lộ ra ngoài | PASS | Không có `ports:`; chỉ gateway giữ 80/443 |
| C5 | Health check, restart, logging | PASS | Healthcheck `db` + `api` (image), `restart: unless-stopped`, `json-file` 3×10 MB, `stop_grace_period` 20 s |
| C6 | Tài nguyên VPS dùng chung với AI Job Hunter (2 vCPU, 2 GB RAM, 2 GB swap, 60 GB) | **NOT VERIFIED** | Số liệu đo có trong repo là **local**: api 104–158 MiB, db 38–72 MiB, web 10–15 MiB. Chưa có số đo trên VPS, chưa có `mem_limit` (PROD2 §9 để lại cho PROD3 H, kết quả không được ghi vào repo). Inventory/Outbound và PXK 3.000 SN làm tăng tải → R-02 |
| C7 | Thông số VPS (Lightsail Ubuntu, domain `erp.`/`jobs.destinylabs.io.vn`, Caddy chung) | Giả định khớp tài liệu | Topology và domain khớp PROD2 §1 và PROD3. Cấu hình phần cứng chỉ có trong brief, repo không ghi → chưa xác minh |

### D. Security

| # | Hạng mục | Kết quả | Evidence / ghi chú |
|---|---|---|---|
| D1 | Secrets | PASS | Chỉ trong `.env.prod` (600) trên server; `.dockerignore` loại `.env*`, `docs`, `.git`; example không chứa giá trị |
| D2 | AuthN/AuthZ, Public Demo | PASS | PROD4 §1; `public-demo.int.spec.ts` khóa danh sách route ghi không gắn permission; demo bị chặn quyền quản trị |
| D3 | Rate limit, giới hạn tài nguyên demo | PASS | Login, demo login/ghi theo IP, 2 MiB/file, 100 MiB/tài khoản. In-memory, reset khi restart (đã chấp nhận) |
| D4 | Debug/test config trên PROD | PASS | Swagger, CORS tắt khi production; API từ chối khởi động nếu có `TEST_DATABASE_URL` |
| D5 | Lộ thông tin qua repo/image/log | PASS | Image: xem B4. Repo: `prod3-execution.md` chứa địa chỉ VPS, được giữ untracked (R-03, PO quyết định). Log: runbook chỉ in tên biến |

### E. Operations

| # | Hạng mục | Kết quả | Evidence / ghi chú |
|---|---|---|---|
| E1 | Trình tự deployment | PASS | PROD2 §5 + INV5.6 §4 "Thứ tự triển khai Outbound" |
| E2 | Backup trước deploy, rollback | PASS | PROD2 §6–8; rollback sau migration = restore, mất dữ liệu sau backup |
| E3 | Điều kiện GO/NO-GO | FAIL → bổ sung tại §8 | Runbook hiện có chỉ có "Dừng nếu" theo từng bước, chưa có danh sách GO/NO-GO cho release nâng cấp |
| E4 | Smoke sau deploy | PASS (cần mở rộng) | PROD2 §5 chỉ có procurement + dossier. Bổ sung Inventory/Outbound/Public Demo tại §7 |
| E5 | Monitoring, sự cố | PASS (tối thiểu) | `erp logs`, healthcheck, backup log. Không có cảnh báo chủ động → R-05 |
| E6 | Bảo vệ AI Job Hunter | PASS (quy trình) | ERP chạy project/network riêng, chỉ dùng chung gateway và `edge`. Deploy ERP không restart gateway. Cập nhật Caddyfile gateway (không cần cho release này) theo PROD3 "Vận hành sau go-live" |

## 5. Blocker trước PROD

| ID | Blocker | Hành động | Phạm vi |
|---|---|---|---|
| B-01 | Chưa có image cho SHA release (CI đã PASS) | Chạy **Images** khi `main` vẫn ở `ccf7780` → ghi lại hai digest | Vận hành GitHub, không sửa code |
| B-02 | SHA đang chạy và dữ liệu PROD hiện tại chưa được xác minh | Preflight chỉ đọc trên VPS: image đang chạy, bảng `migrations`, gate dữ liệu INV5.6 §4 (GIR/GI, kho thiếu Chi nhánh/Nhóm kho, ĐNNK/PNK mở, lô `exchange_rate` NULL) | Người vận hành chạy, gửi kết quả cho BA |
| B-04 | Runbook nâng cấp (PROD2 §5, INV5.6 §4) yêu cầu `seed.js --production` nhưng không ghi rằng seed **bắt buộc** `SEED_ADMIN_USERNAME`/`SEED_ADMIN_PASSWORD` (`env()` trong `seed.ts` báo lỗi khi thiếu). *Đính chính PROD5.1:* seed chỉ tạo thêm ADMIN khi **cả** username **và** mã NV (`SEED_ADMIN_EMPLOYEE_CODE`, mặc định `ADMIN`) đều chưa có; bản đầu ghi "username khác là tạo thêm" là rộng hơn thực tế (§11.3) | PROD5.1 bổ sung PROD2 §5. Không sửa code | Tài liệu runbook |
| B-03 | `restore.sh` đã đổi sau rehearsal Ubuntu | Lặp lại PROD3 E (backup → restore → negative → re-restore) với image `ccf7780` trên project cô lập, thêm kiểm session `= 0` (PROD4 §4) | Rehearsal cô lập, không đụng `mini-erp`/Job Hunter |

## 6. Non-blocking risks và quyết định cần PO/BA

| ID | Rủi ro | Đề xuất | Cần quyết định |
|---|---|---|---|
| R-01 | `seed-grr-uat.js` có trong API image (có guard DB Test) | Checkpoint riêng: thêm `database/seed-grr-uat.*` vào danh sách xóa của `api.Dockerfile`, sửa PROD2 §3. Nếu để sau, release này vẫn an toàn | PO: sửa trước release (cần CI + build lại) hay chấp nhận cho release này |
| R-02 | RAM 2 GB dùng chung, chưa có số đo VPS và `mem_limit` | Đo `free -m`, `docker stats` trước và sau deploy; ngưỡng tạm: tổng ERP > 600 MiB hoặc dùng swap liên tục → xem xét `mem_limit` (checkpoint cấu hình riêng) | PO: chấp nhận chạy không `mem_limit` ở release này |
| R-03 | `prod3-execution.md` (untracked) chứa địa chỉ VPS | Giữ untracked hoặc thay bằng placeholder trước khi commit | PO |
| R-04 | Images build đầu nhánh lúc dispatch, không chọn SHA | Không merge vào `main` giữa B-01 và build; đối chiếu tag = `ccf7780` | — |
| R-05 | Không có cảnh báo chủ động (uptime, disk, backup fail) | Sau go-live: kiểm tra định kỳ `backups/backup.log`, `df -h`, health | PO: có cần uptime monitor ngoài không |
| R-06 | Rollback sau migration làm mất dữ liệu phát sinh sau backup | Deploy trong khung ít dùng, tắt Public Demo trong lúc deploy | — |
| R-07 | Public Demo trên VPS chung: dữ liệu dùng chung, rate limit theo IP | Đã chấp nhận ở PROD4 §5 | Thời điểm bật demo sau deploy (sau smoke) |

## 7. Verification

**Tái sử dụng (không chạy lại):** full regression API/Web và build (CI trên từng PR); rehearsal upgrade 21 migration + seed + smoke Outbound + rollback (INV5.6 §4); test production bootstrap, Public Demo, provision-demo; BA UAT INV5.6, COM1–COM3, Pre-PROD UI; header bảo mật và cấu trúc gateway (PROD3, file cấu hình không đổi).

**Bắt buộc làm lại:**

1. Image `ccf7780` trên GHCR, ghi digest (B-01). CI đã PASS.
2. Preflight chỉ đọc PROD (B-02).
3. Rehearsal backup/restore với `restore.sh` hiện tại (B-03).
4. Sau deploy, smoke trên PROD: `/api/health` 200; đăng nhập admin; HĐ → PR → PO; ĐNNK → PNK (một dòng); ĐNXK → PXK với lô/SN; tải file hồ sơ; Tồn kho có/không có giá theo vai trò; header bảo mật; `free -m`, `docker stats`; `https://jobs.destinylabs.io.vn/` vẫn 200.
5. Nếu bật Public Demo: `provision-demo` dry run → apply, `GET /api/auth/demo-accounts`, chọn thử từng vai trò (PROD4 §3).

## 8. GO / NO-GO cho cutover

**GO khi đủ cả:** B-01…B-04 PASS; gate dữ liệu INV5.6 §4 không có khác biệt (hoặc đã được BA quyết định); backup trước migrate `exit=0` và checksum OK; có bản sao backup ngoài VPS; PO chốt R-01, R-02.

**NO-GO / dừng và rollback khi:** migrate lỗi; health không 200 sau 2 phút; smoke procurement hoặc Outbound fail; Job Hunter không trả 200; RAM hết, OOM kill hoặc swap đầy. Rollback theo PROD2 §6 (đã migrate → restore backup vừa tạo).

## 9. Bước tiếp theo

1. PO/BA review báo cáo, chốt R-01…R-03, R-05.
2. Chạy Images cho `ccf7780` (CI đã PASS), ghi digest.
3. Rehearsal B-03 và preflight B-02 (người vận hành chạy, gửi output).
4. Lập runbook thực thi release, gồm cách chạy seed của B-04 (dựa trên PROD2 §5, INV5.6 §4 và §7–8 ở trên) → BA duyệt → deploy.

Trình tự chính thức (PO, PROD5.1) thay cho danh sách trên:

1. PROD5.1 — Readiness Closure & Release Hardening.
2. BA acceptance, commit, PR, CI, merge, sync `main`.
3. Release Freeze: chốt SHA release cuối cùng.
4. PROD Preflight, chỉ đọc (B-02, đo tài nguyên cho R-02).
5. Build Release Images đúng SHA, ghi digest API/Web (B-01).
6. Backup/Restore Rehearsal (B-03, tiêu chí §11.4).
7. Final Deployment Runbook và PO GO/NO-GO.
8. PROD Deployment.
9. PROD Smoke Test (§7 mục 4).
10. Public Demo activation (chỉ sau smoke PASS, R-07).

## 10. Quyết định PO/BA (PROD5.1)

| ID | Quyết định |
|---|---|
| R-01 | Loại fixture/Test data script khỏi production image trước release |
| R-02 | Chưa đặt `mem_limit`. Đo tài nguyên thực tế trên VPS ở PROD Preflight rồi quyết định |
| R-03 | Giữ `prod3-execution.md` untracked. Không đưa thông tin VPS vào Git |
| R-05 | Active monitoring chuyển backlog sau go-live |
| R-07 | Chỉ bật Public Demo sau khi smoke test PROD PASS |

## 11. PROD5.1 — Readiness Closure & Release Hardening

Branch `feat/prod5-release-hardening` từ `main` `ccf7780`. Không kết nối VPS, không chạy migration trên Dev/PROD.

### 11.1 R-01 — Production image hygiene

Kiểm kê `apps/api/src` (không tính `*.spec.ts`): fixture/test là `database/test-fixture.ts`, `seed-demo.ts`, `seed-catalog.ts`,
`seed-grr-uat.ts`, `test-db.ts`, `test-global-setup.ts`, `test-global-teardown.ts`, `test-utils.ts`, `oa3-test-locks.ts`;
`database/scripts/*.sql` không được `tsc` biên dịch nên không vào `dist`. `api.Dockerfile` đổi danh sách xóa
`seed-demo.* seed-catalog.*` thành mẫu `database/seed-*.*` (giữ `seed.js`), quy ước đặt tên ghi ở PROD2 §3.

Build local `docker build -f deploy/api.Dockerfile`, kiểm `dist` trong image:

| | Trước (`ccf7780`) | Sau (PROD5.1) |
|---|---|---|
| File `.js` trong `dist` | 156 | 155 |
| Fixture/test/spec/`.sql` | `database/seed-grr-uat.js` | không có |
| Script `database/` | `migrate`, `seed`, `provision-demo`, `seed-grr-uat` | `migrate`, `seed`, `provision-demo` |
| Migration `.js` | 67 | 67 |

### 11.2 Migration baseline

| Chỉ số | Giá trị | Evidence |
|---|---|---|
| File migration ở HEAD | 67 | `apps/api/src/database/migrations`, image có 67 `.js` |
| Đăng ký trong `data-source.ts` | 66 | Mảng `migrations` |
| Không đăng ký | 1: `WarehouseBranchRequired1735516800000` (M2c+M2d) | [INV2.1](inv2.1-branch-warehouse.md): bắt `warehouses.branch_id NOT NULL`, dừng nếu còn kho chưa có Chi nhánh. Để dành bản phát hành sau, khi Admin đã gán Chi nhánh cho mọi kho; test gọi class trực tiếp (I-MG-01) |
| Đã chạy ở baseline rehearsal `8905623` | 45 | `data-source.ts` tại `8905623` (cũng là `2811a30`) |
| Mới phải chạy nếu PROD đúng `8905623` | 21 | 22 file mới trừ `WarehouseBranchRequired`; khớp INV5.6 §4 |
| Kỳ vọng sau nâng cấp | 66 dòng trong bảng `migrations` | Fresh DB với image PROD5.1: `migrate.js` → 66 |

Nếu PROD đang chạy image `fac8a60` hoặc `8df89e3` (46 đăng ký, đã có `PublicDemoSession`), số mới là 20; đích vẫn là 66.
B-02 phải đọc bảng `migrations` để biết số thật. Số dòng khác 45/46, hoặc có tên không nằm trong 66 tên đăng ký → dừng, báo BA.

### 11.3 B-04 — Seed `--production` khi nâng cấp

Hành vi theo `seed.ts` (không đổi code): mọi `INSERT` là `ON CONFLICT DO NOTHING`. Role chỉ nhận quyền khi vừa được tạo,
role có sẵn giữ nguyên. Tài khoản ADMIN được tạo khi **không** trùng username (không phân biệt hoa thường) **và không** trùng
mã NV `SEED_ADMIN_EMPLOYEE_CODE` (mặc định `ADMIN`). Trùng một trong hai → không ghi gì vào user nào. Mật khẩu chỉ được hash cho
user mới. Vì dùng `env()`, thiếu `SEED_ADMIN_USERNAME` hoặc `SEED_ADMIN_PASSWORD` → seed dừng trước khi ghi.

Kiểm chứng bằng image PROD5.1 trên PostgreSQL 16 tạm (network Docker riêng, xóa sau khi chạy). Thứ tự: `migrate.js`, sau đó seed lần lượt:

| Lần | Biến truyền vào | Kết quả |
|---|---|---|
| 1 | `admin` + mật khẩu A | Tạo ADMIN. users/roles/role_permissions/candidate groups/warehouse groups = 1/10/186/11/1 |
| 2 | `admin` + mật khẩu B | `Seed completed`, số liệu giữ nguyên, hash mật khẩu và `must_change_password` của `admin` **không đổi** |
| 3 | không có biến | `Missing required environment variable SEED_ADMIN_USERNAME`, không ghi |
| 4 | `admin2` + mật khẩu B | Không tạo user, vì mã NV `ADMIN` đã có. Chỉ `admin` có role ADMIN |
| 5 | `Admin` + mã NV `X9` | Không tạo user, vì username trùng không phân biệt hoa thường |

Test tự động liên quan đã có trên CI: `production-bootstrap.int.spec.ts` (seed production → đăng nhập → đổi mật khẩu bắt buộc).
Thủ tục vận hành ở PROD2 §5. Rủi ro còn lại: Admin đã đổi mã NV của tài khoản ADMIN trên UI **và** người vận hành nhập username khác
→ tạo thêm ADMIN. Preflight đọc username/mã NV thật để loại bỏ rủi ro này.

### 11.4 B-03 — Tiêu chí nghiệm thu rehearsal backup/restore

Chạy trên VPS với image release, project/network/volume riêng (theo PROD3 E), **không** dùng network `edge`, domain ERP, project
`mini-erp` hay bất kỳ tài nguyên nào của Job Hunter. Dữ liệu: migrate + seed production, đăng nhập, tạo ít nhất một chứng từ có
**hai** file hồ sơ đã commit.

| # | Tiêu chí | PASS khi |
|---|---|---|
| BR-01 | Backup | `backup.sh` exit 0; thư mục có `db.dump`, `dossiers.tar`, `SHA256SUMS`, quyền 600/700; không còn `.partial-*` |
| BR-02 | Checksum và đọc được | `sha256sum -c SHA256SUMS` OK; `pg_restore --list db.dump` và `tar -tf dossiers.tar` exit 0 |
| BR-03 | Restore DB | `restore.sh` exit 0; số dòng của các bảng chứng từ, `document_dossier_files` và `migrations` trùng với trước khi backup |
| BR-04 | Restore file | Mọi `storage_key` có `committed_at` tồn tại trong volume; tải được cả hai file trên trình duyệt, nội dung trùng bản gốc |
| BR-05 | Nhất quán metadata–file | File staging tạo **sau** backup bị xóa sau restore; không có file nào trong volume mà DB không biết |
| BR-06 | Negative | Xóa một file đã commit khỏi tar, cập nhật checksum → restore exit ≠ 0 và in `Missing dossier file: <key>` |
| BR-07 | Re-restore | Restore lại bản tốt → exit 0, health 200, BR-03/BR-04 đạt lại |
| BR-08 | Session | Đăng nhập trước backup (session A) và sau backup (session B). Sau restore: số session còn hiệu lực `= 0` (PROD4 §4); A và B đều nhận 401; đăng nhập mới được |
| BR-09 | Cô lập | Trước và sau: `docker ps` của `mini-erp`/Job Hunter không đổi (container, uptime); `https://jobs.destinylabs.io.vn/` 200; cleanup chỉ xóa tài nguyên rehearsal (`down -v` đúng project, network riêng) |
| BR-10 | Tài nguyên | Ghi `free -m`, `docker stats` lúc backup/restore làm số liệu cho R-02 |

### 11.5 Trạng thái blocker sau PROD5.1

| ID | Trạng thái |
|---|---|
| B-01 Image đúng SHA | OPEN: chờ Release Freeze |
| B-02 Preflight PROD | OPEN |
| B-03 Rehearsal backup/restore | OPEN: tiêu chí đã có (§11.4) |
| B-04 Seed runbook | **CLOSED** (BA): chấp nhận hành vi seed đã kiểm chứng (§11.3) và thủ tục PROD2 §5 |

**BA APPROVED PROD5.1.** R-01 CLOSED (§11.1). B-04 CLOSED. Migration baseline ACCEPTED (67 file, 66 đăng ký; số cần chạy thật
xác định ở PROD Preflight). BR-01…BR-10 ACCEPTED làm tiêu chí B-03. R-02, R-03, R-05, R-07 giữ quyết định PO (§10).

PROD Readiness vẫn **CONDITIONAL GO**. Chưa phải PROD Deployment READY. Release Freeze bắt đầu khi PO merge PR PROD5.1, sync `main` và CI `main` PASS.

**Đóng milestone (16/12/2026):** PROD5 đã deploy và nghiệm thu kỹ thuật. Xem [PROD5 Closure](prod5-closure.md).
