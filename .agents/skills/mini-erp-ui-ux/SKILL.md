---
name: mini-erp-ui-ux
description: Tư duy thiết kế, chất lượng thị giác và tự review UI/UX cho Mini ERP (danh sách, chi tiết chứng từ, form, dialog, danh mục). Dùng khi tạo mới, sửa, polish hoặc review bất kỳ màn hình nào trong apps/web, trước khi bàn giao cho BA.
---

# Mini ERP UI/UX

Skill này dạy **cách nghĩ và cách tự kiểm**, không thay thế quy chuẩn. Quy chuẩn cụ thể (component, layout, mã COMMON-*) nằm ở [FRONTEND.md](../../../docs/architecture/FRONTEND.md) — đọc đúng mục liên quan, không chép lại ở đây. Nghiệp vụ: [Business Flows](../../../docs/02-BUSINESS-FLOWS.md), [Business Rules](../../../docs/03-BUSINESS-RULES.md), [Permissions](../../../docs/04-PERMISSIONS.md).

Người dùng ERP làm việc hàng giờ, lặp lại cùng thao tác, cần đọc nhanh và không sai. Mục tiêu không phải "đẹp" mà là: **nhìn đúng chỗ, thao tác ít bước, không bất ngờ, không mất dữ liệu.**

## 1. Trước khi code: hiểu màn hình phục vụ ai

Trả lời ngắn (trong đầu hoặc trong PR) trước khi chọn component:

1. Người dùng là ai (người lập, người duyệt, kho, kế toán)? Họ đến màn này để **làm gì** và **quyết định gì**?
2. Thông tin nào họ cần thấy **đầu tiên** (mã, trạng thái, đối tác, tổng tiền, việc đang chờ mình)? Thông tin nào chỉ tra cứu khi cần?
3. Thao tác chính là gì, tần suất ra sao? Thao tác nào nguy hiểm/không đảo ngược?
4. Trạng thái + quyền + vai trò làm màn hình khác nhau thế nào (Draft/Chờ duyệt/Đã duyệt/Đã hủy; người tạo vs người duyệt vs chỉ xem)?
5. Màn tương đương đã nghiệm thu (HĐ bán, PR) giải bài toán này thế nào? Có lý do gì để PO/màn mới **khác**?

Không trả lời được → đọc tài liệu nghiệp vụ hoặc ghi câu hỏi cho BA, đừng đoán bằng layout.

## 2. Nguyên tắc thiết kế (áp dụng tinh thần frontend-design cho ERP)

Frontend-design nói: chọn hướng có chủ đích, đừng ra kết quả "template mặc định". Với ERP, "có chủ đích" nghĩa là:

- **Phân cấp thị giác rõ:** mỗi vùng có đúng một điểm nhấn. Tiêu đề + mã + trạng thái nổi nhất; nhãn mờ hơn giá trị; số tiền/tổng căn phải, cùng định dạng, cùng độ chính xác. Đừng để mọi thứ cùng cỡ, cùng đậm.
- **Một nút chính mỗi vùng.** Hai nút contained cạnh nhau = chưa quyết định được hành động chính.
- **Mật độ vừa đủ, không thưa kiểu landing page.** Ưu tiên lưới 2–4 cột cho thông tin chung, bảng gọn cho dòng hàng. Khoảng trắng dùng để **nhóm**, không để trang trí. Trường trống/không áp dụng thì ẩn hoặc "—", không chiếm cả hàng.
- **Căn chỉnh là thông tin:** cùng loại dữ liệu cùng cột, cùng mép; nhãn và giá trị thẳng hàng giữa các section; số căn phải, chữ căn trái.
- **Ngôn ngữ nghiệp vụ, tiếng Việt nhất quán:** cùng khái niệm cùng một từ trên list, detail, dialog, thông báo lỗi (vd. không lẫn "Hủy" là đóng dialog với "Hủy chứng từ").
- **Hiệu suất thao tác:** đường đi của thao tác thường xuyên ngắn nhất (Enter mở dòng, mã chứng từ là Link, focus vào ô đầu khi mở form, Tab đi đúng thứ tự đọc). Không bắt người dùng cuộn để tìm nút quyết định.
- **Không bất ngờ:** hành động phá hủy luôn xác nhận; trạng thái pending khóa nút; lỗi nói rõ sửa gì, ở đâu; dữ liệu cũ không biến mất khi đang tải.
- **Chất lượng thị giác:** phân bổ không gian theo tầm quan trọng × tần suất × độ dài nội dung thật; nhóm bằng khoảng cách; ít cấp chữ, ít màu nhấn, ít viền; bảng đọc nhanh. Khi bố cục mới, polish, hoặc màn "đúng nhưng trông chưa ổn" → đọc [references/visual-design.md](references/visual-design.md). Thẩm mỹ và hiệu quả không đối lập; không áp số cột/độ rộng máy móc.
- **Nhất quán trước, sáng tạo sau:** cùng bài toán thì dùng cùng pattern với HĐ/PR. Chỉ lệch khi có lý do nghiệp vụ — và ghi lý do đó.

