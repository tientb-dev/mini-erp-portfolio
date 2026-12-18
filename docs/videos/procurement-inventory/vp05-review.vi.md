# Video 02 · Rà soát Scene 02–08 theo VP05

**BA nghiệm thu skill VP05 và duyệt phạm vi (18/12/2026).** **BA nghiệm thu Đợt 1 (06, 04) và Đợt 2 (02, 07, 05 FB01) ngày 19/12/2026.** **BA nghiệm thu Đợt 3 (03) ngày 19/12/2026 — đóng giai đoạn Retrospective Refinement; Scene 01–09 đều đã nghiệm thu.** Baseline trước refinement của từng scene: `output/.work/vp05-baseline/<scene>-baseline.mp4` (không commit). Mốc dưới đây là giây từ đầu từng MP4, làm tròn khoảng 0,1 s. Đã rà toàn bộ bảy MP4 bằng chuỗi khung 4 fps, xem riêng khung trọng tâm và lấy mẫu 10 fps quanh một chuyển động mỗi scene. Đối chiếu phụ đề in cứng và timeline để giới hạn đoạn đề xuất. Chưa xem realtime có âm thanh, chưa thử trên điện thoại thật hoặc dựng thử phương án mới. Khối lượng dưới đây tính theo cụm hình cần chỉnh và kiểm hai đầu nối, chưa bao gồm chụp mới.

## Phạm vi đề nghị theo thứ tự

| Đợt | Scene | Kết luận | Ưu tiên và khối lượng | Lợi ích |
|---|---|---|---|---|
| 1 | 06 | TARGETED REFINEMENT | Cao · vừa, 3 đoạn | Nhận ra mặt hàng của từng SN và giao dịch nhập |
| 1 | 04 | TARGETED REFINEMENT | Cao · vừa, 2 cụm | Theo được 4 máy chia 2 + 2 và lượng còn được đặt |
| 2 | 07 | TARGETED REFINEMENT | Vừa · vừa, 2 cụm | Giữ phép tính và tiêu chí lọc cạnh kết quả |
| 2 | 05 | TARGETED REFINEMENT | Vừa · nhỏ, 1 đoạn | Biết giới hạn 1 áp dụng cho máy nào |
| 2 | 02 | TARGETED REFINEMENT | Vừa · nhỏ, 2 đoạn liền | Thấy khách hàng, tệp ký và danh sách hàng của cùng hợp đồng |
| 3 | 03 | TARGETED REFINEMENT | Thấp · vừa, 1 bảng rộng | Dễ theo dòng hàng khi chuyển sang cột hợp đồng |
| — | 08 FB01 | KEEP | Không cần dựng lại | Mô hình và UI đã giải thích cùng ví dụ |

Nếu chỉ duyệt một đợt, chọn 06 và 04. Với 03, chỉ nhận bản chỉnh nếu đọc được cả quan hệ lẫn số lượng tốt hơn bản Golden Reference. Không thay nội dung nghiệp vụ, giọng đọc hoặc phụ đề. Backlog phụ đề 02 trong README vẫn tách riêng.

## Đợt 1 · Kết quả (BA nghiệm thu 19/12/2026)

Chỉ đổi khung camera và vùng nhấn trong `build-ui-pages.mjs` của từng scene. Voice, phụ đề, timing, dataset, infographic giữ nguyên; thời lượng không đổi (06: 34,30 s, 04: 33,82 s). Self-review: so sánh cạnh nhau với baseline tại từng mốc, contact sheet 2–3 fps qua các đoạn chỉnh và hai đầu nối.

**06.** 5,6–8,0 s: khung Part number → SN, một viền chung cho cả hai dòng Dell (tên, 1 PCS, SN). 8,0–10,6 s: giữ tên, lượng, SN cùng dòng khi viền chuyển sang vị trí kho và bảo hành. 13,3–16,2 s: cùng khung với beat lượng nhận, một viền chung, đọc được 01/02. 22,1–24,1 s: dòng Dell nhấn trọn từ tên tới +2 PCS và GR nguồn. Giữ nguyên 10,6–13,3, 16,2–22,1, 24,1–34,3 s.

