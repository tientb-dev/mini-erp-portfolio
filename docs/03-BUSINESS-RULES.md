# Mini ERP MVP — Quy tắc nghiệp vụ
**Trạng thái:** MVP baseline (2026-11-13). Thay đổi tiếp theo phải ghi nhận qua ADR/OPEN-QUESTIONS.

## Hồ sơ chứng từ

- **DOSSIER-001.** Hồ sơ dùng định danh loại chứng từ của Common Document Records. Module sở hữu chứng từ kiểm tra tồn tại, phạm vi đọc và trạng thái.
- **DOSSIER-002.** Loại hồ sơ có mã duy nhất, tên, mô tả và trạng thái. Cấu hình theo loại chứng từ có thứ tự. Loại từng được áp dụng được giữ lại. Loại Inactive vẫn hiển thị trong cấu hình cũ và được bỏ qua khi tạo snapshot.
- **DOSSIER-003.** Có bản giấy mặc định bỏ tích và độc lập với file đính kèm. Ngày phát hành, người phát hành và ghi chú là metadata tùy chọn của hồ sơ. Người có quyền quản lý có thể sửa các trường này bất kể Có bản giấy. Bỏ tích giữ lại metadata.
- **DOSSIER-004.** Mỗi loại hồ sơ chỉ có tối đa một file hiện hành trên một chứng từ. Giữ liên kết đã kết thúc để truy vết và giữ nguyên nội dung file vật lý đã tham chiếu.
- **DOSSIER-005.** Lưu và phê duyệt chứng từ không phụ thuộc hồ sơ.
- **DOSSIER-006.** Quyền xem và tải theo phạm vi đọc chứng từ. Với PR, quyền `PR.DOSSIER_MANAGE` độc lập với quyền sửa PR, cho phép cập nhật hồ sơ trong phạm vi đọc ở mọi trạng thái trừ Đã hủy. Lưu hồ sơ trong View giữ nguyên header, hàng hóa, phiên bản chứng từ và workflow.
- **DOSSIER-007.** PO quản lý hồ sơ độc lập với PR, gồm phần theo cấu hình và phần bổ sung nhiều file. Create/Edit lưu hồ sơ cùng chứng từ trong một transaction, kể cả khi gửi duyệt trong cùng lần lưu. View lưu hồ sơ độc lập với `PO.DOSSIER_MANAGE` và scope hiệu lực, kể cả sau `DONE`. Việc lưu hồ sơ giữ trạng thái chứng từ và không yêu cầu duyệt lại.
- **DOSSIER-008.** Chụp ID, mã, tên và thứ tự các loại hồ sơ Active khi lưu chứng từ thành công lần đầu, gồm Lưu nháp và Gửi duyệt trực tiếp. Ghi nhận cả snapshot rỗng. Khi cấu hình PR đổi trong Create, báo xung đột, giữ dữ liệu đang nhập và cho đối chiếu lại trước khi lưu. PR tồn tại trước Phase 4.2 giữ hồ sơ trống trong suốt vòng đời.
- **DOSSIER-009.** Create/Edit lưu hồ sơ cùng header, hàng hóa và workflow trong một transaction. View dùng Lưu hồ sơ riêng và kiểm tra phiên bản từng dòng. Upload chuẩn bị file tạm. Lưu thành công mới thay liên kết hiện hành và ghi Activity History với loại hồ sơ, người thực hiện, thời điểm, dữ liệu trước/sau và thao tác file. Khi hồ sơ còn thay đổi chưa lưu, xử lý các thay đổi trước khi chạy thao tác workflow riêng.

## Vòng đời Master Data

Mã chính, Mã tạm, Hãng, Đơn vị tính, Kho, Khách hàng, Nhà cung cấp, Tiền tệ, Thuế suất và Loại hồ sơ chỉ dùng Active/Inactive. Mọi bản ghi được giữ, kể cả bản ghi chưa sử dụng. Mô tả danh mục là tùy chọn và độc lập với mô tả trên chứng từ. Khi tạo bản sao, chỉ kế thừa dữ liệu có thể nhập; mã để trống và trạng thái mặc định Active. Tham chiếu không còn hợp lệ cần được chọn lại trước khi lưu.

Hãng và NCC là hai danh mục độc lập. PR và Danh sách hàng cần mua chọn NCC đang hoạt động, không lọc hay gợi ý theo Hãng (Q-PO3-1).

## 1. Số lượng và liên kết mua hàng — đã chốt
- Mỗi PR thuộc một HĐ `ACTIVE` (cấp chứng từ); mỗi dòng PR giữ snapshot yêu cầu ban đầu; có nhiều dòng và có thể lặp PN/mã tạm.
- **Phân loại dòng** (đã chốt 2026-11-13, ADR-0012): mỗi dòng PR có phân loại tường minh hàng bán/vật tư; MVP không trộn hai loại trong một PR.
- **Product không mang phân loại cố định** (đã chốt 2026-11-14, sau UAT Round 1): hàng bán / vật tư là mục đích nghiệp vụ của **chứng từ** (YCMH, ĐNXK), không phải thuộc tính của Product. Cùng một Product có thể dùng trong A/B hoặc C/D; luồng D được dùng Product từng được mua dưới dạng hàng bán nếu nguồn hợp lệ (HĐ nguồn + Sales nguồn) và có mục đích sử dụng. Vẫn không trộn hàng bán và vật tư trong một chứng từ. Không thêm phân loại vào danh mục Product.
- **Liên kết dòng HĐ (DEC-19-02):** PR hàng bán và vật tư chọn hàng từ toàn bộ danh mục. Hàng bán bắt buộc liên kết một dòng HĐ đúng hợp đồng trước Gửi duyệt; Vật tư có thể để trống. Một dòng HĐ có thể liên kết nhiều dòng PR. Thiết kế HĐ mới dùng mapping thủ công theo ID dòng. Baseline kỹ thuật còn gợi ý theo FK legacy. Không có hạn mức Σ PR ≤ dòng HĐ.
- **Trùng mã (DEC-19-01):** cho phép trùng mã chính hoặc mã tạm, kể cả cùng NCC. Grid cảnh báo mềm và tự bỏ cảnh báo khi hết trùng. Không gộp dòng và không đặt khóa duy nhất theo mã hàng hoặc mã hàng + NCC. Liên kết và hạn mức theo ID dòng.
- PO có một nhà cung cấp; dòng PO tham chiếu một dòng PR; không gộp các dòng PR (kể cả cùng Product). Trong cùng PO mỗi dòng PR được tham chiếu tối đa một lần; một dòng PR được xuất hiện ở nhiều PO khác nhau (đã chốt 2026-11-13).
- Khi gửi duyệt PO, backend kiểm tra đơn giá từng dòng lớn hơn 0 và không vượt đơn giá của dòng PR đã duyệt trên cùng cơ sở tiền tệ, ĐVT và giá trước thuế.
- **SL đã phân bổ** = tổng SL dòng PO tham chiếu ID dòng PR trên mọi PO chưa `CANCELED`. **SL còn được đặt** = SL dòng PR − SL đã phân bổ. Lưu Nháp giữ SL vô thời hạn. Giảm SL, bỏ dòng hoặc hủy PO hoàn lại SL khi commit. Backend kiểm tra tổng không vượt SL dòng PR dưới khóa dòng nguồn trong transaction. `PO done` dùng riêng tổng trên PO `DONE` (§3).
- PO kế thừa tiền tệ PR, dùng tỷ giá riêng theo Catalog/Manual. Có thể gom các PR cùng tiền tệ khác tỷ giá. Thuế mặc định từ dòng PR, được chọn thuế suất danh mục và không bị giới hạn bởi mức thuế PR. Tính tiền theo §1d.
- Một GRR tham chiếu một PO Hoàn tất (`DONE`), một kho; mỗi dòng GRR tham chiếu một dòng PO. Trong cùng GRR, mỗi dòng PO được chọn tối đa một lần và không được tách.
- Tổng số lượng GRR Chờ duyệt + Đã duyệt theo dòng PO không vượt số lượng PO Hoàn tất.
- GRR có thể chọn một phần dòng/số lượng của PO; không tự tăng vượt hạn mức.
- **Tình trạng nhập kho của PO `DONE`** (CT12), tách khỏi trạng thái phê duyệt; chỉ tính GR `APPROVED` còn hiệu lực (GR đã Thu hồi không tính); được nhập kho từng phần:
  - **Chưa nhập kho:** chưa dòng PO nào có lượng nhập.
  - **Nhập kho một phần:** đã có lượng nhập nhưng chưa phải mọi dòng PO nhập đủ.
  - **Đã nhập kho:** mọi dòng PO có Σ GR `APPROVED` = số lượng dòng PO.
  - Tình trạng này thuộc PO, **không** thuộc GIR.

