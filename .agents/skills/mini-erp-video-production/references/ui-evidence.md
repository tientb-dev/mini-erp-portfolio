# UI evidence & product demonstration

Mục đích: chứng minh **sản phẩm thật làm được điều voice nói**. Không phải hướng dẫn bấm nút. Vai trò **Prove** trong Explain & Prove (storytelling.md): chức năng, dữ liệu, người xử lý thực tế, trạng thái, validation, kết quả, truy xuất nguồn gốc mà voice khẳng định được chứng minh bằng UI thật; mô hình giải thích và chuyển tiếp vẫn là infographic.

## 1. Evidence First — Reuse Before Capture

1. Liệt kê evidence đã có: `<video>/source/footage/**` (still 3840×2160 = 1920×1080 @2×, EN), `boxes.json` (toạ độ field CSS px đo lúc chụp), `*.aria.txt`.
2. Chỉ chụp lại khi: dữ liệu/tên hiển thị đổi, trạng thái cần không có, hoặc still hiện có không chứa vùng cần nói. Chụp trên **Test** bằng tài khoản đúng vai trò (`run-v02.mjs`, `capture*.mjs`), EN, sidebar theo quy ước scene, chuột đưa ra góc.
3. Khi chụp mới, đo luôn box các field cần highlight (như `boxes.json`) — không đo bằng mắt trên ảnh. Chụp/đo bổ sung trên dataset cuối chỉ đọc (stage riêng, không đổi trạng thái).
4. **Evidence lịch sử:** cần trạng thái trước đó (Draft, Waiting for approval, Left to order trước khi đặt đủ…) → dùng still lịch sử đã chụp lúc dựng dataset (`source/footage/dataset/NN-*.png`). Không đổi dataset để tái hiện lịch sử; không giả lập UI, không chỉnh dữ liệu trong ảnh. Kiểm still lịch sử có chụp *trước* thay đổi hiển thị không (Video 02: still `dataset/03–07` còn tên nhân sự tiếng Việt trước khi đổi tên EN → không dùng; tab Approvers hiện tên vai trò tiếng Việt).
5. Evidence không phù hợp (thiếu vùng, lộ dữ liệu, sai trạng thái) → tìm still khác hoặc chụp mới trên Test; nếu không có → infographic chính xác và nói rõ với BA.

## 2. Chọn evidence

- Màn nào trả lời đúng câu voice **tại thời điểm đó**? Không chọn màn chỉ vì có sẵn. Ưu tiên chi tiết chứng từ có mã + trạng thái + đối tác; danh sách chỉ khi nói về "nhiều chứng từ".
- Dữ liệu phải khớp dataset, voice, phụ đề (số lượng, đơn vị, tên — VQ-10).
- Không dùng màn rỗng, lỗi, loading, trạng thái nháp nếu voice nói "đã".

<a id="ui-context"></a>
## 3. UI Context — Overview → Focus → Recontextualize (VP05)

**Context First — Highlight First — Zoom When Necessary.** Có thể thực hiện cả ba chức năng dẫn mắt trong cùng góc nhìn. Khi lập beat sheet, chọn cách dẫn mắt theo lời thoại và ngữ cảnh người xem đã có. Không ép mỗi shot đi qua ba bước, không ấn định thời lượng toàn cảnh, mức zoom hay tỷ lệ UI.

- **Overview.** Khi giới thiệu chứng từ, cho thấy đủ bố cục để nhận diện màn hình, chẳng hạn tiêu đề, trạng thái, tab và vị trí bảng hàng. Có thể để nguyên giao diện tự nhiên, chưa hiện strip.
- **Focus.** Nếu đọc được thông tin chính, giữ nguyên evidence. Dùng viền hoặc chuyển điểm nhấn theo voice trong cùng khung. Chọn nhóm trả lời trọn câu hỏi nghiệp vụ, ví dụ máy nào, bao nhiêu, thuộc phiếu nào, trạng thái gì. Giữ các mốc liên quan đủ lâu để đối chiếu.
- **Khi cần đổi khung.** Thử đọc ở 480 px. Nếu chữ quan trọng vẫn nhỏ hoặc quan hệ khó thấy, chọn khung tĩnh gần hơn chứa trọn nhóm và mốc nhận diện. Zoom hoặc pan khi chuyển động giúp hiểu vị trí hay đi theo cùng dòng qua bảng rộng. Tránh di chuyển liên tiếp khiến người xem phải tìm lại đối tượng. Không bắt buộc quay về toàn màn hình.
- **Recontextualize.** Khi đổi chứng từ, danh sách, tab hoặc hộp thoại, kiểm tra người xem còn biết đang ở đâu và quan hệ với màn trước. Nếu cần, mở rộng về tiêu đề hoặc vùng cha, hoặc thiết lập lại trên màn mới trước khi nhấn dữ liệu. Cùng ngữ cảnh có thể đi thẳng tới chi tiết.

Mẫu [Scene 09 FB01](../../../../docs/videos/procurement-inventory/script/09-goods-issue.vi.md) ở 2,2–6,5 s chuyển viền từ GIR đến dòng Dell trên cùng phiếu. 13,1–15,8 s giữ dòng 2/2 cạnh hai serial. 25–27,1 s phóng cả vùng chọn để thấy tên máy, PR, ô chọn, SN và GR. Mẫu [Scene 05 VP05 FB01](../../../../docs/videos/procurement-inventory/vp05-review.vi.md) giữ cả chứng từ ở ×1; các beat cùng phiếu dùng chung một khung, chỉ đổi viền.

