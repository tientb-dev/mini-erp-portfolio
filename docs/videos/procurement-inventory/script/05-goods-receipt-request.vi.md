# Scene 05 — Goods Receipt Request

Từ PO hoàn tất, người lập đề nghị từng đợt trong hạn mức của từng dòng. Kho lập phiếu từ đề nghị đã duyệt.

Sau khi đơn đặt hàng hoàn tất, quá trình tiếp nhận hàng hóa được bắt đầu bằng đề nghị nhập kho.

Trên Mini ERP, người phụ trách xác định mặt hàng và số lượng dự kiến nhập dựa trên đơn đặt hàng.

Tùy theo tiến độ giao hàng của nhà cung cấp, hàng hóa có thể được tiếp nhận toàn bộ hoặc chia thành nhiều đợt.

Hệ thống kiểm soát số lượng đề nghị nhập, đồng thời duy trì liên kết với đơn đặt hàng ban đầu.

Sau khi đề nghị nhập kho được phê duyệt, bộ phận kho có thể lập phiếu nhập kho để ghi nhận hàng hóa thực tế.

## Storyboard VP03

Mốc video gồm 0,30 s trước voice. Nguồn trong source/footage/05-goods-receipt-request trừ khi ghi dataset. Cắt trong 1 frame giữa các bảng để tránh bóng chữ.

| Giây | Ý thoại | Visual và điểm dừng |
|---|---|---|
| 0–3,47 | PO hoàn tất, bắt đầu bằng GRR | Explain. Hai chứng từ nối ngang giúp phân biệt đề nghị với phiếu. Một form riêng lẻ không thể hiện chuyển bước rõ bằng sơ đồ. Chuyển sang giao diện thật ngay khi voice gọi tên đề nghị. |
| 3,47–11,50 | Người lập, hàng và số lượng từ PO | Prove. link.png toàn màn hình 3,47–4,75 s, zoom Created by (dừng 5,53–7,2 s), sau đó dataset/18-grr02-draft.png (7,2–9,53 s) cho thấy ô Requested qty có thể sửa. Trở lại link.png để thấy mã PO có liên kết (9,53–11,50 s). |
| 11,50–14,73 | Giao toàn bộ | Prove. dataset/17-grr01-approved.png, cả hai dòng đặt và đề nghị khớp, 2 máy chủ và 6 switch. |
| 14,73–17,03 | Chia đợt | Prove. link.png, dòng R760 của GRR 02 chỉ lấy 1 trong 2 chiếc. Hai ví dụ thuộc hai PO khác nhau. |
| 17,03–19,30 | Kiểm soát số lượng | Prove. hint.png, form mới từ PO 02 sau GRR 02, tooltip tối đa 1 chiếc còn lại. Không lưu. |
| 19,30–22,33 | Truy xuất | Prove. list.png, cột Source PO với liên kết từng GRR. |
| 22,33–24,80 | Duyệt | Prove. history.png, hành động Approved của HCM Warehouse Manager. |
| 24,80–28,70 | Kho lập phiếu | Prove. dataset/26-gr02-draft.png, phiếu Draft và Source GRR. Dừng ở quan hệ nguồn, chưa khẳng định đã nhập. |

Đối chiếu 02 §A.5–6, 03 GRR-LIMIT-01, 04 GRR.CREATE và PO.VIEW, ADR-0019 thay một phần ADR-0003. Dòng được điền sẵn theo phần còn lại, có thể giảm hoặc bỏ. Tất cả đề nghị chưa hủy giữ hạn mức kể cả nháp. “Nhiều đợt” là khả năng, chưa có đề nghị thứ hai cho PO 02. Không suy ra GRR là số thực nhận.

UI khoảng 88%. So với thẻ số hoặc mô hình xe giao hàng, cột Ordered và Requested qty chứng minh trực tiếp hai trường hợp. Dùng lịch sử thay cho badge đơn vì có người duyệt. Cuối cảnh dùng phiếu nguồn thật thay cho sơ đồ lặp lại phần mở.

