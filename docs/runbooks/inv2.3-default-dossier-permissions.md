# INV2.3 — Quyền hồ sơ mặc định

**Trạng thái.** **BA Acceptance: PASS** (08/12/2026). Quyết định BA01–BA03 tại §8. Tiếp theo: INV2.4. Baseline `main` `9e944b9`. Branch `feat/inv2.3-default-dossier-permissions`. Nghiệp vụ canonical: [04 DOSSIER-PERM-001](../04-PERMISSIONS.md), [ADR-0019 quyết định 8](../architecture/decisions/ADR-0019-inventory-inbound-common.md), [OPEN-QUESTIONS INV-Q09](../architecture/OPEN-QUESTIONS.md), [INV1 §7 M5, §9 B04](inv1-inventory-specification.md), 05 I-DP-01…05. Không thay đổi nghiệp vụ canonical.

## 1. Phạm vi

| Có | Không (milestone) |
|---|---|
| Seed: `PR.DOSSIER_MANAGE` CREATOR cho SALES, PM; `PO.DOSSIER_MANAGE` CREATOR cho PURCHASING | `GRR.DOSSIER_MANAGE`, `GR.DOSSIER_MANAGE`: permission chưa có trong catalog → INV2.6 (ĐNNK), INV2.7 (PNK) |
| Migration M5 `DefaultDossierPermissions1735689600000`, chỉ thêm | Runtime authorization, data scope engine, dossier lifecycle, Public Demo, UI: không đổi |
| Test seed, migration, runtime | M2d: không đăng ký, không sửa, không chạy |

## 2. Audit hiện trạng (trước INV2.3)

Role mặc định (định danh ổn định `roles.code`, seed `ROLES` trong `apps/api/src/database/seed.ts`): `SALES`, `PM`, `PURCHASING`, `SALES_HEAD`, `PM_HEAD`, `WAREHOUSE_MANAGER`. `ADMIN` là role hệ thống (`is_system`), có mọi permission qua trigger catalog, không thuộc phạm vi.

Lưu trữ: grant ở `role_permissions`; permission có scope cần thêm dòng `role_permission_scopes` (FK cascade theo grant; grant không có dòng scope = fail-closed). Seed lấy scope từ `OA3_DEFAULT_SCOPES` (`apps/api/src/database/oa3-default-scopes.ts`); seed chỉ cấp quyền cho role **mới tạo**, không động vào role đã tồn tại.

| Loại chứng từ | CREATE | DOSSIER_MANAGE trong catalog | Hỗ trợ CREATOR |
|---|---|---|---|
| PR | `PR.CREATE` | `PR.DOSSIER_MANAGE` | Có |
| PO | `PO.CREATE` | `PO.DOSSIER_MANAGE` | Có |
| ĐNNK | `GRR.CREATE` | Chưa có | — |
| PNK | `GR.CREATE` | Chưa có | — |
| HĐ, ĐNXK, PXK | `SALES_CONTRACT.CREATE`, `GIR.CREATE`, `GI.CREATE` | Không có hồ sơ theo DOSSIER-PERM-001 | — |

Trước INV2.3 không role mặc định nào có `*.DOSSIER_MANAGE`; chỉ ADMIN có.

## 3. Mapping

| Role mặc định | CREATE (scope) | DOSSIER_MANAGE thêm | Scope |
|---|---|---|---|
| SALES | `PR.CREATE` (CREATOR, RESPONSIBLE) | `PR.DOSSIER_MANAGE` | CREATOR |
| PM | `PR.CREATE` (CREATOR, RESPONSIBLE) | `PR.DOSSIER_MANAGE` | CREATOR |
| PURCHASING | `PO.CREATE` (CREATOR) | `PO.DOSSIER_MANAGE` | CREATOR |
| WAREHOUSE_MANAGER | `GRR.CREATE`, `GR.CREATE` | — (dependency INV2.6/2.7) | — |
| SALES_HEAD, PM_HEAD | không có CREATE | — | — |

## 4. Implementation

- `oa3-default-scopes.ts`: thêm ba grant trên. `ROLES` lấy permission có scope từ đây nên seed tự cấp grant + dòng scope.
- `migrations/1735689600000-DefaultDossierPermissions.ts` (đăng ký trong `data-source.ts` sau `BranchWorkflowCandidates1735603200000`):
  - Khóa `pg_advisory_xact_lock(hashtext('grants'))` như mọi thay đổi grant.
  - Danh sách role mặc định và cặp CREATE→DOSSIER_MANAGE **cố định trong migration** (không đọc seed), loại `is_system`.
  - Với role mặc định đang có grant `X.CREATE` (bất kể scope): `INSERT … ON CONFLICT DO NOTHING` grant `X.DOSSIER_MANAGE` và dòng scope CREATOR. Grant/scope có sẵn giữ nguyên; scope khác (ví dụ ASSIGNED) được giữ và thêm CREATOR.
  - Tăng `roles.version` của role thực sự được thêm scope, để form Role đang mở trước migration bị 409 thay vì lưu đè mất grant mới.
  - Không ghi Activity History (theo convention migration grant trước: PO1, INV2.2).
  - `down` no-op: không có provenance để phân biệt grant do migration với grant Admin. Rollback grant = restore backup M0 (INV1 §7 M9).