## 1a. Danh mục hàng hóa, mã tạm và mapping — đã chốt (2026-11-13)
- Danh mục hàng hóa gồm `temporary_products` (mã tạm: mã, tên, mô tả; không UoM) và `products` (mã chính: UoM, `is_serial_tracked`, thông tin kế toán dự trù).
- Dòng PR giữ snapshot mã, tên, mô tả, Hãng, NCC, ĐVT và thuế suất. Mô tả yêu cầu được lưu riêng. Mã tạm chọn Hãng và ĐVT, mã chính lấy Hãng và ĐVT từ `products`. NCC là đề xuất, độc lập với Hãng và có thể bỏ trống. Tham chiếu hợp lệ đã lưu được giữ khi danh mục ngừng sử dụng theo COMMON-MASTER-DATA-STATUS-001.
- PR có thể chứa cả hai loại mã và hoàn tất theo workflow thông thường. Nháp Hàng bán và Vật tư đều cần HĐ bán ACTIVE trong phạm vi của người tạo, ít nhất một dòng hợp lệ và cho phép đơn giá 0. Gửi duyệt yêu cầu thêm tên PR, tiền tệ và tỷ giá, Hãng, ĐVT, thuế suất và đơn giá dương trên mỗi dòng. Mapping dòng HĐ của Hàng bán bắt buộc khi Gửi duyệt. Vật tư có thể bỏ mapping. Xem DEC-19-08 trong [ADR-0017](architecture/decisions/ADR-0017-pr-business-completion.md).
- PO được lập, gửi duyệt và hoàn tất với mã tạm. PO hoặc GRR editable có thể xác định mã chính dùng chung theo ID dòng PR. PO editable có thể chọn mã thay thế riêng theo ID dòng PO. Theo thứ tự, mã thực tế lấy mã thay thế, mã chính gốc, mã chính xác định hoặc mã tạm gốc. GRR kế thừa mã thực tế, chỉ xác định mã chính khi còn mã tạm. Chọn mã chính đang hoạt động cùng ĐVT, bắt buộc lý do và ghi lịch sử khi lưu thành công. Xem [ADR-0008](architecture/decisions/ADR-0008-temporary-product-mapping.md) về snapshot và giải phóng mapping.
- **Không hỗ trợ quy đổi UoM trong MVP.** Xác định mã thực nhận giữ nguyên UoM và số lượng nguồn.
- **Kế thừa UoM:** dòng PO kế thừa UoM snapshot của dòng PR khi tạo và lưu UoM riêng; dòng GRR kế thừa UoM của dòng PO.
- Hạn mức Σ PO ≤ PR và Σ GRR ≤ PO chỉ so sánh số lượng cùng UoM.
- GRR **không được Gửi duyệt** nếu UoM dòng GRR khác UoM hiện hành của mã chính; không có cơ chế xác nhận để vượt qua. Backend kiểm tra từng dòng GRR.
- Điều chỉnh PO (đổi UoM/số lượng PO đã duyệt) và quy đổi UoM: **ngoài MVP**.
- GRR Nháp được giữ mã tạm; **tất cả dòng GRR phải có mã chính trước Gửi duyệt**. GR, GIR, GI và Inventory chỉ dùng mã chính.
- Thiết kế HĐ mới lưu yêu cầu hàng hóa theo snapshot. Picker chỉ hỗ trợ điền nhanh và không lưu tham chiếu catalog trên dòng HĐ.
- Mã tạm không có bản dịch trong MVP.
- Auto Mapping hàng loạt: ngoài MVP.

**Lỗi nghiệp vụ (mã trả về):**
| Tình huống | Mã lỗi |
|---|---|
| Gửi duyệt GRR còn dòng mã tạm | `GRR_LINE_NOT_MAPPED` |
| Gửi duyệt GRR có dòng UoM ≠ UoM mã chính | `GRR_LINE_UOM_MISMATCH` |
| Đổi `is_serial_tracked` của PN đã khóa | `SERIAL_TRACKING_LOCKED` |
| Đổi UoM của mã chính đã khóa (§1c) | `PRODUCT_UOM_LOCKED` |

## 1b. Cờ SN của mã chính — đã chốt (2026-11-13)
- `products.is_serial_tracked` mặc định `true`.
- Khóa thay đổi nếu PN từng xuất hiện trên GRR, GR, GIR hoặc GI, **bất kể trạng thái** (kể cả `DRAFT`, `CANCELED`).

## 1c. UoM của mã chính — đã chốt (2026-11-13)
- Khóa thay đổi `products.unit_of_measure_id` khi mã chính đã xuất hiện trên PR, PO, GRR, GR, HĐ bán hàng, GIR hoặc GI, **bất kể trạng thái** (kể cả `DRAFT`, `CANCELED`). Với HĐ, Product được tính khi có tham chiếu catalog legacy hoặc được xác nhận cho phép giao (§9.2). Điền nhanh snapshot và đề xuất chưa `APPROVED` không tính.
- **Mở rộng (2026-11-13, M2):** sau khi Product đã được sử dụng trong chứng từ, khóa cả **mã hàng** và **tên hàng** (cùng phạm vi trên). Mô tả Product vẫn được sửa; trạng thái hoạt động được đổi; không xóa Product. Tên dịch (`product_translations`) bị khóa cùng tên.
- HĐ và PR giữ thông tin hàng hóa gốc độc lập với Product. PO và GRR giữ snapshot theo ADR-0008. GR/GIR/GI tiếp tục tham chiếu mã chính.
- Xác định mã chính thực tế ở GRR tính là sử dụng Product tại GRR; danh mục mã tạm và chứng từ nguồn giữ nguyên.
- Backend bắt buộc kiểm tra; vi phạm trả `PRODUCT_UOM_LOCKED`.
- Sửa UoM và mapping/thêm mã chính vào chứng từ không được chạy chen nhau làm mất hiệu lực kiểm tra (cơ chế: ADR-0008).

## 1d. Tính tiền chứng từ ERP

