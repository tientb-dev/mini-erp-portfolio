# ADR-0012: Dòng hàng bán, dòng vật tư và bốn luồng GIR

> **OA6.3b (D01, D09-N, D12-N):** GIR chỉ lập theo PR nguồn (A hàng bán, C vật tư). Luồng B/D (`AVAILABLE_STOCK`, xuất tồn cho HĐ khác) đã gỡ cùng nguồn HĐ/Sales, duyệt hai bước, quyền `GIR.SALES_CONFIRM`, cờ kho `allow_available_stock_issue` và cột `issue_type` (phân loại hàng bán/vật tư giữ ở `category`, lấy từ PR). GI chỉ dùng lô có HĐ nguồn = HĐ của GIR. Các mô tả B/D còn lại trong mục này là lịch sử. Migration `1734480000000-RetireAvailableStockIssue`.

> **PROD5.2a (2026-12-16, BA chốt):** CT1 `PO done` (mọi dòng PR đặt đủ) được thay bằng hạn mức theo dòng PR: min(SL dòng PR, SL đã đặt PO `DONE`) − GIR đang chiếm; PR vẫn phải `DONE`. Các câu "PR đã `PO done`" và "Mất `PO done`" bên dưới là lịch sử. Quy tắc hiệu lực: 03 §3 CT1-01…06 và PO-CANCEL-GIR (§6).

- **Trạng thái:** Đã chấp nhận — 2026-11-13 (bổ sung cùng ngày: đóng CM1–CM6; đóng CT1, CT2, CT9)
- **Sửa đổi:** ADR-0004 (thêm chiều người phụ trách nguồn hàng cho tồn kho), ADR-0009 (dòng PR/GIR tham chiếu `sales_contract_line_id`), ADR-0010 (phạm vi hạn mức; bước 1 của `AVAILABLE_STOCK`), 01 §3.4/§5/§6, 02 §A/§B/§C, 03 §1, §3, §5, §10.1.

## Bối cảnh
Ngoài hàng bán theo dòng HĐ, dự án còn mua và xuất **vật tư/phụ kiện triển khai hoặc dự phòng** cho HĐ. Các vật tư này không tương ứng với dòng HĐ nào. Ngoài ra, khi xuất trực tiếp từ tồn kho cần biết ai đang phụ trách nguồn hàng để xin đồng ý trước khi Quản lý kho duyệt.

Tài liệu này tách ba loại nội dung: **nghiệp vụ đã chốt**, **hiện trạng code đã xác minh** và **chưa chốt kỹ thuật**.

## 1. Nghiệp vụ đã chốt

### 1.1 Phân loại dòng
- PR và GIR gắn **một HĐ `ACTIVE` ở cấp chứng từ**.
- Mỗi dòng PR/GIR có **phân loại tường minh**: **hàng bán** hoặc **vật tư** (vật tư/phụ kiện triển khai, dự phòng) (CM4).
- MVP **không trộn** hàng bán và vật tư trong cùng một PR hoặc cùng một GIR (CM3).
- Dòng PR hàng bán bắt buộc `sales_contract_line_id` trước Gửi duyệt; dòng PR vật tư có thể để trống. Hạn mức và liên kết GIR theo §1.4.
- Trùng Product không đồng nghĩa trùng dòng HĐ. GIR giữ liên kết nguồn theo ID dòng.

### 1.2 Chọn hàng và liên kết dòng HĐ trên PR
- Cả hai loại PR chọn mã chính hoặc mã tạm từ toàn bộ danh mục, theo DEC-19-02 và DEC-19-03.
- Mỗi dòng PR liên kết tối đa một dòng HĐ, một dòng HĐ có thể phục vụ nhiều dòng PR. Chỉ gợi ý khi trùng đúng một định danh danh mục; người tạo có thể thay đổi. Dòng HĐ nhập tự do được chọn thủ công.

### 1.4 Bốn luồng GIR (CM1, CM2)
| Luồng | Phân loại | Nguồn | Quy tắc chính |
|---|---|---|---|
| A. Hàng bán theo PR | Hàng bán | Dòng PR thuộc PR đã `PO done` | Giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR **và** hạn mức giao còn lại của dòng HĐ |
| B. Hàng bán trực tiếp | Hàng bán | `AVAILABLE_STOCK` | **Ngừng từ OA6.3a** (D01, xác nhận mã giao đã gỡ); backend từ chối `GIR_AVAILABLE_STOCK_SALES_RETIRED`, gỡ hẳn ở OA6.3b |
| C. Vật tư theo PR | Vật tư | Dòng PR thuộc PR đã `PO done` | Giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR; không áp hạn mức dòng HĐ |
| D. Vật tư trực tiếp | Vật tư | `AVAILABLE_STOCK` | Không cần PR hay dòng HĐ; vẫn gắn HĐ; **bắt buộc ghi mục đích sử dụng**; không áp hạn mức PR/HĐ |

