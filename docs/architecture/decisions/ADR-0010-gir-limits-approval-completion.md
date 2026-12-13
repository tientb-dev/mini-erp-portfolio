# ADR-0010: GIR — hạn mức dòng HĐ, duyệt hai bước `AVAILABLE_STOCK`, hoàn thành xuất, thu hồi

> **OA6.3b (D01, D09-N, D12-N):** GIR chỉ lập theo PR nguồn (A hàng bán, C vật tư). Luồng B/D (`AVAILABLE_STOCK`, xuất tồn cho HĐ khác) đã gỡ cùng nguồn HĐ/Sales, duyệt hai bước, quyền `GIR.SALES_CONFIRM`, cờ kho `allow_available_stock_issue` và cột `issue_type` (phân loại hàng bán/vật tư giữ ở `category`, lấy từ PR). GI chỉ dùng lô có HĐ nguồn = HĐ của GIR. Các mô tả B/D còn lại trong mục này là lịch sử. Migration `1734480000000-RetireAvailableStockIssue`.

> **Superseded một phần (INV5.1, [ADR-0021](ADR-0021-outbound-common-warehouse-group.md)):** mục "Duyệt hai bước `AVAILABLE_STOCK`", các câu về `AVAILABLE_STOCK` ở Hạn mức và Bổ sung (kho bảo hành) là lịch sử. GIR theo Nhóm kho, GI theo kho vật lý; người "Hoàn thành xuất" là người có `GIR.COMPLETE` thuộc nhóm ứng viên Nhóm kho (03 §10.3). Hạn mức, `execution_status`, điều kiện hoàn thành và Thu hồi GIR giữ nguyên, xét GI ở mọi kho.

- **Trạng thái:** Đã chấp nhận — 2026-11-13
- **Đóng:** U1, U3, U6, U8, W1 (một phần), W2 (phần GIR)

## Hạn mức
- Hạn mức theo `sales_contract_line_id` (chỉ dòng hàng bán; luồng A theo PR và B trực tiếp dùng chung; dòng vật tư không chiếm — ADR-0012). Luồng A/C còn có hạn mức dòng PR (ADR-0012). GIR `WAITING_FOR_APPROVE`/`APPROVED`/`REJECTED` chiếm hạn mức; `DRAFT` và `CANCELED` không (sửa đổi 2026-11-13 theo CT2, ADR-0012 — trước đây `DRAFT` chiếm); `COMPLETED` chỉ chiếm lượng thực xuất (Σ GI `APPROVED`).
- Kiểm tra khi Gửi duyệt/Duyệt GIR (và khi sửa số lượng GIR `REJECTED`, không tính trùng chính nó), trong transaction **khóa dòng HĐ** (`pessimistic_write`, qua facade Sales Contracts). Mọi thao tác thay đổi lượng chiếm hạn mức (kể cả Hủy GIR, hoàn thành xuất) đi qua cùng điểm khóa.
- Cách lưu lượng chiếm hạn mức (tổng hợp trên dòng HĐ hay tính bằng truy vấn) quyết định ở ERD; nếu dùng số tổng hợp thì cập nhật cùng transaction như ADR-0003.
- `AVAILABLE_STOCK`: thêm điều kiện ≤ tồn khả dụng (đọc từ Inventory, không giữ chỗ). Kiểm tra lại khi duyệt (cả hai bước).
- GIR không giữ chỗ Inventory; chỉ GI `WAITING_FOR_APPROVE` giữ chỗ (ADR-0004).

## Duyệt hai bước `AVAILABLE_STOCK` (ngoại lệ ADR-0007)
- Bước 1 người phụ trách nguồn hàng (trước đây ghi "Sales"; làm rõ bởi ADR-0012) → bước 2 Quản lý kho; `approval_status` vẫn `WAITING_FOR_APPROVE` cho đến khi bước 2 duyệt → `APPROVED`. Bước hiện tại lưu riêng (cột/bảng chốt ở ERD).
- Thu hồi làm mất hiệu lực xác nhận các bước của vòng cũ; vòng mới bắt đầu từ bước người phụ trách nguồn hàng. Lịch sử từng bước được lưu.
- Các loại chứng từ khác giữ một cấp.

## Hoàn thành xuất
- Trạng thái thực hiện riêng (`execution_status`) với giá trị `COMPLETED`; `approval_status` giữ `APPROVED`.
- Thao tác: khóa dòng GIR (`pessimistic_write`) → chặn nếu còn GI `DRAFT`/`WAITING_FOR_APPROVE` → tổng hợp lượng thực xuất → giải phóng phần dư khỏi hạn mức (khóa dòng HĐ) → đặt `COMPLETED`.
- Tạo GI cũng khóa dòng GIR → không có GI mới chen vào.

## Thu hồi GIR
- Về `DRAFT`. Cho phép khi chưa có GI, hoặc mọi GI đã `CANCELED` (không có GI `APPROVED`). Kiểm tra trong transaction khóa dòng GIR.

## Còn mở (đã đóng — xem Bổ sung)

## Bổ sung 2026-11-13 (đóng G1–G5)
- `execution_status`: `NOT_STARTED` / `IN_PROGRESS` / `COMPLETED`.
- Hoàn thành xuất chặn khi còn GI `DRAFT`/`WAITING_FOR_APPROVE`/`REJECTED`; thiếu số lượng → bắt buộc lý do.
- Từ chối ở bước người phụ trách nguồn hàng hoặc Quản lý kho → `REJECTED`, thông báo PM; duyệt lại từ đầu sau Thu hồi.
- Kho bảo hành/hàng hỏng mặc định không hợp lệ cho `AVAILABLE_STOCK`.