- DEC-19-07 quy định số lượng tối đa 3 chữ số thập phân, đơn giá tối đa 4, tỷ giá tối đa 8 và thuế suất phần trăm tối đa 2.
- Làm tròn `ROUND_HALF_UP` theo số chữ số thập phân trong snapshot tiền tệ. Thành tiền = ROUND(số lượng × đơn giá). Tiền thuế = ROUND(thành tiền đã làm tròn × thuế suất / 100). Tổng dòng = thành tiền + tiền thuế.
- Tổng thành tiền, tổng thuế và tổng thanh toán của chứng từ lần lượt bằng tổng các giá trị tương ứng của từng dòng đã làm tròn. Backend tính chính thức bằng Decimal chính xác. Thay đổi danh mục tiền tệ hoặc thuế suất giữ nguyên snapshot của chứng từ đã lưu.
- Khi hiển thị, bỏ chữ số 0 thập phân dư của số lượng, đơn giá và tỷ giá. Thành tiền, tiền thuế và tổng thanh toán theo precision của tiền tệ.

## 1d. Active/Inactive của Master Data

- Tất cả Master Data mới mặc định Active. Ngừng sử dụng giữ nguyên ID, lịch sử và liên kết. Không áp bộ lọc Active toàn cục lên danh sách quản trị hay dữ liệu lịch sử.
- Chỉ chọn bản ghi Active khi gán mới hoặc đổi tham chiếu. Khi sửa có thể giữ giá trị Inactive đã lưu. Chứng từ nguồn hợp lệ tiếp tục truyền tham chiếu đã lưu qua chuỗi nghiệp vụ. Backend xác định từ bản ghi đang sửa hoặc nguồn đã xác thực trong transaction.
- Mã chính, mã tạm, khách hàng, NCC và thuế suất được phép Inactive dù đã được dùng. Hãng và ĐVT bị chặn khi còn mã chính Active. Kích hoạt lại mã chính yêu cầu cả Hãng và ĐVT Active.
- Kho bị chặn nếu có tồn thực tế dương hoặc chứng từ kho chưa hoàn tất. GRR còn mở khi chưa hủy và chưa có GR Đã duyệt; GR và GI đóng ở Đã duyệt hoặc Đã hủy; GIR đóng khi hoàn tất xuất hoặc bị hủy.
- Tiền tệ mặc định VND luôn Active. Chuyển trạng thái danh mục không cascade.
- Khi kiểm tra gán mới và chuyển trạng thái đồng thời, dùng khóa hàng trên bản ghi danh mục. Tạo hoặc kích hoạt mã chính khóa Hãng và ĐVT để tuần tự với kiểm tra ngừng sử dụng.

## 2. GR và chi tiết — đã chốt
- Một GRR Đã duyệt có tối đa một GR không Hủy; có thể tạo GR thay thế nếu GR cũ đã Hủy.
- GR kế thừa toàn bộ dòng, PN, số lượng và kho từ GRR, không tự chỉnh số lượng.
- PN quản lý SN: N đơn vị = N dòng chi tiết, mỗi dòng số lượng 1, SN bắt buộc khi Gửi duyệt.
- PN không quản lý SN: một dòng chi tiết với số lượng kế thừa, không có SN.
- Vị trí lưu và thông tin bảo hành là tùy chọn; vị trí chỉ mang tính lịch sử, không quản lý tồn theo vị trí.
- Người có quyền khai báo chi tiết tại kho được chỉnh GR Nháp/Bị từ chối dù không phải người tạo. Người tạo chịu trách nhiệm Gửi duyệt.
- SN duy nhất toàn lịch sử theo PN+SN sau chuẩn hóa (trim hai đầu, không phân biệt hoa thường), kể cả khi SN đã xuất.
- Ba cấp dữ liệu: dòng GRR (`goods_receipt_request_lines`) → dòng GR kế thừa (`goods_receipt_lines`) → chi tiết rã từ từng dòng GR (`goods_receipt_details`). SN khai báo tại `goods_receipt_details`.
- `goods_receipt_details` là dữ liệu chứng từ, độc lập với Inventory; không bị xóa khi Thu hồi hoặc Hủy GR.
- **Không giữ chỗ SN ở GR Chờ duyệt.** Hai GR chưa Đã duyệt có thể khai báo trùng SN.
- Kiểm tra Gửi duyệt GR là toàn bộ chứng từ; thiếu SN, SN trùng trong cùng chứng từ hoặc trùng SN đã ghi nhận nhập kho thì chặn.
- Trùng SN với GR Chờ duyệt khác **không** chặn Gửi duyệt.
- **Duyệt GR** kiểm tra lại toàn bộ: PN + normalized SN hợp lệ và chưa từng được ghi nhận nhập kho; nếu không hợp lệ/trùng thì chặn Duyệt nguyên chứng từ và trả lỗi rõ ràng; GR **giữ nguyên Chờ duyệt** để người duyệt có thể Từ chối. Phải an toàn khi hai GR được duyệt đồng thời.
- Chỉ GR **Đã duyệt** tác động Inventory (tăng tồn, ghi biến động nhập, tạo SN và lịch sử SN) trong cùng một thao tác nhất quán. GR Nháp/Chờ duyệt/Bị từ chối/Đã hủy không tác động Inventory.
- SN đã từng được ghi nhận nhập kho (kể cả đã xuất) không được dùng lại như SN mới.
- Chặn lưu đè khi dữ liệu người dùng đang sửa đã cũ.

### 2.1 Hủy GR — đã chốt
- Nháp → Đã hủy và Bị từ chối → Đã hủy: được phép.
- Chờ duyệt: phải Thu hồi trước khi Hủy. Đã duyệt: không Hủy trực tiếp.
- Đã hủy là trạng thái kết thúc: không sửa, không Gửi duyệt lại.
- Hủy chỉ đổi trạng thái, không xóa dữ liệu GR. GR chưa từng Đã duyệt khi Hủy không tác động Inventory.
- Khi GR đã Hủy, GRR được tạo GR mới nếu vẫn đáp ứng điều kiện (tối đa một GR chưa Hủy).

### 2.2 Thu hồi GR — đã chốt
- **Chờ duyệt → Nháp:** không tác động Inventory; sau đó có thể sửa, Gửi duyệt lại hoặc Hủy.
- **Đã duyệt → Nháp:** được phép khi toàn bộ tác động tồn kho của lần duyệt đó còn hoàn tác được:
  - PN có SN: không SN nào của GR còn được tham chiếu bởi GI chưa Hủy (Nháp, Chờ duyệt, Bị từ chối, Đã duyệt). Hệ thống không tự gỡ SN khỏi GI; tham chiếu đã được gỡ hợp lệ hoặc GI đã Hủy thì không còn chặn. Dòng SN trên GI đã Hủy được giữ nguyên để truy vết.
  - PN không SN (đã chốt 2026-11-14, CT14; thay quy tắc cũ xét tổng Kho + PN): chặn nếu **lô của GR** đã được GI phân bổ/giữ chỗ (GI `WAITING_FOR_APPROVE`) hoặc đã phát sinh xuất kho (GI `APPROVED`). Hệ thống **không** tự phân bổ lại GI sang lô khác.
  - **GR tham chiếu trên GIR** (đã chốt 2026-11-13, CT11): chặn Thu hồi nếu GR đang được hiển thị làm GR tham chiếu (§3a) của bất kỳ dòng GIR chưa `CANCELED`. Không có hoặc mọi GIR đó đã Hủy → vẫn phải qua các kiểm tra tồn kho ở trên. Hệ thống **không** tự chuyển GR tham chiếu của GIR còn hiệu lực sang GR khác. Thu hồi hợp lệ → GR tham chiếu của dòng PR chuyển sang GR `APPROVED` còn hiệu lực **sớm nhất** khác (nếu có; không có → để trống); không thay đổi GIR còn hiệu lực (2026-11-14).
  - **GIR đã có PXK** (đã chốt 2026-11-14, quy tắc cuối của CT11): nếu một GIR chưa `CANCELED` có dòng tham chiếu dòng PR của GR **và** GIR đó có ít nhất một GI chưa `CANCELED` (kể cả Nháp/Bị từ chối), chặn Thu hồi **mọi** GR của dòng PR đó (không chỉ GR đầu tiên), kể cả GR mà FIFO chưa phân bổ. Mọi GI đã Hủy → chỉ còn quy tắc GR đầu tiên ở trên. Liên hệ chỉ xét theo dòng PR (GR → dòng PO → dòng PR → dòng GIR), không theo Product, kho hay HĐ.
  - Một dòng hoặc một SN không đạt → từ chối Thu hồi **toàn bộ** GR, không hoàn tác một phần.
