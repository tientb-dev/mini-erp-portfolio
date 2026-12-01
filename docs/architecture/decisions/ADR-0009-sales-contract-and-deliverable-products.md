# ADR-0009: HĐ bán, dòng HĐ và Product được phép giao

- **Trạng thái:** Đã chấp nhận — 2026-11-13
- **Đóng:** U2, U4, U7 (một phần), I2. **Thay thế:** T3 ("dòng HĐ chỉ dùng mã chính").

> **OA4.0 BA Accepted.** D01/D02/D06 bổ sung eligibility khi phân công Sales/PM và khi chốt HĐ. Phân công PM trên HĐ ACTIVE là ngoại lệ có quyền và scope riêng, version và audit. Sales vẫn khóa từ lúc chốt theo CT17. OA4.2 áp vào nghiệp vụ HĐ. [Quyết định BA](../../runbooks/oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

## Phạm vi áp dụng

**OA6.3a (D01, D09):** luồng đề xuất/xác nhận mã giao đã gỡ (bảng `sales_contract_line_products`, quyền `SALES_CONTRACT.PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, API, UI). Mã nội bộ xác định tại dòng PR; GIR kế thừa qua dòng PR nguồn, không mapping lại. Các mục về liên kết Product được phép giao bên dưới là lịch sử, không còn hiệu lực. Migration `1734393600000-RetireProductProposals`.

## Quyết định
- HĐ có `status`: `DRAFT`, `ACTIVE`, `CANCELED` — **không** dùng `approval_status`, không workflow duyệt. Sales tạo/sửa/chốt; chỉ HĐ `ACTIVE` được PR/GIR tham chiếu.
- HĐ `ACTIVE` khóa nội dung; HĐ đã được PR/GIR tham chiếu khóa khách hàng, PN, UoM, số lượng, điều khoản liên quan.
- Dòng HĐ có ID riêng (`sales_contract_lines.id`) và snapshot hàng hóa. SC-LINE-INPUT-001 quy định dòng mới không có FK danh mục; BA cho phép bỏ tham chiếu catalog legacy sau khi kiểm dependency.
- Liên kết **dòng HĐ ↔ nhiều Product** được phép giao (tên bảng chốt ở ERD): PM đề xuất kèm lý do; Sales xác nhận/từ chối; lưu người xác nhận, thời điểm, ghi chú/số phụ lục.
- Liên kết nhu cầu trên PR, xác định mã chính thực nhận ở GRR và xác nhận Product được phép giao là các trách nhiệm độc lập.
- Liên kết PR theo DEC-19-02. GIR theo các liên kết nguồn và hạn mức tại ADR-0012.

## Ranh giới module
- Sales Contracts sở hữu HĐ và dòng HĐ (OA6.3a: không còn liên kết Product được phép giao). Procurement và Outbound phụ thuộc Sales Contracts qua facade (đúng đồ thị ADR-0002).
- Outbound gọi facade Sales Contracts để: kiểm tra HĐ `ACTIVE` và khóa dòng HĐ khi kiểm tra hạn mức (ADR-0010). Kiểm tra Product đã xác nhận đã gỡ ở OA6.3a.

## Ngoài MVP / chưa chốt
- Phụ lục, điều chỉnh HĐ đã chốt, versioning: ngoài MVP.

## Bổ sung 2026-11-13 (đóng H1–H5)
- HĐ `ACTIVE` không quay lại `DRAFT`. Hủy từ `DRAFT` hoặc `ACTIVE` khi không còn PR/GIR chưa hủy tham chiếu, bắt buộc lý do (OA6.1 D03, Business Rules §9.1); đề xuất "chỉ hủy từ DRAFT" của Phase 5.2.3 không áp dụng.
- Đề xuất Product cho dòng HĐ: `PENDING` → `APPROVED` | `REJECTED`. Không thu hồi `APPROVED` khi còn GIR chưa `CANCELED` dùng. Đề xuất chưa `APPROVED` không làm Product "đã sử dụng".
- Không hạn mức riêng theo Product; chỉ theo dòng HĐ.
