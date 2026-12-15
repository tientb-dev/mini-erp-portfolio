---
name: mini-erp-ui-ux
description: Tư duy thiết kế, chất lượng thị giác và tự review UI/UX cho Mini ERP (danh sách, chi tiết chứng từ, form, dialog, danh mục). Dùng khi tạo mới, sửa, polish hoặc review bất kỳ màn hình nào trong apps/web, trước khi bàn giao cho BA.
---

# Mini ERP UI/UX

Skill này dạy **cách nghĩ và cách tự kiểm**, không thay thế quy chuẩn. Quy chuẩn cụ thể (component, layout, mã COMMON-*) nằm ở [FRONTEND.md](../../../docs/architecture/FRONTEND.md), không chép lại ở đây. Nghiệp vụ: [Business Flows](../../../docs/02-BUSINESS-FLOWS.md), [Business Rules](../../../docs/03-BUSINESS-RULES.md), [Permissions](../../../docs/04-PERMISSIONS.md).

**Đọc FRONTEND.md theo tác vụ.** Bảng dưới là điểm bắt đầu, không phải giới hạn: tác vụ chạm nhiều nhóm thì đọc đủ các nhóm đó và các mã chúng dẫn tới. Tìm theo mã hoặc tên đoạn; mục chứa đoạn ghi trong ngoặc. Mã COMMON-*, UI-*, FE-* và đoạn được bảng trỏ tới là **quy chuẩn chung, kể cả khi nằm trong mục mang tên module**. Đoạn còn lại trong mục mang tên module (*HĐ bán · …*, *Căn lề PR*, tab Hồ sơ PR…) là quyết định riêng: đọc khi làm module đó hoặc cần đối chiếu pattern đã nghiệm thu.

| Tác vụ | Mục / mã cần đọc |
|---|---|
| Mọi tác vụ UI | §6 Shared UI, §7 Quy ước Button/Link (gồm COMMON-DOC-FOOTER-001), §10 Design system, COMMON-BUTTON-001 (gồm *Header grid, trường View và dialog*, COMMON-READONLY-001), COMMON-UI-CHECKLIST-001, UI-EVIDENCE-001 |
| Danh sách | §11 (phần danh sách và Thanh bộ lọc), COMMON-LIST-001, COMMON-LIST-002, COMMON-LIST-003, *Common Search Input* (trong *Danh sách và grid chứng từ PR*), COMMON-LIST-TOOLBAR-001, COMMON-DOC-GRID-001 |
| Chi tiết chứng từ / document workspace | §11, COMMON-DETAIL-PAGE-001, FE-VALIDATION-001 (gồm điều phối `useActionValidation`), COMMON-UI-CHECKLIST-001 mục 4a; COMMON-DOC-PAGE-001, COMMON-DOC-FORM-001, COMMON-DOC-TABS-001 (gồm quy tắc không lặp tiêu đề khi tên tab đã mô tả nội dung), COMMON-WORKFLOW-CARD-001, *Common Status Badge*, COMMON-DOC-NAV-001 (trong *Chuẩn UAT cho Đề nghị mua hàng*); khi có hồ sơ/file: COMMON-FILE-CELL-001, *Quản trị Common Dossier* |
| Thêm feature hoặc file mới | §1–§5, §8 Test |
| Grid nhập liệu | COMMON-DOC-GRID-001, COMMON-EDITABLE-GRID-001/002, *Chỉnh sửa trực tiếp*, COMMON-DOC-TOTAL-001, *Nhập ngày và số*, *Validation trên grid* (trong *Danh sách và grid chứng từ PR*), FE-VALIDATION-001 |
| Picker / dialog | COMMON-PICKER-001 (gồm Role/User Picker, *Common Picker Field*), COMMON-CONFIRM-001, UI-15 (Action Result, trong *Chuẩn UAT…*), *ProductPicker single* |
| Danh mục | COMMON-MASTER-DATA-001, COMMON-MASTER-DATA-STATUS-001 |
| Lịch sử, cây | COMMON-ACTIVITY-001, COMMON-TREE-VIEW-001 |