- Thu hồi Đã duyệt thành công: hoàn tác toàn bộ tác động tồn kho của lần duyệt đó (Inventory hiện hành không còn thể hiện hàng đã thu hồi); giữ nguyên `goods_receipt_details`; tiến độ nhập PO được tính lại; GR được sửa và duyệt lại theo workflow. Lần duyệt mới ghi nhận Inventory theo dữ liệu GR tại thời điểm đó.
- Kiểm tra và cập nhật trong cùng một thao tác nhất quán, có khóa phù hợp để tránh tranh chấp với GI.
- Lịch sử Duyệt/Thu hồi phải được lưu ở cấp chứng từ để audit. Inventory chỉ giữ dữ liệu của lần duyệt còn hiệu lực (không có reversal ledger trong MVP).
- Người tạo GR thực hiện Thu hồi khi thỏa quyền và điều kiện; cần lý do (theo §6).

## 3. GIR: hai loại nguồn, bốn luồng — đã chốt (cập nhật 2026-11-13, ADR-0012)

**OA6.3b (D01, D09-N, D12-N):** GIR chỉ lập theo PR nguồn (A hàng bán, C vật tư). Luồng B/D (`AVAILABLE_STOCK`, xuất tồn cho HĐ khác) đã gỡ cùng nguồn HĐ/Sales, duyệt hai bước, quyền `GIR.SALES_CONFIRM`, cờ kho `allow_available_stock_issue` và cột `issue_type` (phân loại hàng bán/vật tư giữ ở `category`, lấy từ PR). GI chỉ dùng lô có HĐ nguồn = HĐ của GIR. Các mô tả B/D còn lại trong mục này là lịch sử. Migration `1734480000000-RetireAvailableStockIssue`.
- **Mọi GIR bắt buộc HĐ `ACTIVE` ở cấp chứng từ** và một kho. Mỗi dòng GIR có phân loại tường minh hàng bán/vật tư; MVP không trộn hai loại trong một GIR.
- Bốn luồng:
  - **A. Hàng bán theo PR**: nguồn là dòng PR hàng bán thuộc PR đã `PO done`; giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR và hạn mức giao còn lại của dòng HĐ.
  - **B. Hàng bán trực tiếp** (`AVAILABLE_STOCK`): **ngừng từ OA6.3a** (D01: xuất tồn cho HĐ khác ngoài MVP). Backend từ chối tạo và Gửi duyệt (`GIR_AVAILABLE_STOCK_SALES_RETIRED`); gỡ hẳn ở OA6.3b.
  - **C. Vật tư theo PR**: nguồn là dòng PR vật tư thuộc PR đã `PO done`; giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR; không áp hạn mức dòng HĐ. Mục đích sử dụng (đã chốt, CT9): chỉ tham khảo, có thể kế thừa từ PR, không bắt buộc nhập lại, không là điều kiện hạn mức hay phê duyệt.
  - **D. Vật tư trực tiếp** (`AVAILABLE_STOCK`): không cần PR/dòng HĐ; vẫn gắn HĐ; **bắt buộc ghi mục đích sử dụng**; không áp hạn mức PR/HĐ.
- **Hàng bán (A, B) dùng chung hạn mức giao của dòng HĐ** (§10.1), kể cả khi nhiều PR tham chiếu cùng dòng HĐ.
- **Hạn mức dòng PR (A, C):** Σ số lượng dòng GIR tham chiếu một dòng PR không vượt số lượng dòng PR Hoàn tất. Trạng thái chiếm hạn mức, thời điểm kiểm tra và đồng thời theo §10.1 (CT2).
- **`PO done` (CT1):** PR `DONE` có từng dòng được đặt đủ trên các PO `DONE`, kể cả mã tạm. Backend kiểm tra khi chọn nguồn và mỗi lần Gửi duyệt GIR A/C. Dòng GIR chỉ dùng mã chính thực tế. GIR A/C có thể lập và duyệt trước khi nhận hàng. GI kiểm tra riêng tồn và lô/SN hợp lệ.
- **Mất `PO done`** (đã chốt 2026-11-13): `PO done` là **điều kiện để Gửi duyệt** GIR A/C, kiểm tra tại backend ở mỗi lần Gửi duyệt (GIR `DRAFT`, và GIR `REJECTED` sửa rồi Gửi duyệt lại), không chỉ khi hiển thị danh sách PR. PR không còn `PO done` → chặn Gửi duyệt. GIR **đã Gửi duyệt hợp lệ** không bị tự động Hủy, Thu hồi hay đổi trạng thái khi PR mất `PO done` sau đó; tiếp tục theo workflow và hạn mức hiện hữu (không hồi tố). PR đạt lại `PO done` → được Gửi duyệt.
- **Lượng đã nhập tham khảo (A, C):** cộng số lượng GR `APPROVED` theo chuỗi dòng PR → dòng PO → dòng GRR → dòng GR và mã thực tế của dòng GIR. Chưa nhập hiển thị 0. Hạn mức GIR tính chung theo dòng PR.
- Dòng hàng bán (A) kế thừa `sales_contract_line_id` từ dòng PR nguồn và áp dụng mã hàng thực tế theo CT10. Không còn điều kiện Sales xác nhận Product (OA6.3a, D01).
- Không tự suy ra, tự gán hoặc tự gộp dòng HĐ/dòng PR theo Product.
- **Luồng theo PR (A, C):** phê duyệt một cấp (mặc định 03 §6); không áp dụng duyệt hai bước của `AVAILABLE_STOCK`. `issue_type` của luồng A/C: `PURCHASE_REQUISITION` (CT10); loại `SALES_CONTRACT` cũ ngừng dùng.
- **CT10 theo PO5:** mỗi dòng ĐNXK tham chiếu một dòng PR và một mã hàng chính thức thực tế. Trong cùng ĐNXK, tổ hợp (dòng PR, mã hàng) là duy nhất. Các dòng cùng nguồn PR chia sẻ hạn mức của dòng PR. ĐNXK không đổi mã. PXK kế thừa mã hàng từ ĐNXK và đối chiếu lô/SN theo mã hàng, dòng PR nguồn và kho.
- **`AVAILABLE_STOCK` (B, D):** dùng hàng có sẵn trong kho hợp lệ để phục vụ HĐ.
  - Chỉ chọn kho có `allow_available_stock_issue`. Kho hàng thừa chờ bán: hợp lệ; kho dự án, kho bảo hành/hàng hỏng: mặc định **không** hợp lệ.
  - Chọn tồn theo **Kho → Sales nguồn → HĐ nguồn → Product** (đã chốt 2026-11-14, CT16). Một GIR chỉ **một HĐ nguồn → một HĐ đích** (HĐ của GIR), một Sales nguồn và một kho; được nhiều Product. Mượn từ HĐ nguồn khác → GIR riêng. **HĐ nguồn ≠ HĐ đích** (CT18; cùng HĐ dùng luồng A/C). HĐ nguồn không bắt buộc `ACTIVE` (được dùng hàng dư của HĐ đã giao xong) nhưng **không được `CANCELED`** (CT19). Sales nguồn = Sales ghi trên lô; người đó đồng ý bước 1 (CT17). MVP không hỗ trợ nhiều kho trong một GIR hay nhóm kho.
  - Số lượng đề nghị ≤ tồn khả dụng của Product trong phạm vi nguồn (kho + HĐ nguồn + Sales nguồn); luồng B còn ≤ hạn mức giao dòng HĐ còn lại. UI cảnh báo; lưu `DRAFT` **không** bị chặn bởi tồn (2026-11-14); backend **bắt buộc đủ tồn khi Gửi duyệt** và kiểm tra lại khi Sales nguồn đồng ý và khi Quản lý kho duyệt; tồn không đủ → chặn bước đó (CT13). GIR B/D không giữ chỗ tồn; GI luôn kiểm tra lại khi thực xuất. GIR A/C không kiểm tồn, được Gửi duyệt khi chưa có GR.
  - **Hai bước duyệt tuần tự (ngoại lệ):** người phụ trách nguồn hàng đồng ý → Quản lý kho duyệt GIR và khả năng đáp ứng. GIR chỉ `APPROVED` sau bước Quản lý kho. Người phụ trách nguồn hàng có thể khác Sales của HĐ nhận hàng. Product, kho nguồn, số lượng là nội dung người phụ trách đã đồng ý.
  - Từ chối ở bước người phụ trách nguồn hàng hoặc Quản lý kho → GIR `REJECTED`, thông báo PM; muốn tiếp tục phải Thu hồi/sửa và duyệt lại từ bước đầu.
