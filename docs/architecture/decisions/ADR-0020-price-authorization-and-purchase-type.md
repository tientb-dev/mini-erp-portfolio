# ADR-0020: Common Price Authorization, loại mua hàng và tài chính ĐNNK/Inventory

- **Trạng thái:** Accepted về nghiệp vụ (BA chốt PQ01–PQ16, IF-Q1–IF-Q6, INV2.6a Final BA Closure 10/12/2026). Nghiệp vụ: [03 §1f, §1g, §2d, §5a INV-FIN](../../03-BUSINESS-RULES.md), [04 §Quyền xem giá](../../04-PERMISSIONS.md#quyền-xem-giá-view_price). Phân tích: [runbook INV2.6a](../../runbooks/inv2.6a-price-and-import-specification.md).
- **Liên quan:** ADR-0017 (DEC-19-05/07 tiền tệ, tính tiền), ADR-0018 (Data Scope), ADR-0019 (ĐNNK/PNK Common).

## Bối cảnh

Giá hiện chỉ tồn tại ở PR (`purchase_requisition_lines.unit_price`, `tax_rate`, header tiền tệ/tỷ giá) và PO (`purchase_order_lines.unit_price`, `tax_rate`; header `currency_*`, `exchange_rate`, `exchange_rate_source`). HĐ, ĐNNK, PNK, lô tồn kho không có trường tài chính. Mọi người đọc được PR/PO đều thấy giá: API List PO trả `subtotal`, `taxTotal`, `total`; chi tiết PO trả `approvedUnitPrice` của PR. Không có quyền xem giá, không có cơ chế Permission Dependency.

## Quyết định

1. **Permission theo loại** `PR|PO|GRR|GR|INVENTORY.VIEW_PRICE`, `supported_scopes = '{}'`, không `admin_only`, ADMIN nhận qua trigger catalog. Không `SALES_CONTRACT.VIEW_PRICE` (HĐ không có giá), không quyền chung, không `EDIT_PRICE`.
2. **Một helper Common** trong Identity/Authorization: `canViewPrice(user, type)` = có grant `<type>.VIEW_PRICE` trên Role Active. Chỉ gọi **sau** khi module sở hữu đã xác nhận quyền đọc (VIEW + scope); helper không đọc chứng từ, không cấp đọc.
3. **Che giá theo chứng từ đang xem.** Module của chứng từ đang được đọc che giá ở mọi đường đọc (List, Detail, Lines, Picker, nguồn cho chứng từ khác qua facade) bằng SQL/serializer: không SELECT hoặc bỏ khóa; không trả rồi để frontend ẩn. Dữ liệu tài chính kế thừa từ chứng từ nguồn (đơn giá PR đã duyệt trên PO, đơn giá PO trên ĐNNK, tài chính ĐNNK trên PNK) theo `VIEW_PRICE` của **chứng từ đích**; facade nguồn trả giá khi module đích yêu cầu, không mở chứng từ nguồn (PQ04).
4. **Sort/filter/search** theo trường giá: whitelist loại trường giá khi thiếu quyền (400 nếu được yêu cầu tường minh).
5. **Ghi.** DTO giữ trường tài chính optional. Thiếu `VIEW_PRICE` mà request có trường tài chính → 403; có quyền nhưng trường không được sửa ở trạng thái/bước đó → 400 `FINANCE_FIELD_NOT_EDITABLE`. Cả hai trước khi ghi, không bỏ qua âm thầm. Vắng trường = giữ nguyên/kế thừa (mẫu `COALESCE($n, unit_price)` ở `po-commercial.ts`). Giá trị dẫn xuất luôn tính ở backend (`documentLineMoneySql`).
6. **Permission Dependency (PQ03, PQ13).** Validation dùng chung trong Identity (danh sách hằng hai cặp `PR.CREATE`→`PR.VIEW_PRICE`, `PO.CREATE`→`PO.VIEW_PRICE` trong code); không dependency engine, không bảng cấu hình DB. Kiểm ở hai nơi: (a) Role Management khi lưu role (`PERMISSION_DEPENDENCY_MISSING`, cùng khối kiểm `SCOPE_REQUIRED` của `role-admin.ts`); (b) guard thao tác PR/PO yêu cầu cả CREATE và VIEW_PRICE (phòng role lưu trước khi có kiểm tra). Không tự cấp tại runtime. Migration INV2.6b cấp `VIEW_PRICE` cho mọi role (kể cả tùy chỉnh) đang nắm CREATE tương ứng: additive, idempotent, không đổi Data Scope, có báo cáo (PQ15).
7. **Activity History (PQ12).** Giữ mức ghi nhận hiện tại; không thêm field-level audit. Audit INV2.6a: metadata PR/PO không chứa giá → không cần che khi đọc. Ràng buộc: thay đổi sau không ghi giá vào metadata; nếu buộc phải ghi thì module chỉ trả metadata đó cho người có `VIEW_PRICE`.
8. **Capability flags** trên response chi tiết: `canViewPrice`, `canEditFinance`, `financeComplete` (boolean, tính khi đọc, trả cho mọi người đọc được — PQ10). Frontend không tự suy luận (FRONTEND COMMON-PRICE-001). **BA chốt INV2.6b (G1):** PR/PO trả `canViewPrice`; `canEditFinance`/`financeComplete` hoãn đến INV2.6d (ĐNNK). **INV2.6d:** chi tiết ĐNNK trả `canViewPrice`, `canEditFinance` (= `GRR.VIEW_PRICE` và đang sửa được hoặc là người duyệt hiện tại), `financeComplete`; tài chính nằm trong khóa `finance` (header, dòng), `null`/vắng khi thiếu quyền. List dùng quyền hiệu lực của phiên (G4). Guard (b) của §6 chỉ áp cho tạo/sửa nội dung, không cho workflow/hồ sơ/ghi chú (03 PRICE-AUTH-09a).
9. **Loại mua hàng:** `purchase_orders.purchase_type varchar(10) NOT NULL DEFAULT 'DOMESTIC' CHECK IN ('DOMESTIC','IMPORT')`. ĐNNK/PNK **không lưu bản sao**; đọc qua `goods_receipt_requests.purchase_order_id` (PO `DONE` bất biến).
10. **Tài chính ĐNNK — lưu trên ĐNNK những gì ĐNNK sở hữu:**
    - Header `goods_receipt_requests`: `exchange_rate numeric` (> 0, ≤ 8 thập phân; mặc định tỷ giá PO khi tạo; `DOMESTIC` luôn = PO), `import_vat_amount numeric NULL` (≥ 0, precision VND), hóa đơn (`invoice_number`, `invoice_series`, `invoice_date`), tờ khai (`has_customs_declaration`, `customs_declaration_number`, `customs_declaration_date`, `customs_type_code`, `no_declaration_reason`).
    - Dòng `goods_receipt_request_lines`: `import_duty_amount numeric NULL` (≥ 0); `tax_rate numeric NULL` — `DOMESTIC` mặc định thuế suất dòng PO khi tạo, sửa được (PQ09), không ghi ngược PO.
    - Đơn giá nguyên tệ, tiền tệ: **đọc từ PO**. Thành tiền, quy đổi VND (làm tròn theo dòng), giá trị nhập hàng tham khảo, tổng gồm thuế: tính khi đọc (03 GRR-FIN-05).
    - Reset GRR-FIN-08 thực hiện trong service ở mọi lần ghi dòng/tỷ giá, trước khi kiểm quyền tài chính của request (reset không phải là "ghi giá" của người dùng).
11. **Duyệt kèm tài chính (PQ11):** endpoint Duyệt ĐNNK nhận payload tài chính optional (chỉ trường cho phép theo loại) cùng `version`/vòng/bước. Một transaction: khóa ĐNNK, kiểm phân công + `GRR.APPROVE` + scope, có payload thì kiểm `GRR.VIEW_PRICE`, ghi tài chính, kiểm đầy đủ (GRR-FIN-06), chuyển Đã duyệt, ghi lịch sử. Lỗi → rollback toàn bộ.
12. **PNK** không thêm cột tài chính; đọc từ ĐNNK nguồn (ĐNNK khóa khi còn PNK chưa Hủy, GRR-WF-04).
13. **Inventory Financial (PQ14, INV3):** read model tính khi đọc qua lô → dòng PNK → dòng ĐNNK → dòng/header PO; không snapshot trên `inventory_lots`, không reversal ledger. Lô bị xóa khi Thu hồi PNK (`inventory.service.ts`), nên chỉ lô hiệu lực có giá trị. Mẫu số = số lượng dòng ĐNNK = số lượng dòng PNK (một PNK không Hủy trên mỗi ĐNNK, `uq_goods_receipts_active_grr`; PQ16). Công thức 03 INV-FIN-01/02.

## Phương án bị loại

| Phương án | Lý do loại |
|---|---|
| Một quyền `PRICE.VIEW` toàn hệ thống | Trái BA-IMP-03 |
| Data Scope riêng cho VIEW_PRICE | Trái BA-IMP-04 |
| Ẩn giá chỉ ở frontend | Trái BA-IMP-06; API trực tiếp lộ giá |
| Bỏ qua âm thầm trường giá không được sửa | Trái quyết định BA (reject) |
| Giá kế thừa theo `VIEW_PRICE` của chứng từ nguồn | Trái PQ04 |
| Sao chép đơn giá/tiền tệ PO vào ĐNNK | Trùng dữ liệu; PO `DONE` đã bất biến |
| Sao chép tài chính vào PNK hoặc snapshot ở lô | Trùng dữ liệu; ĐNNK khóa khi có PNK; IF-Q6 |
| Field-level audit cho tài chính | Trái PQ12 |
| Lưu cờ "tài chính đầy đủ" trong DB | Trái PQ10 (tính từ dữ liệu) |
| Suy ra loại mua hàng từ NCC/Product | Trái BA-IMP-01 |

## Hệ quả

- PR/PO đã nghiệm thu thay đổi đường đọc (List, Detail, Lines, nhu cầu mua, picker dòng PO), DTO ghi, Role Management (kiểm phụ thuộc) và UI grid/totals; workflow không đổi.
- Test hiện có giả định mọi người đọc đều thấy giá phải cập nhật theo grant mặc định mới (không nới kiểm tra).
- Migration additive: catalog permission + grant; `purchase_type`; cột ĐNNK. Rollback theo runbook INV2.6a §7.
- ĐNXK/PXK, Inventory, Traceability dùng cùng helper và quy tắc.
