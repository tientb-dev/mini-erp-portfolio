# Diagram & connector design

## 1. Nghĩa trước hình

- Mỗi mũi tên là một khẳng định nghiệp vụ: "A tạo ra / dẫn tới B". Trước khi vẽ, tìm câu trong Business Flows/Rules chứng minh quan hệ đó. Không có → không vẽ (FB-03: PR được lập **từ SC**, không phải từ ba năng lực).
- Đường không mũi tên = "liên quan / thuộc về". Mũi tên = hướng luồng. Không trộn hai nghĩa trong một sơ đồ mà không phân biệt bằng hình.
- Hội tụ tượng trưng (nhiều nguồn → một đích) chỉ khi nghiệp vụ thật sự như vậy.

## 1b. Flow arrow hay attached connector (VP02.1)

Connector **không mặc định phải chạm** đối tượng. Chọn loại theo nghĩa, trước khi chọn công cụ:

| Loại | Khi nào | Quy tắc |
|---|---|---|
| **Flow arrow** (mặc định) | Trình tự, chuyển giao giữa bộ phận/chứng từ: A → người → B | Mũi tên độc lập, **hở rõ ở cả hai đầu** so với *visual bounds* của nguồn/đích (viền, ring, badge, bóng). Khoảng hở hai đầu bằng nhau về thị giác; cùng chiều dài, độ dày, đầu mũi tên trong một sơ đồ; nằm trên trục thị giác của hàng. |
| **Attached connector** | Quan hệ cấu trúc/phân nhánh/liên kết nghiệp vụ cần thấy "nối vào" (bus 1→n, dòng HĐ ↔ dòng PR) | Quy tắc anchor, lớp, nét, giao viền ở §3–§5. |

Gợi ý house style 1920×1080 (không phải giá trị cứng): khoảng hở flow arrow ≈ 40 px tính từ **viền thẻ** khi đối tượng có ring `.ring`/`.disc-ring` (ring nằm ngoài 8 px → còn ~24–32 px tới mép ring); thân mũi tên nhìn thấy ≥ ~60 px; khoảng trống giữa hai đối tượng để đặt flow arrow ≥ ~140 px. Không đủ chỗ → **giãn bố cục** (thu thẻ/disc), không rút khoảng hở về 0.
Triển khai: `wire.js` với `@side+gap` (đã có, `data-wire="#a@r+40 #b@l+40 -"`) hoặc SVG mũi tên inline trong flex row; không tạo framework mới.

## 2. Bố cục

- Luồng chính đi trái→phải (hoặc trên→dưới). Đích của luồng nằm cuối chiều đọc.
- Nút cùng cấp: cùng kích thước, cùng khoảng cách, căn cùng trục. Cha nằm trên trục giữa của nhóm con (ví dụ SC tâm y 535 = tâm thẻ giữa).
- Nhóm trực quan bằng khoảng cách hoặc nền nhóm, không bằng thêm đường.
- Ít đường cắt nhau nhất có thể; không đường nào cắt qua chữ hoặc qua thẻ không liên quan.
- Bus (đoạn chung) đặt ở **giữa khoảng trống** giữa hai cột thẻ, không sát một bên (khoảng cách tới hai mép thẻ chênh ≤ 8 px trừ khi chủ đích).

## 3. `templates/wire.js` — dùng thế nào

`<path data-wire="FROM TO MODE [BUS]" [data-arrow="DELAY"]>` trong một `<svg viewBox="0 0 1920 1080">` toàn màn. Anchor `#id@t|b|l|r[+gap]` = tâm cạnh ngoài (border-box) của phần tử; MODE `v` (dọc–ngang–dọc qua y=BUS), `h` (ngang–dọc–ngang qua x=BUS), `-` thẳng. Góc bo R=20, đầu mũi tên 22×18 thống nhất.

Điều kiện để kết quả đúng:

1. **Thẻ phải có nền đặc (opaque).** wire.js chuyển các SVG có `data-wire` lên đầu `body` (nằm dưới thẻ); phần nhô của linecap/đầu mũi tên bị nền thẻ che nên đường "chạm viền" liền mạch. Với thẻ trong suốt/bán trong suốt, nền gradient, hoặc disc có `overflow` hình tròn: đường sẽ lộ xuyên vào trong hoặc hở. Khi đó dùng `+gap` (dừng cách viền vài px, ví dụ `@r+40` cho disc ở Scene 02 B), hoặc đổi nền thẻ thành đặc. **Không mặc định wire.js xử lý đúng thẻ trong suốt.** Ngược lại, **thẻ nằm trong một container có nền đặc** (panel, cửa sổ) sẽ che mất connector, vì SVG bị chuyển xuống đầu `body`, dưới cả container (Scene 03 E) → dùng mũi tên SVG inline trong container (flex row) thay vì wire.js.
2. Toạ độ dùng `offsetLeft/Top` (layout), không tính `transform`. Thẻ có `transform` tĩnh (translate/scale/rotate) hoặc nằm trong phần tử có transform → anchor lệch. `.pop`/`.in` chỉ transform lúc vào nên anchor đúng ở trạng thái cuối, nhưng **trong lúc pop** thẻ nhỏ hơn → đầu đường lộ ra; xếp thời gian để connector vẽ sau khi thẻ đích đã pop xong.
3. Anchor là **tâm cạnh**. Muốn điểm khác (1/3 cạnh, góc) → tạo phần tử neo vô hình có id, không viết tay toạ độ.
4. Mỗi `data-wire` tính một lần lúc load; nội dung thay đổi kích thước sau load (font chưa tải) có thể làm lệch. `build-video` chờ `document.fonts.ready` trước khi chụp, nhưng wire.js chạy ở cuối body: đặt `<script src="wire.js">` cuối body và tránh thẻ có kích thước phụ thuộc font nếu nó là anchor — hoặc cố định width/height của thẻ (như Scene 02).
5. Lớp xám nền + lớp xanh `.draw` cùng `data-wire` → hai đường trùng khít (cùng route). Đủ cho "đường chờ" → "đường đã kích hoạt".