- **GIR không giữ chỗ Inventory**; GI giữ chỗ theo §4. PM lập GIR theo nhu cầu HĐ, không phụ thuộc tồn thực tế; GIR luồng A/C được lập/duyệt khi chưa có GR (2026-11-13, ADR-0013).
- GIR đã Gửi duyệt không sửa trực tiếp; sửa (kể cả chỉ giảm số lượng) phải Thu hồi về `DRAFT`, sửa, Gửi duyệt lại; với `AVAILABLE_STOCK` duyệt lại từ bước người phụ trách nguồn hàng.
- Một GIR có một kho; có thể có nhiều GI xuất từng đợt.
- Các quy tắc **GIR chọn dòng PO và hạn mức PO** kiểu cũ đã bị thay thế; hạn mức dòng PR của luồng A/C là quy tắc mới theo ADR-0012.
- **Phân biệt số lượng:** dòng HĐ, PR, PO, GR thực nhập, GIR đề nghị/được duyệt, GI thực xuất và tồn khả dụng là các đại lượng riêng; không dùng cái này thay cái khác. Tồn khả dụng được kiểm soát tại GI (§4).
- Hạn mức, hoàn thành xuất, thu hồi: §10.

## 3a. GR tham chiếu trên dòng GIR — đã chốt (2026-11-13, ADR-0013)
- Áp dụng dòng GIR luồng A/C; mỗi dòng tham chiếu một dòng PR và một mã thực tế (CT10). Luồng B/D không có GR tham chiếu. Mỗi dòng hiển thị tối đa một GR và kho, lấy GR `APPROVED` đầu tiên của đúng tổ hợp dòng PR và mã thực tế. Chưa có GR thì để trống.
- Hệ thống tự cập nhật khi GR đầu tiên được Duyệt, cho mọi dòng GIR liên quan chưa có GR tham chiếu, kể cả GIR `WAITING_FOR_APPROVE`/`APPROVED`. GR tiếp theo **không ghi đè**.
- Ngoại lệ có chủ đích giống mapping (§1a): thông tin hiển thị trên GIR đã duyệt có thể thay đổi; **không** đổi số lượng đề nghị, trạng thái, hạn mức, người duyệt; **không** giữ chỗ hay phân bổ tồn. GI vẫn chọn tồn/SN theo §4–§5.
- GR đang là GR tham chiếu của dòng GIR chưa `CANCELED` không được Thu hồi (§2.2, CT11).
- Tình trạng nhập kho thuộc PO (§1), không hiển thị như trạng thái của GIR.

## 4. GI — đã chốt

**OA6.3c (D01, D11-N):** mỗi lô ghi `purchase_requisition_line_id` khi Duyệt GR (chuỗi GR → GRR → PO → PR), cùng HĐ nguồn và Sales phụ trách như trước. GI chỉ xuất lô **của đúng dòng PR** của dòng GIR, cùng kho và Product; người dùng **chọn lô và số lượng** cho hàng không SN (một lô hợp lệ thì UI tự điền, người dùng xác nhận; nhiều lô thì chia số lượng), hàng SN chọn SN thuộc lô của dòng PR đó. **Không còn FIFO**, không tự lấy lô khác khi lô đã chọn thiếu. Giữ chỗ, giải phóng, khóa và đối soát dùng nguyên cơ chế `goods_issue_line_allocations`. Lô đang được GI chưa hủy chọn chặn Thu hồi GR (`GR_STOCK_IN_USE`) như SN. Migration `1734566400000-LotPurchaseRequisitionLine`.
- Một GI lấy từ một GIR Đã duyệt, cùng kho; chọn một tập con dòng GIR, mỗi dòng GI tham chiếu một dòng GIR; không gộp.
- Số lượng xuất nguyên dương; được xuất một phần, nhiều GI cho cùng GIR.
- GI Chờ duyệt giữ chỗ số lượng và SN; GI Đã duyệt trừ tồn thực tế. Nháp/Bị từ chối không giữ chỗ.
- Tổng GI Chờ duyệt + Đã duyệt trên mỗi dòng GIR không vượt số lượng dòng GIR Đã duyệt.
- Khi thêm dòng GI, số lượng đề xuất không vượt phần GIR còn lại và tồn khả dụng. Nếu không còn thì không thêm mới.
- Dòng GI Nháp đã lưu được giữ nguyên nếu tồn thay đổi; cảnh báo, chặn Gửi duyệt khi thiếu.
- `goods_issue_serials` lưu thêm `serial_number` dạng snapshot chỉ để hiển thị lịch sử; không dùng cho Inventory hay kiểm tra khả dụng (quan hệ vẫn qua `goods_receipt_detail_id`).
- PN có SN: phải chọn đủ SN khả dụng tại đúng Kho + PN **trong phạm vi nguồn** của GIR (§5): luồng A/C chỉ SN có HĐ nguồn là HĐ của GIR; luồng B/D chỉ SN thuộc lô của HĐ nguồn + Sales nguồn của GIR. SN chỉ khả dụng khi đang tồn tại và khả dụng trong tồn kho (từ GR Đã duyệt còn hiệu lực); SN chỉ có trên chi tiết GR chưa duyệt/đã thu hồi thì không được chọn. Kiểm tra và lưu SN phải an toàn khi đồng thời.
- SN có thể được nhập/tìm/scan; lựa chọn sai không làm mất SN đã chọn; chọn quá số lượng không hợp lệ; giảm số lượng dưới số SN đang chọn phải sửa trước khi Gửi duyệt.
- Gửi duyệt và Duyệt kiểm tra lại đồng thời số lượng, tồn và SN; xử lý nguyên chứng từ, không duyệt một phần.
- GI Đã duyệt bất biến, không Thu hồi/Hủy.

