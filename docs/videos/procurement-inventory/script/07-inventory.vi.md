# 07 — Inventory & Stock Availability

Sau nhập kho, số có thể cấp cho nhu cầu mới bằng tồn thực tế trừ phần đã giữ chỗ.

## Storyboard VP04 · giây trên MP4

| Voice | Cách kể và bằng chứng | Camera và điểm dừng |
|---|---|---|
| 0–6,4 · sau nhập kho, theo dõi trên Mini ERP | Prove · dataset/46-inventory-after-issue, Current stock | Giữ tổng quan, tiến tới tiêu đề và Summary rồi mở ra để thấy vị trí bảng. |
| 6,4–13,3 · thực tế, giữ chỗ, khả dụng | Prove · cisco, Search C9300 | Từ dòng duy nhất sang ba cột. Viền lần lượt theo khoảng lặng 8,4 và 10,87 s của audio. |
| 13,3–17,9 · sáu máy, ba đã giữ | Explain · Cisco Catalyst C9300 | Hai cụm ba switch cùng một kệ, giữ đủ sáu máy khi khóa một nửa. Bảng số không cho thấy trực quan phần giữ vẫn nằm trong tổng. |
| 17,9–19,9 · cho một phiếu xuất | Prove · dataset/51-serial-lookup-reserved-pm | Đặt Reserved cạnh Issue destination, dừng trên GI chờ duyệt. Đây là một SN minh họa. |
| 19,9–22,5 · còn ba | Prove · cisco | Quay lại chính dòng cũ, giữ Available hơn 2 s. |
| 22,5–27,9 · theo sản phẩm, kho, nguồn | Prove · lots → filters | Nhận diện By lot, tiến vào cụm lọc, lần lượt PN, Warehouse và Source filters mở rộng. |
| 27,9–31,3 · khả năng cung ứng | Prove · filters | Từ bộ lọc xuống dòng kết quả, giữ ba số cạnh nhau. |
| 31,3–35,9 · tránh phân bổ trùng, quyết định xuất | Explain · cùng kệ thiết bị | Nhắc phần đã giữ rồi nhấn ba máy khả dụng. Kết quả là cơ sở quyết định, không mô tả một lần xuất mới. |

Chọn kệ hai cụm thay cho biểu đồ tròn hoặc ba thẻ KPI để đếm được từng máy. Dùng lại kệ ở đoạn kết thay cho sơ đồ quy trình. UI khoảng 75%. Mẫu tham chiếu là Scene 03 (strip và focus), 05 FB01 (định hướng), 06 (ảnh thiết bị và màu kho).

## Kiểm chứng và tái dựng

- Đối chiếu docs 02 (GI), 03 §4, 04 (INVENTORY.VIEW theo kho), ADR-0004, ADR-0013 và InventoryPage.tsx, InventoryLotsPage.tsx. Gửi GI giữ hàng, khi duyệt mới trừ tồn. Không suy ra GIR giữ hàng hoặc Available là số đã xuất. Không thấy mâu thuẫn với lời thoại.
- PostgreSQL mini_erp_test, giao dịch READ ONLY trước và sau capture. GI-2026-000002, WAITING_FOR_APPROVE v2, product_id 2, 3 PCS. Lô tại HCM có on_hand_quantity 6, reserved_quantity 3. ARIA của Summary và By lot cùng xác nhận 6/3/3. Không dùng ảnh 34 trước giữ chỗ.
- [Current stock](../source/footage/dataset/46-inventory-after-issue.png) · [C9300](../source/footage/07-inventory/cisco.png) · [Serial lookup](../source/footage/dataset/51-serial-lookup-reserved-pm.png) · [By lot](../source/footage/07-inventory/lots.png) · [Source filters](../source/footage/07-inventory/filters.png). Ảnh 4K và ARIA cùng thư mục. Chỉ mở bộ lọc nguồn, không giả định đã chọn một phiếu nhập.
- Mốc nghỉ chính của MP3 theo silencedetect −35 dB, giây trước offset 0,30 s: 1,38–1,70 / 5,37–6,24 / 8,40–8,80 / 10,87–11,15 / 12,34–13,06 / 15,60–16,06 / 18,82–19,54 / 21,72–22,38 / 24,81–25,26 / 25,84–26,15 / 27,25–27,80 / 30,72–31,10 / 32,74–33,11.
- Từ thư mục procurement-inventory, dùng ảnh đã lưu. Nếu cần chụp lại, capture.mjs chỉ dành cho Test 3101/5191 với VIDEO_USER=warehouse và VIDEO_PASSWORD của fixture. Sau đăng nhập, chỉ cho phép GET/OPTIONS nội bộ. Không chạy lại dataset.

