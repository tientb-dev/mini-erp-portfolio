# OA6.3a – Loại bỏ luồng đề xuất/xác nhận mã giao trên HĐ

**Trạng thái:** Chờ BA ACCEPTED OA6.3a. Thiết kế: [OA6.0 §3, §7](oa6.0-current-state-review.md) (D01, D09). Branch `feat/document-business-refinement`.

## 1. Dependency đã xác minh

| Thành phần | Phụ thuộc vào xác nhận mã giao | Xử lý |
|---|---|---|
| ADR-0009 | Định nghĩa liên kết dòng HĐ ↔ Product được giao, facade "Product đã xác nhận" cho Outbound | Đánh dấu lịch sử; facade chỉ còn HĐ `ACTIVE` + khóa dòng |
| ADR-0012 luồng A | GIR submit/approve chặn `PRODUCT_NOT_CONFIRMED` dù Product đã kế thừa từ dòng PR | Gỡ điều kiện; A kế thừa dòng HĐ + Product từ dòng PR (không đổi) |
| ADR-0012 luồng B | Picker Product của dòng HĐ (UI) chỉ liệt kê mã đã xác nhận; backend chỉ cần dòng HĐ + Product | **Blocker đã báo BA** → BA chọn chặn B hàng bán ngay tại OA6.3a, gỡ hẳn ở OA6.3b |
| Luồng C, D | Không (dòng vật tư không có dòng HĐ) | Giữ nguyên |
| ADR-0013 (lô, FIFO, GI) | Không | Giữ nguyên (OA6.3c) |
| Mapping tại PR | Không (dòng PR có `product_id`, liên kết `sales_contract_line_id`) | Giữ nguyên |

## 2. Thành phần legacy đã loại bỏ

- **Schema:** migration `1734393600000-RetireProductProposals` drop `sales_contract_line_products`, xóa `SALES_CONTRACT.PROPOSE_PRODUCT`, `SALES_CONTRACT.CONFIRM_PRODUCT` cùng mọi grant (kể cả ADMIN, theo mẫu tắt trigger bảo vệ như `WorkflowCandidateGroups.down`). Hai quyền không có Data Scope, nên `role_permission_scopes` không đổi (FK cascade đã có). `down()` tạo lại bảng rỗng và hai khóa catalog (ADMIN nhận lại qua `grant_new_permission`), không khôi phục grant nghiệp vụ.
- **API:** gỡ `POST /sales-contract-lines/:id/product-proposals`, `POST /product-proposals/:id/approve|reject`, DTO `ProposeDto`/`DecideDto`, service `propose`/`decide`, facade `unapprovedProducts`; bỏ `pendingProposals` (list HĐ), `lines[].products` (detail/lines HĐ), `productConfirmed` (detail GIR), hai mã khỏi `actionPermissions`.
- **GIR:** gỡ `PRODUCT_NOT_CONFIRMED`. B hàng bán (`AVAILABLE_STOCK` + `SALES_GOODS`) bị từ chối khi tạo/sửa và khi submit/approve với `GIR_AVAILABLE_STOCK_SALES_RETIRED` (422) — kể cả GIR B nháp còn sót. D (vật tư) không đổi.
- **Seed:** bỏ hai quyền khỏi Role SALES/PM; `seed-demo` bỏ bước đề xuất/xác nhận.
- **Web:** gỡ `ProposeDialog`, `DecideDialog`, cột "Mã hàng được phép giao", dòng đề xuất dưới dòng HĐ, cột "Chờ xác nhận" ở danh sách, cột "Sales đã xác nhận" ở GIR, type `Proposal`/`products`/`productConfirmed`/`pendingProposals`, mapping action `PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, nhánh `product-proposals` trong api-client, i18n tương ứng. Form tạo GIR: loại `AVAILABLE_STOCK` chỉ còn phân loại Vật tư.

## 3. Ảnh hưởng PR và GIR/GI

- PR: không đổi (mapping mã nội bộ, liên kết dòng HĐ, workflow).
- GIR A/C: submit/approve không còn chờ Sales xác nhận; các kiểm tra `PO done`, hạn mức dòng PR, hạn mức dòng HĐ, kho giữ nguyên.
- GIR B: ngừng (quyết định BA tại checkpoint). GIR D, duyệt 2 bước, `GIR.SALES_CONFIRM`, `allow_available_stock_issue`, nguồn HĐ/Sales: giữ đến OA6.3b.
- GI, lô, FIFO: không đổi (OA6.3c).

## 4. Kiểm thử

| Nhóm | Kết quả |
|---|---|
| Outbound (46): test mới A submit không cần xác nhận, API proposal 404, bảng không còn; B bị từ chối khi tạo và khi submit nháp cũ; các test cơ chế `AVAILABLE_STOCK` (kho, 2 bước, nguồn, FIFO, SN, tranh chấp) chuyển sang dòng vật tư D để giữ coverage đến OA6.3b | Pass |
| Procurement: test mới catalog/Role/`/auth/me` không còn hai quyền; editing, sales-contract-lines bỏ kịch bản proposal | Pass |
| Migration: `workflow-candidate-groups` down/up qua `RetireProductProposals` (khóa catalog trở lại rồi mất), `data-scope` loại migration mới khỏi bộ OA3, `authorization` upgrade OA0 lùi thêm OA6.2/OA6.3a và so grant trừ hai khóa đã gỡ | Pass |
| API targeted (23 suite liên quan) | 248 + 151 pass |
| Web: sales-contracts (test mới không còn UI proposal), outbound, administration (catalog test bỏ hai khóa đã gỡ) | 102/102 |
| API build, Web build, `git diff --check` | Pass |

Không chạy full regression; chỉ Test DB; không reset.

## 5. Deviation / ghi chú

- **Phát hiện và sửa lỗi tồn từ OA6.2:** `authorization.int.spec` (upgrade OA0, lùi số migration cố định) đã hỏng từ khi thêm `SalesContractFile` vì OA6.2 không chạy suite này. Đã sửa cùng checkpoint.
- Chặn B là quyết định BA trong checkpoint (thay vì nới picker sang mọi Product).
- Tài liệu cập nhật: 02 §B, 03 §3/§9.2, 04 (PM), 05 (C08, C09, C25, C30, C43, E11, G06, G12 đánh dấu gỡ), ADR-0009, ADR-0012.
- Dữ liệu Dev cũ có proposal/grant bị xóa khi chạy migration (không backfill, đúng D07); Dev chưa chạy migration ở checkpoint này.
