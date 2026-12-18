# Visual storytelling

## Thông điệp → beats

1. Một câu thông điệp scene (người xem nhớ gì sau khi xem). Ví dụ Scene 02: *"Hợp đồng là điểm xuất phát nối mọi nghiệp vụ phía sau."*
2. Chia voice thành **beats** tại các khoảng lặng (silence map). Mỗi beat ≤ 1 ý; một beat thường 2–6 s. Beat dài > 8 s phải có ít nhất một thay đổi có nghĩa (highlight mới, camera, phần tử mới) nếu không người xem rời mắt.
3. Mỗi beat chọn visual theo §Voice-driven bên dưới (Explain, Prove, hoặc Explain rồi Prove trong cùng câu) (bảng *Pick the visual by what the voice does* trong README là bản rút gọn).
   Text thuần chỉ cho headline/tagline; không đưa câu dài lên hình khi voice đang đọc câu đó (người xem đọc và nghe cùng lúc → quá tải; phụ đề đã làm việc đó).

## Voice-driven storytelling — Explain & Prove

**Voice là trục chính.** Từng câu (từng vế, theo silence map) quyết định thông điệp, trình tự, loại visual và timing. Visual phải đúng nghĩa câu thoại
**tại thời điểm nó xuất hiện**; không đặt evidence vào một đoạn chỉ vì evidence đó có sẵn (Scene 03, vòng 2: Workflow configuration đặt ở câu
"xác định và kiểm soát" — đúng sản phẩm nhưng sai thông điệp → bỏ).

**Explain & Prove.** Infographic *giải thích* nghiệp vụ (quan hệ, mô hình quy trình, giá trị, chuyển tiếp); UI thật *chứng minh* sản phẩm làm được.
Một beat có thể chỉ cần một loại; khi cần cả hai, thường **giải thích trước, chứng minh ngay sau trong cùng câu** (Scene 03: mô hình phê duyệt ở
"…qua quy trình phê duyệt" → tab History ở "…trước khi bàn giao cho Purchasing").

| Voice nói về | Visual ưu tiên |
|---|---|
| Chức năng; dữ liệu chứng từ; thao tác nghiệp vụ; người xử lý thực tế; trạng thái, tiến độ; validation, business control; kết quả xử lý; truy xuất nguồn gốc | **UI thật — Prove** (ui-evidence.md), dẫn mắt đến đúng field theo [UI Context](ui-evidence.md#ui-context) |
| Mô hình quy trình/phê duyệt; quan hệ giữa các chứng từ; tổng quan, bối cảnh/vấn đề; quy tắc khó thấy trên UI; chuyển giao bộ phận; giá trị nghiệp vụ; chuyển tiếp sang chứng từ/scene sau | **Infographic — Explain** (visual-creation.md, diagrams.md) |
| Con số cụ thể | Dòng/cột UI thật; thẻ số liệu chỉ khi UI không có con số đó |

**Evidence First ≠ UI First mọi beat.** Evidence First nghĩa là: nội dung voice khẳng định *sản phẩm làm được* thì phải có UI thật chứng minh, và không
dùng infographic thay UI evidence phù hợp chỉ vì dễ làm (ghi lý do trong beat sheet khi chọn infographic dù có evidence). Nó **không** có nghĩa thay
mô hình giải thích hay chuyển tiếp nghiệp vụ bằng UI. Tỷ lệ thời lượng UI/infographic (~60/40 cho scene chức năng) chỉ để tự kiểm, **không phải tiêu
chí PASS/FAIL**; không kéo dài evidence hay bỏ storytelling để đạt tỷ lệ. Golden Reference Scene 03 ≈ 14 s UI / 29,8 s.

**Hiệu chuẩn hai chiều:**
- *Quá ít UI* — Video 02 Scene 03/04 bản VP02: phê duyệt, trạng thái, Left to order đã có still thật nhưng bị thay bằng sơ đồ.
- *Quá nhiều UI* — Scene 03 vòng 2 (≈ 22 s UI): bỏ mô hình phê duyệt và chuyển tiếp PR → Purchasing → PO đã tốt; evidence đúng sản phẩm nhưng lệch câu
  thoại. Vòng 3 (nghiệm thu) khôi phục hai infographic, giữ cải tiến trình bày UI.

**Đối chiếu trước khi triển khai:** bảng *câu voice (mốc) → thông điệp → visual (Explain/Prove) → evidence → thời gian quan sát*; mỗi dòng đọc to
cùng voice: hình có nói đúng điều voice đang nói không?

## Beat sheet (viết trước khi code, ghi trong comment đầu file motion hoặc PR)

| Beat | Audio s | Voice (rút gọn) | Thông điệp | Evidence thật dùng được | Visual (lý do nếu infographic) | Điểm nhấn | Camera / motion | Trạng thái kết |
|---|---|---|---|---|---|---|---|---|
| B1 | 2.48–8.22 | "…4 máy chủ, 6 switch, 20 thùng cáp" | Nhu cầu cụ thể | SC items (`02-sc-active-items`) | Sơ đồ khách → HĐ → 3 mặt hàng (bối cảnh từ khách hàng, UI không có) rồi UI dòng hàng | từng mặt hàng khi được gọi tên | draw connector theo từ | 3 mặt hàng sáng nhẹ |

Cuối beat sheet ghi tỷ lệ thời lượng UI thật / infographic để tự kiểm (tham khảo, không phải tiêu chí).

Cột "Trạng thái kết" quan trọng: nó là khung đầu của beat kế tiếp → kiểm tính liên tục.

## Dẫn dắt sự chú ý

- **Progressive disclosure:** bố cục đầy đủ có mặt từ khung đầu (README), nhưng *nhấn mạnh* tuần tự theo lời. Phần tử chưa được nói ở trạng thái trung tính, không ẩn hẳn — người xem thấy toàn cục, mắt đi theo highlight.
- Thứ tự đọc tự nhiên: trái→phải, trên→dưới; luồng nghiệp vụ nên chạy cùng chiều đó.
- Highlight trước hoặc cùng lúc từ khoá (0–150 ms sớm hơn từ khoá là tốt; muộn > 300 ms cảm giác trễ).
- Kết scene bằng trạng thái tổng kết (tất cả liên quan sáng, kết quả nhấn mạnh) giữ ≥ 1 s trước khi cắt.

## Giá trị, không liệt kê tính năng

Hỏi "vì sao người xem quan tâm?" cho mỗi beat. Ví dụ không nói "form có trường File" mà "hợp đồng đã ký lưu ngay trên chứng từ → điều khoản thương mại luôn đi kèm". Nếu một beat chỉ là "đây là nút X" → gộp hoặc bỏ.

## Chuyển tiếp

- Hai beat cùng đối tượng → giữ đối tượng tại chỗ (match cut / camera tiếp tục), không fade về toàn cảnh rồi zoom lại (FB-01).
- Đổi chủ đề → cross-fade 0.25 s (pipeline mặc định); headline mới xuất hiện cùng nội dung.
- Giữa scene: scene sau nên mở trên trạng thái/màu/vị trí gần với khung cuối của scene trước nếu cùng đối tượng (Authorization 01→02, 05→06).

## Refinement — bảo toàn ưu điểm đã có

Trước khi sửa theo phản hồi: liệt kê ưu điểm của bản hiện tại (beat nào đã kể tốt, asset nào BA khen/đã nghiệm thu) và giữ chúng. Sửa tiêu chí này
không được làm suy giảm tiêu chí khác (ví dụ tăng UI mà mất mô hình giải thích). Khi viết lại storyboard, đặt bản cũ và bản mới cạnh nhau theo từng câu voice.
