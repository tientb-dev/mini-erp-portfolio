# INV2.5 — Inventory Authorization và Data Scope — CLOSED, BA ACCEPTED

Trạng thái: **CLOSED — BA Acceptance: PASS** (09/12/2026). Baseline `main` `435335f`; PR #42, squash merge `4c2ce31`, CI main PASS. Deferred: B10 picker PO (I-AU-03) → INV2.6; REASSIGN/DOSSIER_MANAGE GRR/GR → INV2.6/2.7; `PO.VIEW` ALL của Thủ kho giữ nguyên.
Nguồn nghiệp vụ: [03 GRR-AUTH-01/02, GR-AUTH-01/02](../03-BUSINESS-RULES.md), [04 §Quyền ĐNNK và PNK](../04-PERMISSIONS.md#quyền-đnnk-và-pnk), [05 §I I-AU-*](../05-ACCEPTANCE-TESTS.md), [ADR-0019](../architecture/decisions/ADR-0019-inventory-inbound-common.md), [INV1 spec](inv1-inventory-specification.md) (SG-01…09, M4, INV-Q05/Q06).

## 1. Phạm vi

| Trong INV2.5 | Không trong INV2.5 |
|---|---|
| `supported_scopes` A/C/G/W cho `GRR.VIEW/CREATE/APPROVE`, `GR.VIEW/CREATE/REVIEW/APPROVE`; `GR.DECLARE_DETAILS` giữ không scope | `GRR/GR.REASSIGN`, `GRR/GR.DOSSIER_MANAGE` (đi cùng Common Workflow/Document ở INV2.6/2.7) |
| Role mặc định `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO`; bộ quyền mặc định 04 cho Mua hàng, Thủ kho | Ứng viên theo Chi nhánh trên chứng từ (SG-04: INV2.6/2.7); `wf.eligibleApprovers` vẫn lọc theo `user_warehouses` |
| SG-01, SG-02, SG-03, SG-05; bỏ đọc ngầm | Quyền khai báo chi tiết theo trạng thái (SG-06: INV2.7); hiển thị nguồn chỉ mã + trạng thái (SG-07/SG-09: INV2.7/INV3) |
| Migration M4 `InventoryAuthorization1735862400000` (chỉ thêm), seed | Picker PO tìm/lọc/phân trang server (B10: INV2.6) |

## 2. Thiết kế

- **Scope ĐNNK/PNK** (`inbound.service.ts`, `inboundSource`): CREATOR = `created_by`; WAREHOUSE = `warehouse_id ∈ user_warehouses`; ASSIGNED = người được giao bước đang chờ **hoặc** người đã Duyệt/Từ chối ở bất kỳ vòng nào (`approval_histories`), theo PO4 Refinement trên workflow một cấp hiện tại. INV2.6/2.7 thay bằng node workflow Common.
- **Đọc** (danh sách, chi tiết, picker ĐNNK cho PNK): `scopeFilter`/`assertCanRead` của Data Scope engine. Không VIEW → 403; ngoài scope → 404. Không còn đọc ngầm theo người tạo/người được giao/kho.
- **Thao tác** (sửa, gửi, thu hồi, hủy, duyệt, từ chối, danh sách người duyệt): `assertCanAct(VIEW, action)` trong transaction, `loadDataScope(lock)` trước khóa dòng. Điều kiện người tạo/người được giao/trạng thái giữ trong `wf`.
- **Tạo:** CREATE + VIEW trên trạng thái dự kiến (`canAccessDraft`), quyền đọc nguồn: PO (`PO.VIEW` + scope, `ProcurementFacade.readablePoIds`) ở API dòng PO khả dụng, Tạo, Sửa ĐNNK; ĐNNK (`GRR.VIEW` + scope) khi tạo PNK. Nguồn không đọc được → 404, không tạo.
- **Bỏ `assertWarehouse`** khỏi ĐNNK/PNK (SG-05). Outbound giữ nguyên.
- **Khai báo chi tiết PNK:** đọc được PNK (`GR.VIEW` + scope); người tạo có `GR.CREATE` trong scope, hoặc `GR.DECLARE_DETAILS` + kho của PNK thuộc `user_warehouses` (04). Giới hạn theo trạng thái giữ Nháp/Bị từ chối đến INV2.7.
- **UI:** form ĐNNK không còn lọc kho theo kho của người lập (I-AU-05); nút khai báo chi tiết PNK theo cùng điều kiện API. Không đổi bố cục/thành phần hiển thị.

## 3. Bộ quyền mặc định (seed sạch và M4)

| Role | Quyền nhập kho | Phụ thuộc |
|---|---|---|
| `PURCHASING` | `GRR.CREATE` C, `GRR.VIEW` C, `GR.CREATE` C, `GR.VIEW` C | `PO.VIEW` C/ORG_UNIT (có sẵn) |
| `WAREHOUSE_STAFF` (mới) | `GR.CREATE` C, `GR.DECLARE_DETAILS`, `GRR.VIEW` W, `GR.VIEW` W | `PRODUCT.VIEW`, `WAREHOUSE.VIEW`, `INVENTORY.VIEW` |
| `WAREHOUSE_MANAGER` | `GRR.APPROVE` G, `GR.REVIEW` G, `GRR.VIEW` W+G, `GR.VIEW` W+G | giữ `PO.VIEW` ALL, `INVENTORY.VIEW`, quyền xuất kho |
| `CHIEF_ACCOUNTANT`, `COO` (mới) | `GR.APPROVE` G, `GR.VIEW` G | `PRODUCT.VIEW`, `WAREHOUSE.VIEW` |
| ADMIN | ALL mọi quyền scope (trigger catalog) | — |

Seed mới bỏ `GRR.CREATE`, `GR.CREATE`, `GR.DECLARE_DETAILS`, `GR.APPROVE` khỏi Thủ kho. Fixture Test thêm user `warehouse-staff`, `chief-accountant`, `coo`.

## 4. Migration M4 và vận hành

`InventoryAuthorization1735862400000`:

1. Khóa `grants`; đặt `supported_scopes` (trigger đồng bộ ADMIN = ALL).
2. Tạo `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` nếu chưa có mã.
3. **Chỉ thêm** grant và scope mặc định của bảng §3 cho 5 role mặc định (`ON CONFLICT DO NOTHING`); tăng `roles.version` của role thay đổi.
4. Không thu hồi/sửa grant nào. Grant ĐNNK/PNK ngoài bộ mặc định (ví dụ `GRR.CREATE`, `GR.CREATE`, `GR.APPROVE` cũ của Thủ kho; role tùy chỉnh) giữ nguyên dòng nhưng **chưa có scope ⇒ fail-closed trên dữ liệu** đến khi Admin cấu hình (cùng convention PO1).
5. `down` **chỉ chạy khi không mất cấu hình**: nếu role nghiệp vụ có scope ĐNNK/PNK ngoài bộ mặc định §3 (Admin đã cấu hình sau M4) thì dừng với `M4 down stopped: administered scope <role>><quyền>><scope> would be lost` và không đổi gì; khi đó rollback = restore M0. Ngược lại: xóa scope mặc định, bỏ scope catalog, xóa role mới chưa có người dùng/thành viên nhóm. Grant đã thêm giữ lại (không có provenance, Q09).
6. Không cấp ALL, không thu hồi grant ở bất kỳ bước nào.

### 4.1 Audit grant legacy mất hiệu lực

Sau M4, một grant ĐNNK/PNK của role nghiệp vụ **không có dòng scope** vẫn tồn tại (Role Management hiển thị ở bộ lọc "Thiếu phạm vi dữ liệu") nhưng không áp được lên chứng từ nào. Nguồn phát sinh:

| Nguồn | Ví dụ | Seed sạch | Hệ thống đã triển khai |
|---|---|---|---|
| Grant baseline cũ của Thủ kho ngoài bảng §3 | `GRR.CREATE`, `GR.CREATE`, `GR.APPROVE` | Không có | Có (giữ nguyên, không scope) |
| Role tùy chỉnh do Admin tạo trước M4 giữ `GRR.*`/`GR.*` có scope | bất kỳ | Không có | Có thể có |
| `GR.DECLARE_DETAILS` | — | Không scope theo thiết kế: **không** thuộc danh sách | — |

Không có grant nào bị ghi đè: trước M4 các quyền này chưa có scope nên không tồn tại dòng scope để ghi đè; M4 chỉ `INSERT … ON CONFLICT DO NOTHING` (test I-DP-03: role tùy chỉnh không đổi version/scope).

### 4.2 Preflight và report (read-only)

Hai truy vấn xuất từ migration, dùng cho M1 và INV4 (`apps/api/src/database/migrations/1735862400000-InventoryAuthorization.ts`):

- `M4_ROLE_CODE_CONFLICT_SQL` với `['WAREHOUSE_STAFF','CHIEF_ACCOUNTANT','COO']`: **trước M4**, kết quả phải rỗng. Có dòng → dừng, báo BA (M4 sẽ thêm grant mặc định cho mã đó).
- `M4_UNSCOPED_GRANTS_SQL` với 7 mã `INBOUND_SCOPES`: **sau M4**, liệt kê role, trạng thái role, quyền, số user Active đang bị fail-closed. Đây là report bàn giao Admin. (Trước M4 mọi grant đều chưa scope nên truy vấn liệt kê toàn bộ grant ĐNNK/PNK hiện có: dùng làm ảnh chụp M1.)

Kiểm chứng trên Test: report trả đúng 3 dòng mô phỏng (`AU_CUSTOM GRR.VIEW`, `WAREHOUSE_MANAGER GR.APPROVE`, `WAREHOUSE_MANAGER GRR.CREATE`) và không liệt kê role mặc định đã có scope.

### 4.3 Checklist cấu hình quyền tại INV4 (trước khi mở hệ thống cho người dùng)

1. Chạy `M4_UNSCOPED_GRANTS_SQL`; với **mỗi dòng**, Admin quyết định qua Role Management: cấp scope theo bảng 04 (không mặc định ALL) hoặc thu hồi grant. Mục tiêu: report rỗng, hoặc BA chấp nhận từng dòng còn lại bằng văn bản.
2. Thủ kho: quyết định thu hồi `GRR.CREATE`, `GR.CREATE`, `GR.APPROVE`, `GR.DECLARE_DETAILS` cũ theo Q05 (giữ `PO.VIEW` ALL theo BA).
3. Gán user thật vào `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO`; kiểm `user_warehouses` cho người cần scope W và `GR.DECLARE_DETAILS`.
4. Cấu hình nhóm ứng viên `GRR_APPROVE`, `GR_REVIEW`, `GR_APPROVE` theo Chi nhánh (INV2.2) sau khi INV2.6/2.7 dùng chúng.
5. Smoke test theo role (M8): Mua hàng lập ĐNNK; Thủ kho duyệt; Nhân viên kho lập/khai báo PNK; Kế toán trưởng/COO duyệt PNK; mỗi role không thấy chứng từ ngoài scope.
6. Lưu ý rollback: sau khi Admin cấu hình scope ngoài mặc định, `down` M4 sẽ dừng; rollback = restore M0.

Không chạy migration DEV/PROD, không reset DEV, không deploy trong phase này. M2d chưa đăng ký.

## 5. Acceptance evidence

Test tích hợp PostgreSQL trong `apps/api/src/inbound.int.spec.ts`, khối `INV2.5 inventory authorization`:

| Ca | Kiểm chứng |
|---|---|
| I-AU-01, 02, 15 | Mua hàng có `GRR.CREATE` nhưng không đọc được PO: API dòng PO khả dụng 404; Tạo ĐNNK 404, không có ĐNNK |
| I-AU-03 | Đạt phần quyền: picker chỉ có PO đọc được (trình duyệt: 1/4 PO DONE hiển thị cho Mua hàng). **Deferred (BA chấp nhận):** tìm/lọc/phân trang server, B10 ở INV2.6 |
| I-AU-04 | Nhân viên kho (GRR.VIEW W) không đọc được ĐNNK ở kho khác: không có trong picker, Tạo PNK 404, không có PNK |
| I-AU-05 | Mua hàng không thuộc kho `W-AU` tạo và Gửi ĐNNK |
| I-AU-06 | Gỡ `GRR.VIEW` CREATOR của Mua hàng: chi tiết 404, danh sách rỗng |
| I-AU-07 | Thủ kho (W = HCM): ĐNNK ở `W-AU` không có trong danh sách, chi tiết 404 |
| I-AU-09 | Thủ kho đọc được ĐNNK (W) nhưng không được giao: Duyệt 403 |
| I-AU-10, 11 | W, C, G riêng lẻ và W+G qua các ca trên; người đã Duyệt PNK vẫn đọc được sau khi xử lý |
| I-AU-12 | Bảng grant/scope theo role khớp §3; luồng Nhân viên kho lập PNK, khai báo SN, Gửi → Kế toán trưởng thấy ở "Chờ tôi duyệt", Duyệt |
| I-AU-14 | Kế toán trưởng đọc PNK được giao; ĐNNK nguồn 403 (không `GRR.VIEW`). Hiển thị nguồn chỉ mã + trạng thái: INV2.7 |
| I-AU-13 | Admin tạo role `AU13_APPROVER` qua API Role Management (`GR.APPROVE` G + `GR.VIEW` G), gán user PM: có trong danh sách người duyệt, Duyệt PNK được giao → APPROVED; không sửa code. Thêm vào nhóm `GR_APPROVE` chưa có hiệu lực trên chứng từ đến INV2.7 (PNK còn dùng người duyệt theo kho) |
| I-DP-03, M9 | M4 down → mô phỏng grant cũ Thủ kho + role tùy chỉnh → up: grant cũ giữ (không scope), mặc định thêm, ADMIN ALL, version role mặc định tăng, role tùy chỉnh không đổi |
| I-RG-01 | Toàn bộ API/Web test hiện có pass (xem §6) |

## 5a. Kiểm chứng trình duyệt (skill mini-erp-ui-ux, Chromium 1366×768, API + PostgreSQL `mini_erp_test`)

Dữ liệu: 4 PO DONE (1 do Mua hàng tạo), kho `KHO-Q7` không thuộc nhân viên nào, ĐNNK/PNK Nháp ở HCM và KHO-Q7. Rủi ro kiểm: hiển thị quyền/scope mới, lọc theo scope, nút thao tác theo quyền. Ảnh tại `docs/screenshots/inv2.5/`.

| # | Kịch bản | Quan sát |
|---|---|---|
| 01 | Danh sách Role: `WAREHOUSE_STAFF`, `CHIEF_ACCOUNTANT`, `COO` | Có, Hoạt động, số quyền 7/4/4. Không lỗi |
| 02 | Role Nhân viên kho, lọc Đã cấp | `GRR.VIEW`/`GR.VIEW` "Kho được cấp", `GR.CREATE` "Do mình tạo", `GR.DECLARE_DETAILS`, `INVENTORY.VIEW`, `PRODUCT.VIEW` "Không yêu cầu phạm vi dữ liệu"; "Thiếu phạm vi dữ liệu 0" |
| 03 | Chỉnh sửa scope `GRR.VIEW` | Đúng 4 lựa chọn A/C/G/W, ghi chú Toàn bộ dữ liệu. Đã hủy, không lưu |
| 04 | Mua hàng: danh sách ĐNNK | Rỗng dù có 2 ĐNNK của Admin (không đọc ngầm, scope C) |
| 05 | Mua hàng: picker PO | Chỉ PO-2026-000002 (PO đọc được) trong 4 PO DONE |
| 06–07 | Mua hàng chọn KHO-Q7 (không thuộc kho) | Kho có trong danh sách; tạo GRR-2026-000003 thành công, nút Gửi duyệt/Chỉnh sửa/Hủy hiển thị |
| 08 | Nhân viên kho: danh sách PNK | Chỉ GR-000001 (HCM); GR-000002 (KHO-Q7) ẩn. API trực tiếp: GR/GRR KHO-Q7 → 404, HCM → 200 |
| 09 | Nhân viên kho mở PNK người khác tạo (HCM) | Ô SN nhập được, nút "Lưu chi tiết" có (`GR.DECLARE_DETAILS` + kho) |
| 10 | Thủ kho mở cùng PNK | Đọc được (W), ô SN chỉ đọc, không có "Lưu chi tiết", không có "Tạo phiếu nhập" |

Console: chỉ có các 404 do chủ động gọi API kiểm scope và một lần `/auth/demo-accounts` trước khi API khởi động. Không phát hiện lỗi hiển thị (không thay đổi thị giác; bố cục, chữ, cột giữ như màn đã nghiệm thu). Không thuộc diện review độc lập bắt buộc (không sửa Common/Design System, không có màn mới). Chưa kiểm: 2560×1440 và thiết bị nhỏ (không đổi layout).

**Lưu ý luồng tạo ĐNNK:** ảnh 05–07 dùng popup `CreateGrrDialog` **legacy** (có từ trước INV, chỉnh ở PO5/INV2.4; INV2.5 chỉ bỏ lọc kho theo kho của người lập). BA xác nhận 09/12/2026 luồng đích: danh sách PO `DONE` đủ điều kiện → action Tạo ĐNNK tại dòng → màn Create riêng kế thừa dòng PO; ghi vào 02 §A.5a, FRONTEND INV-UI-001, 05 I-GRR-18…20 và thực hiện ở INV2.6. INV2.5 không đổi UI/luồng này.

## 6. Kết quả kiểm chứng

| Kiểm tra | Kết quả (09/12/2026, PostgreSQL Test cục bộ) |
|---|---|
| API Jest (unit + integration) | 37/37 suite, 442/442 test pass (follow-up: I-AU-13, report M4, rollback dừng khi mất cấu hình) |
| Web Vitest | 34/34 file, 267/267 test pass |
| Typecheck API, Web | Đạt |
| Build (`pnpm -r build`) | Đạt (cảnh báo chunk > 500 kB có sẵn, B12) |
| `git diff --check` | Đạt |

Spec hiện có được cập nhật theo hành vi mới (không nới kiểm tra): dùng `GIR.VIEW`/`GI.VIEW` thay `GRR.VIEW`/`GR.VIEW` làm ví dụ quyền không scope (data-scope, data-scope-engine, role-admin); thứ tự migration (branches); baseline OA0 cố định và grant M4 thêm vào (authorization); creator ngoài kho sửa được ĐNNK (editing); Thủ kho không được giao Duyệt → 403 theo scope (procurement); `GR.REVIEW` của Thủ kho, `GR_APPROVE` theo Kế toán trưởng (branch-workflow-candidates); version PURCHASING do M4 (default-dossier-permissions).

**Không kiểm chứng:** UAT trình duyệt và screenshot (thay đổi UI chỉ là điều kiện lọc/hiển thị, không đổi giao diện); migration trên DEV/PROD.

## 7. Phụ thuộc cho milestone tiếp theo

- **INV2.6 ĐNNK:** dùng `GRR_SOURCE`/`inboundSource` cho node workflow Common; thay ASSIGNED bằng `assignedUsers('GRR', …)`; ứng viên Chi nhánh (`loadCandidateAccess` với `warehouse.branch_id`) thay `wf.eligibleApprovers`; thêm `GRR.REASSIGN`, `GRR.DOSSIER_MANAGE` (+ M5 cho role có `GRR.CREATE`); picker PO B10.
- **INV2.7 PNK:** `GR.REVIEW` (đã có scope/role mặc định), SG-06 theo trạng thái, SG-09/TRACE-04 hiển thị ĐNNK nguồn chỉ mã + trạng thái khi không có `GRR.VIEW`; `GR.REASSIGN`, `GR.DOSSIER_MANAGE`.
- **INV4 (phát hành):** M1 preflight §4.2 (xung đột mã role, ảnh chụp grant); chạy M4; report `M4_UNSCOPED_GRANTS_SQL`; checklist §4.3 hoàn tất trước khi mở cho người dùng; smoke test M8 theo role; rollback theo §4 bước 5.
