# OA6.3b – Đơn giản hóa nghiệp vụ xuất kho

**Trạng thái:** Chờ BA ACCEPTED OA6.3b. Thiết kế: [OA6.0 §3, §7](oa6.0-current-state-review.md) (D01, D09-N, D12-N). Branch `feat/document-business-refinement`.

## 1. Phạm vi

Giữ A (hàng bán theo PR) và C (vật tư theo PR). Gỡ hoàn toàn B/D (`AVAILABLE_STOCK`, xuất tồn phục vụ HĐ khác). GIR chỉ lập từ dòng PR `PO done` của chính HĐ. Không đổi nguồn gốc lô, FIFO, SN hay cách chọn lô (OA6.3c).

## 2. Quyết định `issue_type` (D12-N)

- Trước OA6.3b: `issue_type` ∈ {`PURCHASE_REQUISITION`, `AVAILABLE_STOCK`} (+ `SALES_CONTRACT` cũ đã hủy) chỉ phân biệt **nguồn** của GIR. Phân loại hàng bán/vật tư nằm ở cột riêng `goods_issue_requests.category`, luôn lấy từ PR nguồn (`resolveLines`, CM3 không trộn loại).
- Sau khi gỡ B/D, `issue_type` chỉ còn một giá trị, không mang thông tin nghiệp vụ; mọi dòng GIR có `purchase_requisition_line_id` (đặt `NOT NULL`), suy ra được PR, dòng HĐ, Product và category.
- ⇒ **Bỏ cột `issue_type`**; giữ `category`. List GIR hiển thị cột Phân loại thay cho Loại xuất.

## 3. Thành phần đã loại bỏ

| Lớp | Thay đổi |
|---|---|
| Schema | Migration `1734480000000-RetireAvailableStockIssue`: drop `goods_issue_requests.issue_type`, `source_sales_contract_id`, `source_owner_user_id`, `approval_step`, `warehouse_approver_id` cùng các CHECK nguồn/mục đích/loại; `goods_issue_request_lines.purchase_requisition_line_id` `NOT NULL`; drop `warehouses.allow_available_stock_issue`; xóa `GIR.SALES_CONFIRM` và grant. Dừng (RAISE) nếu còn GIR không theo PR — Dev/Test cũ cần Clean Reset (D07), không migrate. `down()` khôi phục cột/ràng buộc và khóa catalog (không khôi phục grant nghiệp vụ). |
| API | Gỡ `GET /warehouses/:id/available-stock-sources`; DTO tạo GIR bỏ `issueType`, `category`, `sourceSalesContractId`, `sourceOwnerUserId`; dòng GIR chỉ nhận `purchaseRequisitionLineId`/`id` + `quantity` (gửi `productId`/`salesContractLineId`/`issueType` → 400 do `forbidNonWhitelisted`); submit bỏ `warehouseApproverId`; `/approvers` chỉ trả `approvers`; detail/list bỏ `issueType`, `approvalStep`, nguồn, `warehouseApproverName`; Warehouse DTO/entity bỏ `allowAvailableStockIssue`. |
| Service | GIR: bỏ `resolveSource`, `sourceConfirmers`, `checkAvailable`, duyệt 2 bước (`CONFIRM`), purpose bắt buộc của D, chặn tạm `GIR_AVAILABLE_STOCK_SALES_RETIRED` (OA6.3a). GI: `sourceScope` = HĐ của GIR. Inventory: bỏ `availableInScope`, `availableSources`, `StockScope.ownerUserId`. Seed: bỏ `GIR.SALES_CONFIRM` khỏi Role SALES. |
| Web | Form tạo GIR chỉ theo PR (Phân loại, HĐ, Kho, dòng PR, mục đích tùy chọn cho vật tư); gỡ chọn loại xuất, nguồn hàng, dialog gửi duyệt hai bước, `StepChip`, nhãn "Xác nhận" của Sales nguồn trong `DocActionDialog`, cờ kho trong Danh mục kho, type `StockSource`, action `SALES_CONFIRM`, i18n liên quan. |

Giữ: `inventory_lots.owner_user_id` (thông tin quản lý tồn, màn Lô tồn), toàn bộ GI/giữ chỗ/FIFO/SN.

## 4. Ảnh hưởng A/C và GI

- A/C: tạo, sửa (giữ dòng theo id), gửi duyệt, duyệt một cấp, từ chối, thu hồi, hủy, hoàn thành không đổi hành vi; `PO done`, hạn mức dòng PR, hạn mức dòng HĐ, kho hoạt động, quyền/kho người duyệt giữ nguyên.
- GI: chỉ xuất lô có HĐ nguồn = HĐ của GIR (như A/C trước đây); giữ chỗ, FIFO, SN, tranh chấp không đổi.

## 5. Kiểm thử

| Nhóm | Kết quả |
|---|---|
| Outbound (39): test mới B/D bị từ chối (400 với `issueType`/nguồn/category/Product nhập tay; `GIR_LINE_SOURCE_INVALID` khi thiếu dòng PR; picker nguồn 404), một người duyệt, detail không còn trường B/D, catalog/cột đã gỡ. Gỡ các test chỉ phục vụ B/D (kho cho phép, 2 bước, nguồn, D end-to-end, tranh chấp nguồn, giữ nguồn khi mất VIEW); giữ test tồn/giữ chỗ/FIFO/SN/tranh chấp của A/C | Pass |
| Migration: `workflow-candidate-groups` down/up qua cả 3 migration OA6, `data-scope`, `authorization` (lùi thêm OA6.3b, so grant trừ các khóa đã gỡ) | Pass |
| API targeted (14 suite: outbound, inbound, procurement, editing, sales-contract*, pr-scope, pr-dossier, data-scope, workflow-candidate, authorization, role-admin, app, dossier) | 257/257 |
| Web toàn bộ (Vitest) — test mới form/list/detail GIR không còn chức năng B/D; catalog test bỏ `GIR.SALES_CONFIRM` | 218/218 |
| API build, Web build, `git diff --check` | Pass |

Không full regression API; chỉ Test DB; không reset.

## 6. Deviation / ghi chú

- Migration dừng nếu DB còn GIR B/D hoặc dòng không có PR: đúng D07 (Clean Reset ở OA6.6), không xóa/migrate dữ liệu.
- Mã lỗi `INSUFFICIENT_AVAILABLE_STOCK` vẫn dùng cho tồn khả dụng tại GI (tên mã không liên quan luồng `AVAILABLE_STOCK`).
- Tài liệu: ghi chú OA6.3b ở 02 §B.2, 03 §3, 04 (Quản lý kho, phân công, gửi duyệt), 05 §D, ADR-0010/0012/0013; các mô tả B/D còn lại đánh dấu là lịch sử, không viết lại toàn văn.