- Hàng bán (A và B) **dùng chung hạn mức giao của dòng HĐ**, kể cả khi nhiều PR tham chiếu cùng dòng HĐ.
- **`PO done` (CT1):** PR `DONE` có từng dòng được đặt đủ theo tổng PO `DONE`, kể cả mã tạm. Kiểm tra khi chọn nguồn và Gửi duyệt GIR A/C. GIR chỉ dùng mã chính thực tế. Chi tiết tại [Business Rules §3](../../03-BUSINESS-RULES.md).
- **Mất `PO done`** (đã chốt 2026-11-13): `PO done` là **điều kiện để Gửi duyệt** GIR A/C, kiểm tra tại backend ở mỗi lần Gửi duyệt (GIR `DRAFT`, và GIR `REJECTED` sửa rồi Gửi duyệt lại), không chỉ khi hiển thị danh sách PR. PR không còn `PO done` → chặn Gửi duyệt. GIR **đã Gửi duyệt hợp lệ** không bị tự động Hủy, Thu hồi hay đổi trạng thái khi PR mất `PO done` sau đó; tiếp tục theo workflow và hạn mức hiện hữu (không hồi tố). PR đạt lại `PO done` → được Gửi duyệt.
- **Hạn mức GIR** (CT2, áp dụng cho dòng HĐ và dòng PR): `WAITING_FOR_APPROVE`, `REJECTED`, `APPROVED` chiếm; `DRAFT`, `CANCELED` không. Kiểm tra khi Gửi duyệt (kể cả `DRAFT` tạo trước) và Duyệt; sửa số lượng GIR `REJECTED` kiểm tra lại, không tính trùng chính nó; có kiểm soát đồng thời. GIR `COMPLETED` chỉ chiếm lượng thực xuất (ADR-0010); không cộng trùng GIR và GI. Thay thế quy tắc cũ "`DRAFT` chiếm hạn mức".
- **Luồng C** (CT9): mục đích sử dụng chỉ tham khảo, có thể kế thừa từ PR, không bắt buộc nhập lại, không là điều kiện hạn mức/duyệt. Luồng D vẫn bắt buộc ghi mục đích sử dụng.
- Luồng A/C phê duyệt một cấp (mặc định); duyệt hai bước chỉ áp dụng `AVAILABLE_STOCK` (B/D). A/C dùng `issue_type = PURCHASE_REQUISITION` (CT10). Trong một GIR, cặp (dòng PR, mã chính thực tế) là duy nhất, giữ hạn mức chung theo dòng PR. GI kế thừa mã và kiểm tra lô theo mã, dòng PR và kho.
- Luồng A/C hiển thị lượng đã nhập của đúng cặp dòng PR và mã thực tế qua GR `APPROVED`. Lượng nhập dùng để tham khảo. Hạn mức GIR tính chung theo dòng PR.
- Vật tư trực tiếp (D) dùng `AVAILABLE_STOCK`. Nguồn hàng (`AVAILABLE_STOCK`) và mục đích sử dụng (vật tư) là hai thông tin riêng.

### 1.5 Nguồn hàng và phê duyệt (luồng B/D)
- Chọn tồn theo thứ tự **Kho → Người phụ trách nguồn hàng → Product**.
- Một GIR chỉ lấy từ **một kho và một người phụ trách nguồn hàng**; được chọn nhiều Product của người đó. Kho hoặc người phụ trách khác → GIR khác.
- Duyệt hai bước: **người phụ trách nguồn hàng đồng ý → Quản lý kho duyệt**. Người phụ trách nguồn hàng có thể khác Sales của HĐ nhận hàng.
- Người phụ trách nguồn hàng được ghi nhận **khi duyệt GR**, thường là Sales phụ trách HĐ mà hàng được mua để phục vụ; không mặc định là Sales của HĐ nhận hàng.
- Tồn kho phải phân biệt lượng theo người phụ trách nguồn hàng, không chỉ theo Kho + Product.
- MVP không hỗ trợ nhiều kho trong một GIR hoặc nhóm kho.