Ví dụ đã nghiệm thu [Scene 05 sau FB01](../../../../docs/videos/procurement-inventory/script/05-goods-receipt-request.vi.md) trong Video 02. Xem `output/05-goods-receipt-request.mp4` ở 3,47 s (GRR → Created by), 19,30 s (danh sách → Source PO) và 24,80 s (phiếu nhập → Source GRR). Các mốc chỉ để tra cứu.

### Kỹ thuật từ Golden Reference Scene 03

Cài đặt mẫu: `procurement-inventory/scenes/03-purchase-requisition/build-ui-pages.mjs` (camera, spotlight, context strip sinh từ box đo).
Dùng lại *phương pháp*, không sao chép bố cục: zoom, số shot, thông điệp tuỳ câu thoại.

- **Context strip** (dải trên cùng, 0–112 px): chip loại chứng từ + màn hình/chứng từ ("Purchase requisition PR-2026-000001 · History") + **một**
  thông điệp ngắn đúng câu voice. Là chữ duy nhất trên shot UI, không đè lên vùng UI đang đóng khung. Đổi thông điệp tuần tự (cũ mờ hết rồi mới hiện),
  không cross-fade chồng chữ. Strip chỉ định hướng; nó **không thay** bằng chứng: điều voice khẳng định phải đọc được trên chính UI.
- **Một ý tại một thời điểm.** Dùng chung một viền cho các dòng liền nhau cùng nghĩa như Approved và Received. Với hai vùng xa nhau, có thể giữ viền thứ nhất khi nhấn vùng liên quan thứ hai. Chỉ dùng spotlight nền tối khi dữ liệu cạnh tranh thực sự gây nhiễu và vẫn đọc được quan hệ cần chứng minh. Không che UI bằng annotation.
- **Bảng rộng.** Nếu cần chuyển giữa hai vị trí cuộn của cùng chứng từ, giữ hàng thẳng nhau và một mốc chung để theo dõi. Đối chiếu trạng thái và thứ tự dòng trước khi nối still.
- **Mép khung:** rơi vào ranh giới cột/khoảng trống, tính cả lề target (40 px màn hình ≈ 21 px CSS ở ×1.9). Không cắt chữ, số hay trường trong vùng cần đọc. **Camera clamp:** `cam()` không cho lộ nền ngoài ảnh, khung chạm mép ảnh sẽ trượt vào trong và cắt cột phía đối diện →
  chỉnh tâm hoặc kích thước khung để bảo toàn nhóm dữ liệu, kiểm frame thật.
- **Đo, không ước:** box vùng cần đóng khung/spotlight đo trên trang thật (Playwright `boundingBox`, stage chỉ đọc như `run-v02.mjs scene03m`).
- **Thời gian quan sát hữu ích** = từ khi camera và điểm nhấn ổn định tới khi cắt: ≥ 1,5 s (≈ 1,6–2,9 s ở Golden Reference); tính theo silence map chi
  tiết (−30 dB, 0,06 s), không theo mốc phụ đề. Lời thoại ngắn → ổn định góc nhìn *trước* từ khoá, không nhồi thêm evidence.
- **Mobile:** vùng trọng tâm ≥ 26 px hiệu dụng (ví dụ chữ UI 14 px ở 1,9×); không cần cả màn ERP đọc được. Thành phần rộng không thể zoom đủ (stepper
  1632 px) → để là ngữ cảnh, nhấn phần đọc được (tiêu đề + trạng thái), ý nghĩa nằm ở strip.
- Khung camera tránh strip (trên) và dải phụ đề (dưới 220 px): target `T` y 136–848.

## 4. Semantic highlighting

- Nhấn **đúng nhóm thông tin mang nghĩa voice nói**, đúng thời điểm (FB-02). Ví dụ "điều khoản thương mại" → file hợp đồng đã ký; "nhu cầu ban đầu của khách
  hàng" → trường Sales contract (SC + khách hàng); "bàn giao cho Purchasing" → dòng Received của History.
- Thông điệp strip nói nghĩa nghiệp vụ, không đọc lại nhãn UI ("Traced back to the customer's contract" tốt; "This is the Sales contract field" kém).
- Không tạo field/dữ liệu giả, không sửa ảnh UI để thêm nội dung.
- Padding viền 4–8 px CSS; viền không chạm chữ lân cận (kiểm dòng ngay dưới tiêu đề, badge cạnh mã).

## 5. Bảng và form

- Bảng: nhấn hàng/cột cần nói, không cả bảng nếu chỉ nói một cột. Giữ nhãn cột, đơn vị và tên hàng khi cần hiểu con số. Kiểm cả số căn phải.
- Form: nhấn nhóm field liên quan một lần, không ba vùng rời nhau nhấp nháy.

## 6. Không biến showcase thành tutorial

Không quay từng click, gõ phím, mở dropdown trừ khi voice nói về chính tương tác đó ("chỉ cần chọn HĐ, hệ thống tự điền…"). Ưu tiên trạng thái trước/sau.

## 7. Dữ liệu nhạy cảm

Chỉ dữ liệu Test hư cấu. Kiểm trước khi dùng still: email/điện thoại thật, token, URL nội bộ, tên người thật, đường dẫn máy. Phát hiện → chụp lại, không làm mờ đè.