Người dùng ERP làm việc hàng giờ, lặp lại cùng thao tác, cần đọc nhanh và không sai. Mục tiêu không phải "đẹp" mà là: **nhìn đúng chỗ, thao tác ít bước, không bất ngờ, không mất dữ liệu.**

## 1. Trước khi code: hiểu màn hình phục vụ ai

Trả lời ngắn (trong đầu hoặc trong PR) trước khi chọn component:

1. Người dùng là ai (người lập, người duyệt, kho, kế toán)? Họ đến màn này để **làm gì** và **quyết định gì**?
2. Thông tin nào họ cần thấy **đầu tiên** (mã, trạng thái, đối tác, tổng tiền, việc đang chờ mình)? Thông tin nào chỉ tra cứu khi cần (ẩn hoặc lùi lại để giảm tải nhận thức)? Hệ thống đang **lọc, khóa hoặc giới hạn** điều gì theo ngữ cảnh mà người dùng không nhìn thấy tại chỗ (đối tác, tiền tệ, kho, hạn mức)? Hiển thị ngữ cảnh đó ở nơi nó tác động; không lặp lại khi nó đã nằm trong vùng nhìn và không đổi theo thao tác.
3. Thao tác chính là gì, tần suất ra sao? Thao tác nào nguy hiểm/không đảo ngược? Người dùng có thể nhập sai gì, và **phát hiện sớm nhất ở đâu** (thời điểm theo FE-VALIDATION-001)? Ngăn được thì ngăn; không ngăn được thì báo đúng chỗ, nói rõ giới hạn và cách sửa.
4. Trạng thái + quyền + vai trò làm màn hình khác nhau thế nào (Draft/Chờ duyệt/Đã duyệt/Đã hủy; người tạo vs người duyệt vs chỉ xem)?
5. Màn tương đương đã nghiệm thu (HĐ bán, PR) giải bài toán này thế nào? Có lý do gì để PO/màn mới **khác**?

Không trả lời được → đọc tài liệu nghiệp vụ hoặc ghi câu hỏi cho BA, đừng đoán bằng layout.

**Ranh giới:** Agent chủ động quyết định *cách trình bày và tương tác* (hiển thị ngữ cảnh, nhóm thông tin, thời điểm phản hồi, empty state). Mọi thay đổi Business Rule, Authorization hoặc Workflow (điều kiện lưu/gửi, quyền, trạng thái, hạn mức) → ghi đề xuất cho BA, không tự làm.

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