~~~sh
node scenes/07-inventory/build-ui-pages.mjs
node scenes/07-inventory/timing.mjs
node ../tools/build-video.mjs scenes/07-inventory.timeline.json
~~~

## Tự kiểm VP04 · chờ BA

[MP4](../output/07-inventory.mp4) · [SRT VI](../subtitles/07-inventory.vi.srt) · [SRT EN](../subtitles/07-inventory.en.srt) · [4 fps](../output/.work/s7/all.jpg) · [10 fps đầu](../output/.work/s7/dense1.jpg) · [10 fps cuối](../output/.work/s7/dense2.jpg) · [480 px](../output/.work/s7/phone.jpg) · [GI 1:1](../output/.work/s7/box13.jpg)

ffprobe xác nhận H.264 1920×1080, 30 fps, 1.077 frame, AAC, 35,90 s. EBU R128 −16,9 LUFS, true peak −0,7 dBFS. Giữ voice gốc. Phần UI 26,7 s (74,4%). Các điểm nối dùng một frame theo Scene 06.

| VQ | Kết quả | Căn cứ |
|---|---|---|
|01|PASS|Test, tài liệu và UI khớp, một SN minh họa GI đang chờ duyệt.|
|02|PASS|Từng cột được nhấn riêng. Kết thúc trên nhóm Available.|
|03|PASS|Hai nhóm ba thiết bị, không có mũi tên quy trình.|
|04|PASS|Bảng Summary, Serial lookup và By lot chứng minh lời thoại. Kệ máy giải thích 6 = 3 + 3.|
|05|PASS|Toàn cảnh trước khi đọc cột, mở lại By lot khi đổi ngữ cảnh.|
|06|PASS|Viền đúng mã GI và trạng thái, PN, kho, Source GR.|
|07|PASS|Đọc thử tại 480 px. Nhãn chính và phụ đề rõ. Mã GI và badge là chữ nhỏ nhất, nên xem ngang.|
|08|PASS|Rà 10 fps theo silence map. Điểm nhấn cuối giữ hơn 2 s.|
|09|PASS|Dùng lại ảnh 46 và 51, chụp ba trạng thái lọc chưa có.|
|10|PASS|6 PCS, giữ 3, còn 3. Không trừ tồn thực tế khi GI chờ duyệt.|
|11|PASS|Kệ đối xứng, khoảng cách hai nhóm 78 px, đáy thẻ y≈809. Không dùng connector.|
|12|PASS|Rà MP4 4/10 fps, trích 26 frame 1080p và kiểm vùng trọng tâm 1:1 sau sửa.|
|13|PASS|13 cue không chồng, tối đa hai dòng, EN tối đa 15,64 ký tự/s. Đồ họa kết thúc trên vùng phụ đề.|

Đã sửa trước khi xuất và kiểm lại trên MP4. 6,4 s bỏ tooltip Clear search bằng cách chuyển focus trước khi chụp. 17,9–19,9 s nới camera để giữ nhãn Serial status và mã GI. 26,3–28,4 s mở rộng rồi zoom vào Source GR để đọc được trường nguồn và giữ liên tục khi chuyển sang kết quả.

Giới hạn còn lại là chữ phụ ở toàn cảnh và tên kho bị UI rút gọn, mã HCM vẫn hiện rõ. Chưa xem realtime có âm thanh. BA kiểm cảm giác nhịp voice, nhất là khi chuyển từ Source filters đến Source GR.