**04.** 10,3–15,0 s: một khung chung giữ nút PR Planned 4, nhánh và hai PO Planned 2, không còn dịch chéo; nút PR vẫn sáng khi hai PO được nhấn, nhánh Issue và GRR bị làm tối. 15,0–18,8 và 26,1–28,9 s: cùng khung bảng, nhấn trọn dòng Dell kèm nhãn cột từ Part number tới Order qty; số PO ở band. Giữ nguyên 0–10,3, 18,8–26,1, 28,9–33,8 s.

**Hạn chế.** Muốn giữ cả dòng trong khung nên chữ nhỏ hơn baseline: 06 ở 8,0–10,6 s (×1,32 so với ×2) và 22,1–24,1 s; 04 ở cây trace. Đọc được trên desktop, trên điện thoại còn sát ngưỡng. Chưa xem realtime có âm thanh, chưa thử trên điện thoại thật.

## Đợt 2 · Kết quả (BA nghiệm thu 19/12/2026)

Chỉ đổi khung camera, vùng nhấn và thời điểm ghi chú trong `build-ui-pages.mjs` của từng scene. Voice, phụ đề, timing segment, dataset, infographic giữ nguyên; thời lượng không đổi (07: 35,90 s, 05: 28,70 s, 02: 31,80 s). Ưu tiên viền sáng, bỏ nền tối ở các đoạn đã chỉnh. Self-review: so sánh cạnh nhau với baseline tại từng mốc, contact sheet 2 fps qua đoạn chỉnh và hai đầu nối, kiểm mép khung ở độ phân giải gốc.

**07.** 19,9–22,5 s: bỏ nền tối, giữ góc nhìn sáng của 6,4–13,3 s; viền nhạt quanh On hand, Reserved, Available, viền đậm ở Available. 22,5–31,3 s: bộ lọc và dòng kết quả dùng chung một tỷ lệ và trục dọc. Lọc sản phẩm, kho, Source filters → lia ngang tới ô Source GR (để trống) → lia về, viền cả dòng HCM từ mã hàng tới Available, viền đậm ở số 3. Không còn lùi khung hay nhìn ô nguồn trống tách khỏi kết quả. Giữ 6,4–17,9 s và câu hỏi quyết định ở cuối.

**05 · FB01 (BA nghiệm thu; mẫu giữ ngữ cảnh UI cùng Scene 09 FB01).** BA chưa nghiệm thu bản Đợt 2: vẫn phóng quá gần, mất bố cục chứng từ. Bản FB01 xem lại cả scene theo phương pháp Scene 09 FB01:
- Mọi beat UI hiện cả chứng từ ở tỷ lệ gốc ×1, sidebar và thanh trên được cắt bỏ. Không di chuyển camera, không nền tối, chỉ viền sáng lần lượt.
- 3,5–9,6 s và 11,6–17,2 s: cùng một khung GRR-2026-000002 (tab, PO, kho, người tạo, bảng hàng), viền chuyển Created by → bảng hàng → PO → dòng Dell.
- 17,2 s: trang tạo yêu cầu mới, cùng bố cục, viền tên máy, số lượng và tooltip "At most 1". Danh sách, History và GR giữ toàn trang.
- Still lịch sử có tên tài khoản tiếng Việt: beat "Items and quantities" dùng still GRR-02 bản tiếng Anh (bỏ chữ "Draft" ở band). Beat GRR-01 bắt đầu dưới hàng Created by. Beat GR cắt mép phải trước cột Created by.
- Bản Đợt 2: `output/.work/vp05-baseline/05-goods-receipt-request-batch02.mp4` và `05-build-ui-pages.batch02.mjs`.
- Hạn chế: chữ ở tỷ lệ ×1 nhỏ trên điện thoại (bằng Scene 09 FB01). Beat GRR-01 không thấy PO và người tạo. Beat "Items and quantities" dùng bản đã duyệt thay vì bản nháp.

