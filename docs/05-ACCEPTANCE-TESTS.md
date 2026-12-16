# Mini ERP MVP — Kịch bản nghiệm thu nghiệp vụ
**Trạng thái:** MVP baseline (2026-11-13). Thay đổi tiếp theo phải ghi nhận qua ADR/OPEN-QUESTIONS.

## A. HĐ / PR / PO

**PR18 (ADR-0015).** Sales và PM chỉ tạo PR trên HĐ được phân công. Thiếu cấu hình thì lưu Nháp được và Gửi duyệt bị chặn. Xác nhận của người duyệt chuyển sang Chờ tiếp nhận, xác nhận của người tiếp nhận mới cho lập PO. Kiểm tra từ chối theo bước, thu hồi ở hai bước, lịch sử nhiều vòng, ghi chú và thông báo thu hồi.
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| A01 | Một HĐ `ACTIVE` tạo PR-1 và PR-2 | Cả hai PR cùng tham chiếu HĐ, mỗi PR chỉ một HĐ; dòng PR hàng bán tham chiếu dòng HĐ |
| A02 | PO gom dòng từ hai PR khác HĐ nhưng cùng nhà cung cấp | Cho phép; từng dòng giữ nguồn PR |
| A03 | PO chứa dòng từ hai nhà cung cấp | Không cho phép |
| A04 | Tổng PO chưa hủy (kể cả Nháp) vượt lượng dòng PR | Chặn khi lưu, giữ nguyên phân bổ nếu thất bại |
| A05 | PR lặp mã chính hoặc mã tạm, kể cả cùng NCC | Cảnh báo mềm; lưu thành các dòng độc lập |
| A06 | PR Hoàn tất có PO chưa Hủy | Chặn Hủy PR |
| A07 | Dòng PR chọn mã tạm, không chọn UoM | Không lưu được dòng |
| A08 | Dòng PR chọn mã chính | UoM lấy từ `products`; snapshot mã/tên/mô tả/UoM được lưu |
| A13 | GRR Nháp còn dòng mã tạm | Lưu Nháp được; Gửi duyệt bị chặn — `GRR_LINE_NOT_MAPPED` |
| A14 | GRR có dòng UoM khác UoM hiện hành của mã chính | Gửi duyệt bị chặn — `GRR_LINE_UOM_MISMATCH` (backend, từng dòng) |
| A15 | Như A14, người dùng đã sửa số lượng | Vẫn bị chặn — không quy đổi UoM trong MVP |
| A16 | Đổi `is_serial_tracked` của PN từng có trên GRR/GR/GIR/GI ở bất kỳ trạng thái nào (kể cả `DRAFT`, `CANCELED`) | Chặn |
| A17 | Tạo mã chính mới không chỉ định cờ SN | `is_serial_tracked = true` |
| A22 | HĐ có dòng nhập tay và dòng điền nhanh bằng mã chính/mã tạm | Dòng mới lưu snapshot, dòng HĐ không lưu FK catalog, Master Data giữ nguyên. Có thể lặp mã, cảnh báo mềm |
| A28a | Dòng PR hàng bán tham chiếu `sales_contract_line_id` của HĐ `ACTIVE` | Bắt buộc với dòng hàng bán; snapshot yêu cầu ban đầu được lưu |
| A32 | PR chọn hàng mã chính hoặc mã tạm từ danh mục | Không giới hạn theo HĐ; mapping tay theo ID dòng trong thiết kế mới. Gợi ý theo FK chỉ thuộc baseline legacy |
| A33 | Hai dòng PR hàng bán tham chiếu cùng dòng HĐ | Cho phép; hai dòng PR có ID độc lập |
| A33a | HĐ có nhiều dòng cùng định danh danh mục hoặc dòng nhập tự do | Người tạo PR chọn dòng HĐ thủ công |
| A33b | PR-1 và PR-2 cùng tham chiếu một dòng HĐ | Cho phép |
| A33d | Trong cùng một PO, hai dòng PO tham chiếu cùng một dòng PR (tạo hoặc sửa) | Không cho phép — `DUPLICATE_SOURCE_LINE`; dữ liệu đã lưu không đổi |
| A33e | PO-1 và PO-2 cùng tham chiếu một dòng PR, tổng ≤ số lượng dòng PR | Cho phép |
| A33c | PR trộn dòng hàng bán và dòng vật tư | Không cho phép trong MVP |
| A34 | Dòng PR hàng bán tham chiếu dòng HĐ thuộc HĐ khác HĐ của PR | Không cho phép |
| A35 | Tạo PR vật tư tại màn hình PR: chọn HĐ `ACTIVE` rồi chọn vật tư, không chọn dòng HĐ | Cho phép; dòng PR phân loại vật tư, `sales_contract_line_id` rỗng; PR gắn HĐ |
| A35a | PR hoàn tất có cả mã chính và mã tạm | Lập, gửi duyệt và hoàn tất PO được với cả hai loại. GRR yêu cầu mã chính khi Gửi duyệt |
| A36 | Product mua trùng Product đã xác nhận được phép giao nhưng không trùng định danh đã chọn của dòng HĐ | Không gợi ý mapping từ Product được phép giao |
| A37 | PR vật tư chọn HĐ `DRAFT` hoặc `CANCELED` | Không cho phép |
| A23 | Tạo dòng PO từ dòng PR | Dòng PO lưu UoM = UoM snapshot dòng PR; dòng GRR tạo từ dòng PO lưu UoM = UoM dòng PO |
| A28 | Đổi UoM mã chính đã xuất hiện trên PR/PO/GRR/GR/HĐ/GIR/GI (kể cả chứng từ `DRAFT` hoặc `CANCELED`) | Chặn — `PRODUCT_UOM_LOCKED` |
| A29 | Đổi UoM mã chính chưa từng xuất hiện trên chứng từ | Cho phép |

## B. GRR / GR
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| B01 | Một PO được chia thành nhiều GRR | Cho phép trong hạn mức dòng PO |
| B02 | Hai GRR Chờ duyệt cộng lại vượt số lượng dòng PO | Chặn thao tác làm vượt |
| B03 | GR Nháp của PN có SN chưa nhập đủ SN | Lưu Nháp được. *INV1: Gửi xem xét được kèm cảnh báo; Xem xét bị chặn (I-GR-05, I-GR-06).* |
| B04 | GR 3 đơn vị có SN | Có 3 dòng chi tiết, mỗi dòng một SN duy nhất |
| B05 | GR 3 đơn vị không quản lý SN | Có 1 dòng chi tiết số lượng 3 |
| B06 | Nhập lại PN+SN từng được nhập và đã xuất | Bị chặn |
| B07 | GR Đã duyệt | Tăng tồn, tạo SN tồn kho; không Hủy trực tiếp |
| B08 | Người khai báo kho không phải người tạo sửa chi tiết GR Nháp | Cho phép nếu có `GR.DECLARE_DETAILS` + `GR.VIEW` scope khớp + kho trong `user_warehouses`; không được Gửi thay người tạo (INV-Q03 giữ quyền; chi tiết I-GR-20). |
| B09 | GR Chờ duyệt / Bị từ chối | Tồn không tăng, không có biến động nhập, không có SN tồn kho |
| B10 | Hai GR Chờ duyệt khai báo cùng PN+SN | Gửi duyệt được cả hai; GR duyệt trước thành công, GR còn lại bị chặn Duyệt với lỗi trùng SN và giữ nguyên Chờ duyệt (người duyệt có thể Từ chối) |
| B11 | Hai GR cùng PN+SN được Duyệt đồng thời | Chỉ một GR Đã duyệt; không có SN trùng trong tồn kho |
| B12 | Hủy GR Nháp hoặc Bị từ chối | Trạng thái Đã hủy, dữ liệu giữ nguyên, không tác động tồn; GRR tạo được GR mới |
| B13 | Hủy GR Chờ duyệt hoặc Đã duyệt | Bị chặn |
| B14 | GR Đã hủy | Không sửa, không Gửi duyệt lại |
| B15 | Thu hồi GR Chờ duyệt | Về Nháp, không tác động tồn |
| B16 | Thu hồi GR Đã duyệt, chưa có GI nào dùng hàng | Về Nháp; tồn, biến động, SN tồn kho của lần duyệt bị hoàn tác; chi tiết GR giữ nguyên; tiến độ nhập PO giảm; lịch sử Duyệt/Thu hồi được lưu *PR code #8.* |
| B17 | Thu hồi GR Đã duyệt khi một SN đã xuất bởi GI Đã duyệt | Chặn toàn bộ *PR code #8.* |
| B18 | Thu hồi GR Đã duyệt khi một SN đang giữ chỗ bởi GI Chờ duyệt | Chặn toàn bộ *PR code #8.* |
| B19 | PN không SN: tồn 10, GI Chờ duyệt giữ 6, thu hồi GR nhập 5 | Chặn (còn 5 < 6 giữ chỗ) *Thay bằng quy tắc theo lô (CT14, C80–C82): chỉ chặn khi chính lô của GR đã được giữ chỗ/phân bổ/xuất; giữ chỗ trên lô khác không chặn.* |
| B20 | Thu hồi GR Đã duyệt đồng thời với Gửi duyệt GI dùng hàng của GR đó | Chỉ một thao tác thành công; không âm tồn, không giữ chỗ SN không tồn tại *PR code #8.* |
| B21 | GR thu hồi rồi Duyệt lại cùng SN | Cho phép; tồn ghi nhận một lần, không trùng biến động *PR code #8.* |
| B22 | GR mới khai báo SN từng thuộc GR đã thu hồi (GR cũ chưa duyệt lại) | Cho phép Duyệt nếu SN chưa được ghi nhận nhập kho ở nơi khác |
| B23 | Thu hồi GR Đã duyệt khi một SN của GR được GI Nháp hoặc Bị từ chối tham chiếu | Chặn toàn bộ; SN không bị tự gỡ khỏi GI *PR code #8.* |
| B24 | Như B23 nhưng GI đã Hủy hoặc SN đã được gỡ khỏi GI | Cho phép Thu hồi nếu các điều kiện khác đạt; dòng SN trên GI đã Hủy vẫn giữ nguyên *PR code #8.* |
| B25 | Gửi duyệt GR có hai dòng chi tiết cùng PN+SN, hoặc SN đã có trong Inventory | Chặn |
| B26 | Thu hồi GR Đã duyệt đồng thời với lưu GI Nháp chọn SN của GR đó | Chỉ một thao tác thành công; không còn GI tham chiếu SN đã bị xóa khỏi Inventory |

## C. GIR theo HĐ (chung cho hai loại nếu không ghi khác)