## 3. Tư duy phản biện: Common Component không mặc định đúng

Common component và pattern đã nghiệm thu là điểm xuất phát, không phải bằng chứng màn hình đã tốt. Luôn hỏi:

- Component có phục vụ **dữ liệu thật** của màn này không (độ dài mã, số dòng, tên dài, số tiền lớn, nhiều file)? Thử với dữ liệu xấu nhất, không chỉ fixture đẹp.
- Pattern PR/HĐ có giả định nào không còn đúng với nghiệp vụ mới (vd. PO có nhiều nguồn PR, nhiều trạng thái nhận hàng)?
- Ghép nhiều component đúng chuẩn vẫn có thể ra màn hình sai: trùng thông tin, hai thanh cuộn, nút ở hai nơi, section rỗng.
- Thấy common component có lỗi hoặc thiếu → trước khi sửa, **đánh giá phạm vi ảnh hưởng** (grep nơi dùng, màn nào đã nghiệm thu). Chỉ sửa common khi thay đổi nằm trong phạm vi được giao và không làm đổi màn đã nghiệm thu ngoài phạm vi; ngược lại báo BA kèm đề xuất. Không vá cục bộ trong feature, không fork component.
- Thấy quy chuẩn FRONTEND.md mâu thuẫn với trải nghiệm thực tế → nêu trong báo cáo kèm đề xuất, không tự lặng lẽ làm khác.

## 4. Quyết định BA đã chốt (đừng thiết kế lại)

**Common Document Footer** (PO6.2a, áp dụng mọi chứng từ):

