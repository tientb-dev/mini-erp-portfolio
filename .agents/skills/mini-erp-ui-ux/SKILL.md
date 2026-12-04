---
name: mini-erp-ui-ux
description: Tư duy thiết kế và tự review UI/UX cho Mini ERP (danh sách, chi tiết chứng từ, form, dialog, danh mục). Dùng khi tạo mới, sửa, polish hoặc review bất kỳ màn hình nào trong apps/web, trước khi bàn giao cho BA.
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
- **Nhất quán trước, sáng tạo sau:** cùng bài toán thì dùng cùng pattern với HĐ/PR. Chỉ lệch khi có lý do nghiệp vụ — và ghi lý do đó.

## 3. Tư duy phản biện: Common Component không mặc định đúng

Common component và pattern đã nghiệm thu là điểm xuất phát, không phải bằng chứng màn hình đã tốt. Luôn hỏi:

- Component có phục vụ **dữ liệu thật** của màn này không (độ dài mã, số dòng, tên dài, số tiền lớn, nhiều file)? Thử với dữ liệu xấu nhất, không chỉ fixture đẹp.
- Pattern PR/HĐ có giả định nào không còn đúng với nghiệp vụ mới (vd. PO có nhiều nguồn PR, nhiều trạng thái nhận hàng)?
- Ghép nhiều component đúng chuẩn vẫn có thể ra màn hình sai: trùng thông tin, hai thanh cuộn, nút ở hai nơi, section rỗng.
- Thấy common component có lỗi hoặc thiếu → **sửa ở common** (ảnh hưởng mọi màn) hoặc báo BA; không vá cục bộ trong feature, không fork component.
- Thấy quy chuẩn FRONTEND.md mâu thuẫn với trải nghiệm thực tế → nêu trong báo cáo kèm đề xuất, không tự lặng lẽ làm khác.

## 4. Quyết định BA đã chốt (đừng thiết kế lại)

**Common Document Footer** (PO6.2a, áp dụng mọi chứng từ):

- Căn phải. Thứ tự trái → phải: **Hủy bỏ → Hủy chứng từ → Lưu → Gửi duyệt**.
- Ẩn nút theo trạng thái/quyền nhưng **giữ nguyên thứ tự tương đối** của các nút còn lại.
- **Hủy bỏ:** thoát chỉnh sửa; có **dirty guard** (đang có thay đổi chưa lưu → xác nhận trước khi bỏ).
- **Hủy chứng từ:** `color="error"` **outlined**; mở Confirm Dialog, **bắt buộc nhập lý do**.
- **Không có chức năng xóa** chứng từ đã lưu. Không thêm nút Xóa.
- Nút chính (contained) là hành động cuối cùng đang hiển thị.

**Hồ sơ (Dossier):** ở Create/Edit, file hồ sơ **lưu cùng chứng từ** (một lần Lưu). Ở View, người đủ quyền được **lưu hồ sơ độc lập** không cần vào Edit.

Các quyết định khác (bố cục fill/cuộn, FilterToolbar "Làm mới", Detail Page, Confirm, Picker, Validation…) — xem mục tương ứng trong FRONTEND.md.

## 5. Lỗi đã lặp lại — tự soi trước khi bàn giao

Danh sách này tồn tại vì các lỗi dưới đây đã quay lại ở PO dù PR/HĐ đã nghiệm thu:

- Nút thao tác đặt sai vùng (góc trên phải thay vì footer), sai thứ tự, hai nút chính.
- Bảng tự đặt chiều cao/CSS cuộn riêng → cuộn lồng nhau, footer che dòng cuối, header cột không dính.
- Số/tiền căn trái, định dạng khác nhau giữa dòng và tổng, không đơn vị.
- Mã chứng từ là text thường hoặc Button thay vì Link; click icon trong dòng lại mở chi tiết.
- Trạng thái rỗng/đang tải/lỗi bị bỏ qua: bảng trống không giải thích, spinner thay dữ liệu cũ, lỗi chỉ ở console.
- Nút bị **ẩn** khi đáng ra **disabled** (người dùng có quyền nhưng điều kiện chưa đủ) → người dùng không biết chức năng tồn tại.
- Dialog không có dirty guard, không focus ô đầu, Esc/Hủy làm mất dữ liệu.
- Nhãn/thuật ngữ khác giữa list và detail; chữ tiếng Anh sót lại.
- Layout vỡ ở 1366×768 hoặc tablet dù đẹp ở 1440×900.

## 6. Quy trình tự review trên trình duyệt (bắt buộc trước khi bàn giao)

Theo UI-EVIDENCE-001 trong FRONTEND.md. Vòng lặp: **chạy → nhìn → ghi lỗi → sửa → nhìn lại**, đến khi không còn lỗi mức "BA sẽ trả lại".

1. Chạy app với dữ liệu đủ đại diện (nhiều dòng, tên dài, số lớn, nhiều file, chứng từ ở mỗi trạng thái).
2. Mở màn ở **1440×900, 1366×768, 768×1024, 390×844**. Chụp screenshot từng trạng thái chính.
3. **Nhìn screenshot như BA lần đầu thấy màn hình** — trong 3 giây mắt rơi vào đâu? Có phải chỗ cần nhìn? Rồi duyệt theo thứ tự:
   - Phân cấp & căn chỉnh (mục 2), lỗi lặp lại (mục 5), quyết định BA (mục 4).
   - Đi hết luồng bằng bàn phím: Tab, Enter, Esc.
   - Đổi vai: người tạo, người duyệt, chỉ xem; đổi trạng thái. Nút hiện/ẩn/disabled có đúng không, thứ tự footer còn đúng không?
   - Tình huống xấu: lỗi server, mạng chậm (loading giữ dữ liệu cũ), validation sai, đóng form khi đang sửa.
4. Ghi từng vấn đề (vị trí, mô tả, mức độ), sửa, **chụp lại cùng viewport** để so sánh. Không tuyên bố "đã sửa" khi chưa nhìn lại.
5. Bàn giao kèm: viewport đã kiểm, screenshot trước/sau cho thay đổi thị giác, vấn đề còn lại và lý do chưa sửa, đề xuất thay đổi common/quy chuẩn (nếu có).

Không chạy được trình duyệt → nói rõ là **chưa kiểm chứng thị giác**, không bàn giao như đã xong.