## 5. Tồn kho — đã chốt

**OA6.3c:** quy tắc FIFO bên dưới được thay bằng chọn lô theo dòng PR (§4).
- **Tồn thực tế** theo Kho + PN = tổng GR Đã duyệt − tổng GI Đã duyệt.
- **Tồn khả dụng** theo Kho + PN = tồn thực tế − số lượng GI Chờ duyệt giữ chỗ.
- Màn hình tồn kho phục vụ xem báo cáo; phép kiểm tồn khả dụng phục vụ lập/Gửi duyệt/Duyệt GI; không phải hai sổ tồn kho độc lập.
- SN khả dụng = SN thuộc GR Đã duyệt ở kho, chưa xuất qua GI Đã duyệt, chưa giữ chỗ bởi GI Chờ duyệt.
- **Người phụ trách nguồn hàng** (đã chốt 2026-11-13, ADR-0012): ghi nhận khi duyệt GR, là Sales phụ trách HĐ nguồn mà hàng được mua để phục vụ (CT5) (không mặc định là Sales của HĐ nhận hàng). Tồn kho phải phân biệt được lượng theo người phụ trách, không chỉ theo Kho + PN; phục vụ chọn nguồn của GIR `AVAILABLE_STOCK`. Mô hình dữ liệu: ADR-0013 (chờ review).
- **Nguồn gốc tồn kho** (đã chốt 2026-11-13, ADR-0013; thay thế "hàng tồn dùng chung giữa các HĐ" và "không quản lý tồn theo HĐ"): mọi PR gắn HĐ; hàng nhập từ PR thuộc trách nhiệm **Sales phụ trách HĐ** đó. Mỗi HĐ có **Sales phụ trách được chỉ định rõ** (CT5); hàng nhập qua GR kế thừa Sales phụ trách từ HĐ nguồn (ghi nhận khi Duyệt GR). Lô ghi Sales phụ trách **khi Duyệt GR** và **bất biến** (CT15, CT17). Vì Sales HĐ khóa từ `ACTIVE` và chỉ HĐ `ACTIVE` có PR/GR, mọi lô của một HĐ có cùng Sales.
- **Xuất hàng không SN** (CT3): phân bổ **FIFO theo thời điểm Duyệt GR**, chỉ xét các lô thuộc phạm vi nguồn được phép của GIR (A/C: HĐ nguồn = HĐ của GIR; B/D: HĐ nguồn + Sales nguồn của GIR). Hàng có SN: lô xác định theo SN được chọn. Tồn phải truy vết được theo **Kho, Product, Sales phụ trách, HĐ nguồn, GR**. Tồn thực tế/khả dụng theo Kho + PN ở trên là tổng của các nguồn.
- Luồng A/C chỉ xuất tồn có HĐ nguồn = HĐ của GIR. Luồng B/D được dùng tồn thuộc HĐ/Sales khác khi Sales quản lý nguồn đồng ý và Quản lý kho duyệt (§3). Hoàn bù giữa HĐ/Sales: thủ công, không tự động.
- Không quản lý tồn theo PO, PR hay vị trí.