**05 · Đợt 2 (không nghiệm thu).** 17,0–19,3 s: cùng tỷ lệ với beat kế hoạch một phần; tên máy, UoM, Ordered, Left to request, Requested qty và tooltip "At most 1" trong một viền sáng, không còn nền tối hay tên bị cắt. Giữ 11,5–17,0, 19,3–22,3, 24,8–28,7 s.

**02.** 8,5–14,4 s: sau toàn cảnh, một khung General giữ tiêu đề hợp đồng, Customer và tên tệp PDF; viền chuyển tuần tự, ghi chú trước tắt hẳn rồi ghi chú sau mới hiện (hết chồng chữ). 14,4–16,6 s: khung và viền Items dừng ngay sau UoM, giữ tiêu đề và tab, không còn cột bị cắt ở mép phải. Giữ toàn cảnh đầu UI, minh họa nhu cầu và chuyển tiếp sang PR.

**Hạn chế.** 02 General phóng ×1,47 thay vì ×2 của baseline để giữ khách và tệp cùng khung; viền tệp ôm tên tệp, không ôm phần ô trống. 05: dòng Dell thấp hơn beat trước khoảng 80 px vì camera chạm mép dưới ảnh, nối bằng dissolve. 07: viền Source GR (4,7–5,4 s của segment) ngắn vì giữ timing voice. Chưa xem realtime có âm thanh, chưa thử trên điện thoại thật.

## Đợt 3 · Kết quả (BA nghiệm thu 19/12/2026)

**03.** Chỉ đổi `build-ui-pages.mjs`; voice, phụ đề, timing, dataset, infographic giữ nguyên (29,82 s). Baseline: `output/.work/vp05-baseline/03-purchase-requisition-baseline.mp4` và `03-build-ui-pages.baseline.mjs`.

- 4,6–12,8 s: sau toàn cảnh, cả PR ở ×1 (phương pháp Scene 05 FB01), camera đứng yên. Viền mã hàng → số lượng. Bảng cuộn sang (still `b-pr-mapping`, cùng trang, dòng giữ nguyên vị trí). Viền cả dòng tới Sales contract line, viền đậm ở cột liên kết. Cuối cùng viền ô Sales contract SC-2026-000001 · Minh Long, luôn nằm trong khung. Không còn ba lần đổi góc hay lớp tối giữa các cột.
- Toàn scene bỏ nền tối: History (15,2–17,6 s) và Done (24,5–26,5 s) giữ khung đã duyệt, chỉ dùng viền sáng.
- Giữ nguyên mô hình duyệt, Controlled, chuyển sang PO và vai trò Golden Reference về storytelling.
- Hạn chế: bảng hàng ở ×1 nhỏ hơn baseline ×2, đọc rõ trên desktop nhưng sát ngưỡng trên điện thoại. Mã hàng hiển thị thay cho tên ở bước cuộn (tên đầy đủ có ở cột Sales contract line). Chưa xem realtime có âm thanh.

## [02 · Sales Contract](output/02-sales-contract.mp4)

- **8,5–14,4.** Sau toàn cảnh General, góc nhìn phóng lên tiêu đề, xuống Customer rồi chạy ngang sang Contract file. Ở 11,9 s hai ghi chú đang chồng chữ. 13,6 s thấy rõ PDF nhưng mất tên khách và mép trái cắt ngang form. Giữ phần General chứa tiêu đề, Customer và tệp ký, chuyển viền tuần tự. Cho ghi chú trước biến mất hẳn. Nếu tên tệp quá nhỏ, phóng vừa phần có cả khách và tệp.
- **14,4–16,6.** Items đọc được đủ ba mặt hàng nhưng viền và cột cuối chạy ra mép phải. Nới tới ranh giới sau UoM, giữ tiêu đề hợp đồng và tab. Bảo toàn cách đặt tên, lượng, đơn vị cùng hàng.
- **Giữ** toàn cảnh đầu UI để nhận diện sản phẩm, bằng chứng PDF đã ký, minh họa nhu cầu 4 máy, 6 switch, 20 thùng và chuyển tiếp trực tiếp từ hợp đồng sang PR.