## Tự kiểm VP03 sau render

MP4 28,70 s, 1920×1080, H.264 30 fps, AAC −17,5 LUFS. Bốn [contact sheet](../output/.work/05-goods-receipt-request/) sheet01–04, cuts.png và golden.png ở thư mục review cục bộ.

| Gate | Kết quả | Bằng chứng |
|---|---|---|
| VQ-01 | PASS | PO 02 đặt 2 R760, GRR 02 lấy 1, còn 1. Phiếu nháp đúng nguồn. |
| VQ-02 | PASS | PO nổi trước GRR, mỗi thời điểm chỉ nhấn một ý, giữ sáng toàn cảnh và các trường đơn. |
| VQ-03 | PASS | 0–3,47 s chỉ nối PO Done sang GRR. |
| VQ-04 | PASS | 7 still thật. PO nguồn ổn định 1,55 s, Created by 1,67 s. |
| VQ-05 | PASS | Zoom tối đa 2×. Đáy khung nháp y=846, dưới ngưỡng 860. |
| VQ-06 | PASS | 18 s tooltip thật, 21 s Source PO, 23 s Approved. |
| VQ-07 | PASS | Kiểm khung 480 px. Nhãn chính đọc được. Cột Left to requ… bị rút gọn sẵn trong ứng dụng, tooltip hiện đủ nghĩa. |
| VQ-08 | PASS | Đối chiếu silencedetect −35 dB với mốc video và các frame sát điểm cắt. |
| VQ-09 | PASS | Dùng lại 3 still lịch sử và 4 still Test từ vòng trước, kiểm tên hiển thị. |
| VQ-10 | PASS | PCS và BOX như bảng gốc. Hai ví dụ có mã PO riêng. |
| VQ-11 | PASS | wire.js, tâm y=531, hai thẻ 600×422, hở 60 px mỗi bên trước ring 6 px. |
| VQ-12 | PASS | Bản FB01. Sheet 4 fps toàn cảnh, trích 10 fps và frame sát điểm cắt, kiểm crop từ frame 1080p, đối chiếu Scene 03. |
| VQ-13 | PASS | 6 cue EN, 1–2 dòng, tối đa 16,87 ký tự/s. |

## FB01 — Overview → Focus → Recontextualize

BA chưa nghiệm thu vòng đầu vì khó nhận diện tổng thể chứng từ. Giữ voice, phụ đề, sơ đồ PO → GRR, cả 7 ảnh thật, hai ví dụ trên hai PO khác nhau, tooltip, truy xuất và lịch sử.

- 3,47–4,75 s hiện trọn GRR 02 với menu, tiêu đề, trạng thái, các tab và bảng hàng. Camera tiến đến người lập. Dải ngữ cảnh chỉ hiện khi bắt đầu zoom.
- 7,20–19,30 s giữ sáng trường PO và ví dụ giao đủ. Chỉ làm tối xung quanh bảng nháp, dòng giao từng phần và tooltip. Giới hạn khung rộng trên ảnh lịch sử để tránh tên fixture tiếng Việt.
- 19,30 s trở về danh sách trước khi tiến đến Source PO. 22,33 s trở lại chứng từ trên tab History và phóng đến người duyệt.
- 24,80 s thiết lập lại ngữ cảnh với tiêu đề, trạng thái Draft và các tab của GR. Camera chuyển về Source GRR từ 26,04 s, dừng 26,76–28,70 s.

Tự sửa sau preview và bản dựng thử. Điều chỉnh điểm đầu camera trên still lịch sử, bỏ viền sáng ở hai mép spotlight và bắt đầu zoom sớm hơn 0,24 s để tăng thời gian đọc Created by. Đối chiếu [trước (trái) và sau (phải)](../output/.work/05-goods-receipt-request/comparison.png). Chưa xem realtime có âm thanh. BA kiểm nhịp chuyển cảnh theo voice.