# Scene 08 — Goods Issue Request

**Điểm nhớ** — GIR kiểm soát nhu cầu theo hợp đồng ngay khi lập. Kho có thể xuất nhiều đợt theo tồn khả dụng.

Voice VI Mark 08 BA duyệt, −16,9 LUFS, offset 0,30 s. Lời VI và bản dịch EN theo từng vế trong [cues](../scenes/08-goods-issue-request.cues.json). Điểm ngắt audio (giây) 1,84–2,12 · 5,05–5,78 · 9,26–9,68 · 12,50–13,30 · 17,26–17,73 · 20,42–21,40 · 22,95–23,35 · 25,65–26,09 · 28,10–28,89 · 32,10–32,47.

## Đối chiếu nghiệp vụ và evidence

Theo 02 §B.5, 03 §3 CT1-03, OUT-GIR-01/02, §4 OUT-GI-03, §10.1, 04 quyền ĐNXK, ADR-0010 và ADR-0021. “Mua hàng đã hoàn tất” tính theo SL đặt trên PO Done. Hạn mức dòng PR = min(nhu cầu PR, SL đặt PO Done) trừ lượng các GIR khác còn chiếm theo §10.1. Hàng bán còn chịu hạn mức giao dòng hợp đồng. GIR thuộc nhóm kho, có thể duyệt trước khi nhập. Tồn khả dụng đúng nguồn tại kho chi phối GI.

Test SC/PR/GIR-2026-000001, dòng Dell R760. HĐ và PR cùng 4 máy, hai PO Done mỗi PO 2 máy (test-dataset.md). Tại nháp còn được đề nghị 4, nhập yêu cầu 4. Khi đã ghi nhận thì cả 4 đã tính vào hạn mức cho yêu cầu tiếp theo. Chỉ có một GIR, không dựng thêm chứng từ để minh hoạ. HCM nhận 3, đã xuất 2, còn khả dụng 1 (đối chiếu dataset/46). GI 02 chờ duyệt, không cộng vào đã xuất.

## FB01 · Storyboard theo voice

BA chưa nghiệm thu bản đầu vì xem xong phải tự suy luận từ nhiều màn hình. Giữ nguyên voice, thời lượng, phụ đề, ví dụ Dell R760, chứng từ thật và minh họa máy chủ. Đưa hình máy chủ lên đầu, dùng lại xuyên suốt. Theo Golden Reference 03, giải thích và chứng minh trong cùng câu. Theo Scene 07, chia nhóm bằng hình để thấy quan hệ giữa các lượng.

| Voice · giây MP4 | Bản đầu | FB01 · điều người xem cần hiểu và bằng chứng |
|---|---|---|
| 0–5,8 · khách cần giao hàng | Vào ngay trang Draft | Explain · Đơn khách cần 4 máy. Từ khách hàng chuyển điểm nhấn sang Goods issue request để yêu cầu kho giao đúng 4 máy. Giữ GIR hơn 3 s. |
| 5,8–9,9 · liên kết PR và hợp đồng | Dòng bảng, mở Trace | Explain · Cùng 4 máy nằm giữa hai chứng từ. PR ghi nhu cầu mua cho đơn này, hợp đồng ghi khách đặt gì. Hai nhãn hiện trọn 4,1 s. |
| 9,9–13,37 · xác định mục đích và nguồn | Đọc các mã trong Trace | Prove · toàn cảnh GIR nháp, sau đó zoom nhẹ theo hàng Dell. Giữ khung sáng 1,6 s trên PR number và Contract line đã giải thích. |
| 13,37–17,87 · hạn mức | Cột số rồi Trace hai PO | Explain + Prove · so 4 cần với 4 trên PO Done (2 + 2). Lấy số nhỏ hơn, trong ví dụ này là 4. Cạnh quy tắc có vùng Remaining to request và Requested của cùng dòng trong 4,5 s. |
| 17,87–21,47 · tính cả đề nghị trước | Pan qua nhánh Issue | Explain · Sau khi ghi nhận yêu cầu này, nếu lập tiếp thì 4 − 4 = 0 máy còn được đề nghị. Không giả lập UI của GIR thứ hai. |
| 21,47–23,57 · được duyệt | Tab Approvals và người duyệt | Prove · trở về tiêu đề chứng từ, nhấn Approved trong 1,8 s. Chỉ cần biết khi nào kho có thể xuất. |
| 23,57–29 · xuất từng đợt | Hai mã GI rồi crop tiến độ | Explain + Prove · 4 máy tách thành 2 đã xuất, 1 khả dụng, 1 chưa nhận. Từ nhấn 2 đã xuất chuyển sang 1 có thể xuất tiếp. Tab Progress by warehouse xác nhận nhận 3, xuất 2 trong 5,4 s. |
| 29–34,5 · kiểm soát trước khi xuất | So 4 yêu cầu với 2 đã xuất | Explain · chốt hai câu hỏi khác nhau. Đã đề nghị được cả 4 theo nhu cầu và đơn mua, hiện kho có thể xuất thêm 1 vì đã nhập 3 và xuất 2. |