## [03 · Purchase Requisition](output/03-purchase-requisition.mp4)

- **4,6–12,6.** 6,7 s tên hàng và lượng là hai vùng sáng cách nhau bởi các cột tối. Đến 9,2 s chỉ còn cột Sales contract line cạnh các cột tiền. Sau đó khung nhảy lên phần hợp đồng. Người xem phải nhớ thứ tự ba dòng. Thử giữ cùng trục hàng Dell, nhấn tên và lượng cùng dòng rồi chuyển ngang đúng phần cần thiết tới cột liên kết. Giữ mốc dòng qua hai vị trí cuộn, bỏ lớp tối nếu viền đã đủ. Kết bằng cả nhóm hợp đồng và khách ở phần đầu PR.
- **Giữ** chuyển ngang khi các cột không thể cùng đọc ở một khung. Giữ 15,2–17,4 s vì cận cảnh History cho đối chiếu Approved và Received cùng người xử lý, kết quả. Giữ mô hình duyệt, Done và chuyển sang PO. Vai trò Golden Reference về storytelling không đổi.

## [04 · Purchase Order](output/04-purchase-order.mp4)

- **10,3–15,0.** Trong Trace PR line, 11,9 s chỉ nổi nút PR Planned 4. Sau dịch chuyển chéo, 13,9 s hai PO Planned 2 sáng lên khi PR đã ra ngoài. Thử một góc rộng hơn giữ nút cha, nhánh và hai PO. Nếu quá nhỏ, giữ điểm phân nhánh làm mốc khi dịch xuống. Không để các nhánh nhập và xuất khác lấn át.
- **15,0–18,8 và 26,1–28,9.** Hai bảng cùng nói về Dell. Ở 17 s thấy tên và cặp Left to order / Order qty là 2 / 2. 28,3 s chỉ cặp 0 / 2 sáng, mã hàng bị tối. Dùng cùng khung bảng, nhấn toàn dòng Dell với nhãn cột và nhận diện PO. Cho thấy lượng đặt mỗi lần vẫn là 2, phần còn được đặt giảm về 0.
- **Giữ** cận cảnh hai PO liên kết ở 8,1–10,3 s, minh họa giới hạn bốn máy ở 18,8–26,1 s và phần Done chuyển sang nhận hàng.

## [05 · Goods Receipt Request](output/05-goods-receipt-request.mp4)

- **17,0–19,3.** Khi chuyển từ nhận một phần sang yêu cầu tiếp, tên máy bị cắt còn đuôi ở mép trái, spotlight bao cả đơn giá. Người xem phải nhớ dòng Dell để hiểu tooltip giới hạn 1. Dịch khung sang trái, giữ tên máy, Ordered, Left to request, Requested qty và tooltip cùng nhau. Giữ mốc PO thứ hai và vị trí dòng như khung trước.
- **Giữ** 11,5–17,0 s vì cùng vị trí cột cho thấy hai kế hoạch khác nhau, mỗi kế hoạch có mã nguồn riêng. 19,3–22,3 s zoom gom GRR, trạng thái và Source PO của cả hai dòng. 24,8–28,7 s giữ tiêu đề GR khi nhấn Source GRR.

## [06 · Goods Receipt](output/06-goods-receipt.mp4)