- Căn phải. Thứ tự trái → phải: **Hủy bỏ → Hủy chứng từ → Lưu → Gửi duyệt**.
- Ẩn nút theo trạng thái/quyền nhưng **giữ nguyên thứ tự tương đối** của các nút còn lại.
- **Hủy bỏ:** thoát chỉnh sửa; có **dirty guard** (đang có thay đổi chưa lưu → xác nhận trước khi bỏ).
- **Hủy chứng từ:** **luôn** `color="error"` outlined, **kể cả khi là nút duy nhất**; mở Confirm Dialog, **bắt buộc nhập lý do**.
- **Không có chức năng xóa** chứng từ đã lưu. Không thêm nút Xóa.
- Không áp máy móc "nút cuối là contained": Lưu/Gửi duyệt mới là ứng viên nút chính; Hủy bỏ và Hủy chứng từ không bao giờ contained.
- Nguồn chuẩn: [COMMON-DOC-FOOTER-001](../../../docs/architecture/FRONTEND.md#common-doc-footer-001).

**Hồ sơ (Dossier):** ở Create/Edit, file hồ sơ **lưu cùng chứng từ** (một lần Lưu). Ở View, người đủ quyền được **lưu hồ sơ độc lập** không cần vào Edit.

Các quyết định khác (bố cục fill/cuộn, FilterToolbar "Làm mới", Detail Page, Confirm, Picker, Validation…) — xem mục tương ứng trong FRONTEND.md.

## 5. Nhóm vấn đề cần chủ động phát hiện

Đây là các **nhóm rủi ro** hay gặp ở màn chứng từ, không phải danh sách lỗi đã xác nhận. Dùng để đặt câu hỏi khi nhìn màn hình; chỉ kết luận là lỗi khi đã thấy trên trình duyệt hoặc trong code:

- Nút thao tác đặt sai vùng (góc trên phải thay vì footer), sai thứ tự, hai nút chính.
- Bảng tự đặt chiều cao/CSS cuộn riêng → cuộn lồng nhau, footer che dòng cuối, header cột không dính.
- Số/tiền căn trái, định dạng khác nhau giữa dòng và tổng, không đơn vị.
- Mã chứng từ là text thường hoặc Button thay vì Link; click icon trong dòng lại mở chi tiết.
- Trạng thái rỗng/đang tải/lỗi bị bỏ qua: bảng trống không giải thích, spinner thay dữ liệu cũ, lỗi chỉ ở console.
- Nút bị **ẩn** khi đáng ra **disabled** (người dùng có quyền nhưng điều kiện chưa đủ) → người dùng không biết chức năng tồn tại.
- Dialog không có dirty guard, không focus ô đầu, Esc/Hủy làm mất dữ liệu.
- Nhãn/thuật ngữ khác giữa list và detail; chữ tiếng Anh sót lại.
- Layout vỡ ở 1366×768 hoặc tablet dù đẹp ở 1440×900.

## 6. Tự review trên trình duyệt và Quality Gate

Theo UI-EVIDENCE-001 trong FRONTEND.md. Vòng lặp: **chạy → nhìn → ghi vấn đề → sửa → nhìn lại cùng viewport**.

**Viewport:** ưu tiên desktop **1366×768**; thêm **1920×1080** để thấy bố cục có bị thưa/lệch khi rộng. Tablet/điện thoại (768×1024, 390×844) khi thay đổi chạm layout đáp ứng hoặc màn được dùng trên thiết bị đó.

**Phạm vi theo rủi ro, không vét toàn bộ tổ hợp:** chọn các tổ hợp viewport × vai trò × trạng thái mà thay đổi thực sự ảnh hưởng (vd. sửa footer → mọi trạng thái làm đổi bộ nút; sửa lưới dòng → nhiều dòng, tên dài, số lớn). Ghi rõ đã kiểm và chưa kiểm gì.

**Quality Gate** — chỉ bàn giao khi trả lời "có" cho cả hai phần, không chỉ "đúng quy chuẩn":

- *Usability:* người dùng làm xong việc chính với ít bước, không phải đoán; trạng thái loading/rỗng/lỗi/pending rõ; bàn phím (Tab, Enter, Esc) đi đúng; hiển thị theo quyền/trạng thái đúng; không mất dữ liệu.
- *Chất lượng thị giác:* nhìn screenshot 3 giây, mắt rơi đúng chỗ; nhóm và tỷ lệ cân đối; căn chỉnh, chữ, màu, viền có hệ thống; bảng đọc nhanh; không có dấu hiệu "chưa chuyên nghiệp" trong [references/visual-design.md](references/visual-design.md) §5; cùng "họ" với HĐ/PR.

**Bàn giao kèm:** viewport và tình huống đã kiểm, screenshot trước/sau cho thay đổi thị giác, vấn đề còn lại và lý do, đề xuất thay đổi common/quy chuẩn (nếu có).

Không chạy được trình duyệt → nói rõ **chưa kiểm chứng thị giác**, không bàn giao như đã xong.
