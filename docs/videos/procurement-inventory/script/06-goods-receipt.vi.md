# 06 · Goods Receipt & Serial Numbers

Mỗi thiết bị quản lý theo serial có thể truy lại phiếu nhập và kho qua serial.

Đối chiếu 02 bước 6–8f, 03 GR-DET-03…05, STORAGE-LOC-001, 04 GR.CREATE, GRR.VIEW, ADR-0004/0013/0019. “Xác định” là kiểm tra số lượng kế thừa, sai lệch phải xử lý lại nguồn. Vị trí và cặp ngày bảo hành tùy chọn, Test để trống. Chỉ xác nhận kho, không suy ra kệ hoặc tồn theo vị trí. Tra cứu là ảnh chụp trạng thái tại thời điểm nhập.

## Voice và storyboard

Mốc video gồm 0,30 s đầu. Evidence PNG 4K và ARIA cùng tên trong [dataset](../source/footage/dataset/). Theo một phiếu xuyên suốt, dùng camera Scene 03 và cách mở lại ngữ cảnh của Scene 04–05. Chọn cùng phiếu thay vì ghép hai phiếu, ưu tiên cặp thiết bị song song hơn sơ đồ luồng vì không có quan hệ trước sau giữa chúng.

| Giây | Lời → ý | Cách kể và evidence | Đích camera, thời gian giữ xấp xỉ |
|---|---|---|---|
|0–2.3|Đề nghị đã duyệt|Prove [list](../source/footage/05-goods-receipt-request/list.png) của Scene 05|GRR-2026-000001 + Approved 1,65 s|
|2.3–5.57|Kho lập phiếu thực nhập|Prove 21-gr01-draft|Từ bố cục phiếu vào Source GRR 2 s|
|5.57–10.6|Số lượng, vị trí, bảo hành|Prove 21-gr01-draft-details|Tab Received items → Quantity 1,52 s → cụm location và hai ngày 2 s|
|10.6–13.3|Quản lý theo serial|Explain hai máy cùng model, khác mã. Minh họa giúp nhận ra thiết bị vật lý mà bảng chỉ có tên|Hai máy và nhãn thật 2 s|
|13.3–16.2|Mỗi thiết bị một mã|Prove 21-gr01-draft-details|Hai dòng 1 PCS cạnh hai SN 2.5 s|
|16.2–19.9|Nhận diện và truy xuất|Prove 35-serial-lookup-before-issue|Tổng quan → Item information của máy 01, 2.4 s|
|19.9–22.1|Duyệt phiếu|Prove 24-gr01-approved|Approved sau review 1,84 s|
|22.1–24.1|Ghi tăng tồn|Prove 36-inventory-transactions|Receipt +2 PCS, GR nguồn 1,68 s|
|24.1–27.1|Liên kết nguồn|Prove 24-gr01-approved|Source GRR và Purchase order (PO) 2 s|
|27.1–30.4|Có bao nhiêu|Prove 34-inventory-summary|Current stock → tổng 3 máy cả hai phiếu, 2 s|
|30.4–34.3|Từ đâu, ở đâu|Prove 35-serial-lookup-before-issue|Cùng máy 01, Source GR và Warehouse 3 s|

UI 92%, minh họa 8%. Không diễn giải các loại tồn.

## Nguồn và dựng lại

BA xác nhận đặt nhầm số 05, đã đổi tên nguyên bản sang [06](../source/audio/vi/ElevenLabs_Mark_06-goods-receipt.mp3). [Cues VI/EN](../scenes/06-goods-receipt.cues.json) theo thời gian audio, [timeline](../scenes/06-goods-receipt.timeline.json) 30 fps, giao cảnh 1 frame như Scene 05. Trong procurement-inventory chạy hai lệnh sau.

```powershell
node scenes/06-goods-receipt/build-ui-pages.mjs
node ../tools/build-video.mjs scenes/06-goods-receipt.timeline.json
```