- **5,6–10,6.** Spotlight chỉ hai ô 1 PCS trong khi tên và SN tối. Khi sang vị trí và bảo hành, tên máy rời khung. Nhấn cả hai dòng Dell, giữ SN cùng vị trí khi chuyển sang nhóm trường tùy chọn. Giữ dịch ngang nếu cần để đọc ngày.
- **13,3–16,2.** Từ minh họa hai máy sang cận Quantity và SN, tên chỉ còn phần đuôi. Thu vừa đủ thấy model, hai dòng 1 PCS và hai SN, dùng một viền chung. Giữ khả năng phân biệt hai chữ số cuối.
- **22,1–24,1.** 23 s thấy Receipt, +2 PCS, giá trị và GR, thiếu tên hàng. Các dòng nhập khác cũng có PCS. Ưu tiên khung cùng dòng có Dell, +2, đơn vị và GR nguồn. Nếu bảng quá rộng, giữ mốc dòng xuyên suốt thay vì cô lập số ở mép phải.
- **Giữ** hai máy cùng model ở 10,6–13,3 s, tra cứu SN ở 16,2–19,9 s, cặp Source GRR và PO ở 24,1–27,1 s. Khung tồn 27,1–30,4 s có tên Dell cạnh tổng 3, phân biệt được một giao dịch +2 với tồn sau hai lần nhận.

## [07 · Inventory](output/07-inventory.mp4)

- **19,9–22,5.** Strip ghi 6 − 3 = 3 nhưng nền tối chỉ chừa Available. Tái dùng góc nhìn sáng của 6,4–13,3 s, giữ cả ba nhãn và giá trị, viền đậm hơn ở kết quả. Không cần mở rộng tới toàn bộ trang.
- **22,5–31,3.** Sau khi nhấn sản phẩm và kho, khoảng 26,7–28,9 s camera lùi, đi sang Source GR rồi đổi hướng về kết quả. 27,6 s ô nguồn còn trống, 30 s không thấy tên hàng trong dòng. Giữ cùng góc cho bộ lọc, chỉ rõ Source GR là tùy chọn, rồi nhấn dòng HCM với sản phẩm và ba số tồn. Nếu phải đổi góc, giữ kho và dòng kết quả làm mốc.
- **Giữ** 6,4–13,3 s vì ba số nằm cạnh nhau khi viền lần lượt đổi cột. Giữ kệ sáu switch, bằng chứng một SN đang giữ và câu hỏi quyết định xuất ở cuối.

## [08 · Goods Issue Request FB01](output/08-goods-issue-request.mp4)

**KEEP.** 9,9–13,4 s zoom sau khi đã giới thiệu toàn cảnh, giữ PR, dòng hợp đồng, tên Dell cùng hàng. Một vài mã bị rút gọn trong UI nhưng tên máy và mối liên hệ vẫn rõ. 13,4–21,5 s minh họa giải thích hạn mức ngay cạnh dữ liệu. 21,5–23,6 s badge Approved vẫn cạnh số GIR. 23,6–29 s bảng tiến độ nhỏ có nhãn HCM và Dell, đặt cạnh mô hình 2 đã xuất, 1 khả dụng, 1 chưa nhận. Giữ các vùng trích này vì người xem hiểu số liệu ngay trong cùng khung.

## Scene 10 FB01 · Scene 11

- **10 FB01** BA nghiệm thu 19/12/2026, không refinement thêm.
- **11 Product Summary** sản xuất mới, chờ BA nghiệm thu: [storyboard](script/11-product-summary.vi.md), [MP4](output/11-product-summary.mp4).
- **11** BA nghiệm thu 19/12/2026; chỉnh nhỏ caption Controlled thành "Limit 4 · no over-ordering", render lại, QR giải mã lại đúng.
- **Final Assembly**: [mini-erp-procurement-inventory.mp4](output/mini-erp-procurement-inventory.mp4), kết quả review trong README §Final video — Procurement & Inventory. Chờ BA Final Acceptance.
- **Final Acceptance** BA 19/12/2026. Video 02 đóng sản xuất. Release, checksum, lưu trữ: README §Final video — Procurement & Inventory.
- **Backup** 19/12/2026: 1 401 file, ~437 MB, checksum PASS. Video 02 Accepted & Backed Up.
