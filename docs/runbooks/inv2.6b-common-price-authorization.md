# INV2.6b — Common Price Authorization PR/PO — CLOSED, BA ACCEPTED

Trạng thái: **CLOSED — BA Acceptance: PASS** (10/12/2026), gồm Final Follow-up (BA01, BA02, R05) và bản sửa chọn ngoại tệ `PrPageEditor.tsx`. Baseline `main` `1d470e5` (INV2.6a CLOSED); PR #46, squash merge `e9361fd`, CI main PASS.
Nguồn nghiệp vụ: [03 §1g PRICE-AUTH-01…12](../03-BUSINESS-RULES.md), [04 §Quyền xem giá](../04-PERMISSIONS.md#quyền-xem-giá-view_price), [05 §I.9 I-PRC-*](../05-ACCEPTANCE-TESTS.md), [ADR-0020](../architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md), [FRONTEND COMMON-PRICE-001](../architecture/FRONTEND.md#common-price-001), [spec INV2.6a](inv2.6a-price-and-import-specification.md) §7 P2, §8.

## 1. Phạm vi

| Trong INV2.6b | Không trong INV2.6b |
|---|---|
| Migration P2 `PriceAuthorization1735948800000`: `PR/PO/GRR/GR.VIEW_PRICE` (`supported_scopes '{}'`), grant mặc định 04, PQ15 | `INVENTORY.VIEW_PRICE` (INV3), `purchase_type` P3 và tài chính ĐNNK P4 (INV2.6d) |
| Helper `canViewPrice`, hằng `PRICE_DEPENDENCIES` (Identity) | Áp `GRR/GR.VIEW_PRICE` lên ĐNNK/PNK: chưa có dữ liệu giá (INV2.6d/2.7) |
| Che giá PR/PO ở List, Detail, Lines; flag `canViewPrice` | `canEditFinance`, `financeComplete` (PQ10, chỉ ĐNNK ở INV2.6d) |
| Permission Dependency: Role Management + guard PR/PO | Activity History: không đổi (PRICE-AUTH-06), chỉ thêm regression |
| UI List/View PR/PO, Role editor, thông báo lỗi | Bố cục 70:30 — xem §5 G3 |

## 2. Thiết kế

- **Catalog/grant (P2).** `up`: thêm 4 key ngay sau `<TYPE>.VIEW` (sort_order); ADMIN qua trigger catalog; `INSERT … ON CONFLICT DO NOTHING` cho bảng mặc định 04 (`PRICE_DEFAULTS`) và cho mọi role không hệ thống đang nắm `PR.CREATE`/`PO.CREATE` (kể cả tùy chỉnh). Không chạm `role_permission_scopes`, không thu hồi; tăng `roles.version` role được thêm; in báo cáo `P2 report: n VIEW_PRICE grant(s) added` + từng `role permission`. `P2_CREATE_HOLDERS_SQL` = báo cáo P1/P2 read-only. `down`: dừng nếu có grant ngoài bộ (mặc định ∪ cặp phụ thuộc của CREATE còn nắm) — như M4; ngược lại xóa grant và 4 key.
- **Seed sạch:** `ROLES` (`seed.ts`) thêm VIEW_PRICE theo 04; `CHIEF_ACCOUNTANT`/`COO` nhận qua P2 (role do M4 tạo).
- **Helper** (`identity/authorization.ts`): `canViewPrice(user, type)` = `user.permissions` (từ `v_user_grants`, Role Active) chứa `<type>.VIEW_PRICE`. Gọi sau khi module đã kiểm VIEW + scope.
- **Đọc** (`procurement.service.ts`): `hidePrice` (`common/document-money.ts`) xóa khóa giá (`unitPrice`, `approvedUnitPrice`, `taxRateId`, `taxRate`, `subtotal`, `taxAmount`, `taxTotal`, `total`, `exchangeRate`, `exchangeRateSource`) trên server ở `listPrs` (cả dạng trang và mảng, tab PR của HĐ), `getPr`, `poPage`, `getPo` (gồm `approvedUnitPrice` theo `PO.VIEW_PRICE`, PRICE-AUTH-03). `listPos`, `poLines`, `prLines` vốn không trả giá. Tiền tệ, số lượng, NCC giữ nguyên.
- **Sort/filter/search:** `PR_SORT` và `PoListQuery` không có trường giá; `forbidNonWhitelisted` trả 400 cho `sort=total`/`total=…` (I-PRC-02).
- **Ghi / phụ thuộc:** mọi endpoint `@RequirePermissions` có `PR.CREATE`/`PO.CREATE` yêu cầu thêm `PR/PO.VIEW_PRICE` → role cũ thiếu VIEW_PRICE nhận 403 trước khi ghi (I-PRC-06), gồm `purchase-needs` (giá PR trên PO). Người ghi PR/PO luôn có VIEW_PRICE nên không cần nhánh 403 theo trường; vắng trường giá = giữ nguyên (`COALESCE`, PR giữ giá dòng theo ID). `canCreatePr` của HĐ cũng cần `PR.VIEW_PRICE`.
- **Role Management** (`role-admin.ts` `permissionIds`, sau `SCOPE_REQUIRED`): `PERMISSION_DEPENDENCY_MISSING` (422 theo convention `BusinessError`) cho tạo và sửa role.
- **UI:** `DocumentTotals` (Common) nhận `values` optional — thiếu thì chỉ còn số dòng. `PoLineGrid`/`PrLineTable` prop `price` (mặc định true) bỏ cột giá và totals; `DocDetailView` truyền `d.canViewPrice`; PO View: Tiền tệ chiếm cả cặp khi không có Tỷ giá; PR View: Tiền tệ + Đơn vị chịu trách nhiệm cân lại hàng. List PR/PO bỏ cột Tổng theo `permissions` của phiên (List không có flag theo chứng từ). Create/Edit không đổi (người lập luôn có VIEW_PRICE). Role editor: action `VIEW_PRICE` xếp sau `VIEW`, nhãn vi/en.

## 3. Acceptance coverage (`price-authorization.int.spec.ts` + regression)

| Ca | Kết quả |
|---|---|
| I-PRC-01, 04, 08, 09 | PASS — không khóa giá ở List/Detail/Lines; PO.VIEW_PRICE thấy `approvedUnitPrice`, PR nguồn 403; người duyệt không giá duyệt được; metadata lịch sử PR/PO không có khóa giá |
| I-PRC-02 | PASS — 400 |
| I-PRC-03 | PASS — 404 |
| I-PRC-05, 12 | PASS — 422 `PERMISSION_DEPENDENCY_MISSING` (tạo + sửa), GRR/GR.CREATE và VIEW_PRICE đơn lẻ lưu được; UI hiển thị "Không yêu cầu phạm vi dữ liệu" |
| I-PRC-06 | PASS — 403, không ghi |
| I-PRC-07 | PASS — giá giữ, thành tiền tính lại |
| I-PRC-11 | PASS — catalog, seed = 04, migration up/down/up, idempotent, scope không đổi, version, down dừng khi có grant Admin |
| I-PRC-13 | PASS — `chief-accountant` 403 |
| I-PRC-10 | Phần PR→PO (nhu cầu mua, giá PR trên PO) PASS; ĐNNK/PNK → INV2.6d/2.7 |
| I-PRC-14 | Public Demo suite PASS; role demo không có xử lý riêng |
| I-PRC-16 | Không áp dụng PR/PO (người ghi luôn có quyền); ĐNNK/PNK ở 2.6d/2.7 |
| I-PRC-17 | Kiểm trên trình duyệt (§4) |
| I-RG-01 | API 38 suite / 451 test PASS; Web 268 test PASS (sau follow-up BA) |

Regression đã cập nhật (không nới kiểm tra): fixture role có CREATE dùng `withPriceDependencies` (test-utils); danh sách migration/catalog cố định trong `authorization`, `branches`, `inbound`, `default-dossier-permissions`, `po-foundation`.

## 4. UI/UX evidence

`docs/screenshots/inv2.6b/` (Test DB; `admin` có giá, `sales`/`purchaser` lập chứng từ, `viewer` = role tùy chỉnh `PR.VIEW`/`PO.VIEW` ALL không VIEW_PRICE): 01 List PR/PO có giá; 02/02-2560 View PO, 03 View PR có giá (vùng Tài chính, Nguồn tỷ giá); 04–07 List/View PO/PR không giá (không cột/ô Tiền tệ, không totals, BA01); 08 2560×1440, 09 768×1024, 10 390×844; 11 Role list/editor; 12/13 PR Create VND 1366/2560; 12b PR Create USD + tỷ giá thủ công; 14 PO Create từ PR USD; 15/15b/16 PO Edit 1366/2560/390; 17 cảnh báo phụ thuộc (R06); 18 PR USD mở lại; 19 hàng cần mua.

**R05 — kiểm tra trình duyệt (Test DB, dữ liệu: `seed:test-fixture`, `seed:demo`, tiền tệ USD tỷ giá danh mục 25.400 và HĐ SC-2026-000002 thêm bằng script tạm qua service, đã xóa):**
- PR Create (`sales`): chọn USD → tỷ giá danh mục 25.400 tự điền; bật thủ công → 25.500; dòng 4 × 120,5 = 482,00 USD; Lưu nháp → PR-2026-000003; mở lại giữ USD/MANUAL/25.500. Edit: bỏ thủ công → 25.400 (CATALOG), lưu/mở lại đúng; bật lại thủ công 25.500, lưu/mở lại đúng.
- PR 3 duyệt + tiếp nhận qua service (script tạm). PO Create (`purchaser`) từ Danh sách hàng cần mua: kế thừa NCC, USD, đơn giá PR 120,5; tỷ giá PO mặc định danh mục 25.400 (03 §1: PO dùng tỷ giá riêng). Thủ công 25.600, SL 3 × 110 = 330,00 USD; Lưu → PO-2026-000003; mở lại đúng. Edit: CATALOG 25.400 rồi MANUAL 25.600, lưu/mở lại đúng. DB: PR 3 `USD/25500/MANUAL`, PO 3 `USD/25600/MANUAL`.
- BA02: View PO 3 (admin) hiện "Nguồn tỷ giá: Nhập tỷ giá thủ công", 25.600 — khớp `purchase_orders.exchange_rate_source`.
- `viewer`: List PR/PO không có cột Tiền tệ/Tổng; View PR/PO 3 không có vùng Tài chính, không Tiền tệ.
- **Lỗi có sẵn phát hiện khi kiểm tra (đã sửa tối thiểu):** PR Create/Edit chọn tiền tệ khác VND thì ô Tiền tệ trống, checkbox thủ công bị khóa và tổng vẫn ghi VND (MUI trả id dạng số, state so sánh chuỗi). Sửa: `setCurrencyId(String(e.target.value))` trong `PrPageEditor.tsx`. Code này có từ trước INV2.6b (giống HEAD).

## 5. Gap Analysis / vấn đề cần BA

BA đã chốt (follow-up): G1 hoãn `canEditFinance`/`financeComplete` đến INV2.6d; G2 VIEW_PRICE chỉ bắt buộc khi tạo/sửa nội dung (03 PRICE-AUTH-09a); G3 vùng tài chính compact theo R02 (FRONTEND COMMON-PRICE-001); G4 chấp nhận List theo quyền phiên.

**R01/BA01 — đã chốt:** tiền tệ là dữ liệu tài chính. PRICE-AUTH-04 và I-PRC-01/02 đã cập nhật; `hidePrice` bỏ `currencyId/currencyCode/currencyDecimalPlaces` (List/Detail PR/PO); List PR từ chối `sort=currencyCode` (400) khi thiếu `PR.VIEW_PRICE`; UI ẩn cột Tiền tệ ở List và ô Tiền tệ ở View. Source picker (hàng cần mua, ứng viên PO, picker lập PR) vốn yêu cầu `VIEW_PRICE` nên không đổi. Kế thừa/lưu/tính tài chính ở backend không đổi.

**BA02 — Nguồn tỷ giá PO View:** đọc trực tiếp cột `purchase_orders.exchange_rate_source` (`CATALOG`/`MANUAL`, ghi bởi `po-commercial.ts`), không suy diễn; hiển thị qua nhãn `prPhase.catalogRate`/`prPhase.manual` giống PR.

Bảng ban đầu (lưu lại):

| # | Nội dung | Đề xuất |
|---|---|---|
| G1 | ADR-0020 §8 nêu `canEditFinance`, `financeComplete` trên response chi tiết; PR/PO chỉ trả `canViewPrice` | `financeComplete` (PQ10) chỉ có nghĩa ở ĐNNK; thêm ở 2.6d |
| G2 | ADR-0020 §5 "thiếu VIEW_PRICE mà gửi trường tài chính → 403": với PR/PO được bảo đảm bằng guard CREATE+VIEW_PRICE (403 toàn request) | BA xác nhận đủ |
| G3 | COMMON-PRICE-001 bố cục 70:30: PR/PO đã nghiệm thu đặt tổng tiền dưới grid (`DocumentTotals`), không có vùng tài chính bên phải. Giữ nguyên để không redesign | BA quyết định có áp 70:30 cho PR/PO hay chỉ từ ĐNNK (2.6d) |
| G4 | List không có flag theo chứng từ; frontend dùng `permissions` của phiên (không theo role) để ẩn cột Tổng | Phù hợp tinh thần "không suy từ role"; BA xác nhận |
| G5 | Lỗi dependency trả 422 (convention `BusinessError` của dự án), 05 không ghi mã HTTP | Không đổi |

## 6. Vận hành

Chưa chạy trên Dev/Prod. P2 chạy cùng `migration:run`; đọc báo cáo console và `P2_CREATE_HOLDERS_SQL` trước/sau. `DIRECTOR` (PQ02): Admin cấp thủ công `PR/PO/GRR/GR.VIEW_PRICE` (P7).
