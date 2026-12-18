# Visual design cho khung hình 1920×1080

Token màu, font, cỡ headline, subtitle: lấy từ README *Visual guideline* — không định nghĩa lại ở đây. File này dạy **cách đánh giá** một khung hình.

## 1. Đúng nội dung ≠ đẹp

Một infographic có thể đúng mọi nhãn mà vẫn trông nghiệp dư. Dấu hiệu thường gặp:

- Khối nội dung lệch tâm thị giác (ví dụ cụm sơ đồ dồn lên trên, để trống dải 820–860 px phía dưới; hoặc nặng bên trái, nhẹ bên phải).
- Thẻ cùng vai trò nhưng khác kích thước/padding/bo góc; icon khác nét (1.6 vs 2.0), khác kích cỡ khung.
- Khoảng cách không theo nhịp: gap giữa thẻ 40, 56, 48 lẫn lộn.
- Thẻ có nửa dưới rỗng (ví dụ thẻ PR chỉ có tiêu đề + 2 vạch, cao 430) → co thẻ hoặc phân bố lại nội dung theo chiều dọc.
- Quá nhiều cấp chữ (> 3 cỡ trong một khung), quá nhiều màu nhấn.
- Chữ chạm viền: padding bên trong ô highlight/note < 12 px nhìn chật.

## 2. Lưới và căn chỉnh

- Lề an toàn trái/phải ≥ 80 px (title-safe ~ 5%). Nội dung ở `y` 38 (brandline) → ≤ 860 (trên vùng subtitle 220 px).
- Chọn trục trước: trục giữa dọc (x 960) cho bố cục đối xứng; hoặc các cột có tâm rõ (ví dụ 300 · 960 · 1620). Ghi trục trong comment.
- Phần tử cùng hàng chung **tâm y**; phần tử cùng cột chung **tâm x** hoặc mép. Kiểm bằng số (bounding box), không bằng mắt.
- Khoảng cách theo thang 8: 16 / 24 / 32 / 40 / 56 / 80. Khoảng cách trong nhóm < giữa nhóm (Gestalt proximity).
- **Optical alignment, không chỉ toán học:** căn theo *tâm thị giác* (avatar trong disc nặng phía dưới; tile có chip trạng thái treo dưới; thẻ có badge góc) và *visual bounds* thực (viền, ring, badge, bóng, phần nở khi `.pop`). Hai khoảng hở bằng số nhưng một bên có ring/bóng → nhìn không bằng; chỉnh theo mắt rồi xác nhận bằng frame phóng to.
- **Khoảng trống có chủ đích:** connector và khoảng trống phải cân đối (mũi tên quá ngắn trong khoảng rộng, hoặc khoảng hẹp bị mũi tên lấp kín đều là lỗi).
- **Cân bằng thị giác**, không nhất thiết đối xứng: khối lớn/đậm bên trái cần đối trọng bên phải. Tính tâm khối lượng thô của cụm nội dung; lệch > ~60 px so với tâm vùng nội dung (x 960, y ≈ 450–500) mà không có ý đồ → chỉnh.

## 3. Phân cấp

Thứ tự mong muốn: headline → đối tượng voice đang nói (highlight) → các nút sơ đồ → nhãn phụ. Kiểm bằng **squint test**: làm mờ khung (hoặc thu nhỏ còn 320 px); thứ nổi nhất phải là thứ voice đang nói. Highlight phải thắng bằng *tương phản* (viền đậm xanh + bóng), không bằng nhiều thứ cùng lúc.

## 4. Typography và khả năng đọc

- Trên điện thoại, khung 1080p bị thu ~3–5 lần. Chữ đồ hoạ thân ≥ 34 px (README), chữ UI trọng tâm trong khung đã chọn ≥ ~26 px hiệu dụng (VQ-07), nhãn phụ ≥ 26 px và không quá 1 dòng.
- Ngắt dòng theo nghĩa ("Purchasing / demand"), không để một từ mồ côi. Line-height 1.1–1.2 cho tiêu đề, 1.35 cho đoạn.
- Không chữ trắng trên nền xanh nhạt; tương phản chữ/nền ≥ 4.5:1 (WCAG AA), chữ lớn ≥ 3:1. Xám `#64748B` trên trắng ≈ 4.8:1 — mức xám nhạt nhất được dùng cho chữ; `#94A3B8` chỉ cho trang trí/disabled.
- Số và mã chứng từ: Be Vietnam Pro, không giãn chữ; giữ nguyên định dạng mã như UI (SC-2026-000001).

## 5. Màu có nghĩa

Màu là mã ngữ nghĩa, không trang trí. Bảng nghĩa: README (*Look*, *Permission vs Data scope*). Quy tắc thêm:

- Một trạng thái = một màu xuyên suốt video (đang nói = xanh đậm `#1F5FC4`; đã nói/ngữ cảnh = xanh nhạt `#8DB3EC`; chưa liên quan = xám `#B6C3D6`; kết quả tốt = xanh lá).
- Không dùng màu mới khi màu cũ đủ nghĩa. Màu mới phải có nghĩa mới và được ghi lại trong README.
- Không phụ thuộc màu duy nhất để truyền nghĩa quan trọng (thêm icon ✓ / − hoặc độ dày viền).

## 6. Nhất quán hình khối và minh hoạ

Thẻ: cùng `border` 2 px `--line`, radius 20–26, cùng bóng. Icon: line icon 24-grid, stroke 1.6–2.0 **thống nhất trong một khung**. Người: chỉ `art.js` (nếu thiếu đạo cụ, thêm vào `art.js` theo phong cách sẵn có, không vẽ người riêng). Disc nền sau người: cùng kích thước tương đối.

## 7. Subtitle safe area

Không có gì có nghĩa dưới y 860. Note/label của UI evidence đặt ở dải 760–850 (như `.note` top 772) và không chồng lên dải caption khi caption 2 dòng (caption cao ~120 px từ đáy 40 → đỉnh ≈ y 920; vẫn an toàn). Kiểm khung có caption dài nhất.

## 8. Câu hỏi tự phản biện trước khi coi khung là xong

1. Che headline đi, người xem còn hiểu sơ đồ nói gì không?
2. Có thứ gì trên khung không được voice nhắc và không giúp hiểu? → bỏ.
3. Có khoảng trống lớn không có chủ đích? Có vùng chật?
4. Nhìn trên điện thoại (thu ảnh còn 480 px rộng), đọc được nhãn chính không?
5. Đặt cạnh khung tương ứng của scene đã nghiệm thu: có giống "cùng một video" không?
