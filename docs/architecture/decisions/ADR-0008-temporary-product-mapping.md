# ADR-0008 — Mã tạm và mã chính thực nhận

**Trạng thái** · DEC-19-03 và quyết định BA PO5 (Q5, Q-PO1-1).

- `temporary_products` thuộc Master Data. Mã tạm có mã, tên và mô tả, không có hãng hoặc ĐVT.
- HĐ dùng mã tạm hoặc mã chính để điền nhanh snapshot theo SC-LINE-INPUT-001. PR chọn danh mục, có thể trộn hai loại mã và hoàn tất theo workflow hiện hành.
- PO có thể hoàn tất với mã tạm. PO hoặc GRR editable xác định mã chính cho ID dòng PR và dùng chung kết quả. PO editable có thể thay bằng mã chính khác riêng theo dòng PO. Mã thay thế ưu tiên hơn mã chính gốc hoặc mã chính xác định. PR và nội dung gốc đã lưu của PO giữ nguyên.
- GRR lấy mã thực tế dòng PO `DONE`. GRR có thể xác định mã chính cho dòng còn mã tạm và phải có mã chính trước Gửi duyệt. Chọn mã chính đang hoạt động cùng ĐVT, bắt buộc lý do. Lưu thay đổi và lịch sử trước/sau cùng transaction.
- ĐVT kế thừa PR → PO → GRR, số lượng được kiểm tra theo ID dòng nguồn. Mã chính thực nhận phải cùng ĐVT với dòng GRR; không tự quy đổi.
- Khi đọc PO còn dùng mã tạm, hệ thống hiển thị mã chính xác định từ mapping nếu có. Khi xác nhận PO, lịch sử chụp thông tin đang hiển thị. PO Hoàn tất có mã chính tại thời điểm xác nhận giữ snapshot hiển thị đó. PO Hoàn tất còn mã tạm tại thời điểm xác nhận vẫn có thể hiển thị động theo mapping phát sinh sau; lịch sử xác nhận giữ mã tạm gốc. Hủy PO chụp mã thực tế trước khi giải phóng mapping. Mapping bị khóa khi còn PO hoặc GRR chưa hủy sử dụng, kể cả PO đang hiển thị động từ mapping. Bỏ ràng buộc cuối cùng giải phóng mapping trong cùng transaction, giữ snapshot và lịch sử. PO mới có thể xác định lại từ mã tạm gốc.
- GR, GIR, GI và tồn kho dùng mã chính. Liên kết PR → PO → GRR → GR giữ nguyên khi xác định hàng thực nhận.
- Chọn mã chính thực nhận và xác nhận Product được phép giao trên dòng HĐ là hai use case độc lập.
- Module sở hữu chứng từ kiểm tra trạng thái, quyền và nguồn trong transaction. Master Data khóa hoặc đánh dấu Product đã sử dụng qua facade để tuần tự với cập nhật ĐVT, mã, tên và cờ SN. Inbound gọi Procurement theo ADR-0003.

Xem [ADR-0017](ADR-0017-pr-business-completion.md) cho phạm vi phát hành.