## Tự sửa

- 0–2,30 s, tên người lập cũ trên 17-grr01-approved lọt khung. Dùng dòng Approved của đúng đề nghị trên danh sách EN.
- 5,57–10,60 s, khung cũ cắt nhãn tab và giữ Quantity hơi ngắn. Căn lại góc máy, đưa viền lên sớm hơn và tách hai nhấn liên tiếp.
- 24,10–27,10 s, viền quanh Document trace cắt tên người thao tác. Chuyển về chính phiếu đã duyệt với hai liên kết nguồn đặt cạnh nhau.
- 30,40–34,30 s, viền chung ôm cả trường hợp đồng trống. Tách Source GR rồi Warehouse, mỗi trường ổn định 1,50 s.
- Rút gọn EN ở 0–8,50 s, 16,17–19,52 s và 22,07–24,06 s (cao nhất ban đầu 22,4 ký tự/s). Giữ nguyên VI.

## VQ · tự kiểm bản chờ BA

[MP4](../output/06-goods-receipt.mp4) · [VI](../subtitles/06-goods-receipt.vi.srt) · [EN](../subtitles/06-goods-receipt.en.srt) · [Contact sheet 4 fps](../output/.work/s6/all.jpg) · [480 px](../output/.work/s6/phone.jpg) · [Đổi điểm nhấn 10 fps](../output/.work/s6/changes.jpg) · [Crop 1:1](../output/.work/s6/inspect.jpg)

| Gate | Kết quả | Bằng chứng |
|---|---|---|
|01|PASS|6–16 s, 2 dòng máy chủ, mỗi dòng 1 PCS. Tăng 2, tổng 3 gồm 1 từ GR thứ hai.|
|02|PASS|7,4–8,5 s, chuyển trọng tâm từ Quantity sang nhóm trường tùy chọn.|
|03|PASS|10,6 s, hai thiết bị độc lập cùng model, không có mũi tên.|
|04|PASS|Minh họa 10,6 s rồi chứng minh bằng SN lúc 13,3 s. Giữ từng đích khoảng 1,5 s trở lên.|
|05|PASS|2,3 s và 16,2 s mở toàn cảnh rồi vào trường. Đã thu hẹp khung đầu để tiêu đề không sát strip. Điểm nhấn thấp nhất y=796.|
|06|PASS|30,4–34,3 s, Source GR rồi Warehouse, không tô ô vị trí trống.|
|07|PASS|Ảnh 480 px đọc được hai mã và kết quả chính. Các nhãn phụ ở toàn cảnh nhỏ.|
|08|PASS|Đối chiếu khoảng lặng với cue và frame chuyển. Tương quan PCM mono 8 kHz theo 7 đoạn ≥0,99997, độ trễ đúng 0,30 s.|
|09|PASS|7 still Test cũ, không cần chụp mới.|
|10|PASS|R760-7XK2Q01 và R760-7XK2Q02 từ ARIA dòng 1–2, theo máy 01 về GR-2026-000001.|
|11|PASS|Hai thẻ 746 × 485, y=275, lề hai bên 170, cách nhau 88 px, không connector.|
|12|PASS|MP4 H.264/AAC 34,30 s, 1920×1080 30 fps, −17,5 LUFS. Sheet 4 fps, trích 10 fps và 14 frame 1080p. So phần hình phía trên phụ đề với PNG render trên 1.029 frame, SSIM thấp nhất 0,992.|
|13|PASS|12 cue EN, tối đa hai dòng, 1,82–3,69 s, ≤16,72 ký tự/s.|

Chưa xem realtime có tiếng. BA kiểm cảm giác nhịp và khớp lời, đặc biệt cụm ba trường ở 5,57–10,60 s. Ảnh lịch sử giữ tên dữ liệu Test gốc như Kho HCM. VP04 giúp chọn đúng thời điểm quay lại toàn cảnh, nhất là khi đổi từ dòng serial sang tra cứu.
