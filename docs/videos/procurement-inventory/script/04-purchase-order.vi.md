# Phân cảnh 04 — Purchase Order

Audio: `source/audio/vi/ElevenLabs_Mark_04-purchase-order.mp3` (ElevenLabs · Mark · VI · 33,07 s, −16,7 LUFS).
Không title card; audio bắt đầu ở 0,3 s. Không có ảnh reference: hình do agent tự thiết kế (skill `visual-creation.md`).

Từ đề nghị mua hàng đã hoàn tất, bộ phận mua hàng tiến hành lập đơn đặt hàng với nhà cung cấp.

Tùy theo điều kiện cung ứng, một đề nghị mua hàng có thể được chia thành nhiều đơn đặt hàng khác nhau.

Trong ví dụ này, nhu cầu bốn máy chủ được chia đều cho hai đơn đặt hàng.

Mini ERP tự động theo dõi số lượng đã đặt, số lượng còn cần đặt và kiểm soát không cho phép đặt hàng vượt quá nhu cầu.

Nhờ đó, bộ phận mua hàng có thể linh hoạt trong quá trình cung ứng mà vẫn đảm bảo kiểm soát được tổng nhu cầu ban đầu.

Sau khi đơn đặt hàng hoàn tất, doanh nghiệp có thể bắt đầu quy trình tiếp nhận hàng hóa.

## Hình ảnh · VP04 · BA mở lại phần trình bày UI

Người xem cần nhớ rằng Purchasing có thể chia một nhu cầu thành nhiều đơn và Mini ERP vẫn kiểm soát tổng số lượng theo từng dòng PR.

Mốc video đã cộng 0,30 s vào voice. Các đoạn chuyển hòa hình dài 0,25 s. Cột cuối tính thời gian quan sát UI sau khi chuyển xong, trước khi bắt đầu đổi hình. Các số 01/02 bên dưới chỉ PO-2026-000001/000002, cùng nguồn PR-2026-000001.

| Video | Lời thoại và thông điệp | Vai trò và evidence | Camera, nhấn và trạng thái kết |
|---|---|---|---|
| 0–2,65 | Từ PR hoàn tất, Purchasing lập PO | Explain · a-create. Giữ sơ đồ vai trò để nối từ Scene 03 và phân biệt PR với PO | Từ PR Done qua người mua tới đơn đầu tiên. Thẻ PO hiện cùng lúc mũi tên tới |
| 2,65–5,60 | Đặt với nhà cung cấp | Prove · a-ui-po, General PO 01 | Toàn cảnh PO 01, sau đó tiến đến Supplier, Viet Tin Distribution (1,60 s) |
| 5,60–8,10 | Tùy điều kiện cung ứng, một PR có thể tách | Explain · b-split. Giữ nhánh nét đứt để phân biệt khả năng tổng quát với hai đơn thật | PR → hai PO và khả năng thêm đơn nếu còn nhu cầu |
| 8,10–10,30 | Nhiều PO từ chính PR này | Prove · b-linked, General của PR, thay danh sách PO toàn hệ thống | Từ bố cục PR đến cụm Purchase orders, hai mã Done (1,52 s) |
| 10,30–12,48 | Ví dụ bốn máy chủ | Prove · c-demand, Trace PR line mở từ DELL-R760 | Mở hộp thoại, nhấn nút PR, Planned · 4 (1,52 s) |
| 12,48–15,02 | Chia đều cho hai đơn | Prove · c-orders, cùng cây truy xuất | So sánh hai nút PO, mỗi nút Planned · 2, cùng một khung 1,83 s. Giảm sáng các nhánh nhận và xuất |
| 15,02–18,83 | Theo dõi đã đặt và còn cần đặt | Prove · d-ui-tracking, Items PO 01 khi chưa có PO 02 | Giữ cặp Order qty 2 và Left to order 2 cùng mã R760 trong 2,63 s. Đổi nhấn trên strip theo vế voice |
| 18,83–22,41 | Chặn vượt nhu cầu | Explain · e-control. Không có still lỗi thật. Không thực hiện giao dịch để tái tạo | Bốn ô đã đủ, máy thứ năm bị chặn. Đây là minh họa quy tắc, không phải thông báo UI |
| 22,41–26,12 | Linh hoạt nhưng có giới hạn | Explain · e-control. Giữ thanh phân bổ để giải thích giá trị của hai cách nhìn trên cùng bốn máy | Lần lượt nhấn Flexible và Controlled |
| 26,12–28,88 | Kiểm soát tổng ban đầu | Prove · e-balance, Items PO 02 | Cùng vị trí cột với PO 01, thêm 2 và còn 0, 1,54 s |
| 28,88–30,83 | Đơn hoàn tất | Prove · f-ui-done | Camera đi từ bảng lên tiêu đề PO 02 và Done, 1,50 s |
| 30,83–33,82 | Có thể bắt đầu nhận hàng | Explain · f-to-receipt. Giữ cầu nối nghiệp vụ, không trình chiếu kết quả nhận hàng trước thời điểm kể | Hai PO Done → bước nhận hàng. Không mô tả một GR gộp hai PO |

### VP04 · UI Context

