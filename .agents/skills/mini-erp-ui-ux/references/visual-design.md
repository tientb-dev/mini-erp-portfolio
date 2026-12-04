# Chất lượng thị giác cho màn hình ERP

Đọc khi thiết kế bố cục mới, polish màn hình, hoặc khi màn hình "đúng chức năng nhưng trông chưa ổn". Đây là cách nhìn, không phải bảng số đo: mọi con số cụ thể lấy từ theme và FRONTEND.md.

Thẩm mỹ và hiệu quả không đối lập. Ở ERP, một màn hình đẹp là màn hình mà **cấu trúc thị giác phản ánh đúng cấu trúc công việc**: thứ quan trọng nổi, thứ liên quan gần nhau, thứ hiếm dùng lùi lại.

## 1. Phân bổ không gian

- Chia diện tích theo **tầm quan trọng × tần suất dùng × độ dài nội dung thật**, không chia đều. Lưới dòng hàng của chứng từ thường đáng phần lớn chiều cao; thông tin chung chỉ cần đủ để nhận diện và chỉnh.
- Chiều rộng trường nhập liệu gợi ý độ dài giá trị: mã ngắn, số lượng, ngày không nên rộng bằng tên đối tác hay địa chỉ. Một ô mã dài cả hàng hoặc một ô tên bị cắt chữ đều là tín hiệu sai tỷ lệ.
- Không áp dụng máy móc "luôn 3 cột" hay "luôn 4:8". Hỏi: với dữ liệu thật, hàng này có cân không, mắt có phải nhảy xa không, có ô nào trống lạc lõng không?
- Trường đọc cùng nhau đặt cạnh nhau (Số lượng + ĐVT, Từ ngày + Đến ngày, Tiền tệ + Tỷ giá). Trường hiếm dùng gom cuối hoặc vào section phụ.

## 2. Cân đối và nhóm

- Nhóm bằng **khoảng cách** trước, bằng đường viền/card sau. Khoảng cách trong nhóm phải nhỏ rõ rệt so với khoảng cách giữa nhóm; nếu hai khoảng gần bằng nhau, mắt không thấy nhóm.
- Ít khung lồng khung. Card trong card trong tab thường là dấu hiệu thiếu phân cấp, không phải thừa tổ chức.
- Mép trái thống nhất: tiêu đề, nhãn section, trường đầu tiên, cột đầu bảng nên chung một vài đường dóng. Màn hình "lộn xộn" thường do có quá nhiều mép khác nhau.
- Khoảng trắng phải có chủ đích: một khoảng trống lớn ở bên phải hàng cuối, hoặc footer cách nội dung quá xa, làm màn hình trông chưa xong.

## 3. Typography, màu, viền, điểm nhấn

- Ít cấp chữ, khác biệt rõ: tiêu đề trang > tiêu đề section > giá trị > nhãn/phụ chú. Phân cấp bằng cỡ **và** độ đậm/màu, không chỉ bằng in hoa.
- Nhãn mờ hơn giá trị; giá trị chỉ đọc vẫn phải dễ đọc, không xám nhạt như disabled.
- Màu là tín hiệu, không trang trí: primary cho hành động/liên kết, đỏ cho phá hủy/lỗi, xanh cho hoàn tất, cam cho cảnh báo/chờ. Một màn có nhiều màu nhấn cạnh tranh = không còn điểm nhấn.
- Trạng thái dùng StatusChip nhất quán; không tô màu cả dòng/khối khi một chip đủ nói.
- Viền và divider mảnh, ít; dùng nền nhạt hoặc khoảng cách thay cho viền khi được.
- Số liệu: chữ số đều (tabular), căn phải, cùng số chữ số thập phân trong cột, đơn vị/tiền tệ rõ.

## 4. Bảng dữ liệu đọc nhanh

- Thứ tự cột theo cách người dùng **quét**: định danh (mã, tên) bên trái → thuộc tính phân loại → số lượng/tiền → trạng thái → thao tác cuối.
- Cột rộng theo nội dung: mã và ngày hẹp, tên co giãn, số đủ cho giá trị lớn nhất hợp lý. Cột nào cũng bị cắt "..." là dấu hiệu chưa tính độ rộng.
- Mật độ dòng gọn, nhưng hàng phải tách được bằng mắt (zebra nhẹ hoặc divider, hover rõ). Header cột khác biệt với dòng dữ liệu.
- Làm nổi điều người dùng cần hành động: dòng thiếu dữ liệu, vượt số lượng, chờ mình duyệt — bằng icon/chip/màu chữ có chủ đích, không phải mọi thứ đều đậm.
- Tổng và tóm tắt nằm ngoài vùng cuộn, thẳng hàng với cột tương ứng khi có thể.
- Trạng thái rỗng nói lý do và bước tiếp theo, không chỉ "Không có dữ liệu".

## 5. Nhận diện màn hình "chưa chuyên nghiệp"

Màn hình đúng chức năng nhưng thiếu tinh tế thường có một hoặc vài dấu hiệu:

- Mắt không biết bắt đầu từ đâu — không có điểm nhấn, hoặc có quá nhiều.
- Các ô cùng rộng bất kể nội dung; hàng cuối lẻ loi; khoảng trống lớn vô cớ.
- Nhiều mép dóng, nhiều kiểu khoảng cách, nhiều cỡ chữ gần giống nhau.
- Viền/card/bóng chồng chất; màu dùng để "cho đẹp".
- Nút và trường không cùng chiều cao trong một hàng; icon lệch baseline với chữ.
- Chữ bị cắt, xuống dòng xấu, số không thẳng cột.
- Một màn mới trông "khác họ" so với HĐ/PR mà không có lý do nghiệp vụ.

Cách kiểm nhanh: nheo mắt nhìn screenshot (hoặc thu nhỏ 50%) — khối chính, nhóm và điểm nhấn còn nhận ra không? Nếu mọi thứ thành một mảng xám đều, phân cấp chưa đủ.

## Nguồn tư duy

Chắt lọc tinh thần từ skill Frontend Design (hướng thẩm mỹ có chủ đích, tránh mặc định "template"), UI UX Pro Max (phân cấp, tỷ lệ, hệ màu/chữ có hệ thống) và Vercel Web Design Guidelines (căn chỉnh, chữ số tabular, trạng thái rỗng/loading/lỗi, focus, không layout shift) — đã điều chỉnh cho ERP mật độ cao. Không sao chép nguyên văn.