Giới hạn hiện tại (không mở rộng khi chưa có nhu cầu thật; nếu cần, đề xuất BA): chỉ route trực giao 1 bus; không tránh vật cản; không nhãn trên đường; không đường cong tự do; không anchor theo transform.

## 4. Hình học nét

- Một độ dày nét cho cả sơ đồ (6 px ở 1080p), `stroke-linecap:round`, `linejoin:round`, một cỡ đầu mũi tên, một màu cho mỗi trạng thái (README VQ-11).
- *Attached connector:* đầu mũi tên chạm đúng viền thẻ đích, không chui vào trong, không hở; đường xuất phát từ viền. *Flow arrow:* ngược lại, phải hở (§1b).
- Đoạn cuối trước mũi tên dài ≥ 2× độ dài đầu mũi tên (≥ 44 px) để hướng rõ.
- Khoảng cách đường song song ≥ 3× độ dày nét.
- Góc bo nhất quán; tránh đoạn ngắn hơn 2R (đường gấp khúc lắt nhắt).

## 5. Viền và lớp

- Đường đi **dưới** thẻ; highlight ring (`.ring` inset −7 px) nằm **ngoài** viền thẻ → kiểm ring không đè lên connector theo cách cắt rời đường, và ring hai thẻ kề nhau không chạm nhau.
- Thẻ kề nhau khi `.pop` (scale) không được chồng viền ở bất kỳ khung nào.
- Không dùng `clip-path`/mask để "giấu" đường sai chỗ; sửa route.

## 6. Kiểm hình học (bắt buộc với scene có sơ đồ)

Trong trình duyệt (Playwright hoặc `page.evaluate` trên trang motion), lấy bounding box của mọi thẻ có id và mọi `path[data-wire]`:

- tâm các thẻ cùng hàng/cột: sai lệch ≤ 1 px;
- khoảng cách đều giữa các thẻ cùng nhóm: sai lệch ≤ 2 px;
- điểm đầu/cuối path ≡ anchor mong muốn;
- path không giao bbox của thẻ không phải đầu/cuối của nó;
- mọi phần tử có nghĩa: `bottom ≤ 860`, trong lề 80 px.

Toạ độ đúng / chạm đúng anchor **không phải bằng chứng PASS** (Scene 03: anchor đúng tuyệt đối nhưng BA vẫn thấy mũi tên chạm ring). Đo thêm *visual bounds* (ring, badge, bóng, scale khi pop) và khoảng hở thực tới chúng.

Sau đó vẫn **nhìn** frame full-size tại vùng đầu mũi tên/giao viền (crop phóng 2–3×): số đúng chưa chắc hình đúng (ví dụ linecap lộ ra ngoài thẻ trong suốt).

## 7. Ví dụ hiệu chuẩn connector (Video 02 Scene 03, VP02 → VP02.1)

- **Quá sát:** A/F bản VP02 — khoảng trống giữa thẻ 90 px, mũi tên kéo kín từ viền tới viền; đọc như "dính" vào thẻ, không thành mũi tên độc lập.
- **Xuyên border / bị ring cắt:** đầu mũi tên tại đúng viền thẻ đích, nhưng `.ring` (inset −8 px, nét 6 px, bóng) bật lên sau → ring đè lên đầu mũi tên; disc-ring quanh avatar cũng vậy.
- **Đúng toạ độ nhưng lệch thị giác:** anchor `@r`/`@l` khớp tuyệt đối, tâm y bằng nhau; nhưng một đầu chạm ring, đầu kia hở 32 px → hai đầu không cân.
- **Phù hợp:** VP02.1 — `@r+40 … @l+40`, bố cục giãn để khoảng trống ≥ 140 px; mũi tên 60–80 px đứng giữa khoảng trống, ring bật lên không chạm mũi tên ở mọi khung.
- **Workflow nhiều bước (D):** khoảng trống 400 px → gap 60 px mỗi đầu; badge ✓ ở góc trên phải avatar nằm ngoài trục mũi tên.
