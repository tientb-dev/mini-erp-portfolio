# Phân cảnh 03 — Purchase Requisition

Audio: `source/audio/vi/ElevenLabs_Mark_03-purchase-requisition.mp3` (ElevenLabs · Mark · VI · 29,07 s, −17,3 LUFS, bản BA thu lại 18/12/2026).
Không title card; audio bắt đầu ở 0,3 s. Không có ảnh reference: hình do agent tự thiết kế (skill `visual-creation.md`).

Từ nhu cầu hàng hóa trong hợp đồng, bộ phận phụ trách lập đề nghị mua hàng trên Mini ERP.

Người lập đề nghị xác định mặt hàng, số lượng cần mua và liên kết với từng dòng hàng hóa trong hợp đồng, giúp duy trì liên kết với nhu cầu ban đầu của khách hàng.

Đề nghị mua hàng được chuyển qua quy trình phê duyệt trước khi bàn giao cho bộ phận mua hàng tiếp nhận.

Nhờ đó, hoạt động mua sắm được thực hiện dựa trên nhu cầu đã được xác định và kiểm soát, thay vì những yêu cầu rời rạc giữa các phòng ban.

Sau khi đề nghị mua hàng hoàn tất, bộ phận mua hàng có thể bắt đầu lập đơn đặt hàng với nhà cung cấp.

## Hình ảnh

Thời gian video = audio + 0,3 s. Motion pages: `scenes/03-purchase-requisition/`. UI thật: PR-2026-000001 (tài khoản sales, UI EN),
`source/footage/03-purchase-requisition/`. Ảnh xem trước: `references/03-A…03-F.png`.

Golden reference pass (BA 18/12/2026). Mốc thoại từ silencedetect (−30 dB, 0,06 s); thời gian quan sát = sau khi camera và spotlight đã đứng yên.
Trình bày UI: dải ngữ cảnh phía trên (màn hình nào + một thông điệp, không đè lên UI được đóng khung), camera mở ở ngữ cảnh rồi dừng ở vùng voice nói,
một spotlight mỗi lúc (phần còn lại tối đi) thay cho box + note đặt trên UI. Mép khung rơi vào ranh giới cột/khoảng trống; vùng bị cắt chỉ nằm trong phần tối.

| Video | Hình | Thông điệp trên dải | Quan sát | Lời thoại |
|---|---|---|---|---|
| 00:00–04.85 | `a-raise.html` (infographic, giữ nguyên): SC → người phụ trách → PR | — | — | câu 1 |
| 04.6–07.55 | `b-ui-items-link.html` PR-2026-000001 toàn cảnh → bảng Items ×1.90, spotlight Item name + UoM/Quantity (cột giữa tối) | The requester sets items and quantities | 1,65 s | câu 2 (mặt hàng, số lượng) |
| 07.55–10.15 | cùng trang, hàng giữ nguyên, bảng cuộn tới cột Sales contract line ×1.95 | Each line is linked to a sales contract line | 1,85 s | câu 2 (liên kết từng dòng) |
| 10.15–12.85 | cùng trang, trường Sales contract SC-2026-000001 · Minh Long Construction JSC ×2.04 | Traced back to the customer's contract | 1,9 s | câu 2, vế 2 |
| 12.6–15.45 | `d-approval.html` (infographic mô hình, mốc −0,4 s): Creation (Sales) → Approval (Sales Head) được tick, Waiting for receipt | — | — | câu 3, vế 1 (qua phê duyệt) |
| 15.2–17.6 | `d-ui-history.html` tab History ×2.04, một spotlight hai dòng: Approved (Head of Sales) → Received (Purchasing Officer, Done) | Approved, then received by Purchasing | 2,0 s | câu 3, vế 2 (bàn giao Purchasing) |
| 17.35–24.8 | `e-controlled.html` (infographic giá trị, timing gốc −0,18 s): Controlled demand đối lập Scattered requests | — | — | câu 4 |
| 24.55–26.45 | `f-ui-done.html` header PR Done + stepper ×1.29, spotlight tiêu đề + Done | Approved and received: Done | 1,6 s | câu 5, vế 1 |
| 26.2–29.82 | `f-to-po.html` (infographic chuyển tiếp, mốc −2,0 s): PR Done → Purchasing → PO → Viet Tin Distribution | — | — | câu 5, vế 2 |

UI thật ≈ 14 s / 29,8 s (BA: cân bằng storytelling và evidence, không chạy theo tỷ lệ). Infographic: mở cảnh SC → PR, mô hình phê duyệt (giải thích), giá trị (đối lập), chuyển tiếp PO. UI: items, liên kết dòng HĐ, hợp đồng, History (chứng minh phê duyệt + bàn giao), PR Done.
Evidence: `a-pr-general`, `b-pr-mapping`, `c-pr-done`, `d-pr-history`; box đo trên trang thật (run-v02 scene03m). Không dùng: Workflow configuration (không khớp lời thoại nào), tab Approvers (tên vai trò tiếng Việt), still lịch sử `dataset/03–07` (tên chưa đổi EN).

Ghi chú nghiệp vụ: dòng HĐ không có mã hàng; người lập chọn mã hàng, số lượng và gắn dòng PR với dòng HĐ bằng ID (02 §0.4). Không mô tả sao chép tự động.
