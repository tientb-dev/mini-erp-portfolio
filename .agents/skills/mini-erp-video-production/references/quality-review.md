# Independent visual quality review

Đọc trước mọi bàn giao. Đổi vai: bạn không còn là người viết code mà là **người xem lần đầu trên điện thoại** và **art director khó tính**. Giả định scene có lỗi cho tới khi chứng minh ngược lại.

## 1. Không phải bằng chứng PASS

Code chạy · render xong · toạ độ tính đúng · không lỗi console · giống reference · vài frame cuối ổn. Bằng chứng duy nhất: **MP4 đã render**, xem theo §3, đối chiếu §4.

## 2. Giới hạn trung thực

Agent không nghe audio và không xem realtime. Thay thế bằng: silence map + `ebur128` (độ to), khung dày quanh mỗi mốc (8–10 fps), ghép thời gian cue với timeline. Ghi rõ trong bàn giao: *"chưa xem realtime có âm thanh — BA kiểm cảm giác nhịp và sync khẩu hình voice"*.

## 3. Phương pháp

Đường dẫn công cụ (từ `docs/videos/tools`): `node_modules/ffmpeg-static/ffmpeg.exe`, ffprobe: `node -e "console.log(require('ffprobe-static').path)"`. Đầu ra review đặt ngoài repo (scratchpad) hoặc `output/.work/` (đã gitignore).

1. **Thông số:** `ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration -of compact out.mp4` → 1920×1080, 30/1, h264+aac, thời lượng khớp timeline.
2. **Contact sheet toàn scene có timestamp** (4 fps, 30 ô/tờ, nhiều tờ):
   ```bash
   ffmpeg -i out.mp4 -vf "fps=4,scale=480:-1,drawtext=text='%{pts\:hms}':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=6x5:padding=4" sheet_%02d.png
   ```
   (Cảnh báo Fontconfig vô hại.) Đọc **mọi tờ**, theo thứ tự. Tìm: khung trống/nháy, nhảy bố cục, highlight sai lúc, phần tử bật/tắt đột ngột, dòng phụ đề mồ côi.
3. **Khung dày quanh mốc**: mỗi mốc `--d/--o`, mỗi điểm nối segment (cross-fade), mỗi camera move: `-ss <t-0.4> -t 0.8 -vf fps=10,scale=640:-1,tile=4x2`.
4. **Frame full-size** (`-ss t -frames:v 1`) tại: khung đầu, trạng thái cuối mỗi beat, khung có caption dài nhất, mọi camera dừng. Xem ở 100%, rồi **crop phóng 2–3×** các vùng nhạy: đầu mũi tên, giao connector–viền, mép box highlight, mép khung camera.
5. **Mô phỏng điện thoại:** thu frame còn 480 px rộng (`scale=480:-1`), đọc nhãn chính, chữ UI, phụ đề. Không đọc được → FAIL VQ-07.
6. **Hình học** (scene có sơ đồ): đo bbox bằng `page.evaluate` (diagrams.md §6).
7. **Audio/phụ đề:** `-af ebur128` (scene ≈ −16 … −18 LUFS như các scene đã nghiệm thu); cue ≤ 2 dòng (build tự chặn), tốc độ ≤ ~17 ký tự/giây EN, ngắt dòng theo cụm nghĩa, không từ mồ côi, không cue < 1 s; nội dung EN/VI cùng nghĩa với voice.
8. **So với scene đã nghiệm thu:** đặt frame tương đương cạnh nhau (`hstack`) — màu, cỡ chữ, vị trí brandline/headline, độ dày nét, kiểu note.

## 4. Quality Gate (BA-agreed — VQ)

Quy định BA đã thống nhất (chuyển từ README *Video Production Quality Guidelines*, áp dụng cho scene **từ Video 02 Scene 02 trở đi**; không hồi tố Authorization, Video 02 Scene 01). Mỗi mục PASS/FAIL kèm bằng chứng (timestamp/frame). Ghi chú VQ-10 theo FB-04: infographic hiển thị **số lượng kèm đơn vị** đúng dataset ("20 boxes"), không chỉ con số.