Bản Evidence First đã nghiệm thu là mốc so sánh. Giữ nguyên các hình minh họa, lời thoại, phụ đề và logic 4 → 2 + 2. Dùng warp của pipeline trên hai sơ đồ đầu để nhường chỗ cho toàn cảnh PO. Từ 8,10 s giữ mốc dựng cũ. Bản này giữ danh sách PO liên kết trên PR, không thêm màn PO List độc lập vì không chứng minh cùng nguồn. Chỉ tách nền cho hai nút PO trong Trace và số dư cuối. Dùng viền trên nền sáng ở các trường còn lại.

### Nguồn và giới hạn

- Test EN, purchaser, 3840×2160. Dùng lại ảnh trong source/footage/03-purchase-requisition/c-pr-done.png và dataset/11-po01-done.png. Ảnh lịch sử giữ tên fixture ngoài khung và là bằng chứng cho số dư 2 trước PO 02. Hai ảnh detail1.png và detail2.png trong source/footage/04-purchase-order/ chụp chỉ đọc trên Test với tên EN. Ảnh đầu dùng cho nhà cung cấp trên PO hiện tại, ảnh sau thay 14-po02-done ở đoạn số dư 0 và trạng thái Done. Dùng số lượng trên dòng, không dùng trạng thái nhận hàng để suy ra còn cần đặt.
- Ảnh truy xuất source/footage/04-purchase-order/pr.png và aria snapshot. Truy xuất từ PR và cả hai PO cùng cho kết quả 4 → 2 + 2. Trên Test hiện tại hai PO đều còn 0. Purchase needs trống cho toàn bộ phạm vi người mua nên không chứng minh riêng cho R760. Không dùng danh sách chung hoặc số liệu nhận hàng để thay bằng chứng theo dòng.
- Theo 02 §A, 03 §2, 04 và ADR-0015, nguồn là PR Done. Số đã phân bổ tính trên các PO chưa hủy, kể cả Nháp. Không đồng nhất Order qty của từng PO với tổng đã phân bổ. Chặn vượt là quy tắc backend, không thể kết luận chỉ từ con số 0.
- Dựng UI bằng scenes/04-purchase-order/build-ui-pages.mjs rồi chạy build-video.mjs với timeline 04. Cues EN rút gọn để đọc trên điện thoại. Bản dựng trước dùng c-two-two và c-ui-list, hai trang này không còn trong timeline.

### Tự kiểm VP04 · chờ BA

[Baseline](../output/.work/04-purchase-order/accepted.mp4) · [So sánh A–C](../output/.work/04-purchase-order/compare01.png) · [So sánh C–F](../output/.work/04-purchase-order/compare02.png) · [Khung chuyển](../output/.work/04-purchase-order/join.png). Bản đã duyệt ở trái, VP04 ở phải.

| Gate | Tự kiểm | Bằng chứng |
|---|---|---|
| VQ-01 | PASS | 9,4 s hai đơn cùng PR. 11,6–14 s đúng 4 máy, mỗi đơn 2. |
| VQ-02 | PASS | 4,6 s nhấn Supplier, 30 s nhấn Done, nền sáng. |
| VQ-03 | PASS | Giữ nguyên quan hệ PR, PO và chuyển tiếp nhận hàng. |
| VQ-04 | PASS | Sơ đồ khái quát và bằng chứng theo dòng. Các điểm dừng chính từ 1,50 s. |
| VQ-05 | PASS | Toàn cảnh PO 01, trở lại PR và Trace, PO 02 từ toàn cảnh xuống bảng rồi lên tiêu đề. |
| VQ-06 | PASS | Nền tối bổ sung ở hai nút PO và số dư cuối. Cùng mã hàng và cột ở 17 s và 28 s. |
| VQ-07 | PASS | Đối chiếu khung 480 px, đọc mã R760, 2 còn 2 rồi 2 còn 0. Toàn cảnh dùng để định hướng. |
| VQ-08 | PASS | Căn lại pan theo từng frame ở 12,48 và 28,88 s. Không còn bóng chữ tại điểm nối. |
| VQ-09 | PASS | Tái sử dụng ảnh PR, Trace và PO lịch sử. Hai ảnh mới chụp Test chỉ đọc. |
| VQ-10 | PASS | PCS, BOX và số lượng giữ nguyên. |
| VQ-11 | PASS | Đo bằng trình duyệt, mũi tên đầu và cuối ở y=540, hở lần lượt 40 và 60 px mỗi phía. |
| VQ-12 | PASS | Hai vòng render. Sheet 4 fps, mốc camera 10 fps, khung sát điểm nối và ảnh trích 1080p. |
| VQ-13 | PASS | 7 cue EN, tối đa 16 ký tự/s. SHA-256 audio giải mã và từng SRT trùng baseline. |

Đã mở rộng khung để giữ mã hàng, tránh cắt số tiền ở mép dưới bảng và sửa bóng chữ khi hòa hình giữa hai đoạn lia. Timeline 33,82 s, MP4 33,834 s theo ffprobe, 1080p30 H.264/AAC, −16,7 LUFS. Chưa xem realtime có âm thanh. BA kiểm nhịp hai sơ đồ đầu và chuyển động camera.