**Common Document Footer và action** (PO6.2a, COM3.2, áp dụng mọi chứng từ) — nguồn chuẩn [COMMON-DOC-FOOTER-001](../../../docs/architecture/FRONTEND.md#common-doc-footer-001), [COMMON-ACTION-STYLE-001](../../../docs/architecture/FRONTEND.md#common-action-style-001), [COMMON-ACTION-AVAIL-001](../../../docs/architecture/FRONTEND.md#common-action-avail-001). Đọc ở đó; ở đây chỉ là cách nhận diện khi review:

- **Điều hướng khác nghiệp vụ:** Hủy bỏ (Create/Edit) và Quay lại (View) chỉ rời màn hình qua dirty guard; Hủy chứng từ là nghiệp vụ. Footer luôn có một nút điều hướng ở đầu.
- **Thứ tự theo nhóm**, không theo cảm giác: điều hướng → rút/hủy → soạn thảo → workflow. Ẩn nút không làm đảo thứ tự.
- **Hai câu hỏi cho mỗi nút:** (1) *rủi ro* — đảo tiến trình (Thu hồi → warning), phá hủy/kết thúc (Hủy chứng từ, Từ chối → error), bình thường (primary), rời màn hình (neutral); (2) *ưu tiên* — đây có phải bước tiến chính của người đang xem không? Chỉ bước đó contained, tối đa một nút; không có bước tiến thì không có contained. Đừng nâng nút duy nhất thành contained.
- **Ẩn hay disabled:** thiếu quyền/không áp dụng → ẩn; có quyền nhưng nghiệp vụ chặn → disabled + lý do do backend trả. Thấy frontend tự tính điều kiện nghiệp vụ đã có cờ backend → lỗi.
- **Không có chức năng xóa** chứng từ đã lưu. Không thêm nút Xóa.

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

**Screenshot trước hết là đầu vào để phản biện chất lượng giao diện, đồng thời là bằng chứng kiểm chứng sau khi hoàn thành. Việc chụp screenshot không đồng nghĩa với việc đã hoàn thành visual review.**

**Phạm vi theo rủi ro, không vét toàn bộ tổ hợp:** trước khi review, xác định rủi ro cần kiểm, rồi chọn viewport, dữ liệu và trạng thái làm lộ rủi ro đó (vd. sửa footer → mọi trạng thái làm đổi bộ nút; sửa lưới dòng → nhiều dòng, tên dài, số lớn, mép phải khi bảng hẹp hơn khung; sửa Common bảng → header, dòng xen kẽ, hover, selected, rỗng, lỗi). Khi nào cần trình duyệt, cách chạy và viewport theo UI-EVIDENCE-001.

**Ghi nhận** theo UI-EVIDENCE-001 (lỗi có căn cứ hoặc không phát hiện lỗi, không có số lượng tối thiểu; được gộp theo nhóm rủi ro khi nhiều screenshot cùng kiểm một nội dung). Tách lỗi có căn cứ với đề xuất mang tính sở thích (chuyển BA). Sửa rồi kiểm lại trong điều kiện tương ứng; ghi rõ đã kiểm và chưa kiểm gì.

**Review độc lập** (phiên hoặc subagent khác, ở cấp nhóm thay đổi có ý nghĩa, không sau từng chỉnh sửa nhỏ) bắt buộc khi: sửa Common Component hoặc Design System có ảnh hưởng màn đã nghiệm thu; hoặc triển khai màn chứng từ mới hoàn toàn. Chỉ giao ngữ cảnh đủ cho nhiệm vụ, không mặc định đọc toàn repository:
- *Visual Review:* screenshot, Skill này, mục quy chuẩn Design System liên quan.
- *UX Review:* thêm mục tiêu tác nghiệp và BA Specification liên quan.
- *Implementation Review:* thêm source, test và phạm vi thay đổi.

**Quality Gate** — chỉ bàn giao khi trả lời "có" cho cả hai phần, không chỉ "đúng quy chuẩn":

**Đối chiếu Common:** việc dùng chung component chỉ là bước đầu. Với từng thay đổi, đối chiếu code, hình ảnh và thao tác thực tế với chứng từ BA đã nghiệm thu. Chọn fixture có dữ liệu dài, thiếu dữ liệu, nhiều dòng hoặc mapping thực tế theo rủi ro. Chạy các trạng thái và vai trò làm thay đổi UI. Kiểm vị trí action, spacing, typography, dialog, nội dung và hành vi đóng popup kết quả, dirty guard. Tự sửa sai lệch và kiểm lại trước khi báo PASS.

- *Usability:* người dùng làm xong việc chính với ít bước, không phải đoán; ràng buộc đang áp lên thao tác nhìn thấy được; lỗi được báo đúng thời điểm và đúng chỗ; trạng thái loading/rỗng/lỗi/pending rõ; bàn phím (Tab, Enter, Esc) đi đúng; hiển thị theo quyền/trạng thái đúng; không mất dữ liệu.
- *Chất lượng thị giác:* nhìn screenshot 3 giây, mắt rơi đúng chỗ; nhóm và tỷ lệ cân đối; căn chỉnh, chữ, màu, viền có hệ thống; bảng đọc nhanh; không có dấu hiệu "chưa chuyên nghiệp" trong [references/visual-design.md](references/visual-design.md) §5; cùng "họ" với HĐ/PR.

**Bàn giao kèm:** rủi ro đã xác định và kết quả quan sát, viewport và tình huống đã kiểm, kết quả review độc lập (nếu thuộc diện bắt buộc), screenshot trước/sau cho thay đổi thị giác, vấn đề còn lại và lý do, đề xuất thay đổi common/quy chuẩn (nếu có).

Không chạy được trình duyệt → nói rõ **chưa kiểm chứng thị giác**, không bàn giao như đã xong.