### 1.6 Số lượng
Các con số sau là riêng biệt và không được dùng thay cho nhau: số lượng dòng HĐ, PR, PO, GR thực nhập, GIR đề nghị/được duyệt, GI thực xuất và tồn khả dụng. Tồn khả dụng được kiểm soát tại GI theo quy trình hiện có (03 §4).

### 1.7 Giữ nguyên
Phê duyệt một cấp cho các chứng từ khác, người tạo không tự duyệt, phạm vi kho, SN, Inventory chỉ biến động bởi GR/GI Đã duyệt, audit, mapping mã tạm (ADR-0008), đánh số/không xóa (ADR-0011), cờ `allow_available_stock_issue`.

## 2. Hiện trạng code đã xác minh (commit `6bd673e`)
- `purchase_requisition_lines.sales_contract_line_id` và `goods_issue_request_lines.sales_contract_line_id` là `NOT NULL`; không có cột phân loại dòng (`1731542400000-InboundChain.ts`, `1731628800000-OutboundChain.ts`).
- `goods_issue_request_lines` không có liên kết tới dòng PR; GIR `SALES_CONTRACT` hiện chọn trực tiếp dòng HĐ, không qua PR.
- Không có trạng thái, cột hay truy vấn nào biểu diễn `PO done`; Gửi duyệt GIR chưa kiểm tra `PO done` (GIR hiện chưa liên kết dòng PR). Có sẵn hạn mức Σ dòng PO (`WAITING_FOR_APPROVE` + `APPROVED`) ≤ dòng PR và truy vấn `usedQuantity` theo dòng PR (`modules/procurement/procurement.service.ts`) — có thể dựa vào để tính Σ PO `APPROVED` theo dòng PR, nhưng chưa có.
- Hạn mức GIR hiện tính mọi GIR `approval_status <> 'CANCELED'` (gồm `DRAFT`) và kiểm tra cả khi tạo/sửa (`modules/outbound/gir.service.ts`) — **lệch với CT2**, cần sửa khi implementation.
- `goods_issue_requests.issue_type` chỉ có `SALES_CONTRACT` / `AVAILABLE_STOCK` (CHECK constraint); `approval_step` chỉ dùng cho `AVAILABLE_STOCK`.
- Chuỗi truy vết dòng đã có: `purchase_order_lines.purchase_requisition_line_id` → `goods_receipt_request_lines.purchase_order_line_id` → `goods_receipt_lines.goods_receipt_request_line_id`.
- `inventories` duy nhất theo `(warehouse_id, product_id)`; `inventory_serials` và GR không lưu người phụ trách nguồn hàng.
- `sales_contracts` không có trường Sales phụ trách (chỉ `created_by`).
- Bước 1 `AVAILABLE_STOCK` giao cho người có quyền `GIR.SALES_CONFIRM` do người tạo chọn (IM15); chưa ràng buộc phải là người phụ trách nguồn hàng.
- Hạn mức dòng HĐ được khóa qua `SalesContractFacade.lockActiveLines` (`modules/outbound/gir.service.ts`).
Toàn bộ mục 1 **chưa được triển khai**.

## 3. Hệ quả
- Kiểm tra "dòng HĐ thuộc đúng HĐ của chứng từ" vẫn áp dụng cho dòng hàng bán (A34, C01).
- Luồng A/B khóa dòng HĐ (`pessimistic_write`); luồng A/C khóa thêm dòng PR khi kiểm tra hạn mức dòng PR. Thứ tự khóa đề xuất: ARCHITECTURE §2.1a.
- Lịch sử SN: nguồn xuất GIR → GI → HĐ vẫn đầy đủ vì HĐ gắn ở cấp chứng từ.
- ADR-0004 phải mở rộng chiều người phụ trách nguồn hàng; mô hình cụ thể chưa chốt.

## 4. Chưa chốt (OPEN-QUESTIONS §1)
Các câu hỏi tại baseline của §2 (lịch sử): mô hình tồn kho theo người phụ trách và cơ chế phân bổ xuất theo dòng GR/lô; nguồn tồn của GI cho luồng A/C; cách xác định người phụ trách nguồn hàng mặc định khi duyệt GR; schema phân loại dòng và mục đích sử dụng. Không triển khai theo giả định.
