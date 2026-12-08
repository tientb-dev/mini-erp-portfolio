# ADR-0003: Procurement nhận tiến độ nhập từ Inbound

- **Trạng thái:** Đã chấp nhận — 2026-11-12
- **Một phần được thay thế bởi:** [ADR-0019](ADR-0019-inventory-inbound-common.md) §6 (INV1, 08/12/2026). Phụ thuộc một chiều Inbound → Procurement và `received_quantity` tổng hợp còn hiệu lực. Các dòng "cộng/trừ lượng cam kết" và "cập nhật số GRR chưa Hủy" **không được triển khai và không còn hiệu lực**: hạn mức Σ ĐNNK tính bằng `SUM` dưới khóa `FOR UPDATE` dòng PO; điều kiện Hủy PO đọc trực tiếp ĐNNK chưa Hủy (OPEN-QUESTIONS IM22).
- **Thay thế:** phương án port interface trong bản đề xuất ban đầu

## Bối cảnh
Procurement cần: hạn mức GRR theo dòng PO, tiến độ nhập trên PO, điều kiện "không có GRR chưa Hủy" khi Hủy PO Hoàn tất. Dữ liệu phát sinh ở Inbound. Inbound đã phụ thuộc Procurement (đọc dòng PO).

## Quyết định
Phụ thuộc một chiều **Inbound → Procurement**. GRR chỉ lấy PO `DONE` và thừa kế mã thực tế dòng PO theo ADR-0008. Dòng PO (hoặc PO) lưu số lượng tổng hợp; Inbound cập nhật qua facade Procurement trong cùng transaction:
- Gửi duyệt GRR: khóa dòng PO, kiểm tra và cộng lượng cam kết nhập.
- Từ chối / Thu hồi / Hủy GRR: trừ lượng cam kết.
- Duyệt GR: cộng lượng thực nhập → tình trạng nhập kho PO Chưa nhập kho / Nhập kho một phần / Đã nhập kho (03 §1).
- Thu hồi GR Đã duyệt (bổ sung 2026-11-12): trừ lượng thực nhập, cùng transaction với hoàn tác Inventory. Lượng cam kết GRR và số GRR chưa Hủy không đổi (GRR và GR vẫn tồn tại).
- Tạo / Hủy GRR: cập nhật số GRR chưa Hủy.

## Phương án bị loại
- Port interface do Inbound cài đặt: cần đăng ký chéo provider, dễ thành `forwardRef`.
- Event bus: thừa cho MVP, khó giữ atomic.
- Procurement truy vấn trực tiếp bảng Inbound: phá ranh giới module.

## Hệ quả
- Số tổng hợp là dữ liệu dẫn xuất → cần kiểm thử đối chiếu với Σ GRR/GR thực tế.
- Dòng PO là điểm khóa duy nhất cho hạn mức nhập, đơn giản hóa chống vượt đồng thời (B02).
