# OA6.3c – Nguồn gốc lô hàng và lựa chọn lô khi xuất kho

**Trạng thái:** Chờ BA ACCEPTED OA6.3c. Thiết kế: [OA6.0 §3.3, §7](oa6.0-current-state-review.md) (D01, D11-N). Branch `feat/document-business-refinement`.

## 1. Truy xuất nguồn gốc lô

- Khi Duyệt GR, `InventoryFacade.receive` ghi `inventory_lots.purchase_requisition_line_id` lấy qua `ProcurementFacade.sourceLines` (GR line → GRR line → **PO line → PR line → PR**), cùng HĐ nguồn và Sales phụ trách như trước (một truy vấn, thay `sourceContracts`). Giá trị bất biến; một dòng PR mua qua nhiều PO/nhiều GR có nhiều lô cùng dòng PR.
- **Mã tạm → mã chính (đã xác minh):** dòng GR lấy Product từ dòng PR (`prl.product_id`, `inbound.service.ts` tạo GR); PO từ dòng PR mã tạm bị chặn; GIR chỉ nhận dòng PR có mã chính (`lockLinesForIssue … product_id IS NOT NULL`). Vì vậy lô, dòng PR và dòng GIR luôn cùng Product; không có trường hợp đối chiếu Product khác bản chất trong code hiện hành. Ràng buộc chính là **dòng PR**; Product chỉ kiểm thêm.

## 2. Lựa chọn lô và SN

- **Hàng không SN:** dòng GI gửi `lots: [{ inventoryLotId, quantity }]` (không trùng lô, số nguyên dương, tổng = số lượng dòng). Lưu ở bảng mới `goods_issue_line_lots` khi tạo/sửa GI (nháp chưa giữ chỗ), giữ qua Từ chối/Thu hồi để gửi lại.
- **Hàng SN:** giữ cơ chế chọn SN; SN phải thuộc lô của đúng dòng PR (danh sách gợi ý và backend đều lọc theo `purchase_requisition_line_id`); lô suy từ SN.
- **Lô hợp lệ:** cùng kho GIR, cùng Product, `purchase_requisition_line_id` = dòng PR của dòng GIR (HĐ và mapping dòng HĐ theo dòng PR: hàng bán có dòng HĐ, vật tư không bắt buộc). Tồn khả dụng = `on_hand − reserved` của lô.
- `GET /goods-issue-request-lines/:id/available-lots`: lô hợp lệ còn khả dụng, cũ trước (GR, ngày nhập, đã nhập, khả dụng).
- **Không FIFO**, không tự lấy lô khác khi lô đã chọn thiếu.

## 3. Giữ chỗ và đồng thời

- Dùng nguyên `reserve → allocate → issue/release` và `goods_issue_line_allocations`. Chỉ thay bước lập kế hoạch: từ lô đã chọn (hoặc lô của SN) thay cho FIFO.
- Khi Gửi duyệt GI: khóa `inventories` (theo Product) rồi khóa các lô đã chọn `FOR UPDATE` theo `(approved_at, id)` — cùng thứ tự với release/issue/thu hồi GR. Dưới khóa kiểm lại kho, Product, dòng PR (`STOCK_OUT_OF_SCOPE`) và khả dụng từng lô (`INSUFFICIENT_AVAILABLE_STOCK`); lỗi → rollback toàn bộ, không giữ chỗ.
- Nhiều GI cùng chọn một lô: tuần tự theo khóa lô, không vượt tồn. Hạn mức dòng GIR/PR/HĐ, quyền, kho giữ nguyên.
- Thu hồi GR: lô đang được GI chưa hủy chọn → `GR_STOCK_IN_USE` (như SN); lựa chọn của GI đã hủy bị xóa cùng lô.

## 4. Schema / API / UI

- Migration `1734566400000-LotPurchaseRequisitionLine`: `inventory_lots.purchase_requisition_line_id NOT NULL` + index `(warehouse_id, purchase_requisition_line_id)`; bảng `goods_issue_line_lots`. Dừng nếu DB đã có lô (không backfill — Clean Reset OA6.6). `down()` gỡ cả hai.
- API: `lots` trên dòng GI (create/PATCH); `available-lots`; detail GI trả `lines[].lots`; `available-serials` lọc theo dòng PR. Mã lỗi mới `GI_LOT_SELECTION_MISMATCH`.
- Web (`CreateGiDialog`): không có lô → thông báo nguyên nhân, không tạo được; một lô → tự điền toàn bộ số lượng, cảnh báo nếu vượt khả dụng, người dùng xác nhận bằng nút Tạo; nhiều lô → nhập số lượng từng lô, báo lỗi khi tổng ≠ số lượng xuất. Hiển thị GR, ngày nhập, khả dụng. Chi tiết GI hiển thị lô đã chọn. SN giữ picker cũ (đã lọc nguồn gốc).

## 5. Kiểm thử

| Nhóm | Kết quả |
|---|---|
| Outbound (39): test mới — lô ghi đúng dòng PR qua 2 PO/2 GR; giữ chỗ đúng lô chọn (nhiều lô một dòng, lô mới trước — không FIFO), duyệt tiêu thụ đúng lô, xuất nhiều đợt; từ chối lô sai dòng PR (cùng HĐ/Product), sai kho, sai Product, tổng lệch, lô trùng, SN+lô; lô thiếu không tự bù và rollback; lô bị đổi sau nháp được kiểm lại khi gửi; SN chỉ từ lô đúng dòng PR; từ chối/thu hồi giải phóng đúng lô và giữ lựa chọn; 4 GI đồng thời trên một lô (6 khả dụng, 4×2) → 3 thành công, 1 `INSUFFICIENT_AVAILABLE_STOCK`; HĐ khác không xuất tồn của HĐ này | Pass |
| Test cũ cập nhật: fixture xuất từ PR đã nhập; GI không chỉ định lô được tự điền như UI; các test FIFO thay bằng chọn lô; test thu hồi GR cập nhật mã chặn (xem §6) | Pass |
| Inbound (22), migration down/up (`workflow-candidate-groups`, `data-scope`, `authorization`) | Pass |
| API targeted (12 suite) | 233/233 |
| Web toàn bộ (+3 test chọn lô: một lô tự điền, nhiều lô chia số lượng, không có lô) | 221/221 |
| API build, Web build, `git diff --check` | Pass |

## 6. Deviation / ghi chú cho BA

- **Hệ quả quy tắc CT11 (không đổi code):** vì GI chỉ dùng lô của chính dòng PR, quy tắc có sẵn "GIR có GI chưa hủy → mọi GR của dòng PR đó không được Thu hồi" (`GR_LINKED_TO_GOODS_ISSUE`) luôn áp dụng trước quy tắc lô/SN (`GR_STOCK_IN_USE`); sau khi hủy GI, GR đầu tiên vẫn bị chặn bởi `GR_REFERENCED_BY_GIR` cho đến khi hủy GIR. Hành vi chặn không đổi, chỉ mã lỗi trả về khác trước trong các kịch bản này. `GR_STOCK_IN_USE` giữ làm lớp bảo vệ thứ hai.
- Migration dừng nếu đã có lô (Dev cũ) — đúng D07, Clean Reset ở OA6.6.
- `inventory-reconcile.sql` không đổi (đối soát số lượng, không phụ thuộc nguồn gốc).
- Tài liệu: ghi chú OA6.3c ở 02 §B.4, 03 §4/§5, 05 §D, ADR-0013; mô tả FIFO cũ đánh dấu được thay thế.