| Mã | Tiêu chí |
|---|---|
| VQ-01 Business accuracy | Mọi nhãn, số liệu, trạng thái, quan hệ chứng từ đúng nghiệp vụ và khớp dữ liệu Test thật; không vẽ quan hệ không tồn tại. |
| VQ-02 Visual hierarchy | Mỗi khung có một điểm nhấn chính theo câu thoại; thông tin phụ lùi xuống. |
| VQ-03 Infographic | Đường nối/mũi tên chỉ thể hiện luồng thật (ví dụ SC → PR trực tiếp), không hội tụ tượng trưng gây hiểu sai. |
| VQ-04 Explain & Prove *(Evidence First, BA 18/12/2026; làm rõ ở Golden Reference Scene 03)* | Mở UI bằng ngữ cảnh rồi tới vùng voice nói. Điều voice khẳng định sản phẩm làm được (chức năng, dữ liệu, người xử lý, trạng thái, control, kết quả) được chứng minh bằng UI thật, đọc được và đủ thời gian quan sát hữu ích (≥ 1,5 s sau khi camera và điểm nhấn ổn định); không infographic nào thay evidence phù hợp đã có (lý do trong beat sheet). Mô hình giải thích, quan hệ, giá trị, chuyển tiếp là infographic hợp lệ. Tỷ lệ UI/infographic chỉ tham khảo, **không tự quyết PASS/FAIL**. Đánh giá theo §4a. Hiệu chuẩn FAIL: Scene 03/04 VP02 (quá ít UI); Scene 03 vòng 2 (evidence lệch câu thoại, mất mô hình và chuyển tiếp). |
| VQ-05 [UI Context](ui-evidence.md#ui-context) | Xem cả chuỗi trên MP4. Có thể nhận ra chứng từ và giải thích quan hệ giữa mặt hàng, lượng, nguồn và trạng thái mà không phải nhớ rồi ghép các mảnh rời? Với mỗi lần đổi khung, chỉ rõ điều gì dễ đọc hoặc dễ hiểu hơn so với giữ khung và đổi viền. Nếu không có lợi ích hoặc mất mốc liên hệ, sửa bố cục. Giữ vùng chính phía trên dải phụ đề 220 px. |
| VQ-06 Semantic highlighting | Mỗi lúc chỉ một ý theo voice. Các viền đồng thời có cùng chứng minh một quan hệ? Có thể bỏ lớp tối mà vẫn dẫn mắt tốt? Kiểm nhãn, đơn vị và dòng liên quan vẫn thấy rõ, không nhấn nhầm dòng, che UI hoặc tạo dữ liệu giả. |
| VQ-07 Mobile readability | Ở 480 px, đọc được dữ liệu UI chính cùng nhãn và chữ đồ hoạ trong thời gian giữ khung (≈ ≥ 26 px ở 1080p); nhãn một dòng. |
| VQ-08 Motion design & semantic synchronization | Chuyển động tự nhiên (easing), không thừa hiệu ứng. Mỗi visual/thông điệp/điểm nhấn đúng nghĩa câu voice **tại thời điểm xuất hiện** (mốc theo silence map); kiểm cả trạng thái trung gian và lúc đổi thông điệp (không chồng chữ, không trạng thái mâu thuẫn như tick Approval mà chip vẫn "Waiting for approval"). |
| VQ-09 Evidence reuse | Ưu tiên dùng lại still 4K đã chụp; chỉ chụp lại khi cần (dữ liệu/tên hiển thị đổi). |
| VQ-10 Consistency | Đơn vị, tên, số lượng thống nhất giữa voice, subtitle, đồ hoạ và dataset (ví dụ "20 boxes of Cat6A Network Cable"). |
| VQ-11 Visual alignment & connector geometry | Mọi sơ đồ kiểm alignment, symmetry, spacing, anchor, hướng mũi tên, nhất quán trong lúc animation. Connector tính từ box thật của card (`wire.js`: anchor = cạnh ngoài card, connector nằm dưới card), không viết tay toạ độ SVG; một độ dày nét, một cỡ đầu mũi tên, một màu cho mỗi trạng thái. *(VP02.1)* Phân biệt flow arrow (mặc định cho trình tự: hở rõ hai đầu so với visual bounds gồm ring/badge/bóng) và attached connector (quan hệ cấu trúc) — diagrams.md §1b. Optical alignment và clearance kiểm ở cả khung trung gian; toạ độ/anchor đúng không đủ để PASS. |
| VQ-12 Independent self-review | Trước bàn giao: review toàn bộ scene gồm khung trung gian (contact sheet ≥ 4 fps + frame full-size), rà theo gate này, fix → recheck. |
| VQ-13 Composition, polish & subtitle line breaking *(BA duyệt VP01.1)* | Cân bằng thị giác, nhịp khoảng cách, không vùng rỗng/chật vô chủ đích, padding box/note đủ, không cắt ngang chữ/field ở mép camera. Phụ đề ngắt dòng tự nhiên theo cụm nghĩa, tránh từ mồ côi. Infographic tự thiết kế (không reference) đạt cùng chuẩn: minh hoạ chất lượng, bố cục hợp thông điệp, không đơn điệu. |


### 4a. Góc nhìn khách hàng (dùng cho VQ-04, VQ-08)

Xem lại MP4 như khách hàng chưa biết Mini ERP và trả lời:

1. Người xem có hiểu nghiệp vụ (mô hình, quan hệ, giá trị) không?
2. Có thực sự thấy sản phẩm hoạt động; mọi điều voice khẳng định sản phẩm làm được đã được chứng minh bằng UI chưa?
3. Có infographic nào đang thay evidence phù hợp — hoặc evidence nào đặt sai câu thoại, chỉ vì có sẵn — không?
4. Evidence có đọc được trên điện thoại và đủ thời gian quan sát hữu ích không? Người xem có biết nhìn vào đâu không?
5. Câu chuyện có liền mạch từ câu này sang câu sau, kể cả chuyển tiếp sang scene kế tiếp?

Trả lời "không"/"có thay thế"/"có đặt sai" ở bất kỳ câu nào → VQ-04 (hoặc VQ-08 với câu 3, 5) FAIL, trừ khi đã có lý do hợp lệ trong beat sheet (evidence không tồn tại/không phù hợp).

## 5. Danh mục dò lỗi (dùng để tìm lỗi BA *chưa* chỉ ra)

Đi qua từng nhóm, với từng khung mốc. Mỗi câu "có" là một lỗi phải sửa hoặc giải thích.

- **Bố cục:** cụm nội dung lệch tâm vô chủ đích? khoảng trống lớn một phía? thẻ cùng vai trò khác cỡ? khoảng cách không đều? thẻ có nửa rỗng?
- **Chữ:** < 26 px hiệu dụng? > 3 cỡ chữ? chữ chạm viền/box? từ mồ côi (headline, nhãn, phụ đề)? tràn/cắt/chồng chữ? tương phản thấp?
- **Phân cấp:** squint test — thứ nổi nhất có phải thứ voice đang nói? có hai thứ cùng tranh chú ý?
- **Sơ đồ:** mũi tên có nghĩa nghiệp vụ được chứng minh? flow arrow chạm/sát thẻ, avatar, ring, badge hay bóng (phóng 2–3× tại lúc ring bật)? hai đầu hở không cân? mũi tên quá ngắn/dài so với khoảng trống? attached connector xuyên viền/hở viền? đường cắt chữ/thẻ khác? bus lệch? đầu mũi tên khác cỡ? nét khác dày?
- **Motion:** khung trống giữa hai highlight? highlight trễ so với từ? phần tử bật đột ngột không easing? connector vẽ trước khi thẻ đích xuất hiện? `.pop` làm chồng viền?
- **Camera/UI:** phải tìm lại cùng đối tượng sau mỗi chuyển động? thời gian quan sát hữu ích dưới 1,5 s? viền lệch hoặc chạm chữ? mép khung cắt trường, kể cả khi bị tối? strip che bằng chứng? pan lộ nền, camera bị kẹp ở mép hoặc ảnh mờ khi phóng?
- **Chuyển cảnh:** nhảy về toàn cảnh rồi zoom lại? cross-fade giữa hai bố cục gần giống nhau tạo "bóng ma"? headline đổi vị trí giữa segment?
- **Phụ đề:** đè lên nội dung? cue nhảy quá nhanh? EN khác nghĩa voice? ngắt dòng giữa cụm từ?
- **Nhất quán:** màu trạng thái, nhãn, tên, số lượng giống các scene trước và dataset?
- **Dữ liệu:** có thông tin nhạy cảm/không phải Test? số lượng thiếu đơn vị?
- **Sáng tạo (visual tự thiết kế):** concept qua đủ 8 câu tự phê bình (visual-creation.md §7)? minh hoạ nhận ra được ở 25% cỡ? ≥ 3 beat liên tiếp cùng kiểu bố cục? có beat chỉ là nhãn chữ trong khung mà lẽ ra cần hình? minh hoạ mới lệch phong cách `art.js`/scene cũ (nét, màu, độ chi tiết)?

Ví dụ hiệu chuẩn (lỗi có thật trong Video 02 Scene 02 *đã nghiệm thu*, BA không nêu; dùng để luyện mắt. BA đã ghi **backlog** — xử lý trong đợt hoàn thiện toàn bộ Video 02, xem README; không sửa riêng lẻ):
- 0:16.75–0:19.0: phụ đề EN "The contract does more than record the commitment to the / customer," — từ mồ côi dòng 2.
- ~0:14.4–0:16.5 (Items): tiêu đề chứng từ sát/cắt mép trên khung camera; bảng chạy ra mép phải.
- ~0:13 (General, file hợp đồng): box highlight ôm sát nhãn "Contract file" và "26 KB" (padding ≈ 0); field bên trái bị cắt nửa ở mép khung.

Ví dụ hiệu chuẩn Scene 03 (VP02, BA chỉ ra; đã sửa VP02.1): mũi tên A/D/F chạm viền và bị ring cắt dù anchor đúng — xem diagrams.md §7. Tự phát hiện ở VP02.1: chip trạng thái D cross-fade tại chỗ làm chồng chữ ~1 khung.

Ví dụ hiệu chuẩn Golden Reference Scene 03 (tự phát hiện trên MP4, đã sửa): hai thông điệp strip cross-fade chồng chữ ~0,3 s; camera clamp ở mép phải ảnh làm khung trượt trái, lộ cột Quantity bị cắt; viền spotlight cắt badge "Done" và chạm dòng tên khách hàng dưới tiêu đề; chip mô hình còn "Waiting for approval" khi Approval đã tick. Lỗi storytelling BA chỉ ra ở vòng 2: Workflow configuration đặt sai câu thoại; bỏ mô hình phê duyệt và chuyển tiếp PO đã tốt.

## 6. Fix & recheck

Sửa nguyên nhân gốc (layout, template, timing), không vá bằng che phủ. Sau sửa: render lại, lặp §3 cho các khoảng thời gian bị ảnh hưởng + 1 s hai bên + điểm nối segment; chạy lại contact sheet toàn scene nếu đổi timing/bố cục chung. Tối đa 3 vòng tự sửa; còn lỗi không tự giải quyết được → báo BA kèm phương án.

## 7. Bàn giao BA

- Đường dẫn MP4, SRT VI/EN, thời lượng, thông số.
- Bảng đối chiếu câu voice → thông điệp → Explain/Prove → evidence → thời gian quan sát; tỷ lệ UI/infographic (tham khảo) và lý do mỗi infographic thay chỗ có evidence.
- Khi là refinement: ưu điểm của bản trước đã giữ lại (storytelling.md §Refinement).
- Bảng VQ-01…13: PASS/FAIL + bằng chứng.
- Lỗi đã tự phát hiện và sửa (trước/sau, timestamp).
- Điều chưa kiểm được (realtime, audio cảm quan) và câu hỏi cho BA.
- Contact sheet đính kèm (đường dẫn).