### Evidence dùng trên hình

- [GIR nháp](../source/footage/dataset/37-gir-draft.png) · toàn cảnh, dòng PR/HĐ và hai cột lượng.
- [GIR đã duyệt](../source/footage/dataset/47-gir-progress.png) · tiêu đề và trạng thái.
- [Tiến độ HCM](../source/footage/08-goods-issue-request/progress.png) · dòng đầu Dell R760. [Tồn sau xuất](../source/footage/dataset/46-inventory-after-issue.png) đối chiếu riêng 1 khả dụng.
- Trace, Approvals và danh sách GI giữ làm nguồn kiểm tra. Không yêu cầu người xem phân tích sơ đồ hoặc đọc mã để suy ra quy tắc.

Dựng từ procurement-inventory bằng node scenes/08-goods-issue-request/build-ui-pages.mjs rồi node ../tools/build-video.mjs scenes/08-goods-issue-request.timeline.json. Timeline và cues dùng cùng tên scene.

## Kiểm tra FB01

| VP04 | Đánh giá nội bộ | Bằng chứng |
|---|---|---|
| VQ-01, 10 | Đạt | Cùng R760, đơn vị máy. Bốn máy trên PO Done không đồng nghĩa đã nhập bốn. |
| VQ-02, 03 | Đạt | Từ khách hàng tới yêu cầu giao, sau đó dùng hai nhóm để so hạn mức, phép trừ và ba nhóm để đếm thực tế. Không có sơ đồ mã chứng từ. |
| VQ-04, 05, 06 | Đạt về trình bày | Giới thiệu nghiệp vụ trước khi vào trang nháp, một lần zoom, không phủ tối UI. Hai trích đoạn số liệu đi kèm mô hình giải thích. Vòng duyệt chỉ nhấn Approved. |
| VQ-07, 08 | Đạt theo khung hình | Đối chiếu mốc voice với thay đổi điểm nhấn. Kiểm ở kích thước nhỏ và vùng focus gốc. |
| VQ-09 | Đạt | Toàn bộ still từ Test đã có, không chụp thêm. |
| VQ-11, 13 | Đạt | Đo khung tại 1920×1080. Đáy vùng dữ liệu y=789 và 765, thẻ kết thúc y=815. Không có connector mới. Caption tối đa hai dòng. |
| VQ-12 | Đã thực hiện | Contact sheet 4 fps, trích khung 10 fps và kiểm vùng nhạy cảm sau render. Điều chỉnh thời điểm strip khi zoom và thu viền từ cả tiêu đề về badge Approved để tránh chạm tick. |

Bản 34,50 s, 1080p30, âm thanh −17 LUFS. Contact sheet [01](../output/08-goods-issue-request-review-01.jpg) · [02](../output/08-goods-issue-request-review-02.jpg) · [03](../output/08-goods-issue-request-review-03.jpg) · [04](../output/08-goods-issue-request-review-04.jpg) · [05](../output/08-goods-issue-request-review-05.jpg).

Chưa nghe và xem realtime đồng thời. Tên nhóm kho gốc vẫn có tiếng Việt. Chưa thử với người xem mới. BA đánh giá khả năng hiểu sau một lượt xem, đặc biệt vì sao còn 0 được đề nghị thêm nhưng vẫn có 1 máy có thể xuất tiếp.