**INV5.1:** ĐNXK thuộc Nhóm kho, PXK thuộc kho vật lý. Trong §C/§D, "kho của GIR" đọc là kho của PXK; "Quản lý kho" lập GI/hoàn thành xuất đọc theo vai trò ở 04 §Quyền ĐNXK và PXK. Các ca B/D (C23, C70, C85, C88, C91 và ca khác nhắc `AVAILABLE_STOCK`) là **Superseded (OA6.3b)**, giữ để tra cứu. Ca mới: §J.
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| C01 | Dòng GIR chọn dòng HĐ thuộc HĐ khác | Không cho phép |
| C02 | GIR `SALES_CONTRACT` khi chưa có tồn | Có thể lập/duyệt GIR; GI chưa thể xuất khi thiếu tồn |
| C03 | HĐ khách B dùng SN nhập cho HĐ khách A, cùng kho+PN | GI được chọn SN nếu khả dụng |
| C04 | Tổng GIR (`WAITING_FOR_APPROVE`/`APPROVED`/`REJECTED`) trên một dòng HĐ vượt số lượng dòng HĐ | Chặn khi Gửi duyệt/Duyệt |
| C05 | GIR `CANCELED` | Không chiếm hạn mức dòng HĐ |
| C06 | Hai dòng HĐ cùng PN | Hạn mức tính riêng theo `sales_contract_line_id`, không cộng gộp |
| C07 | Hai GIR Gửi duyệt đồng thời trên cùng dòng HĐ, tổng vượt hạn mức | Chỉ một thành công |
| C08 | GIR `DRAFT` với Product chưa được Sales xác nhận cho dòng HĐ | ~~Lưu được; Gửi duyệt bị chặn~~ Gỡ tại OA6.3a (D01) |
| C09 | Sales xác nhận Product cho dòng HĐ | ~~GIR không tự Gửi duyệt; PM Gửi duyệt được~~ Gỡ tại OA6.3a (D01) |
| C10 | GIR tham chiếu HĐ `DRAFT` hoặc `CANCELED` | Không cho phép |
| C11 | Quản lý kho xác nhận hoàn thành xuất khi còn GI `DRAFT` hoặc `WAITING_FOR_APPROVE` | Chặn; GI không bị tự Hủy |
| C12 | GIR 10, GI `APPROVED` 6, GI khác `CANCELED` 2; xác nhận hoàn thành xuất | GIR `COMPLETED`, `approval_status` vẫn `APPROVED`; chiếm hạn mức 6; giải phóng 4 |
| C13 | Tạo GI mới cho GIR `COMPLETED` | Chặn |
| C14 | Xác nhận hoàn thành xuất đồng thời với tạo GI mới | Chỉ một thao tác thành công |
| C15 | Thu hồi GIR `APPROVED` chưa có GI | Về `DRAFT`; phải Gửi duyệt và duyệt lại |
| C16 | Thu hồi GIR có GI `APPROVED` | Chặn |
| C17 | Thu hồi GIR mà mọi GI đã `CANCELED` | Cho phép |
| C18 | Sửa GIR đang `WAITING_FOR_APPROVE` | Chặn; phải Thu hồi trước |
| C19 | Hoàn thành xuất khi còn GI `REJECTED` | Chặn; phải Hủy GI trước |
| C20 | Hoàn thành xuất khi lượng thực xuất < số lượng GIR, không nhập lý do | Chặn; bắt buộc lý do |
| C21 | GIR `APPROVED` chưa có GI / có GI `APPROVED` chưa hoàn thành / đã xác nhận hoàn thành | `execution_status` lần lượt `NOT_STARTED` / `IN_PROGRESS` / `COMPLETED` |
| C22 | Hai dòng HĐ khác nhau; nhiều Product `APPROVED` trên một dòng HĐ | Hạn mức chỉ theo dòng HĐ, không giới hạn riêng từng Product |
| C23 | Luồng D: GIR `AVAILABLE_STOCK` vật tư chọn HĐ `ACTIVE`, kho, người phụ trách và vật tư, có mục đích sử dụng | Cho phép; dòng không có `sales_contract_line_id`; GIR gắn HĐ |
| C23a | Luồng D không ghi mục đích sử dụng | Không cho phép |
| C24 | Luồng D chọn vật tư nhập từ PR của HĐ khác (hoặc không qua PR nào của HĐ này) | Cho phép (khi người phụ trách đồng ý) |
| C25 | Dòng GIR vật tư dùng Product chưa từng được Sales xác nhận cho dòng HĐ nào | ~~Gửi duyệt không bị chặn bởi điều kiện xác nhận Product~~ Gỡ tại OA6.3a (D01) |
| C26 | Dòng HĐ 10 đã có GIR hàng bán 10; tạo GIR vật tư (C hoặc D) cùng Product | Không bị chặn bởi hạn mức dòng HĐ; hạn mức dòng HĐ vẫn 10/10 |
| C27 | GIR vật tư chọn Product trùng Product đã xác nhận cho một dòng HĐ | Không tự gán `sales_contract_line_id`, không trừ hạn mức dòng HĐ đó |
| C28 | Dòng GIR hàng bán (A hoặc B) không có dòng HĐ | Không cho phép |
| C29 | GIR vật tư tham chiếu HĐ `DRAFT` hoặc `CANCELED` | Không cho phép |
| C30 | Sales thu hồi xác nhận Product chỉ được dòng GIR vật tư chưa `CANCELED` dùng | ~~Không bị chặn bởi dòng vật tư (G12 chỉ xét dòng hàng bán)~~ Gỡ tại OA6.3a (D01) |
| C31 | GIR vật tư Gửi duyệt/Duyệt; GI xuất vật tư có SN | Theo quy tắc duyệt, người tạo không tự duyệt, phạm vi kho, SN, tồn khả dụng như GIR hàng bán |
| C32 | GIR trộn dòng hàng bán và dòng vật tư | Không cho phép trong MVP |
| C33 | Luồng A/C: dòng PR chưa có PO `DONE` nào (chỉ PO Nháp/Chờ duyệt), hoặc PR chưa `DONE` | Dòng không xuất hiện khi lập GIR *(CT1 sửa đổi PROD5.2a)* |
| C34 | Luồng A/C: dòng PR có PO `DONE` nhưng chưa có GR `APPROVED` | Dòng xuất hiện; lượng đã nhập hiển thị 0; vẫn lập và duyệt được GIR; GI chưa xuất được khi thiếu tồn |
| C35 | Dòng PR 10, nhập hai đợt GR `APPROVED` 4 và 3, một GR khác `DRAFT` 2 | Lượng đã nhập hiển thị 7 (chỉ GR `APPROVED`, theo chuỗi dòng PR → PO → GRR → GR) |
| C36 | Như C35, GIR đề nghị 9 | Cho phép (≤ 10 của dòng PR); lượng nhập 7 không phải hạn mức GIR |
| C37 | Hai dòng PR cùng Product, mỗi dòng 5; GIR đề nghị 6 trên một dòng PR | Chặn — hạn mức tính riêng từng dòng PR, không cộng gộp theo Product |
| C37a | Lượng đã nhập của hai dòng PR cùng Product | Hiển thị riêng từng dòng PR, không ghép theo Product |
| C38 | Dòng PR 10 đã có GIR `APPROVED` 10; Gửi duyệt GIR mới cho cùng dòng PR | Chặn — vượt hạn mức dòng PR |
| C39 | Dòng HĐ 10; PR-1 và PR-2 cùng tham chiếu, mỗi dòng PR 10; GIR luồng A trên PR-1 đề nghị 6, trên PR-2 đề nghị 5 | GIR thứ hai bị chặn — hai PR dùng chung hạn mức giao dòng HĐ (còn 4) |
| C40 | Dòng HĐ 10; GIR luồng A 6; GIR luồng B cùng dòng HĐ đề nghị 5 | Chặn — A và B dùng chung hạn mức giao dòng HĐ |
| C41 | GIR luồng A và luồng B Gửi duyệt đồng thời trên cùng dòng HĐ, tổng vượt hạn mức | Chỉ một thành công |
| C42 | Luồng C: dòng PR vật tư 5, GIR đề nghị 5 | Chỉ kiểm soát hạn mức dòng PR; không đụng hạn mức dòng HĐ |
| C43 | Luồng A với Product chưa được Sales xác nhận cho dòng HĐ | ~~Lưu `DRAFT` được; Gửi duyệt bị chặn~~ Gỡ tại OA6.3a (D01) |
| C44 | Luồng A/C | Phê duyệt một cấp; không có bước người phụ trách nguồn hàng |
| C45 | PR 2 dòng; dòng 1 có PO `DONE` đủ 5/5, dòng 2 có PO `DONE` 6/10 | *(CT1 sửa đổi PROD5.2a; thay "chưa `PO done`, PR không xuất hiện")* Cả hai dòng xuất hiện; hạn mức 5 và 6 |
| C46 | Dòng PR 10 mua qua PO-1 `DONE` 4 và PO-2 `DONE` 6 | Hạn mức 10 — cộng qua nhiều PO theo dòng PR |
| C47 | Dòng PR 10: PO `DONE` 6 và PO `WAITING_FOR_APPROVE` 4 | Hạn mức 6 (chỉ tính PO `DONE`); đề nghị 7 bị chặn khi Gửi duyệt |
| C48 | Dòng PR 10: PO-1 `DONE` 4, PO-2 `DONE` 6; chưa có GIR chiếm; Hủy PO-2 (không có GRR) | Hủy được; hạn mức còn 4 |
| C49 | Hai dòng PR cùng Product: dòng 1 PO `DONE` 5/5, dòng 2 chưa có PO `DONE` | Chỉ dòng 1 xuất hiện; không cộng gộp theo Product |
| C49a | **Smoke PROD5:** PR `DONE` 3 dòng SL 6/10/10, PO `DONE` 4/6/10, tồn khả dụng 2/3/5, chưa có GIR | HĐ có action Tạo ĐNXK (danh sách HĐ); popup hiện 3 dòng hạn mức 4/6/10; Gửi duyệt 4/6/10 thành công; 5 trên dòng 1 bị chặn. Tồn không ảnh hưởng GIR; GI chỉ xuất được ≤ 2/3/5 |
| C49b | Dòng PR 10: PO `DONE` 6, GIR `APPROVED` 6; sau đó PO mới `DONE` 4 | Dòng xuất hiện lại với hạn mức 4 |
| C49c | Dòng PR 10, PO `DONE` 6; luồng A, dòng HĐ còn 3 | Hạn mức đề nghị = 3 (min hạn mức dòng PR và dòng HĐ) |
| C49d | Dòng PR 10, PO `DONE` 6; GIR `DRAFT` 6 và GIR `REJECTED` 4 | GIR `DRAFT` Gửi duyệt bị chặn (6 + 4 > 6) |
| C49e | Như C48 nhưng đã có GIR `APPROVED` 8 trên dòng PR; Hủy PO-2 | **PO-CANCEL-GIR:** chặn Hủy (còn 4 < 8 đang chiếm); PO-2 giữ `DONE` |
| C49f | Như C49e nhưng GIR đã Hủy, hoặc GIR chiếm ≤ 4 | Hủy PO-2 được |
| C49g | Hai thao tác đồng thời: Gửi duyệt GIR và Hủy PO `DONE` cùng dòng PR, tổng vượt hạn mức | Chỉ một thành công; không có GIR chiếm vượt SL đã đặt PO `DONE` |
| C49h | Danh sách HĐ, popup chọn dòng và Gửi duyệt trên cùng dữ liệu | Cùng kết quả đủ điều kiện (không có HĐ hiện action nhưng popup rỗng, trừ khi dữ liệu đổi giữa hai lần đọc) |
| C50 | Dòng HĐ 10 đã có GIR `APPROVED` 10; lưu GIR `DRAFT` mới 5 cùng dòng HĐ | Lưu được (`DRAFT` không chiếm); Gửi duyệt bị chặn |
| C51 | Hai GIR `DRAFT` cùng dòng HĐ 10, mỗi GIR 8 | Lưu được cả hai; GIR Gửi duyệt trước thành công, GIR sau bị chặn |
| C52 | Dòng HĐ 10; GIR `REJECTED` 6 và GIR `APPROVED` 4; sửa GIR `REJECTED` thành 5 rồi Gửi duyệt | Cho phép (5 + 4 ≤ 10; không tính trùng 6 đang giữ) |
| C53 | Như C52, sửa GIR `REJECTED` thành 7 | Chặn khi Gửi duyệt |
| C54 | GIR `REJECTED` | Vẫn chiếm hạn mức dòng HĐ/dòng PR cho đến khi Hủy |
| C55 | Hạn mức dòng PR: GIR `DRAFT` không chiếm; `WAITING_FOR_APPROVE`/`REJECTED`/`APPROVED` chiếm; `CANCELED` không | Như hạn mức dòng HĐ |
| C56 | Luồng C, PR có mục đích sử dụng | GIR kế thừa để tham khảo; không bắt buộc nhập lại; không ảnh hưởng hạn mức/duyệt |
| C57 | Luồng C, PR không có mục đích sử dụng | Gửi duyệt không bị chặn |
| C58 | GIR `DRAFT` 6 lập khi dòng PR có PO `DONE` 6; trước khi Gửi duyệt, PO `DONE` 2 bị Hủy (hợp lệ vì `DRAFT` không chiếm) | *(CT1 sửa đổi)* Gửi duyệt bị chặn (6 > 4); GIR vẫn `DRAFT` |
| C59 | GIR `REJECTED` sửa tăng vượt SL đã đặt PO `DONE` rồi Gửi duyệt lại | Gửi duyệt bị chặn; GIR vẫn `REJECTED` |
| C60 | GIR luồng A/C đã Gửi duyệt hợp lệ, sau đó có thao tác làm giảm SL đã đặt PO `DONE` | Bị chặn bởi PO-CANCEL-GIR (C49e); GIR không bị hồi tố |
| C61 | Như C58, sau đó PO `DONE` mới bù 2 | Gửi duyệt được |
| C62 | GIR luồng A lập và Gửi duyệt khi dòng PR có PO `DONE` nhưng chưa có GR | Được lập, Gửi duyệt, Duyệt; không kiểm tồn *PR code #5: GIR `PURCHASE_REQUISITION`.* |
| C63 | Dòng GIR A/C chưa có GR `APPROVED` trong chuỗi dòng PR | GR tham chiếu và kho để trống *PR code #6.* |
| C64 | GIR A `APPROVED`; GR đầu tiên của dòng PR (kho HCM) được duyệt | Dòng GIR tự hiển thị GR đó + kho HCM; số lượng, trạng thái, người duyệt GIR không đổi *PR code #6.* |
| C65 | Như C64, GIR đang `WAITING_FOR_APPROVE` | Vẫn tự cập nhật GR tham chiếu; GIR tiếp tục chờ duyệt *PR code #6.* |
| C66 | Như C64, sau đó GR thứ hai (kho HN) được duyệt | GR tham chiếu vẫn là GR đầu tiên (kho HCM) *PR code #6.* |
| C67 | Dòng GIR có GR tham chiếu | Không giữ chỗ, không phân bổ tồn; GI chọn tồn theo 03 §4–§5 |
| C68 | PO 2 dòng (10, 5); chưa có GR `APPROVED` | PO: Chưa nhập kho; GIR không hiển thị tình trạng nhập kho |
| C68a | Như C68, GR `APPROVED` nhập 10 cho dòng 1 | PO: Nhập kho một phần |
| C68b | Như C68a, GR `APPROVED` nhập 5 cho dòng 2 | PO: Đã nhập kho |
| C68c | Như C68b, GR của dòng 2 được Thu hồi | PO: Nhập kho một phần (GR đã Thu hồi không tính) |
| C69 | GI cho GIR luồng A của HĐ-B; kho chỉ có hàng nhập từ PR của HĐ-A | Không chọn được hàng/SN của HĐ-A. *PR code #4: chặn khi Gửi duyệt GI (GIR `SALES_CONTRACT`).* |
| C70 | GIR `AVAILABLE_STOCK` của HĐ-B dùng tồn thuộc Sales HĐ-A; Sales HĐ-A đồng ý, Quản lý kho duyệt; GI xuất | Xuất được; không tự sinh hoàn bù *PR code #7.* |
| C71 | Báo cáo tồn kho | Truy vết được theo Kho, Product, Sales phụ trách, HĐ nguồn, GR. *Đã có: tồn/giữ chỗ/khả dụng theo lô (PR code #4) và màn hình "Truy vết lô tồn kho" có lọc + liên kết chứng từ (PR #14).* |
| C72 | HĐ có Sales phụ trách S1; GR từ PR của HĐ được duyệt | Tồn nhập ghi Sales phụ trách S1, HĐ nguồn là HĐ đó |
| C73 | Hàng không SN, HĐ-A có lô GR1 (duyệt trước, 3) và GR2 (duyệt sau, 5); GI luồng A xuất 4 | Lấy 3 từ GR1, 1 từ GR2 (FIFO). *PR code #4: phân bổ khi Gửi duyệt, trừ khi Duyệt; phạm vi HĐ áp cho GI khi có luồng A (PR code #5).* |
| C74 | Như C73, kho còn lô GR0 của HĐ-B duyệt sớm hơn | GI luồng A của HĐ-A không lấy GR0 *PR code #5: kiểm thử đầu-cuối GIR A → GI.* |
| C75 | GR là GR tham chiếu của dòng GIR `DRAFT`/`WAITING_FOR_APPROVE`/`REJECTED`/`APPROVED` | Chặn Thu hồi GR *PR code #8.* |
| C76 | Như C75, mọi GIR tham chiếu đã `CANCELED`; không GI nào dùng hàng của GR | Thu hồi được; tồn hoàn tác *PR code #8.* |
| C77 | Như C76, nhưng SN của GR còn được GI chưa Hủy tham chiếu | Chặn Thu hồi (B17, B18, B23) |
| C78 | GIR B/D Gửi duyệt khi tồn khả dụng của Sales nguồn không đủ | Chặn Gửi duyệt; GIR không giữ chỗ tồn khi đủ *PR code #7.* |
| C79 | GIR B/D `APPROVED`; tồn giảm trước khi lập GI | GI kiểm tra lại, chặn khi không đủ |
| C80 | Thu hồi GR không SN; lô của GR đang được GI `WAITING_FOR_APPROVE` phân bổ | Chặn toàn bộ; không phân bổ lại GI *PR code #8.* |
| C81 | Như C80, GI đã `APPROVED` (đã xuất một phần lô), tổng Kho + PN vẫn đủ | Chặn (xét lô, không xét tổng) *PR code #8.* |
| C82 | Như C80, GI đó bị Từ chối/Thu hồi (phân bổ đã giải phóng); không GIR hiệu lực tham chiếu | Thu hồi được *PR code #8.* |
| C83 | Sửa Sales phụ trách HĐ `DRAFT` (S1 → S2), rồi chốt; GR từ PR của HĐ được duyệt | Lô ghi S2 |
| C83a | Sửa Sales phụ trách HĐ `ACTIVE` | Chặn |
| C83b | Người không có quyền sửa HĐ sửa Sales phụ trách HĐ `DRAFT` | Chặn |
| C84 | GIR B/D của HĐ-đích chọn Product từ HĐ-nguồn X và HĐ-nguồn Y | Không cho phép; lập GIR riêng cho từng HĐ nguồn *PR code #7.* |
| C85 | GIR B/D chọn nhiều Product cùng HĐ nguồn, cùng Sales nguồn, cùng kho | Cho phép |
| C86 | Dòng PR có GR1 (duyệt trước) là GR tham chiếu, GR2 duyệt sau; mọi GIR tham chiếu đã Hủy; Thu hồi GR1 | GR tham chiếu chuyển sang GR2 *PR code #8.* |
| C87 | Như C86 nhưng không còn GR `APPROVED` nào khác | GR tham chiếu để trống *PR code #8.* |
| C89 | GIR B/D chọn HĐ nguồn = HĐ đích | Không cho phép; dùng luồng A/C *PR code #7.* |
| C90 | GIR B/D chọn HĐ nguồn `CANCELED` | Không cho phép *PR code #7.* |
| C91 | GIR B/D chọn HĐ nguồn `ACTIVE` đã giao xong, còn hàng dư ở kho | Cho phép; bước 1 giao Sales ghi trên lô *PR code #7.* |
| C92 | Dòng PR có GR1 (đầu tiên), GR2, GR3 qua hai PO; GIR chưa Hủy, chưa có GI | Chặn Thu hồi GR1; GR2, GR3 Thu hồi được *(PR code #8)* |
| C93 | Như C92, GIR có GI Nháp (chưa phân bổ lô nào) hoặc GI Bị từ chối | Chặn Thu hồi mọi GR của dòng PR (`GR_LINKED_TO_GOODS_ISSUE`), kể cả GR mà FIFO chưa phân bổ *(PR code #8)* |
| C94 | Như C93, mọi GI của GIR đã Hủy | Chỉ còn chặn GR1 (GR đầu tiên); GR khác Thu hồi được nếu không vướng lô/SN *(PR code #8)* |
| C95 | GIR + GI trên dòng PR khác cùng HĐ, Product, kho | Không chặn Thu hồi GR của dòng PR này *(PR code #8)* |
| C96 | Thu hồi GR trong lúc GI đang được tạo cho GIR liên quan | Thu hồi chờ khóa GIR rồi bị chặn `GR_LINKED_TO_GOODS_ISSUE` *(PR code #8)* |
| C88 | GIR B/D đủ tồn khi Gửi duyệt; tồn giảm trước khi Quản lý kho duyệt | Chặn Duyệt; GIR giữ Chờ duyệt |

## D. GIR hàng có sẵn / GI

**OA6.3c:** ca FIFO (C73 và các ca phân bổ tự động) thay bằng chọn lô: lô sai dòng PR/HĐ/Product/kho bị từ chối (`STOCK_OUT_OF_SCOPE`), tổng lô ≠ số lượng xuất (`GI_LOT_SELECTION_MISMATCH`), lô thiếu tồn không tự bù (`INSUFFICIENT_AVAILABLE_STOCK`), nhiều lô trên một dòng, xuất nhiều đợt, SN đúng nguồn gốc, tranh chấp đồng thời trên một lô.

**Superseded (OA6.3b, đánh dấu INV5.1):** D01, D02, D09, D12–D27. **OA6.3b:** các ca GIR hàng có sẵn (B/D, `AVAILABLE_STOCK`, duyệt hai bước, nguồn HĐ/Sales) đã gỡ; ca GI giữ nguyên cho GIR theo PR. Ca mới: tạo GIR với `issueType`, nguồn hoặc Product/dòng HĐ nhập tay bị từ chối (400).
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| D01 | GIR `AVAILABLE_STOCK` không chọn HĐ, hoặc dòng hàng bán (luồng B) không chọn dòng HĐ | Không cho phép; không cần PR/PO. Luồng D (vật tư) không cần dòng HĐ (C23) |
| D02 | Kho HCM có PN-A, kho HN không có | Chỉ chọn PN-A cho loại hàng có sẵn tại HCM |
| D12 | GIR `AVAILABLE_STOCK` chọn kho không có `allow_available_stock_issue` (vd. kho dự án) | Không cho phép |
| D13 | Hạn mức dòng HĐ còn 8, tồn khả dụng của người phụ trách nguồn hàng 5 | Lưu `DRAFT` 6 được (cảnh báo); Gửi duyệt 6 bị chặn; tối đa 5 |
| D14 | Tồn khả dụng giảm còn 3 trong khi GIR 5 đang chờ duyệt | Không duyệt được |
| D15 | Người phụ trách nguồn hàng đồng ý GIR `AVAILABLE_STOCK` | Chưa `APPROVED`; chuyển sang bước Quản lý kho |
| D16 | Quản lý kho duyệt sau người phụ trách nguồn hàng | GIR `APPROVED` |
| D17 | Quản lý kho duyệt khi người phụ trách nguồn hàng chưa đồng ý | Không cho phép |
| D18 | GIR `AVAILABLE_STOCK` `APPROVED` thu hồi, giảm số lượng, Gửi duyệt lại | Duyệt lại từ bước người phụ trách nguồn hàng; xác nhận cũ hết hiệu lực |
| D19 | GIR `AVAILABLE_STOCK` | Không giữ chỗ tồn; chỉ GI Chờ duyệt giữ chỗ |
| D20 | Người phụ trách nguồn hàng hoặc Quản lý kho từ chối GIR `AVAILABLE_STOCK` | GIR `REJECTED`; PM nhận thông báo; muốn tiếp tục phải Thu hồi/sửa và duyệt lại từ bước đầu |
| D22 | GIR `AVAILABLE_STOCK` chọn hàng của hai người phụ trách nguồn hàng, hai HĐ nguồn, hoặc từ hai kho | Không cho phép; phải tạo GIR riêng |
| D23 | GIR `AVAILABLE_STOCK` chọn nhiều Product của cùng một người phụ trách tại một kho | Cho phép |
| D24 | Kho HCM: PN-A của người phụ trách X là 5, của Y là 3; GIR chọn nguồn X đề nghị 6 | Chặn — tồn khả dụng tính theo người phụ trách (5), không theo tổng Kho + PN (8) |
| D25 | Luồng B: HĐ của Sales S1, hàng của người phụ trách S2 | Bước 1 giao S2 (không phải S1) |
| D26 | Gửi duyệt GIR `AVAILABLE_STOCK` giao bước 1 cho người không phải người phụ trách nguồn hàng của GIR | Backend chặn |
| D27 | Duyệt GR có hàng được mua cho HĐ của Sales S1 | Người phụ trách nguồn hàng được ghi nhận cho lượng nhập đó (thường S1) |
| D21 | Chọn kho bảo hành/hàng hỏng cho `AVAILABLE_STOCK` | Không cho phép (mặc định không hợp lệ) |
| D03 | GI xuất 4 trong 10 đơn vị dòng GIR | Cho phép; dòng còn lại có thể được xuất đợt khác |
| D04 | Tồn thực tế 10, GI Chờ duyệt giữ 3 | GI mới chỉ dùng tối đa 7 khả dụng |
| D05 | GI Nháp lưu 7, tồn khả dụng sau đó còn 5 | Giữ Nháp và cảnh báo, chặn Gửi duyệt |
| D06 | GI chọn SN đã giữ chỗ ở GI khác | Chặn |
| D07 | GI Đã duyệt | Trừ tồn thực tế và không Thu hồi/Hủy |
| D10 | GI chọn SN chỉ có trên chi tiết GR Chờ duyệt hoặc GR đã bị Thu hồi | Chặn — SN không có trong tồn kho khả dụng |
| D11 | GI đã Hủy tham chiếu SN của GR, GR sau đó Thu hồi và sửa SN trên chi tiết | GI đã Hủy vẫn hiển thị SN snapshot lúc chọn |
| D08 | Hai GI Gửi duyệt đồng thời cùng lượng tồn cuối | Không được giữ chỗ vượt tồn |
| D09 | GIR hàng có sẵn yêu cầu số lượng lớn hơn tồn khả dụng | Chặn (xem D13) |

## E. Tồn kho / lịch sử / phân quyền
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| E01 | Hai GR khác PR cùng PN vào một kho | Tồn báo cáo cộng chung theo Kho+PN |
| E02 | GI xuất PN từ GR của HĐ khác | Cho phép nếu PN/SN khả dụng |
| E03a · INV3.3 · BA PASS | Tìm SN đã xuất (qua dòng hàng bán hoặc dòng vật tư) tại Lịch sử giao dịch → Theo SN | Thấy trạng thái đã xuất, giao dịch nhập/xuất còn hiệu lực và liên kết trực tiếp PNK/PXK. Màn đích kiểm quyền đọc và phạm vi theo COMMON-DOC-REF-001. |
| E03b · INV3.4 · CLOSED · BA PASS | Tìm SN đã xuất từ dòng hàng bán hoặc vật tư trong Tra cứu SN | Thấy thông tin hàng hóa, thông tin gần nhất có căn cứ và luồng PXK/ĐNXK/PNK/ĐNNK/PO/PR/HĐ từ gần nhất về nguồn gốc. Phân biệt nguồn nhập và đích xuất. Giữ các ca truy vết theo dòng PR (I-TR-*). BA nghiệm thu nghiệp vụ và toàn bộ UI-01–06. E03 tổng thể CLOSED · BA PASS sau E03a và E03b. |
| E03b.1 · INV3.4 | Truy vết SN có nhánh, đổi hàng, đổi nguồn hoặc thiếu liên kết, mở từ Inventory rồi quay lại | Chỉ thấy quan hệ xác thực, nhánh đúng dữ liệu, mã trùng được phân biệt bằng PN. SN được chọn kế thừa, Back phục hồi ngữ cảnh. |
| E03b.2 · INV3.4 | Mở workflow các loại chứng từ, gồm chứng từ thu hồi/duyệt lại và nút ngoài quyền | Đúng workflow và trạng thái từng bước, người thực xử lý và thời điểm thuộc vòng hiện hành. Nút ngoài quyền chỉ có mã/trạng thái theo TRACE-04, không gửi thông tin người xử lý, dữ liệu chi tiết hay tài chính ngoài quyền. |
| I-CUR-01 · INV3.5 | Cập nhật vị trí trong cùng kho hoặc bảo hành ở màn Inventory phù hợp, gồm Tra cứu SN | Người đủ quyền cập nhật được thông tin hiện tại, có lịch sử trước/sau, người và thời điểm. Chi tiết PNK lúc nhập được giữ nguyên. Kiểm chặn ngoài quyền/kho và giữ nguyên SN, tồn, kho theo INV-CUR-01…03. |
| I-CUR-02 · INV3.5 | Sửa SN trong kho/giữ chỗ, sửa lô không SN còn tồn, xóa thông tin và lưu giá trị sai | Sửa đúng đơn vị/lô, giữ số lượng, giá trị và giao dịch. Chặn vị trí sai kho/Inactive và cặp ngày sai. Đọc thuộc tính và lịch sử bằng INVENTORY.VIEW cùng kho dù thiếu GR.VIEW. API từ chối ghi khi thiếu quyền. |
| I-CUR-03 · INV3.5 | Xuất SN, hoặc thu hồi PNK đủ điều kiện sau khi cập nhật thuộc tính | SN đã xuất chỉ đọc, còn bảo hành và lịch sử, vị trí hiện —. Thu hồi xóa thông tin và audit của vòng tồn, giữ chi tiết và lịch sử workflow PNK. Duyệt lại khởi tạo từ chi tiết PNK mới và lịch sử rỗng. Vị trí từng sử dụng vẫn khóa đổi kho. |
| UI03 · INV3.5 | Mở Lịch sử cập nhật từ SN và lô | Bảng ưu tiên Nội dung thay đổi, hiển thị thời điểm, người cập nhật và trước/sau. Các màn dùng mặc định Common History vẫn có cột Hành động. |
| UI04–05 · INV3.5 | Mở Thông tin hàng hóa của lô không SN hoặc Tra cứu SN | Người được cập nhật thấy input ngay. Người chỉ xem, SN đã xuất và lô hết tồn đọc dạng text. Cập nhật chỉ bật khi thay đổi hợp lệ. Hủy bỏ phục hồi giá trị đã lưu. Lưu giữ nguyên card hoặc dialog và reset dirty state. Đóng dialog, đổi SN hoặc rời trang có bản nháp kích hoạt Common Dirty Guard. |

**INV3.5 · CLOSED · BA PASS.** BA chấp nhận UAT01–04, UI03–05 và bằng chứng kỹ thuật I-CUR-01…03. [Hồ sơ nghiệm thu](runbooks/inv3.5-current-inventory-information.md#ba-acceptance-và-closure).
| E03b.3 · INV3.4 · BA chấp nhận bằng chứng kỹ thuật | Người có quyền xem SN theo kho nhưng thiếu quyền đọc HĐ liên kết | Vùng thông tin SN che mã và ID HĐ nguồn/đích theo D04. Nút HĐ trong luồng chỉ có mã và trạng thái theo TRACE-04. API không trả ID, dữ liệu chi tiết, workflow, người và thời điểm xử lý hoặc tài chính của nút. Truy cập API chi tiết tiếp tục bị từ chối theo quyền HĐ. |
| E04 · INV3.3 · BA PASS | Người không có quyền kho tìm SN chỉ có ở kho đó | Không trả thông tin tiết lộ SN |
| E03a.1 · INV3.3 đối ứng · BA PASS | Mở lô rồi lọc Trong kho/Đang giữ chỗ, tải lại và mở lịch sử SN | Bộ lọc lưu trên URL, kết quả đúng trạng thái. Chip PNK gốc hiển thị cả khi bộ lọc trả rỗng, giữ ID lô để giới hạn kết quả. Lịch sử theo SN gọi trạng thái là Trạng thái hiện tại. Ngoài scope kho không trả mã PNK của lô. |
| E05 | Người tạo Gửi duyệt chứng từ của mình và tự Duyệt | Tự Duyệt bị chặn |
| E06 | Người có quyền duyệt nhưng không có quyền sửa | Duyệt/Từ chối được, sửa nội dung không được |
| E07 | GR hoặc GI Đã duyệt có ghi chú bổ sung | Cho phép thêm ghi chú đúng quyền, không sửa dữ liệu chính |
| E08 | Gửi duyệt: người duyệt được tự điền theo role/bước; người tạo đổi sang người khác đủ điều kiện | Cho phép. *ĐNNK/PNK: ứng viên theo Chi nhánh (§I).* |
| E09 | Gửi duyệt chọn người duyệt không đủ quyền (hoặc không có kho tương ứng) | Backend chặn. *ĐNNK/PNK: không thuộc nhóm tại Chi nhánh của kho (§I).* |
| E10 | Không có người duyệt mặc định, có nhiều người hợp lệ | Bắt buộc người tạo chọn |
| E11 | PM tự xác nhận Product cho dòng HĐ | ~~Chặn — chỉ Sales~~ Gỡ tại OA6.3a (D01) |
| E12 | Người dùng mở chứng từ không đủ quyền thao tác | Thấy lý do rõ ràng trên UI |
| E13 | Người có quyền duyệt nhưng không phải người được giao duyệt chứng từ | Không thấy trong "Chờ tôi duyệt", không nhận thông báo, Duyệt bị chặn |
| E14 | Sửa tên dịch (`en`) của Product đã được dùng | Chặn |
| E15 | Hủy PO Hoàn tất khi còn GRR chưa Hủy | Chặn |
| E16 | Tải lên file đính kèm | Lưu file ở storage backend, metadata trong DB |

## I. Nhập kho theo Common (INV1)

Căn cứ: 03 BRANCH-001, §1e, §2a–§2c, §5a; 04 §Quyền ĐNNK và PNK; ADR-0019. Các ca B01–B26 giữ hiệu lực trừ ghi chú INV1. Mọi ca chạy trên PostgreSQL Test; ca đồng thời dùng hai kết nối thật.

### I.1 Chi nhánh và kho
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-BR-01 | Tạo Chi nhánh mã trùng (khác hoa thường) | Chặn, lỗi theo trường |
| I-BR-02 | Tạo/sửa kho không chọn Chi nhánh, hoặc chọn Chi nhánh Inactive | Chặn |
| I-BR-03 | Ngừng Chi nhánh | Kho, cấu hình ứng viên và chứng từ cũ vẫn hiển thị tên Chi nhánh; Chi nhánh không còn trong picker kho và cấu hình ứng viên |
| I-BR-04 | Xóa Chi nhánh | Không có thao tác xóa; API/DB chặn |
| I-BR-05 | Người thiếu `BRANCH.*` mở danh mục hoặc gọi API | 403; UI ẩn thao tác |
| I-BR-06 | Ngừng Chi nhánh còn kho Active (UI và API trực tiếp) | Chặn, lỗi nêu kho còn Active |
| I-BR-07 | Đổi Chi nhánh của kho chưa từng dùng trên chứng từ | Cho phép |
| I-BR-08 | Đổi Chi nhánh của kho đã có ĐNNK Đã hủy (hoặc bất kỳ chứng từ kho nào, mọi trạng thái) | Chặn ở backend; UI hiện trường bị khóa kèm lý do |
| I-BR-09 | Ngừng Chi nhánh đồng thời với kích hoạt kho thuộc Chi nhánh | Tuần tự hóa; không để Chi nhánh Inactive có kho Active |
| I-BR-10 | Chứng từ nhập kho: chọn Chi nhánh độc lập | Không có trường; Chi nhánh suy ra từ kho |
| I-BR-11 | Người chỉ có `WAREHOUSE.CREATE`/`UPDATE` gọi API tra cứu Chi nhánh | Chỉ Chi nhánh Active với `id`, `code`, `name`; không `activeOnly` → 403; `includeId` chỉ trả Chi nhánh đang được kho tham chiếu |
| I-BR-12 | Tạo, sửa, đổi/gán lần đầu Chi nhánh, ngừng, kích hoạt kho | Lịch sử hoạt động Kho ghi người, thời điểm, hành động, trước/sau (Chi nhánh cũ → mới); không đổi gì thì không ghi; xem cần `WAREHOUSE.VIEW` |
| I-BR-13 | Tạo ĐNNK trên kho chưa gán Chi nhánh | Chặn `WAREHOUSE_BRANCH_REQUIRED` |
| I-BR-14 | Kích hoạt kho thuộc Chi nhánh Inactive | UI chặn trước khi xác nhận, nêu nguyên nhân; kho đã khóa Chi nhánh không gợi ý đổi Chi nhánh; backend vẫn chặn |

### I.2 Ứng viên theo Chi nhánh
*INV2.2* kiểm cấu hình và ứng viên nhóm: I-CD-01, 02, 04 (lý do loại chung), 07, 08, 09, 11 và I-BR-03 phần cấu hình ([runbook §6](runbooks/inv2.2-branch-workflow-candidates.md#6-test-evidence)). I-CD-03, 05, 06, 10 kiểm trên chứng từ ở INV2.6/2.7.

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-CD-01 | Cấu hình `GRR_APPROVE` cho Chi nhánh HCM gồm User A | ĐNNK kho thuộc HCM: A là ứng viên (nếu đủ quyền/scope); kho thuộc HN: A không là ứng viên |
| I-CD-02 | Cùng User là thành viên tại hai Chi nhánh | Là ứng viên ở cả hai |
| I-CD-03 | Chi nhánh chưa cấu hình hoặc mọi thành viên thiếu permission/scope/inactive | Không có ứng viên; Gửi bị chặn `WORKFLOW_NO_ELIGIBLE_CANDIDATE`; không fallback |
| I-CD-04 | Thành viên là Role; User của Role bị ngừng tài khoản | User không còn là ứng viên; lý do loại hiển thị |
| I-CD-05 | Thành viên nhóm nhưng thiếu `GRR.VIEW` scope khớp chứng từ | Không là ứng viên trên chứng từ đó |
| I-CD-06 | Admin đổi cấu hình khi ĐNNK đang Chờ duyệt | Phân công giữ nguyên; người được giao mất eligibility không Duyệt được, xử lý qua Thu hồi/Chuyển giao |
| I-CD-07 | Regression nhóm PR/PO sau migration | Danh sách, thành viên, ứng viên, phân công PR/PO không đổi |
| I-CD-08 | Hai Admin lưu cùng nhóm với version cũ | Một thành công, một 409 |
| I-CD-09 | HCM cấu hình `GR_APPROVE` = Kế toán trưởng, HN = COO | Ứng viên duyệt PNK theo Chi nhánh của kho; không có điều kiện role trong code |
| I-CD-10 | Lưu Nháp ĐNNK/PNK khi Chi nhánh chưa có ứng viên | Lưu được; Gửi bị chặn |
| I-CD-11 | Ứng viên là thành viên nhóm nhưng thiếu permission | Không là ứng viên; là thành viên nhóm không tự cấp quyền |

### I.3 Authorization và nguồn
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-AU-01 | Có `GRR.CREATE`, không đọc được PO X; gọi API dòng PO khả dụng của X | 404, không lộ dòng PO |
| I-AU-02 | Như I-AU-01 nhưng gọi tạo ĐNNK từ PO X | 404, không tạo |
| I-AU-03 | List PO lọc `eligibleFor=GRR` (I-GRR-18) | Chỉ PO đọc được; có tìm kiếm/lọc và phân trang server |
| I-AU-04 | Có `GR.CREATE`, không đọc được ĐNNK Y; tạo PNK từ Y | 404, không tạo |
| I-AU-05 | Người lập không thuộc kho/Chi nhánh, đủ quyền và scope | Tạo, Gửi được |
| I-AU-06 | Người tạo bị gỡ `GRR.VIEW` scope CREATOR | Không còn thấy ĐNNK của mình (không đọc ngầm) |
| I-AU-07 | Người có `GRR.VIEW` scope W, chứng từ ở kho không được cấp | Không thấy trong danh sách; chi tiết 403 (I-REF-02) |
| I-AU-08 | Danh sách, chi tiết, hồ sơ, ghi chú, lịch sử, file ĐNNK/PNK | Cùng kết quả quyền đọc |
| I-AU-09 | Có VIEW nhưng không là người được giao; gọi Duyệt/Xem xét | 403 |
| I-AU-10 | Scope ALL/CREATOR/ASSIGNED/WAREHOUSE riêng lẻ và kết hợp (W + G) trên danh sách và chi tiết ĐNNK/PNK | Đúng tập chứng từ theo từng scope; ngoài scope 404 |
| I-AU-11 | ASSIGNED: người đã Xem xét PNK ở vòng trước (đã Thu hồi) | Vẫn đọc được theo PO4 Refinement; không thao tác được |
| I-AU-12 | Bộ quyền mặc định 04 (Mua hàng, `WAREHOUSE_STAFF`, `WAREHOUSE_MANAGER`, `CHIEF_ACCOUNTANT`, `COO`, ADMIN) trên seed sạch | Mỗi role làm trọn nghiệp vụ của mình (lập ĐNNK/PNK, khai báo, duyệt, xem xét, duyệt cuối) và không hơn |
| I-AU-13 | Role tùy chỉnh được Admin cấp `GR.APPROVE` + `GR.VIEW` G, thêm vào nhóm `GR_APPROVE` | Duyệt được; không sửa code |
| I-AU-14 | Kế toán trưởng mở PNK được giao | Đọc được PNK; ĐNNK nguồn chỉ hiện mã + trạng thái nếu không có `GRR.VIEW` |
| I-AU-15 | Gọi API tạo ĐNNK/PNK bỏ qua UI với nguồn ngoài scope; gọi API dòng nguồn | 404, không lộ dữ liệu, không tạo |

### I.4 ĐNNK
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-GRR-01 | Tạo ĐNNK không chọn kho | Chặn |
| I-GRR-02 | Gửi duyệt chưa chọn người duyệt | Chặn |
| I-GRR-03 | Đổi kho sang Chi nhánh khác sau khi đã chọn người duyệt | Lựa chọn không hợp lệ bị loại khỏi form và bị backend từ chối khi lưu/Gửi |
| I-GRR-04 | Happy path: Gửi → người duyệt nhận thông báo và task → Duyệt | Đã duyệt; người tạo nhận thông báo; lịch sử ghi đủ |
| I-GRR-05 | Từ chối có lý do; sửa; Gửi lại | Vòng mới; lịch sử vòng cũ giữ nguyên |
| I-GRR-06 | Thu hồi Chờ duyệt; Chuyển giao Chờ duyệt cho ứng viên hợp lệ khác | Theo Common Workflow của PO |
| I-GRR-07 | Hai ĐNNK cùng dòng PO tạo/lưu/Gửi/Duyệt đồng thời, tổng vượt PO | Chỉ một thành công; không vượt PO (khóa dòng PO) |
| I-GRR-10 | Dòng PO 10; lưu ĐNNK Nháp A = 6; tạo ĐNNK B = 5 | B bị chặn; khả dụng hiển thị 4 |
| I-GRR-11 | A Nháp 6 → Gửi → Bị từ chối; tạo B = 5 | Vẫn chặn (Bị từ chối vẫn giữ) |
| I-GRR-DESC-01 | Tạo ĐNNK từ PO, mở Create PNK từ ĐNNK có Diễn giải | Diễn giải trống, không kế thừa chứng từ nguồn (INB-DESC-01) |
| I-GRR-DESC-02 | Lưu/sửa Diễn giải ĐNNK và PNK ở Nháp; xem lại ở View | Lưu thành công, hiển thị nhiều dòng chỉ đọc; chứng từ cũ (null) mở bình thường |
| I-GRR-DESC-03 | Gửi Diễn giải 1.001 ký tự | Bị từ chối (400); 1.000 ký tự được lưu |
| I-GRR-12 | A Chờ duyệt → Thu hồi về Nháp | Vẫn giữ 6 |
| I-GRR-13 | Sửa A từ 6 xuống 2 | Giải phóng 4; khả dụng 8 |
| I-GRR-14 | Hủy A | Giải phóng toàn bộ |
| I-GRR-15 | Sửa A (đang giữ 6) lên 10 khi không ĐNNK khác | Cho phép (khả dụng 4 + 6 của chính A); không tính trùng |
| I-GRR-16 | Picker dòng PO và API khả dụng | Hiển thị/giới hạn theo Còn được lập ĐNNK; PO chưa `DONE` không xuất hiện |
| I-GRR-17 | ĐNNK giữ số lượng | Không phát sinh tồn kho |
| I-GRR-18 | Danh sách ĐNNK → Tạo ĐNNK (INV2.7: List PO) | Mở List PO với bộ lọc "Đủ điều kiện tạo ĐNNK" hiển thị, bỏ được: chỉ PO `DONE` đọc được và còn Còn được lập; tìm kiếm/lọc/phân trang server; menu dòng có Tạo ĐNNK khi `canCreateGrr`, kể cả khi bỏ lọc. Nút Tạo ĐNNK ẩn khi thiếu `GRR.CREATE` hoặc `PO.VIEW`. Không còn route/endpoint Source Page |
| I-GRR-19 | Action Tạo ĐNNK tại dòng PO | Mở màn Create ĐNNK riêng, PO nguồn cố định; grid kế thừa dòng PO còn được lập, số lượng mặc định bằng Còn được lập, giảm được, vượt bị chặn, bỏ được dòng; kho nhập chọn tại header màn Create; Lưu tạo ĐNNK Nháp. Mở URL Create với PO không đọc được → 404 |
| I-GRR-20 | PO hết Còn được lập hoặc bị Thu hồi khỏi `DONE` giữa lúc mở màn Create và Lưu | Không còn trong List PO lọc đủ điều kiện, không còn action Tạo ĐNNK; Lưu bị backend chặn, giữ dữ liệu đang nhập kèm thông báo |
| I-LST-01 | Menu dòng List PO/ĐNNK (COMMON-ROW-ACTION-001) | Cột Thao tác cuối, 72px, sticky phải, luôn có Xem chi tiết đầu; nhóm Tạo kế tiếp, nhóm Thu hồi/Hủy (Hủy màu cảnh báo); chỉ action khả dụng; không divider thừa; bàn phím mở/đóng được; click menu không mở dòng |
| I-LST-02 | Cờ List khớp Detail | `canRecall`/`canCancel` (và `canCreateGrr`/`canCreateGr`) của dòng bằng cờ Detail/điều kiện tạo cho cùng người dùng và chứng từ; không N+1 |
| I-LST-03 | Thu hồi/Hủy từ List | Dialog như Detail, lý do bắt buộc; chứng từ đổi sau khi tải List → 409, thông báo, làm mới List, không tự thử lại; bấm lặp không gửi hai lần; URL/lọc/trang giữ nguyên |
| I-LST-04 | URL history List PO/ĐNNK/PNK | Đổi lọc/trang/áp dụng tìm kiếm tạo mục lịch sử; Back/Forward khôi phục đúng; không mục theo từng ký tự; refresh giữ trạng thái |
| I-GRR-08 | Hồ sơ theo cấu hình + bổ sung lưu cùng ĐNNK; lỗi bất kỳ | Rollback toàn bộ, không còn file tạm được liên kết |
| I-GRR-09 | Người tạo tự chọn mình làm người duyệt | Không có trong danh sách; backend chặn |

### I.5 PNK hai bước và khai báo chi tiết
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-GR-01 | Tạo PNK | Kế thừa đủ dòng, số lượng, kho; không thêm/xóa dòng, sửa số lượng hay kho (UI và API) |
| I-GR-02 | Tạo PNK thứ hai cho ĐNNK đã có PNK chưa Hủy, kể cả đồng thời | Chặn; chỉ một PNK |
| I-GR-02a | List PNK → Tạo PNK (INV2.7) | Mở List ĐNNK lọc "Đủ điều kiện tạo PNK" (bỏ được), có bộ lọc Loại mua hàng; menu dòng có Tạo PNK khi `canCreateGr`, mở form Tạo PNK (GR-CREATE-01): mở form chỉ đọc (không cấp số chứng từ, không ghi DB) hoặc Hủy bỏ không tạo PNK; Lưu → PNK Nháp; Gửi xem xét → PNK Chờ xem xét trong một giao dịch, lỗi Gửi không để lại PNK; tạo trùng hoặc ĐNNK hết điều kiện → error state có nút về List ĐNNK. Nút Tạo PNK ẩn khi thiếu `GR.CREATE` hoặc `GRR.VIEW` |
| I-GR-03 | Gửi xem xét thiếu người xem xét hoặc người duyệt | Chặn |
| I-GR-04 | Gửi xem xét khi chi tiết chưa đủ | Cho phép; UI cảnh báo và đánh dấu từng dòng thiếu |
| I-GR-05 | Người xem xét bổ sung đủ chi tiết hợp lệ rồi bấm Xem xét | Chi tiết được lưu và trạng thái Chờ duyệt trong một transaction; lịch sử có trước/sau và hành động Xem xét; người duyệt nhận thông báo |
| I-GR-06 | Xem xét khi còn thiếu SN, SN trùng trong PNK, hoặc SN đã nhập kho | Không lưu gì, giữ Chờ xem xét; lỗi theo dòng; UI giữ dữ liệu đang nhập |
| I-GR-07 | Người không được giao xem xét (kể cả người tạo, người có `GR.DECLARE_DETAILS`) sửa chi tiết ở Chờ xem xét | 403 |
| I-GR-20 | Nhân viên kho có `GR.DECLARE_DETAILS`, `GR.VIEW` W, kho được gán: sửa chi tiết PNK Nháp/Bị từ chối của người khác | Cho phép chỉ chi tiết; sửa thông tin chung/dòng/số lượng, Gửi/Thu hồi/Hủy → 403 |
| I-GR-21 | Như I-GR-20 nhưng kho không thuộc `user_warehouses` hoặc thiếu `GR.VIEW` | 404/403; không sửa |
| I-GR-22 | Cùng một người được chọn làm người xem xét và người duyệt | Cho phép; phải thực hiện cả Xem xét và Duyệt, không bỏ bước; eligibility kiểm ở từng bước |
| I-GR-08 | Người xem xét gửi kèm thay đổi số lượng, dòng, mã hàng, kho, nguồn hoặc thông tin chung | Chặn; không thay đổi |
| I-GR-09 | Xem xét với `version`/vòng cũ (người tạo vừa Thu hồi) | 409; không lưu, không chuyển |
| I-GR-10 | Rời trang khi có thay đổi chưa lưu ở Nháp hoặc Chờ xem xét | Hộp xác nhận |
| I-GR-11 | Ở Chờ duyệt sửa chi tiết | Chặn |
| I-GR-12 | Duyệt cuối; SN đã được PNK khác nhập trong lúc chờ | Chặn Duyệt nguyên chứng từ, giữ Chờ duyệt, không ghi tồn |
| I-GR-13 | Duyệt cuối hợp lệ | Tồn, lô (dòng PR, HĐ, Sales), SN, tiến độ PO ghi một lần trong một transaction |
| I-GR-14 | Lỗi bất kỳ trong transaction Duyệt cuối | Không có tồn, lô, SN, tiến độ nào được ghi |
| I-GR-15 | Từ chối ở bước Xem xét và ở bước Duyệt | Bị từ chối; người tạo nhận thông báo kèm lý do |
| I-GR-16 | Thu hồi từ Chờ xem xét và từ Chờ duyệt; Gửi lại | Về Nháp; vòng mới chạy lại cả Xem xét và Duyệt |
| I-GR-17 | Thu hồi PNK Đã duyệt | Theo B16–B26; lịch sử Duyệt/Thu hồi/Duyệt lại trên PNK |
| I-GR-18 | Người tạo tự chọn mình làm người xem xét hoặc duyệt | Chặn |
| I-GR-19 | Hai lần bấm Xem xét/Duyệt đồng thời | Chỉ một thành công; không ghi trùng |

### I.6 Số lượng (QTY-001)
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-QT-01 | Nhập 1,5 cho hàng SN ở PR (mã chính), PO, ĐNNK, ĐNXK, PXK | Chặn với lỗi rõ ràng; không làm tròn |
| I-QT-02 | Nhập 10,25 cho hàng không SN trên toàn chuỗi PR → PXK | Lưu, nhập kho, giữ chỗ và xuất đúng 10,25 |
| I-QT-03 | Nhập 10,255; SQL trực tiếp 1,255 / 0,001 / 2,999 (BA01) | Chặn ở frontend và backend; DB từ chối khi gọi trực tiếp, không làm tròn hay cắt |
| I-QT-04 | Hiển thị 10,50 | Hiển thị 10,5 |
| I-QT-05 | Migration gặp dữ liệu có 3 chữ số thập phân, dòng vượt 999.999.999,99 hoặc hàng SN có số lẻ | Dừng, liệt kê bản ghi; không sửa dữ liệu |
| I-QT-06 | Dòng HĐ 1,255 | Chặn (tối đa 2 chữ số) |
| I-QT-07 | Dòng mã tạm 2,5; xác định mã chính có SN tại PR/PO/ĐNNK | Chặn thao tác xác định mã, giải thích lý do; mã không SN → cho phép |
| I-QT-08 | PXK hàng không SN 2,25 | Cho phép (bỏ giới hạn số nguyên cũ); workflow xuất kho không đổi |
| I-QT-09 | Biên BA02 trên dòng chứng từ: 0,01; 999.999.999,99; SN 1 và 999.999.999; 1.000.000.000; 0; số âm; 999.999.999,999 | Biên hợp lệ lưu đúng; ngoài biên bị chặn ở frontend, backend và DB; số dư/tổng hợp không bị giới hạn tối đa |

### I.7 Tiến độ PO, tồn kho, truy vết
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-PG-01 | Dòng PO 10; ĐNNK A 4 Đã duyệt có PNK Đã duyệt; ĐNNK B 3 Chờ duyệt; ĐNNK C 2 Nháp | Đặt 10, Đã nhập 4, Đang giữ chưa nhập 5, Còn được lập 1 (không double-count) |
| I-PG-02 | Thu hồi PNK của A | Đã nhập 0, Đang giữ chưa nhập 9, Còn được lập 1 |
| I-PG-04 | Tình trạng nhập kho theo dòng và toàn PO (03 CT12) | Dòng: Chưa nhập / Nhập một phần / Đã nhập đủ theo Đã nhập kho; PO tổng hợp từ các dòng. ĐNNK Nháp/Chờ duyệt/Đã duyệt không đổi tình trạng; Thu hồi PNK làm tình trạng lùi lại |
| I-PG-05 | Lọc PO List theo Tình trạng nhập kho | Lọc phía server, tổng số và phân trang đúng |
| I-REF-01 | Mã chứng từ tham chiếu HĐ/PR/PO/ĐNNK/PNK | Luôn là link khi có nguồn, kể cả khi người xem không đọc được nguồn; "—" chỉ khi không có nguồn |
| I-REF-02 | Mở link tới chứng từ không có VIEW hoặc ngoài scope | 403, không lộ dữ liệu chi tiết |
| I-PG-03 | Danh sách ĐNNK/PNK liên quan trên tab Nhập kho của PO; PNK hiện hành trên Thông tin chung của ĐNNK (tham chiếu, I-REF-01) | Chỉ chứng từ người xem đọc được; không có quyền đọc loại chứng từ nào thì ẩn nhóm đó, không hiện "chưa có". PNK không đọc được vẫn chặn Thu hồi/Hủy ĐNNK |
| I-INV-01 | Tồn và lô có GI Chờ duyệt giữ chỗ | Hiển thị riêng thực tế, giữ chỗ, khả dụng |
| I-INV-02 | Lịch sử giao dịch sau Thu hồi PNK | Không còn giao dịch của lần duyệt đã thu hồi; lịch sử PNK ghi Thu hồi. Dữ liệu kiểm và các ca Kho + PN, lô, PXK, phân quyền tại [runbook INV3.2](runbooks/inv3.2-inventory-transactions.md#ba-uat-trên-test) |
| I-INV-03 | Tra SN trong kho, đang giữ, đã xuất; SN ở kho không được xem | Đúng trạng thái; SN ngoài quyền không được tiết lộ |
| I-INV-04 | Người thiếu `INVENTORY.VIEW` tra SN | 403; không có quyền `SN_HISTORY.VIEW` riêng |
| I-TR-01 | Một dòng PR có 2 dòng PO, 3 ĐNNK, 2 PNK | Luồng phân nhánh đúng theo liên kết dòng; số dự kiến/đang xử lý/thực tế đúng |
| I-TR-02 | Hai dòng PR cùng Product | Hai luồng độc lập, không trộn theo Product |
| I-TR-03 | Người xử lý trên nút | Lấy từ lịch sử thực tế; đổi cấu hình ứng viên không đổi hiển thị |
| I-TR-04 | Người xem không đọc được một PO trong luồng | Nút PO chỉ có mã + trạng thái; API không trả ID, số lượng, người xử lý, SN, hồ sơ, ghi chú; không mở được |
| I-TR-06 | Người không đọc được dòng PR gốc gọi API truy vết trực tiếp | 404 |
| I-TR-05 | Mở truy vết từ dòng PR, dòng PO, PNK, lô, SN | Cùng một luồng gốc dòng PR |

### I.8 Hồ sơ mặc định và migration
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-DP-01 | Seed Dev/Test sạch | SALES, PM có `PR.DOSSIER_MANAGE` C; PURCHASING có `PO.DOSSIER_MANAGE` C; role mặc định tạo ĐNNK/PNK có `GRR/GR.DOSSIER_MANAGE` C |
| I-DP-02 | Người tạo PR quản lý hồ sơ PR của mình; không quản lý PR người khác | Đúng |
| I-DP-03 | Role đã được Admin tùy chỉnh trước khi chạy migration | Grant tùy chỉnh không bị ghi đè hay xóa; chỉ thêm grant CREATOR thiếu cho role mặc định có CREATE |
| I-DP-04 | Role tùy chỉnh có `PR.CREATE` | Migration không tự cấp `PR.DOSSIER_MANAGE` |
| I-DP-05 | Public Demo tải hồ sơ khi đủ quyền | Cho phép trong giới hạn bảo vệ hiện có |
| I-MG-01 | Migration khi còn kho chưa có dữ liệu gán Chi nhánh | Dừng, liệt kê kho; không đoán theo tên |
| I-MG-02 | Up → down → up trên bản sao dữ liệu | Không mất dữ liệu; số liệu đối soát tồn (`RECONCILE_SQL`) không đổi |
| I-MG-03 | Preflight thấy có ĐNNK/PNK trên môi trường đích (trái giả định INV-Q10) | Dừng, báo cáo; không tự chuyển trạng thái/chọn người xử lý |
| I-MG-04 | Sau migration | HĐ, PR, PO, tồn, lô, SN giữ nguyên số liệu |
| I-RG-01 | Regression PR/PO/Common Document/Common Workflow/Public Demo sau INV2 | Bộ test hiện có pass; hành vi không đổi |

### I.9 Quyền xem giá và loại mua hàng (BA chốt INV2.6a)
Nguồn: 03 §1f, §1g; 04 §Quyền xem giá; ADR-0020. Checkpoint: INV2.6b (PR, PO), INV2.6d (ĐNNK), INV2.7 (PNK), INV3 (Inventory).

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-PRC-01 | Người có `PO.VIEW` + scope, không `PO.VIEW_PRICE`: List, View PO, API trực tiếp | Không có cột/trường đơn giá, thuế suất, tỷ giá, thành tiền, tổng trong response (không chỉ ẩn UI); số lượng, NCC, loại mua hàng vẫn hiển thị; **tiền tệ không có** trong response và UI (PRICE-AUTH-04, BA01) |
| I-PRC-02 | Như I-PRC-01: gọi List với `sort`/`filter`/`q` theo trường giá (gồm `sort=currencyCode` của List PR) | Bị từ chối (400); kết quả không cho suy ra giá |
| I-PRC-03 | Có `PO.VIEW_PRICE` nhưng PO ngoài scope `PO.VIEW` | 403 (I-REF-02); `VIEW_PRICE` không mở quyền đọc |
| I-PRC-04 | Có `PO.VIEW_PRICE`, không `PR.VIEW_PRICE`/`PR.VIEW`: mở PO | Thấy giá PO và đơn giá PR đã duyệt trên dòng PO (PQ04); không mở được PR nguồn, không thấy dữ liệu PR khác |
| I-PRC-05 | Role Management: lưu role có `PR.CREATE` thiếu `PR.VIEW_PRICE` (tương tự `PO.CREATE`/`PO.VIEW_PRICE`) | Từ chối `PERMISSION_DEPENDENCY_MISSING`, không lưu; `GRR.CREATE`/`GR.CREATE` không cần `VIEW_PRICE` |
| I-PRC-06 | Role nắm `PO.CREATE` thiếu `PO.VIEW_PRICE` (dữ liệu trước kiểm tra) tạo/sửa PO; Gửi duyệt/Thu hồi/ghi chú/hồ sơ (PRICE-AUTH-09a) | Tạo/sửa: 403, không ghi gì. Workflow, ghi chú, hồ sơ: thành công, response không có trường giá |
| I-PRC-07 | Người lập PO sửa số lượng, request không có trường giá | Giá đã lưu giữ nguyên; thành tiền/thuế/tổng tính lại |
| I-PRC-08 | Người duyệt PO không có `PO.VIEW_PRICE` | Xem PO không có giá; Duyệt/Từ chối như hiện hành |
| I-PRC-09 | Activity History PR/PO mọi `action` (SUBMIT, APPROVE, REJECT, RECALL, CANCEL, EDIT, REASSIGN, CHANGE_PRODUCT, CONFIRM_ORDER) | Giữ mức ghi nhận hiện tại; metadata không chứa khóa giá (regression theo audit runbook §3.1) |
| I-PRC-10 | Dữ liệu kế thừa: nhu cầu mua, picker dòng PO khi lập ĐNNK, giá PO trên ĐNNK, tài chính ĐNNK trên PNK | Trường giá theo `VIEW_PRICE` của chứng từ đích; không mở chứng từ nguồn |
| I-PRC-11 | Seed sạch và migration INV2.6b | Role mặc định có `VIEW_PRICE` theo 04; ADMIN có toàn bộ; không có `SALES_CONTRACT.VIEW_PRICE`; mọi role (kể cả tùy chỉnh) đang nắm `PR.CREATE`/`PO.CREATE` có `PR.VIEW_PRICE`/`PO.VIEW_PRICE`; chạy lại migration không đổi gì (idempotent); Data Scope không đổi; có báo cáo role được bổ sung; không thu hồi grant |
| I-PRC-12 | Admin cấp `PO.VIEW_PRICE` cho role tùy chỉnh (ví dụ `DIRECTOR`) qua Role Management | Có hiệu lực không cần sửa code; hiển thị "Không yêu cầu phạm vi dữ liệu" |
| I-PRC-13 | `VIEW_PRICE` cấp nhưng thiếu VIEW tương ứng (ví dụ Kế toán trưởng với PR) | Không đọc được chứng từ; không lỗi |
| I-PRC-14 | Public Demo theo từng role demo | Giá hiển thị đúng grant role; không lỗi trang khi thiếu giá |
| I-PRC-15 | In/Export (khi có) và Traceability (INV3) | Áp cùng quy tắc; không có đường phụ lộ giá |
| I-PRC-16 | Có `VIEW_PRICE` nhưng gửi trường tài chính không được sửa ở trạng thái/bước đó (ví dụ đơn giá trên ĐNNK, thuế NK trên PNK) | Từ chối 400, không ghi gì; không bỏ qua âm thầm |
| I-PRC-17 | UI chi tiết/List khi không có `VIEW_PRICE` | Không có vùng tài chính, cột, label, tổng, filter/sort giá; layout cân lại, không khoảng trống (COMMON-PRICE-001) |
| I-PT-01 | Tạo PO mới | Loại mua hàng mặc định Trong nước |
| I-PT-02 | Đổi loại mua hàng PO Nháp/Bị từ chối; PO Chờ duyệt/Chờ xác nhận/Hoàn tất | Nháp/Bị từ chối: được, ghi lịch sử. Trạng thái khác: không sửa được |
| I-PT-03 | Một PR phân bổ sang PO Trong nước và PO Nhập khẩu | Cho phép; hạn mức PR không đổi |
| I-PT-04 | ĐNNK/PNK từ PO Nhập khẩu; request cố đổi loại mua hàng | Kế thừa Nhập khẩu; trường không được nhận |
| I-PT-05 | Migration trên dữ liệu PO hiện hữu | Mọi PO = Trong nước; số liệu tài chính, version, lịch sử không đổi; preflight/rollback theo runbook INV2.6a §7 |

### I.10 Tài chính và hồ sơ nhập khẩu ĐNNK (BA chốt INV2.6a)
Nguồn: 03 §2d. Checkpoint: INV2.6d (ĐNNK), INV2.7 (PNK kế thừa).

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-GRF-01 | ĐNNK từ PO Trong nước | Đơn giá, tiền tệ, tỷ giá kế thừa PO, không sửa; thuế suất dòng mặc định = PO, người có quyền sửa được; PO không đổi |
| I-GRF-02 | ĐNNK Nhập khẩu mới | Tỷ giá mặc định = tỷ giá PO; thuế NK dòng và thuế GTGT NK header = chưa khai báo (null), không tự điền 0 |
| I-GRF-03 | Người lập có `GRR.VIEW_PRICE` nhập tỷ giá, thuế NK 0 cho một dòng, thuế GTGT NK | Lưu; 0 hiển thị "0", khác "chưa khai báo"; quy đổi VND làm tròn theo dòng rồi cộng; giá trị nhập hàng tham khảo = quy đổi + thuế NK; tổng gồm thuế = + thuế GTGT NK |
| I-GRF-04 | Người lập không có `GRR.VIEW_PRICE` lập, sửa số lượng, Gửi duyệt ĐNNK | Được; không thấy giá; dữ liệu PO được kế thừa; request chứa trường tài chính → 403 |
| I-GRF-05 | Người duyệt có `GRR.VIEW_PRICE` Duyệt ĐNNK chưa đủ tài chính, kèm trường cho phép | Lưu tài chính và Đã duyệt trong một transaction; lịch sử ghi hành động Duyệt, không ghi giá trị trước/sau |
| I-GRF-06 | Như I-GRF-05 nhưng dữ liệu không hợp lệ (âm, quá precision) hoặc version cũ | Không lưu gì, không đổi trạng thái; giữ dữ liệu đang nhập |
| I-GRF-07 | Người duyệt không có `GRR.VIEW_PRICE`, tài chính đầy đủ | Duyệt được; không thấy giá |
| I-GRF-08 | Người duyệt không có `GRR.VIEW_PRICE`, tài chính chưa đầy đủ | Duyệt bị chặn với lỗi không lộ giá trị/trường thiếu; Từ chối được |
| I-GRF-09 | Từ chối khi người duyệt đã nhập tài chính trên form | Tài chính đang nhập không được lưu |
| I-GRF-10 | ĐNNK Đã duyệt | Luôn đầy đủ tài chính (`DOMESTIC`: mọi dòng có thuế suất; `IMPORT`: GRR-FIN-06) |
| I-GRF-11 | Sai tài chính sau duyệt, chưa có PNK chưa Hủy | Thu hồi → sửa → Gửi lại; có PNK chưa Hủy → chặn (GRR-WF-04) |
| I-GRF-12 | Gửi duyệt ĐNNK Trong nước thiếu số/ký hiệu/ngày hóa đơn VAT | Chặn, lỗi theo trường; lưu Nháp vẫn được |
| I-GRF-13 | Gửi duyệt ĐNNK Nhập khẩu thiếu hóa đơn thương mại; có tờ khai thiếu số/ngày/mã loại hình; không có tờ khai thiếu lý do | Chặn tương ứng; mặc định Có tờ khai |
| I-GRF-14 | Hai hóa đơn cho một PO | Lập hai ĐNNK trong phạm vi Còn được lập; mỗi ĐNNK một hóa đơn |
| I-GRF-15 | PNK từ ĐNNK Đã duyệt | Kế thừa loại, tỷ giá, thuế, giá trị, hóa đơn, tờ khai; chỉ đọc mọi bước; giá theo `GR.VIEW_PRICE` |
| I-GRF-16 | ĐNNK Nhập khẩu đã khai thuế: đổi số lượng dòng A | Thuế NK dòng A = null, dòng khác giữ; thuế GTGT NK header = null |
| I-GRF-17 | Regression ĐNNK INV2.6c (luồng tạo, giữ số lượng, ứng viên Chi nhánh, Common Document) | Không đổi |
| I-GRF-18 | ĐNNK Nhập khẩu đã khai thuế: thêm hoặc bỏ dòng | Thuế GTGT NK header = null; thuế NK các dòng còn lại giữ |
| I-GRF-19 | ĐNNK Nhập khẩu đã khai thuế: đổi tỷ giá | Mọi thuế NK dòng và thuế GTGT NK header = null |
| I-GRF-20 | I-GRF-16/18 do người không có `GRR.VIEW_PRICE` thực hiện | Backend vẫn reset; người đó không thấy giá trị; UI cảnh báo chung trước khi lưu |
| I-GRF-21 | Người đọc ĐNNK không có `GRR.VIEW_PRICE` | Thấy trạng thái Tài chính đầy đủ/chưa đầy đủ; không thấy giá trị hay trường thiếu; không có cột lưu trạng thái trong DB |
| I-GRF-22 | Người duyệt được giao có `GRR.VIEW_PRICE` sửa thuế suất GTGT dòng ĐNNK Trong nước khi Duyệt (BA xác nhận) | Lưu cùng Đã duyệt trong một transaction; PO không đổi |
| I-GRF-23 | Người có `GRR.VIEW` không có `GRR.VIEW_PRICE` xem hóa đơn, tờ khai, loại mua hàng, lý do không có tờ khai | Hiển thị đầy đủ (dữ liệu nghiệp vụ, PQ05) |

### I.11 Giá trị tồn kho tham khảo (BA chốt INV2.6a, triển khai INV3)
Nguồn: 03 §5a INV-FIN. Không phải giá vốn kế toán.

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| I-IVF-01 | Lô từ dòng ĐNNK Nhập khẩu (USD, tỷ giá, thuế NK) | Đơn giá nhập kho tham khảo = (quy đổi VND + thuế NK dòng) / số lượng dòng ĐNNK (= số lượng dòng PNK, GR-01); không gồm VAT; không làm tròn sớm |
| I-IVF-02 | Cùng Product, hai lô từ hai ĐNNK khác giá/tỷ giá | Mỗi lô giá riêng; giá trị tồn = Σ (tồn lô × đơn giá lô) |
| I-IVF-03 | Chi tiết lô có `INVENTORY.VIEW_PRICE` | Đơn giá nguyên tệ, tỷ giá, đơn giá nhập kho VND; tổng hợp bằng VND |
| I-IVF-04 | Người có `INVENTORY.VIEW` không có `INVENTORY.VIEW_PRICE`; hoặc kho ngoài `INVENTORY.VIEW` | Không có trường giá / không thấy lô |
| I-IVF-05 | Thu hồi PNK đã tạo lô | Lô và giá trị biến mất khỏi tồn; lịch sử thu hồi ở Activity History chứng từ; không có bản ghi đảo |
| I-IVF-06 | Grant mặc định `INVENTORY.VIEW_PRICE` | ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; không cấp `WAREHOUSE_STAFF` |

## J. Xuất kho theo Common và Nhóm kho (INV5.1)

Quy tắc: 03 WH-GROUP-001…003, §3 OUT-GIR, §3b OUT-INV, §4 OUT-GI, §10.3; 04 §Quyền ĐNXK và PXK; 02 §B.5. Ví dụ chung: Nhóm kho dự án DA gồm HCM, HN; kho DN thuộc nhóm khác.

### J.1 Nhóm kho và lifecycle

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-WG-01 | Tạo Nhóm kho trùng mã (khác hoa thường) | Chặn |
| J-WG-02 | Đổi tên Nhóm kho | Cho phép; lịch sử ghi nhận |
| J-WG-03 | Gán Nhóm kho lần đầu cho kho legacy đã có chứng từ | Cho phép |
| J-WG-04 | Đổi Nhóm kho của kho đã có ĐNNK/PNK/PXK (kể cả Nháp, Đã hủy) | Chặn; UI khóa trường kèm lý do |
| J-WG-05 | Ngừng Nhóm kho còn kho Active, hoặc đang là Nhóm kho dự án | Chặn |
| J-WG-06 | Chưa cấu hình Nhóm kho dự án; lập ĐNNK/ĐNXK | Chặn; không fallback |
| J-WG-07 | Ngừng kho còn tồn dương hoặc còn ĐNNK/PNK/PXK mở | Chặn (03 §1d) |
| J-WG-08 | Ngừng kho HN không tồn, không chứng từ mở, khi có ĐNXK DA đang mở | Cho phép; ĐNXK tiếp tục xuất tại HCM |
| J-WG-09 | Nhóm kho và Chi nhánh: HCM thuộc DA và Chi nhánh Nam, HN thuộc DA và Chi nhánh Bắc | Hai chiều độc lập; ứng viên PXK theo Chi nhánh của từng kho |
| J-WG-10 | Thiết lập Nhóm kho dự án lần đầu; đổi sang nhóm khác khi chưa có ĐNNK/PNK/ĐNXK/PXK liên quan | Cho phép (BA O1) |
| J-WG-11 | Đổi Nhóm kho dự án khi đã có chứng từ nhập/xuất liên quan, kể cả chỉ có chứng từ Đã hủy | Chặn; đổi tên Nhóm kho vẫn được |
| J-WG-13 | Sửa mã Nhóm kho trước và sau khi có chứng từ nhập/xuất liên quan (kể cả chỉ có ĐNNK Đã hủy) | Trước: cho phép. Sau: chặn `WAREHOUSE_GROUP_CODE_LOCKED`, form hiển thị Mã read-only kèm lý do; tên/mô tả vẫn lưu được |
| J-WG-12 | System Seeder: DB mới; DB hiện hữu chưa cấu hình; đã cấu hình; mã `PROJECT` thuộc nhóm thường; chạy lại | Tạo `PROJECT` làm Nhóm kho dự án ở hai trường hợp đầu; giữ nguyên cấu hình/tên/trạng thái hiện có; xung đột → không tạo, báo BA; không trùng; không gán kho |

### J.2 Inbound

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-IN-01 | Lập ĐNNK (A hoặc C) chọn kho DN | Không có trong picker; API chặn (OUT-INV-08) |
| J-IN-02 | Lập ĐNNK chọn kho chưa có Nhóm kho | Chặn |
| J-IN-03 | Dòng PR 10 nhập 6 qua ĐNNK/PNK tại HCM và 4 tại HN | Cho phép; không ép cùng kho |
| J-IN-04 | PNK kế thừa kho của ĐNNK | Không đổi kho trên PNK |

### J.3 ĐNXK

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-GIR-01 | HĐ List → Xuất hàng cho HĐ → popup chỉ chọn dòng → Create | Chỉ dòng PR (PR `DONE`) còn hạn mức theo SL đã đặt PO `DONE` (CT1 sửa đổi); số lượng mặc định = còn được đề nghị, sửa được; chưa có bản ghi đến khi Lưu |
| J-GIR-02 | Chọn dòng A và C cùng lúc | Chặn |
| J-GIR-03 | Nhóm kho trên ĐNXK | Tự xác định DA, chỉ đọc; không có trường kho vật lý |
| J-GIR-04 | PM không thuộc kho nào lập và Gửi ĐNXK | Cho phép |
| J-GIR-05 | ĐNXK được Gửi và Duyệt khi chưa có ĐNNK/PNK | Cho phép; kho thực tế/PNK nguồn trống |
| J-GIR-06 | Sau J-GIR-05, PNK HCM được duyệt rồi PNK HN được duyệt | Refetch: PNK nguồn = PNK HCM đầu tiên; tiến độ theo kho HCM/HN cập nhật; trạng thái, vòng, người duyệt, số lượng ĐNXK không đổi |
| J-GIR-07 | List ĐNXK | Chỉ tiến độ tổng thể, không chi tiết theo kho |
| J-GIR-08 | Duyệt ĐNXK | Chỉ ứng viên `GIR_APPROVE` của DA; không ứng viên → chặn Gửi |
| J-GIR-09 | Chuyển giao bước đang chờ; Thu hồi; Từ chối; Gửi lại | Theo Common Workflow; thông báo theo 04 §6 |
| J-GIR-10 | Hồ sơ, ghi chú, lịch sử ĐNXK | Theo Common Document; không có dữ liệu giá |
| J-GIR-UI09 | Mở Create/Edit/View với HĐ đọc được và với tài khoản chỉ đọc ĐNXK | Khách hàng, Sales, PM lấy từ HĐ trong scope. Diễn giải tùy chọn, dùng trường hiện hữu và tách Ghi chú |
| J-GIR-UI10 | Chọn nguồn với hai dòng PR của một dòng HĐ, mã tạm chuyển mã chính, và PNK ở một/nhiều kho | Dòng PR hiển thị riêng. Tìm theo PN HĐ hoặc PN thực tế. Kho trống khi chưa nhập, cập nhật sau duyệt/thu hồi PNK. Hạn mức không phụ thuộc lượng nhập |
| J-GIR-UI11 | Mở trực tiếp nháp của người có quyền, chứng từ chờ duyệt và chứng từ hoàn thành | Tự mở Sửa/Xem. Kết quả thao tác dùng Common Result Popup. Chuyển giao trong Approval Card, Duyệt/Từ chối trong Footer. Hoàn thành không thêm bước duyệt, chứng từ hoàn thành không có Thu hồi |
| J-GIR-UI17–20 | Đối chiếu Tạo/Sửa/Xem với PO/PNK, kiểm PN dài, thông báo thành công và lỗi | Diễn giải nhiều dòng. PN có tooltip khi bị cắt và icon truy vết có khoảng cách. Vùng hàng hóa có khoảng đệm sau divider ở mỗi tab. Popup theo UI-15 và nêu thao tác, mã chứng từ khi có, trạng thái mới khi thay đổi. Lỗi vượt hạn mức và lỗi phiên bản dùng thông báo riêng |

### J.4 PXK

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-GI-01 | Lập PXK khi ĐNXK chưa có hàng đủ điều kiện ở mọi kho | ĐNXK không có trong Source Selection; API chặn |
| J-GI-01a | Tạo PXK từ ĐNXK: không có / một / nhiều kho đủ điều kiện; kho chưa có tồn; kho ngoài phạm vi; PN trùng khác dòng PR; URL thiếu/sai kho (OUT-GI-02a, [INV5.6 §5c](runbooks/inv5.6-outbound-integration-readiness.md)) | Không: báo nguyên nhân, không mở Lập. Một: mở Lập với kho đó. Nhiều: popup, không chọn sẵn, Tiếp tục chỉ khi đã chọn; kho chưa có tồn hiện "Chưa có tồn khả dụng", khóa chọn, vẫn xem chi tiết; kho ngoài phạm vi không xuất hiện; mỗi dòng ĐNXK một hàng, Khả dụng đúng dòng PR. Kho trên Lập chỉ đọc; không phát sinh chứng từ hay giữ chỗ khi mở popup/Hủy. BA PASS (UAT-F03) |
| J-GI-02 | Lưu PXK rỗng hoặc mọi dòng số lượng 0 | Chặn |
| J-GI-03 | Nhân viên kho HCM chọn kho HN | Không có trong lựa chọn; API chặn |
| J-GI-04 | Chọn kho DN cho ĐNXK DA | Chặn (OUT-INV-03) |
| J-GI-05 | Create PXK HCM | Chỉ dòng có tồn khả dụng đúng dòng PR + mã + HCM; mặc định = min(tồn khả dụng, hạn mức còn lại); không tự chọn lô |
| J-GI-06 | Lưu Nháp chưa chọn đủ lô/SN | Cho phép; không giữ chỗ; Gửi bị chặn đến khi đủ |
| J-GI-06a | Lưu Nháp (Create/Edit) với lô chọn vượt khả dụng của lô, kể cả khi tồn đổi sau lúc mở phiếu (BA D1, OUT-GI-04a) | Chặn Lưu và Gửi; báo đúng dòng/lô; giữ nguyên dữ liệu đang sửa; không giữ chỗ; sửa hợp lệ rồi Lưu được |
| J-GI-06b | Sửa lỗi phân bổ/SN sau khi đã có thông báo; Nháp có số lượng đã lưu vượt quota ĐNXK còn lại (UAT-F01/F02, [INV5.6 §5b](runbooks/inv5.6-outbound-integration-readiness.md)) | Thông báo tự ẩn khi dòng đó hết lỗi, lỗi khác giữ nguyên; thiếu nhưng hợp lệ Lưu được, Gửi duyệt vẫn chặn; vượt quota báo ngay ở số lượng, không bỏ qua kiểm quota |
| J-AU-05a | PXK có lô legacy thiếu tỷ giá (BA D2) | Giá trị dòng/tổng Chưa đầy đủ, không 0; xuất kho vẫn thực hiện được |
| J-GI-07 | Một ĐNXK 10: PXK HCM 6 và PXK HN 4 | Cả hai duyệt được; tồn mỗi kho trừ đúng |
| J-GI-08 | ĐNXK còn 5; PXK HCM 5 và PXK HN 5 Gửi đồng thời | Chỉ một thành công; không vượt hạn mức (OUT-INV-02) |
| J-GI-09 | Hai PXK cùng kho Gửi đồng thời giành tồn cuối | Không giữ chỗ vượt tồn (OUT-INV-04) |
| J-GI-10 | Duyệt PXK HN | Ứng viên `GI_APPROVE` của Chi nhánh HN; người tạo không tự duyệt |
| J-GI-11 | Từ chối / Thu hồi PXK Chờ duyệt | Giải phóng giữ chỗ; hạn mức ĐNXK trả lại |
| J-GI-12 | Lô/SN của dòng PR khác hoặc kho khác | Chặn (OUT-INV-01) |

### J.5 Hoàn thành, lifecycle và truy vết

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-LC-01 | Hoàn thành xuất khi PXK HN còn Nháp, PXK HCM đã duyệt | Chặn (OUT-INV-07) |
| J-LC-02 | Người có `GIR.COMPLETE` thuộc nhóm `GIR_APPROVE` của DA, không phải người duyệt ĐNXK, hoàn thành | Cho phép; thiếu so với ĐNXK thì bắt buộc lý do |
| J-LC-02a | Người có `GIR.COMPLETE` nhưng không thuộc nhóm `GIR_APPROVE` của DA | Chặn (BA O2) |
| J-LC-07 | Hoàn thành đủ, rồi một ĐNXK khác hoàn thành thiếu | Người lập ĐNXK nhận Common Notification phân biệt đủ/thiếu (kèm lý do), mở tới chi tiết ĐNXK (BA O5) |
| J-LC-03 | Thu hồi ĐNXK có PXK chưa Hủy ở bất kỳ kho | Chặn (03 §10.4) |
| J-LC-04 | Thu hồi PNK HCM là PNK nguồn của dòng ĐNXK chưa Hủy | Chặn theo 03 §2.2 (giữ nguyên) |
| J-LC-05 | Truy vết dòng PR → hai PNK → lô HCM/HN → dòng ĐNXK → hai PXK | Hiển thị đủ nhánh; nút ngoài quyền chỉ mã + trạng thái |
| J-LC-06 | Tra cứu SN đã xuất qua PXK HN | Hiển thị PXK HN, ĐNXK và HĐ đích theo quyền |

### J.6 Phân quyền

Tiến độ kiểm chứng INV5.2 được theo dõi trong [runbook INV5.2](runbooks/inv5.2-outbound-permissions.md#kiểm-chứng-và-uat).

**BA chốt phân kỳ.** J-AU-01/03, phần ĐNXK của J-AU-04 và ứng viên trên chứng từ J-GIR-08 kiểm tại INV5.3 sau W3. J-AU-02 kiểm quyền đọc PXK độc lập ở INV5.2, rồi kiểm lại luồng mở từ ĐNXK theo W ở INV5.3. J-AU-05 và J-AU-09 kiểm cùng định giá và quyền giá ở INV5.5. Các ca deferred chưa có kết quả PASS tại INV5.2.

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-AU-01 | Nhân viên kho chỉ thuộc HN, `GIR.VIEW` W, xem ĐNXK DA khi hàng chỉ ở HCM | Đọc được, gồm tiến độ theo kho (B5) |
| J-AU-02 | Như J-AU-01, mở PXK HCM từ chi tiết ĐNXK; kiểm quyền tồn/lô/SN HCM và tham chiếu PXK khi truy vết SN/dòng PR | ĐNXK vẫn cho xem tiến độ của chính ĐNXK. Tham chiếu PXK có mã dạng hyperlink, trạng thái và định danh điều hướng; API ĐNXK không trả chi tiết PXK ngoài quyền, màn đích trả 403. Tồn/lô/SN HCM vẫn theo quyền riêng (403/404). Nút PXK ngoài quyền trên truy vết chỉ có mã và trạng thái theo TRACE-04 |
| J-AU-03 | Nhân viên kho chỉ thuộc DN, `GIR.VIEW` W | Không đọc được ĐNXK DA |
| J-AU-04 | Người tạo/người được giao không có VIEW + scope | Không đọc ngầm |
| J-AU-05 | `GI.VIEW_PRICE` | Thấy giá trị xuất trên PXK đọc được: dự kiến ở Nháp/Bị từ chối/Chờ duyệt, thực tế khi Đã duyệt, không có khi Đã hủy; phân bổ chưa đủ → Chưa đầy đủ, không tổng một phần (INV-FIN-04). Thiếu quyền: API không trả trường giá. `INVENTORY.VIEW_PRICE` không mở giá PXK và ngược lại với Lịch sử giao dịch. ĐNXK không có giá với mọi role. Lập/Sửa (BA F01/F02): panel và cột Giá trị dự kiến (VND) cập nhật trực tiếp khi đổi số lượng/lô/SN, không gọi API mỗi lần nhập; phân bổ thiếu, thừa hoặc không hợp lệ → không có giá trị; tổng chỉ khi mọi dòng đủ; sau Lưu và tải lại, View bằng giá trị đã thấy khi Lập/Sửa. Tab Chi tiết hàng xuất kho có Đơn giá lô và Giá trị phân bổ (lô), Đơn giá lô của SN (SN) ở Lập/Sửa/Xem. F03: SN của Nháp đã bị phiếu khác xuất được đánh dấu, dòng không hoàn tất, Lưu chỉ ra dòng/SN cần bỏ chọn |
| J-AU-06 | Bộ quyền mặc định PM, Nhân viên kho, Thủ kho | Khớp bảng 04 §Quyền ĐNXK và PXK |
| J-AU-07 | Seed sạch: SALES | Không có `GIR.CREATE`/`GIR.VIEW`; PM có cả hai scope CREATOR (BA O4) |
| J-AU-08 | Hệ thống có grant `GIR.VIEW` không scope cũ và role tùy chỉnh | Không tự chuyển thành ALL; grant tùy chỉnh giữ nguyên; xử lý theo runbook INV5.2 |
| J-AU-09 | `GI.VIEW_PRICE` mặc định | ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; thiếu `GI.VIEW` + scope thì không thấy PXK (BA O3) |

### J.7 Migration và E2E

| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| J-MG-01 | Migration Nhóm kho | `warehouse_group_id` nullable; Admin gán qua UI; không suy đoán theo tên/mã; bắt buộc ở bản sau khi không còn kho chưa gán |
| J-MG-02 | PROD preflight phát hiện GIR/GI hiện có, kho chưa có Nhóm kho, hoặc ĐNNK/PNK/lô còn tồn ở kho ngoài Nhóm kho dự án | Dừng, báo BA; không di chuyển tồn, không sửa chứng từ lịch sử |
| J-E2E-01 | Duyệt ĐNXK trước khi nhập → nhập HCM và HN → ĐNXK cập nhật nguồn hàng động → PXK HCM và PXK HN → Hoàn thành ĐNXK | Đạt toàn bộ; đối soát tồn, lịch sử giao dịch, truy vết khớp (gate INV5.6). Evidence: [INV5.6 §3](runbooks/inv5.6-outbound-integration-readiness.md#3-integration-e2e-và-đối-soát); BA UAT-03 PASS 9/9 (15/12/2026) |

## G. HĐ bán
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| G01 | Sales tạo HĐ | `DRAFT`, có `document_number` dạng `SC-YYYY-NNNNNN` |
| G02 | Sales chốt HĐ | `ACTIVE`; nội dung nghiệp vụ bị khóa |
| G03 | Tạo PR tham chiếu HĐ `DRAFT` | Không cho phép |
| G04 | Sửa khách hàng/PN/UoM/số lượng của HĐ đã được PR/GIR tham chiếu | Chặn |
| G05 | Dòng HĐ chưa có Product chính thức | Cho phép |
| G06 (legacy) | PM đề xuất Product thay thế cho dòng HĐ, có lý do; Sales xác nhận | ~~Lưu người xác nhận, thời điểm, ghi chú/số phụ lục; dòng HĐ có thêm Product được phép giao~~ Gỡ tại OA6.3a (D01) |
| G07 (legacy) | Sales từ chối đề xuất | Product không được phép giao cho dòng HĐ |
| G08 | Hủy HĐ `ACTIVE`, kể cả khi mọi PR/GIR tham chiếu đã `CANCELED` | Chặn |
| G09 | Hủy HĐ `DRAFT` với quyền hợp lệ và có lý do | Chuyển `CANCELED` và ghi lý do vào lịch sử |
| G10 | Chuyển HĐ `ACTIVE` về `DRAFT` | Không cho phép |
| G11 (legacy) | Đề xuất Product: PM tạo → `PENDING`; Sales duyệt → `APPROVED` hoặc từ chối → `REJECTED` | Chỉ Product `APPROVED` cho phép Gửi duyệt GIR |
| G12 (legacy) | Sales thu hồi xác nhận Product đang được dòng GIR hàng bán chưa `CANCELED` dùng | ~~Chặn~~ Gỡ tại OA6.3a (D01) |
| G13 | Product chỉ có đề xuất `PENDING`/`REJECTED` cho dòng HĐ, chưa có chứng từ khác | Chưa tính là "đã sử dụng" — mã/tên/UoM vẫn sửa được |

## H. Đánh số, hủy, Product
| ID | Tình huống | Kết quả mong đợi |
|---|---|---|
| H01 | Tạo PR/PO/GRR/GR/GIR/GI | Số tự sinh theo tiền tố loại, năm, 6 chữ số; dãy riêng từng loại |
| H02 | Sang năm mới | Dãy số mỗi loại bắt đầu lại từ 000001 |
| H03 | Tạo đồng thời nhiều chứng từ cùng loại | Không trùng số |
| H04 | Hủy chứng từ | Số giữ nguyên, không tái sử dụng; chấp nhận khoảng trống |
| H05 | Xóa chứng từ (kể cả `DRAFT`) | Không cho phép; chỉ Hủy |
| H06 | Sửa mã hoặc tên Product đã được dùng trên chứng từ | Chặn |
| H07 | Sửa mô tả hoặc trạng thái hoạt động của Product đã dùng | Cho phép; chứng từ cũ hiển thị mô tả mới |
| H08 | Xóa Product | Không cho phép |

## F. Điều kiện nghiệm thu tổng thể
- Không xuất âm tồn; không giữ chỗ âm; không nhập trùng PN+SN.
- Mọi biến động tồn phải truy về GR/GI Đã duyệt.
- Không được sử dụng lại quy tắc 'GIR bắt buộc dòng PO' trong hai luồng mới.
- Không vượt hạn mức GIR hàng bán theo dòng HĐ (luồng A và B dùng chung) và hạn mức dòng PR (luồng A, C); không tự suy ra dòng HĐ từ Product; lượng nhập không dùng làm hạn mức GIR; không xóa chứng từ; số chứng từ không trùng, không tái sử dụng.
- Quy tắc chưa chốt phải được xác nhận trước khi nghiệm thu các ca tương ứng.

## Quy ước thuật ngữ và tên bảng
PR = Purchase Requisition (`purchase_requisitions`); PO = Purchase Order (`purchase_orders`); GRR = Goods Receipt Request (`goods_receipt_requests`); GR = Goods Receipt (`goods_receipts`); GIR = Goods Issue Request (`goods_issue_requests`); GI = Goods Issue (`goods_issues`). Các bảng dòng dùng hậu tố `_lines`. Tham chiếu chi tiết xem `01-MVP-SCOPE.md`.

## OA4.5 · Workflow Eligibility Cutover

- **OA4.5-01**. Migration fresh/up, down trên Test và up lại. Hai bảng pool/route legacy vắng mặt ở schema đích. Cấu hình nhóm giữ nguyên sau khi gỡ membership pool legacy.
- **OA4.5-02**. API quản trị pool cũ trả 404, cấu hình nhóm và các ứng viên theo chứng từ dùng entry point đích.
- **OA4.5-03**. Clean Reset chỉ tác động tới database và storage Dev/Test đã xác minh, seed Dev chỉ có dữ liệu nền. Kiểm regression và concurrency trên PostgreSQL Test biệt lập.
- **OA4.5-04**. Chromium kiểm 409 khi phân công PM, giữ lý do và lựa chọn, tải lại được phiên bản mới và chỉ ghi sau xác nhận lại.


### Common Document Save — Gap B23 (PO và ĐNNK)

| Ca | Thao tác | Kết quả |
|---|---|---|
| B23-S1 | Create, Edit Nháp/Bị từ chối, chưa chọn hoặc chọn người duyệt hợp lệ; lưu và mở lại | Khôi phục đầy đủ dữ liệu, kể cả lựa chọn trống. Giữ trạng thái, vòng, node và thông báo. |
| B23-S2 | Chỉ đổi/xóa người duyệt, chuyển tab, Hủy bỏ hoặc rời trang | Lưu bật; giữ dữ liệu khi chuyển tab/tiếp tục sửa; bỏ thay đổi khôi phục bản đã lưu. |
| B23-S3 | Sửa thông tin, người duyệt và hồ sơ đúng quyền, lưu từ tab khác | Một transaction; lỗi ở bất kỳ phần nào rollback toàn bộ. Mở lại khôi phục đúng cả hồ sơ. |
| B23-S4 | Gửi duyệt với thay đổi chưa lưu | Thiếu người, sai ứng viên hoặc sai version bị chặn; đủ điều kiện lưu và mở vòng cho đúng người trong một transaction. |
| B23-S5 | Người ngoài scope, thiếu quyền, sai trạng thái hoặc đổi kho ĐNNK | Kiểm quyền và trạng thái của module sở hữu; đổi kho áp dụng GRR-WF-03. View hồ sơ theo quyền hiện hành. |

### Common Action Availability — COM3 (BA-C3-01…08, COM3.2)

| Ca | Thao tác | Kết quả |
|---|---|---|
| C3-AC01 | Mở Create, Edit (Nháp/Bị từ chối) và View (mọi trạng thái khác, kể cả Đã hủy) của 7 chứng từ | Create/Edit có **Hủy bỏ**, View có **Quay lại** ở đầu footer, kể cả khi không có action nghiệp vụ; về đúng danh sách với tham số cũ như Back |
| C3-AC02 | Sửa form hoặc hồ sơ (Edit hay View) rồi bấm Hủy bỏ/Quay lại/Back/breadcrumb | Dirty guard hiện; Giữ lại không mất dữ liệu; Bỏ thay đổi thì rời trang |
| C3-AC03 | So footer mọi trạng thái/vai trò | Thứ tự Điều hướng → Hủy chứng từ → Thu hồi → Sửa → Lưu → Gửi/Chốt → Từ chối → Xem xét → Duyệt/Tiếp nhận → Xác nhận; Lưu và Gửi liền nhau; tối đa một contained |
| C3-AC04 | Quan sát màu/variant | Hủy bỏ/Quay lại neutral outlined; Lưu/Sửa primary outlined; Thu hồi warning outlined; Hủy chứng từ/Từ chối error outlined; Gửi/Chốt contained; nhất quán List, Detail, dialog xác nhận |
| C3-AC05 | Người thiếu quyền/không được phân công; trạng thái không áp dụng | Action ẩn ở List và Detail |
| C3-AC06 | Action phù hợp nhưng bị chặn nghiệp vụ (HĐ còn PR/ĐNXK; ĐNXK đã có PXK/đã xuất; ĐNXK còn PXK chưa xử lý khi Xác nhận hoàn thành) | Detail: disabled + lý do từ backend; List: ẩn |
| C3-AC07 | Cùng chứng từ, so cờ List với Detail; đổi trạng thái giữa hai lần mở | Cờ List = Detail; action với ActionContext cũ → 409, dialog kết quả + làm mới |
| C3-AC08 | Hủy PR Nháp, Bị từ chối, Hoàn tất (không PO chưa hủy) từ Detail và List; gửi API không có `reason` | Dialog bắt buộc lý do; API thiếu/rỗng lý do bị từ chối (400/`REASON_REQUIRED`); điều kiện được phép hủy không đổi (A06) |
| C3-AC09 | List HĐ | Cột Mã → Trạng thái ở đầu, Trạng thái không sticky; cột Thao tác luôn hiện, cuối, sticky; menu Xem chi tiết · Tạo ĐNXK · Hủy chứng từ theo cờ backend; không có Chốt HĐ |
| C3-AC10 | List PR, List PXK | Cột Thao tác luôn hiện; Xem chi tiết · Thu hồi · Hủy chứng từ theo cờ; không Gửi duyệt/Duyệt/Từ chối; giữ lọc, trang, URL sau thao tác |
| C3-AC11 | PXK Nháp/Bị từ chối của người lập đủ điều kiện | Mở thẳng Edit như chứng từ khác (BA-C3-05) |
| C3-AC12 | HĐ ACTIVE không còn dòng PR đủ điều kiện; HĐ ACTIVE còn dòng; người thiếu quyền/ngoài scope | Tạo ĐNXK chỉ hiện khi còn dòng đủ điều kiện và đủ quyền/scope; picker và tạo vẫn kiểm lại (BA-C3-09) |
| C3-AC13 | Mở dialog Admin/Danh mục có Hủy bỏ | Hủy bỏ neutral outlined; hành vi, layout, nút chính không đổi (BA-C3-10) |

### User & Organization Management UX — PROD5.4 (UX-01, UX-02, ORG-01)

[Runbook PROD5.4](runbooks/prod5.4-user-organization-ux.md). Supersede ca "lưu tập trung/Edit mode" cho Detail Người dùng; Create không đổi.

| Ca | Thao tác | Kết quả |
|---|---|---|
| P54-AC01 | Tạo người dùng (Create) | Không đổi: footer Hủy bỏ → Lưu, một request gửi hồ sơ, tài khoản, quan hệ |
| P54-AC02 | Mở Detail người dùng có `USER.MANAGE`; List | Không có Chỉnh sửa/Lưu toàn trang; footer chỉ Quay lại và Ngừng/Kích hoạt nhân sự; action dòng List là Xem chi tiết, mở Detail (không còn `?mode=edit`); 7 tab giữ thứ tự |
| P54-AC03 | Tab Thông tin chung: sửa, Hủy bỏ, Lưu | Hủy bỏ → Lưu dưới form, căn phải; disabled khi chưa đổi; Hủy bỏ khôi phục dữ liệu đã lưu; Lưu chỉ gửi `profile` + `version`; sau lưu vẫn editable, hết dirty; lỗi validation COM1 |
| P54-AC04 | Có thay đổi chưa lưu rồi rời trang | Dirty guard hỏi |
| P54-AC05 | Người chỉ có `USER.VIEW` | Mọi tab chỉ đọc, không có action cập nhật |
| P54-AC06 | Tab Tài khoản | Action Cấp/Đặt lại mật khẩu/Bật–Tắt/Mở khóa dưới form, căn phải; mỗi action Confirm riêng như trước |
| P54-AC07 | Tổ chức/Vai trò/Kho: thêm/sửa/gỡ rồi xác nhận | Gọi API ngay (chỉ gửi danh sách đã đổi + `version`); bảng, Quyền hiệu lực, Lịch sử phản ánh dữ liệu đã lưu; Hủy xác nhận trả lại dữ liệu đã lưu; nút xác nhận khóa khi đang gửi |
| P54-AC08 | API lưu quan hệ thất bại (409/422) | Thông báo lỗi; bảng quay về dữ liệu đã lưu, không hiện dữ liệu chưa lưu |
| P54-AC09 | Dialog Thêm đơn vị (Create và Detail) | Đơn vị là Autocomplete, tìm theo mã hoặc tên, hiện `Mã · Tên`; chỉ đơn vị ACTIVE chưa gán; đơn vị ngừng của membership cũ vẫn hiện ở bảng |
| P54-AC10 | Xóa đơn vị chưa từng dùng (`ORGANIZATION.MANAGE`) | Confirm nêu đơn vị và "không thể hoàn tác"; xóa xong cây làm mới, chọn đơn vị cha (hoặc không chọn) và hiện `ActionResultDialog` "Xóa thành công" một lần (đóng hoặc tải lại không hiện lại; ORG-UX-01, PROD5.5b); lịch sử `ORG_UNIT` còn, có `ORG_UNIT_DELETED` |
| P54-AC11 | Xóa đơn vị có con (kể cả ngừng), membership (ACTIVE/ENDED), là đơn vị chịu trách nhiệm của HĐ/PR/PO | Nút Xóa disabled kèm lý do; API 409 `ORG_UNIT_HAS_CHILDREN` / `ORG_UNIT_HAS_MEMBERSHIPS` / `ORG_UNIT_HAS_DOCUMENTS`; không xóa gì |
| P54-AC12 | Không có `ORGANIZATION.MANAGE` | Không thấy Xóa; API 403 |
| P54-AC13 | Đồng thời xóa đơn vị và thêm membership/đơn vị con | Tuần tự hóa: một bên thành công, bên kia bị chặn; không có dữ liệu mồ côi |