- Runtime: không đổi. Quyền kiểm theo permission + scope hiện hành; không hardcode role.

## 5. Migration behavior

| Trạng thái trước | Kết quả |
|---|---|
| Role mặc định có `X.CREATE`, chưa có `X.DOSSIER_MANAGE` | Thêm grant + CREATOR |
| Có `X.DOSSIER_MANAGE` scope khác | Giữ scope cũ, thêm CREATOR |
| Đã có CREATOR | Không đổi, không trùng, version giữ |
| Role mặc định không có `X.CREATE` | Không đổi |
| Role tùy chỉnh (kể cả có `X.CREATE`) | Không đổi |
| Admin từng thu hồi grant | Được cấp lại (BA chấp nhận, INV-Q09) |

Chạy lại (down no-op rồi up) không tạo thay đổi. Chưa chạy trên DEV/PROD. Khi triển khai: theo thứ tự M0 backup → migrate → kiểm tra bằng
`SELECT r.code, p.code, s.scope_type FROM role_permission_scopes s JOIN roles r ON r.id = s.role_id JOIN permissions p ON p.id = s.permission_id WHERE p.code LIKE '%.DOSSIER_MANAGE' AND NOT r.is_system;`

## 6. Acceptance evidence

| Ca | Test |
|---|---|
| I-DP-01 fresh seed | `default-dossier-permissions.int.spec.ts` (đúng 3 grant, không role khác); `data-scope.int.spec.ts` (seed khớp `OA3_DEFAULT_SCOPES`); `po-foundation.int.spec.ts` |
| I-DP-02 người tạo quản lý hồ sơ PR của mình, không của người khác; CREATE đơn thuần không đủ | `pr-dossier.int.spec.ts` "INV2.3 I-DP-02": SALES tạo PR → `canManage` true, lưu 200; PR người khác → 404; bỏ `PR.DOSSIER_MANAGE` → `canManage` false, lưu 403. Fixture grant thủ công cho SALES đã bỏ: dùng grant seed |
| I-DP-03 grant tùy chỉnh giữ nguyên, chỉ thêm thiếu, không trùng | `default-dossier-permissions.int.spec.ts` (DB Test cô lập, revert M5 rồi dựng trạng thái thủ công); `authorization.int.spec.ts` nâng cấp từ OA0 (thêm đúng 3 grant, reseed/re-upgrade không đổi) |
| I-DP-04 role tùy chỉnh có `PR.CREATE` | `default-dossier-permissions.int.spec.ts` (`INV23_CUSTOM`) |
| I-DP-05 Public Demo | `public-demo*.int.spec.ts` không đổi, pass (`*.DOSSIER_MANAGE` không bị chặn; giới hạn upload/quota giữ) |
| Regression | API 37 suite / 432 test pass; Web 32 file / 263 test pass; typecheck, build API/Web; `git diff --check` |

Test cũ cập nhật có chủ đích: `po-foundation` (thêm grant mặc định PURCHASING), `branches` (thêm M5 vào thứ tự migration), `authorization` (baseline OA0 không có grant hồ sơ; M5 thêm 3 grant khi nâng cấp; down no-op giữ grant PR).

Không có thay đổi UI → không có screenshot.

## 7. Dependency còn lại

| Dependency | Milestone |
|---|---|
| Thêm `GRR.DOSSIER_MANAGE` vào catalog, CREATOR cho role mặc định có `GRR.CREATE` (seed + mở rộng cặp trong migration mới) | INV2.6 |
| Tương tự `GR.DOSSIER_MANAGE` / `GR.CREATE` | INV2.7 |

Migration mới của INV2.6/2.7 dùng cùng mẫu M5; không sửa migration này.

## 8. Quyết định BA (nghiệm thu 08/12/2026)

| # | Quyết định |
|---|---|
| BA01 | Migration không ghi Activity History của Role; giữ convention hiện hành |
| BA02 | `down` không thu hồi quyền (không có provenance); khôi phục trạng thái quyền trước migration bằng restore backup M0 |
| BA03 | `GRR.DOSSIER_MANAGE`, `GR.DOSSIER_MANAGE` chuyển sang INV2.6, INV2.7 theo role mặc định và quyền CREATE tại các milestone đó |