## 6. Vòng đời chứng từ — đã chốt chung
- Nháp → Chờ duyệt → Đã duyệt; Chờ duyệt có thể Bị từ chối hoặc được người tạo Thu hồi về Nháp. Thu hồi luôn đưa chứng từ về `DRAFT`; muốn tiếp tục phải Gửi duyệt và duyệt lại.
- Một cấp duyệt là mặc định; ngoại lệ duy nhất là GIR `AVAILABLE_STOCK` (hai bước, §3).
- HĐ không áp dụng vòng đời phê duyệt này (§9.1).
- Mã `approval_status`: `DRAFT` (Nháp), `WAITING_FOR_APPROVE` (Chờ duyệt; không dùng `PENDING`), `APPROVED` (Đã duyệt), `REJECTED` (Bị từ chối), `CANCELED` (Đã hủy; không dùng `CANCELLED`). Quy tắc chuyển trạng thái không đổi.
- Người tạo không tự duyệt; người duyệt không sửa nội dung.
- Từ chối và Thu hồi cần lý do; Nháp/Bị từ chối có thể Hủy; Chờ duyệt phải Thu hồi trước khi Hủy.
- PR Hoàn tất chỉ được Hủy khi không có PO chưa Hủy tham chiếu, bắt buộc có lý do. PR kiểm tra PO trực tiếp. Các chứng từ từ PO trở đi kiểm tra chứng từ phụ thuộc theo quy tắc nghiệp vụ của chính chúng. GIR/GI không phải điều kiện chặn trực tiếp khi Hủy PR. Thu hồi PR chỉ được thực hiện khi Chờ duyệt hoặc Chờ tiếp nhận (ADR-0015, quyết định Final Fix Phase 4.1).
- Một người đủ điều kiện có thể thực hiện cả Phê duyệt và Tiếp nhận; creator không tự xử lý PR của mình. Phân công lại chỉ áp dụng bước đang chờ và giữ nguyên trạng thái/vòng. Action phải chỉ rõ version, vòng, bước và hành động, được xác thực trong transaction (ADR-0015).
- **PO:** Nháp → Chờ duyệt → Chờ xác nhận → Hoàn tất. Từ chối cần lý do và cho sửa/gửi lại. Người tạo có thể thu hồi từ hai trạng thái chờ về Nháp, cần lý do và vô hiệu vòng cũ. Chuyển giao chỉ ở Chờ duyệt, cần ứng viên hợp lệ và lý do. Chỉ người tạo xác nhận với `PO.CREATE` đúng scope. Người tạo có thể hủy Nháp, Bị từ chối hoặc Hoàn tất, cần lý do và không còn GRR chưa hủy tham chiếu. [BA Specification §8](runbooks/po0-ba-specification.md#8-workflow).
- GRR Đã duyệt không Thu hồi/Hủy khi còn GR chưa Hủy.
- GR Đã duyệt không Hủy trực tiếp; được Thu hồi theo điều kiện §2.2. GI Đã duyệt không Thu hồi/Hủy.
- GIR Đã duyệt: Thu hồi về Nháp chỉ khi chưa có GI, hoặc mọi GI liên quan đã Hủy và không có xuất kho thực tế (§10.4). Hoàn thành xuất: §10.3.
- Chứng từ Đã duyệt không sửa nội dung; ghi chú bổ sung chỉ được thêm, có người tạo và thời điểm.

## 7. Đồng thời và tính toàn vẹn
- Tại các điểm Gửi duyệt/Duyệt phải kiểm tra lại hạn mức tương ứng và trạng thái nguồn; thao tác đồng thời không được tạo vượt số lượng.
- Khi Gửi duyệt GI, phải giữ chỗ số lượng/SN và xác nhận tồn trong cùng một thao tác nhất quán.
- Không tính trùng lượng đã xuất và phần cam kết chưa xuất.
- GIR không giữ chỗ tồn; hạn mức GIR là hạn mức theo dòng HĐ (§10.1), không đồng nhất với tồn kho.

## 8. Chưa chốt, không tự suy diễn
1. ~~Đổi PN chính thức sang PN chính thức khác tại PO/GRR~~ — đã chốt §1a.
2. ~~Sửa HĐ đã được tham chiếu~~ — đã chốt §9.1.
3. ~~Hạn mức giao theo HĐ~~ — đã chốt §10.1 (trừ hạn mức riêng theo từng Product của dòng HĐ — chưa chốt).
4. ~~Giới hạn số lượng GIR hàng có sẵn~~ — đã chốt §3.
5. ~~GIR hàng có sẵn có cần khách hàng~~ — đã chốt: bắt buộc HĐ (khách hàng theo HĐ).
6. Trạng thái đề xuất Product của baseline legacy được lưu trong ADR-0009.
7. ~~Trạng thái thực hiện GIR~~ — đã chốt §10.3.

## 9. HĐ bán

Thiết kế Phase 5.2.3 đã được BA chốt và áp dụng khi Phase B triển khai. [Assessment Phase A](runbooks/pr19-phase-5.2.3a-sales-contract-assessment.md) ghi nhận các khác biệt với ứng dụng hiện tại.
### 9.1 Vòng đời

**OA4.0 BA Accepted.** Nhóm Sales/PM phụ trách dùng khi phân công; chốt HĐ kiểm lại eligibility của Sales. PM ứng viên cần PR.CREATE và PR.VIEW có scope hiệu lực không rỗng, cùng HĐ.VIEW khớp HĐ dự kiến. Chỉ định PM dùng `SALES_CONTRACT.ASSIGN_PM` và HĐ.VIEW, kiểm scope trước/sau. DRAFT theo H-01, ACTIVE cho phép đổi PM, CANCELED cấm. Có thể gỡ PM; mọi thay đổi có version và audit, đổi/gỡ PM đã lưu cần lý do. Quy tắc này áp vào HĐ tại OA4.2. OA4.5 bỏ pool PR cũ, cấu hình ứng viên theo nhóm Vai trò và Người dùng. [D01, D02, D06](runbooks/oa4.0-current-state-review.md#5-quyết-định-ba-đã-duyệt)

- Trạng thái: `DRAFT`, `ACTIVE`, `CANCELED`. Không có workflow phê duyệt HĐ; không dùng `approval_status`.
- **OA6.5a (Phase 5.2.3, BA chốt 2026-11-30).** Bắt buộc khi lưu nháp và chốt: tên HĐ, khách hàng, Sales phụ trách, ngày HĐ (mặc định hôm nay khi tạo). Tùy chọn: số hợp đồng thực tế, ngày giao dự kiến, diễn giải. Số hợp đồng thực tế trim đầu cuối, rỗng chuẩn hóa thành null, duy nhất toàn hệ thống không phân biệt hoa/thường (unique index DB, lỗi `SC_EXTERNAL_NUMBER_DUPLICATE`), HĐ đã hủy vẫn giữ số và không tái sử dụng. PM phụ trách và một file hợp đồng: tùy chọn khi lưu nháp, **bắt buộc khi chốt** (D02, P4). `DRAFT` thêm/thay/xóa file theo quyền sửa HĐ, Data Scope và H-01, cùng transaction với thông tin HĐ, kiểm version và ghi History; `ACTIVE`/`CANCELED` chỉ tải theo VIEW + scope. File được thay vẫn lưu và tải được qua History. Dùng giới hạn dung lượng/định dạng của Common. Hệ thống cấp mã HĐ duy nhất, bất biến khi lưu lần đầu và quản lý audit. Không có dữ liệu legacy: migration dừng nếu còn HĐ cũ (Clean Reset OA6.6).
- Lưu nháp chấp nhận grid trống, mọi dòng đã nhập phải hợp lệ. Create/Edit lưu **toàn chứng từ** (thông tin chung, dòng, PM, file) trong một transaction với intent `DRAFT` hoặc `ACTIVATE`; Chốt trực tiếp từ Create/Edit, cần ít nhất một dòng, Sales và PM hợp lệ, có file; lỗi bất kỳ rollback toàn bộ. Edit giữ ID dòng hiện có, kiểm version (409 `STALE_VERSION`). Create idempotent theo người tạo + request key (cùng payload trả cùng HĐ, payload khác 409 `SC_REQUEST_REUSED`). Không còn API lưu từng dòng. Lỗi trường trả `fieldIssue` (trường header hoặc chỉ số dòng + trường).
- **PM trên form (P4):** Create/Edit `DRAFT` chọn/đổi PM trong cùng lần lưu, cần `SALES_CONTRACT.ASSIGN_PM` + scope trên HĐ dự kiến và ứng viên hợp lệ của `SC_RESPONSIBLE_PM`; không gửi PM thì giữ nguyên (người không có ASSIGN_PM vẫn lưu được các trường khác). Thay PM đã lưu cần lý do, ghi History `ASSIGN_PM`. `ACTIVE` giữ nghiệp vụ phân công lại riêng (lý do, version, audit) và không được gỡ PM; `CANCELED` cấm.
- **Khả năng hủy (P3):** chi tiết HĐ trả `canCancel` và `cancelBlockedReason` (`NOT_ALLOWED` | `INVALID_STATUS` | `SALES_CONTRACT_IN_USE`), không nêu PR/GIR cụ thể; backend vẫn kiểm lại khi hủy. Chi tiết cũng trả `canCreatePr` (ACTIVE, người xem là Sales/PM phụ trách và có PR.CREATE + PR.VIEW).
- **Sales phụ trách HĐ** (đã chốt 2026-11-14, CT5/CT17): bắt buộc chỉ định; chỉnh được khi HĐ `DRAFT` theo phân quyền sửa HĐ; **khóa từ khi `ACTIVE`** (HĐ không có trạng thái `APPROVED` — mốc khóa là chốt HĐ). MVP không chuyển giao tồn giữa Sales.
- Chỉ HĐ `ACTIVE` được tham chiếu khi tạo PR/GIR.
- HĐ `ACTIVE` khóa nội dung nghiệp vụ. Từ OA4.2, phân công PM là ngoại lệ theo D02. HĐ đã được PR/GIR tham chiếu khóa khách hàng, PN, UoM, số lượng và điều khoản liên quan, kể cả khi chưa chốt.
- HĐ không quay lại `DRAFT` sau khi `ACTIVE`.
- Hủy chuyển `DRAFT` hoặc `ACTIVE` sang `CANCELED` khi người thao tác có VIEW và CREATE khớp scope và HĐ không còn PR/GIR chưa hủy tham chiếu. Với `DRAFT`, H-01 yêu cầu người tạo hoặc Sales phụ trách. HĐ đã hủy trả `INVALID_STATUS` khi yêu cầu hủy lại. `ACTIVE` và `CANCELED` khóa thông tin chung, hàng hóa và file. File tải theo quyền xem; PR không kế thừa file. Người có quyền xem được thêm ghi chú append-only ở mọi trạng thái.
- **OA6.1:** hủy bắt buộc lý do (DRAFT và ACTIVE), kiểm và tăng `version`, ghi History `CANCEL` cùng transaction; quyền, scope, H-01 và `SALES_CONTRACT_IN_USE` giữ nguyên (D03). Ghi chú append-only cho người có VIEW trong scope ở mọi trạng thái (D08). History ghi tạo HĐ, sửa thông tin chung, thêm/sửa/xóa dòng (snapshot, trước/sau), chốt, hủy và phân công PM (D05); không backfill lịch sử cũ.
- Ngoài MVP: phụ lục, điều chỉnh HĐ đã chốt, versioning.

### 9.2 Dòng HĐ
- Mỗi dòng HĐ có ID riêng và chỉ lưu thông tin hàng hóa theo hợp đồng (S05): mã, tên, mô tả, ghi chú dòng, số lượng, ĐVT; **không** lưu FK Product/Mã tạm (OA6.5a). Mã/tên là text bắt buộc (trim), ĐVT chọn từ danh mục, số lượng dương tối đa ba chữ số thập phân; mô tả và ghi chú tùy chọn. Trùng mã chỉ cảnh báo. Danh mục chỉ dùng để nhập nhanh (SC-LINE-INPUT-001, [ADR-0017](architecture/decisions/ADR-0017-pr-business-completion.md)); PR map dòng HĐ bằng ID dòng.
- PR xác định mã nội bộ và liên kết nhu cầu theo ID dòng HĐ. Chứng từ sau kế thừa liên kết nguồn phù hợp.
- **OA6.3a (D01, D09):** luồng đề xuất/xác nhận mã giao đã gỡ (bảng `sales_contract_line_products`, quyền `SALES_CONTRACT.PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, API, UI). Mã nội bộ xác định tại dòng PR; GIR kế thừa qua dòng PR nguồn, không mapping lại.
#### Hành vi legacy của baseline (đã gỡ tại OA6.3a, giữ để tra cứu)

- Đề xuất mapping dòng HĐ ↔ Product có trạng thái `PENDING` → `APPROVED` | `REJECTED` (PM tạo, Sales quyết định). Đây là trạng thái của đề xuất, không phải `approval_status` chứng từ.
- Không cho thu hồi xác nhận (`APPROVED`) đang được dòng GIR hàng bán chưa `CANCELED` sử dụng. Dòng GIR vật tư cùng Product không tính là sử dụng xác nhận này.
- Đề xuất `PENDING`/`REJECTED` không làm Product thành "đã sử dụng" (§1c).
- Không có hạn mức riêng theo từng Product; chỉ hạn mức theo dòng HĐ (§10.1).

## 10. Hạn mức, hoàn thành xuất, thu hồi GIR — đã chốt (2026-11-13)
### 10.1 Hạn mức theo dòng HĐ
- Quản lý theo **`sales_contract_line_id`**, không cộng gộp theo PN. Chỉ dòng GIR hàng bán chiếm hạn mức; luồng A (theo PR) và B (trực tiếp) **dùng chung** một hạn mức của dòng HĐ, kể cả khi nhiều PR tham chiếu cùng dòng HĐ. Dòng GIR vật tư không chiếm (ADR-0012).
- **Trạng thái chiếm hạn mức** (đã chốt 2026-11-13, CT2; **thay thế** quy tắc cũ "GIR `DRAFT` chiếm hạn mức"): `WAITING_FOR_APPROVE`, `REJECTED`, `APPROVED` chiếm; `DRAFT` và `CANCELED` không chiếm. `REJECTED` giữ hạn mức vì có thể sửa và Gửi duyệt lại. Áp dụng như nhau cho hạn mức giao dòng HĐ và hạn mức dòng PR (§3).
- GIR `COMPLETED` chỉ chiếm bằng số lượng thực xuất (GI `APPROVED`).
- UI hiển thị số lượng HĐ, đã đề nghị ở GIR khác, còn được đề nghị.
- Backend kiểm tra hạn mức khi **Gửi duyệt** (kể cả GIR `DRAFT` đã tạo từ trước) và kiểm tra lại khi **Duyệt**. Lưu `DRAFT` không bị chặn bởi hạn mức (UI vẫn hiển thị số còn lại). Sửa số lượng GIR `REJECTED`: kiểm tra lại hạn mức, không tính trùng lượng chính GIR đó đang giữ. Chống race condition bằng transaction/khóa khi nhiều GIR cùng dùng một hạn mức.
- Lượng đã thực xuất (GI `APPROVED`) tính theo quy tắc hiện hữu: GIR `COMPLETED` chỉ chiếm bằng lượng thực xuất (§10.3); không cộng trùng GIR và GI.
- `AVAILABLE_STOCK` còn bị giới hạn bởi tồn khả dụng của người phụ trách nguồn hàng (§3). Luồng A còn bị giới hạn bởi hạn mức dòng PR (§3).

### 10.2 Phụ trách
- PM phụ trách GIR; Quản lý kho phụ trách GI.

### 10.3 Hoàn thành xuất
- Quản lý kho "Xác nhận hoàn thành xuất" từ màn hình GI; hiệu lực cho toàn bộ GIR.
- GIR giữ `approval_status = APPROVED`; trạng thái thực hiện riêng `execution_status`: `NOT_STARTED` (chưa có GI `APPROVED`) → `IN_PROGRESS` (có GI `APPROVED`) → `COMPLETED` (đã xác nhận hoàn thành).
- Chặn nếu còn GI `DRAFT`, `WAITING_FOR_APPROVE` hoặc `REJECTED`; phải xử lý/Hủy trước, không tự động Hủy.
- Hoàn thành khi lượng thực xuất < số lượng GIR: **bắt buộc lý do**.
- GI `APPROVED` và lịch sử xuất giữ nguyên; GI `CANCELED` không tính vào lượng thực xuất.
- Khi hoàn thành: tổng hợp lượng thực xuất, giải phóng phần chưa xuất khỏi hạn mức HĐ; không cho tạo GI mới.
- Thực hiện trong transaction có khóa để không có GI mới phát sinh đồng thời.
- Thay thế quy tắc "đóng sớm" cũ.

### 10.4 Thu hồi GIR
- Thu hồi đưa GIR về `DRAFT`; phải Gửi duyệt và duyệt lại.
- GIR `APPROVED` chưa có GI: được Thu hồi.
- GIR đã có GI: chỉ Thu hồi khi mọi GI liên quan đã Hủy và không có xuất kho thực tế.
- GIR đang trong quy trình duyệt không sửa trực tiếp.
- `AVAILABLE_STOCK`: Thu hồi làm mất hiệu lực xác nhận của vòng duyệt cũ; duyệt lại từ bước người phụ trách nguồn hàng.
- Điều kiện Thu hồi PR/PO/GRR và quy tắc Inventory đã chốt giữ nguyên.

## 11. Đánh số và hủy chứng từ — đã chốt (2026-11-13)
- HĐ, PR, PO, GRR, GR, GIR, GI tự sinh `document_number` khi tạo.
- Định dạng đề xuất: `SC-2026-000001`, `PR-2026-000001`, `PO-2026-000001`, `GRR-2026-000001`, `GR-2026-000001`, `GIR-2026-000001`, `GI-2026-000001`.
- Mỗi loại một dãy số riêng, reset theo năm; không đánh số theo kho.
- **Không xóa chứng từ, kể cả `DRAFT`**; chỉ Hủy (`CANCELED`) theo điều kiện nghiệp vụ.
- Số đã cấp bất biến, không đánh số lùi, không tái sử dụng; chấp nhận khoảng trống khi chứng từ bị hủy.
- ID database tách biệt số chứng từ; không trùng khi tạo đồng thời.
- Ngoài MVP: đánh số lại, tích hợp kế toán.

## 12. Giao diện chứng từ — đã chốt (2026-11-13)
- Tab chung: Thông tin chung, Người phê duyệt, Hồ sơ đính kèm, Ghi chú. GR thêm "Chi tiết hàng nhập kho".
- MVP chỉ cần file đính kèm và ghi chú cơ bản. File lưu ở local storage của backend; metadata trong DB.

## Quy ước thuật ngữ và tên bảng
PR = Purchase Requisition (`purchase_requisitions`); PO = Purchase Order (`purchase_orders`); GRR = Goods Receipt Request (`goods_receipt_requests`); GR = Goods Receipt (`goods_receipts`); GIR = Goods Issue Request (`goods_issue_requests`); GI = Goods Issue (`goods_issues`). Các bảng dòng dùng hậu tố `_lines`. Tham chiếu chi tiết xem `01-MVP-SCOPE.md`.
