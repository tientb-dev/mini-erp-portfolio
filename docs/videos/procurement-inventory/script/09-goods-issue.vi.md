# Scene 09 · Goods Issue & Stock Allocation

Gửi duyệt làm giảm lượng có thể cấp tiếp. Duyệt mới trừ tồn thực và ghi nhận lượng đã xuất trên đề nghị.

Căn cứ 02 §B, 03 §10 và INV-LOOKUP-01/03, 04 GI.CREATE/VIEW/APPROVE, ADR-0004, 0012, 0013 (OA6.3c). Kho chọn trong cùng kho, sản phẩm, dòng PR nguồn và hợp đồng của GIR. Hàng SN chọn từng thiết bị, cáp chọn lô và lượng. Khi duyệt, giải phóng lượng giữ tương ứng và trừ tồn thực trong cùng giao dịch. Không suy diễn tồn khả dụng tăng lúc duyệt.

## FB01 · Storyboard VP04 sau phản hồi BA

Bản đầu chỉ phóng lớn các ô số lượng, trạng thái và kết quả SN. FB01 dùng khung chứng từ cố định từ tiêu đề đến bảng hàng, giữ nguyên giao diện sáng. Viền dịch chuyển giữa các nhóm có ý nghĩa. Dải trên nhắc thông tin chính ở cỡ chữ lớn. Giữ mô hình 6 switch, kết quả xuất Dell và cặp serial ở đoạn kết.

| Giây và voice | Explain / Prove · ảnh dưới source/footage | Điểm xem |
|---|---|---|
| 0–2,2 đề nghị đã duyệt | Prove · dataset/39-gir-approved | GIR với 4 máy được yêu cầu, nhấn trạng thái rồi cả dòng Dell |
| 2,2–6,5 kho lập phiếu | Prove · dataset/40-gi01-draft | Nguồn GIR rồi cả dòng Dell, 3 khả dụng và 2 xuất đợt này |
| 6,5–9,6 đúng nguồn | Prove · trở lại 39 | Từ hợp đồng đến dòng Dell có PR, kho HCM và GR |
| 9,6–13,1 thiết bị có SN | Explain · 3 máy có mã riêng | Lần lượt chọn 01, 02 và giữ 03 trong kho. Đây là minh họa vì Test không còn danh sách 3 SN |
| 13,1–15,8 ghi nhận từng máy | Prove · 09/1details | Dòng Dell 2/2, hai SN đã ghi và GR cùng khung |
| 15,8–18,1 gửi duyệt | Prove · 09/2details | Phiếu khác, Cisco 3/3, trạng thái chờ và ba SN |
| 18,1–23 giữ chỗ, tránh trùng | Explain + Prove · 07-inventory/cisco | 6 vẫn trong kho. Đổi nhấn từ 3 giữ sang 3 còn cấp được lúc 20 s |
| 23–25 đã duyệt | Prove · 09/1general | Trở lại phiếu Dell và cáp, Approved cùng bảng hàng |
| 25–27,1 cập nhật tồn | Prove · 09/picker-current | Mở màn lập mới sau xuất, chỉ 03 còn để chọn. Không đánh dấu hay lưu |
| 27,1–29,6 tiến độ GIR | Explain + Prove · dataset/46-inventory-after-issue và 08-goods-issue-request/progress | Cùng 3 máy, đã xuất 2 trên 4 yêu cầu và còn 1 |
| 29,6–32,2 chứng từ nguồn | Prove · 09/1details | Giữ cả vùng sản phẩm, PR, hai SN đã xuất và GR cùng khung |
| 32,2–36,4 kiểm soát đến xuất giao | Explain · hai thiết bị giữa GR và GI | Giữ hai số nhận diện để chốt giá trị, không mở chuỗi truy xuất |

09 là thư mục 09-goods-issue. Các mốc đã cộng 0,30 s. 21-gr01-draft-details ghi 01, 02 và 26-gr02-draft-details ghi 03. 40 xác nhận 3 khả dụng. GiStockPickers.tsx cho chọn từng SN từ available-serials đến số lượng cần. Trên Test GET sources của GIR 1 tại HCM xác nhận cùng dòng PR 1, tồn khả dụng 1. GET available-serials chỉ trả R760-7XK2Q03. Đã mở Create goods issue → Issue details, chỉ cho GET/OPTIONS trên localhost 5191/3101 sau đăng nhập. Không tái hiện trạng thái cũ bằng cách đổi dữ liệu hay giao diện.

### Đối chiếu trước và sau

| Bản đầu | FB01 |
|---|---|
| Chỉ thấy kết quả chọn, 2 SN tách khỏi mặt hàng | Ba thiết bị có mã thật, lần lượt nhấn 01 và 02. Trở về tab Issue details thấy 2/2 và hai SN, sau xuất thấy ô Select SN thật cho 03 |
| Tiêu đề, hợp đồng và số lượng nằm ở nhiều vùng trích riêng | Cùng khung GIR trước và sau khi xem nháp GI. Người xem có thể đối chiếu số cần cho cả yêu cầu với số xuất trong đợt |
| Trạng thái tách khỏi sản phẩm | GI 02 kèm 3 Cisco, GI 01 kèm Dell và cáp. Chỉ phóng trọn vùng chi tiết sản phẩm khi cần đọc ô chọn và số phiếu nhập |
| Mô hình giữ chỗ và kết quả xuất | Giữ hai nhóm 3 switch và bảng tồn, nhãn tiến độ Dell ghi trực tiếp 3 received · 2 issued |

UI trực tiếp 21,3 s, minh họa kèm UI 7,4 s, minh họa riêng 7,7 s. Không có pan, chuyển tỷ lệ trong shot hay lớp tối. Hai khung cố định theo nội dung. Không đổi voice hoặc cue.

[GI 01 General](../source/footage/09-goods-issue/1general.png) và [GI 02 General](../source/footage/09-goods-issue/2general.png) cùng GIR-2026-000001 và SC-2026-000001. [GI 01 Issue details](../source/footage/09-goods-issue/1details.png) ghi hai SN từ GR-2026-000001. [GI 02 Issue details](../source/footage/09-goods-issue/2details.png) ghi FOC2650X0A1 đến A3. [Danh sách chọn trên Test sau khi xuất](../source/footage/09-goods-issue/picker-current.png) chỉ có 03 từ GR-2026-000002. Ảnh lịch sử nháp 40 có ô hợp đồng trống nên dùng GIR đã duyệt 39 để chứng minh nguồn.

### Tự kiểm FB01 trên MP4 · BA đã nghiệm thu FB01

| Gate | Kết quả | Bằng chứng |
|---|---|---|
| VQ-01 | PASS | 9,6–15,8 s chọn đúng 01 và 02. 25 s chỉ còn 03, đúng GET Test |
| VQ-02 | PASS | 2,2–6,5 s từ nguồn đến dòng hàng, giữ một góc nhìn |
| VQ-03 | PASS | Ba máy riêng biệt, không vẽ luồng hay điều khiển UI giả |
| VQ-04 | PASS | Minh họa 2/3 rồi chứng minh bằng 2/2 trên phiếu và ô chọn thực tế sau xuất |
| VQ-05 | PASS | 13,1–18,1 s giữ tiêu đề, trạng thái, bảng hàng và SN cho cả hai GI |
| VQ-06 | PASS | Sửa preview 13,1 s từng bao cả cáp bằng hai viền liên kết dòng Dell và SN. Kiểm lại ở 14 s |
| VQ-07 | PASS cho thông tin chính | Kiểm 480 px. SN, số lượng và trạng thái có bản chữ lớn. Chữ phụ trên toàn cảnh nhỏ, hai panel 25 và 29,6 s được phóng 1,89 lần |
| VQ-08 | PASS | Nhấn chọn từ 10,18 và 10,85 s, vào chi tiết 13,1 s. 12 cue giữ nguyên theo silence map |
| VQ-09 | PASS | Chỉ chụp bổ sung picker-current, có bản accessibility cùng tên |
| VQ-10 | PASS | 15,8 s 3 switches riêng. 23 s 2 servers và 10 boxes of cable |
| VQ-11 | PASS | Hai máy được chọn cùng y 443–722, cách 89 px trước viền. Không có connector |
| VQ-12 | PASS | Rà 4 và 10 fps, 4 frame quanh mỗi điểm cắt, 16 frame 1080p kiểm chi tiết 1:1 và bản 480 px |
| VQ-13 | PASS | Rút tiêu đề 9,6 s và tăng khoảng trống hai bên. 12 cue tối đa hai dòng, ≤16,4 ký tự/s |

H.264 + AAC, 1920×1080, 30 fps, 36,40 s. −17,2 LUFS. SHA-256 audio giải mã giống bản trước. Agent chưa xem realtime có âm thanh. BA xác nhận cách giữ ngữ cảnh ở FB01 dễ nhìn và dễ hiểu hơn, chọn làm mẫu cho VP05.

Contact sheet [1](../output/09-goods-issue-review-01.jpg) · [2](../output/09-goods-issue-review-02.jpg) · [3](../output/09-goods-issue-review-03.jpg) · [4](../output/09-goods-issue-review-04.jpg) · [5](../output/09-goods-issue-review-05.jpg).
