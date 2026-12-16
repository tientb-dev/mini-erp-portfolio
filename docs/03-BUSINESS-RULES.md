# Mini ERP MVP — Quy tắc nghiệp vụ
**Trạng thái:** MVP baseline (2026-11-13). Thay đổi tiếp theo phải ghi nhận qua ADR/OPEN-QUESTIONS. **INV1 (08/12/2026):** BA-01…BA-09 nhập kho đã chốt tại §1e, §2a, §2b, §5a ([ADR-0019](architecture/decisions/ADR-0019-inventory-inbound-common.md)); nội dung B/D và FIFO chuyển vào khối lịch sử. **INV5.1 (14/12/2026):** Outbound theo Nhóm kho — WH-GROUP-001…003, §3 OUT-GIR, §3b OUT-INV, §4 OUT-GI, §10.2–10.3 ([ADR-0021](architecture/decisions/ADR-0021-outbound-common-warehouse-group.md), [runbook](runbooks/inv5.1-outbound-specification.md)); **BA PASS**, O1–O5 đã chốt.

## Hồ sơ chứng từ

- **DOSSIER-001.** Hồ sơ dùng định danh loại chứng từ của Common Document Records. Module sở hữu chứng từ kiểm tra tồn tại, phạm vi đọc và trạng thái.
- **DOSSIER-002.** Loại hồ sơ có mã duy nhất, tên, mô tả và trạng thái. Cấu hình theo loại chứng từ có thứ tự. Loại từng được áp dụng được giữ lại. Loại Inactive vẫn hiển thị trong cấu hình cũ và được bỏ qua khi tạo snapshot.
- **DOSSIER-003.** Có bản giấy mặc định bỏ tích và độc lập với file đính kèm. Ngày phát hành, người phát hành và ghi chú là metadata tùy chọn của hồ sơ. Người có quyền quản lý có thể sửa các trường này bất kể Có bản giấy. Bỏ tích giữ lại metadata.
- **DOSSIER-004.** Mỗi loại hồ sơ chỉ có tối đa một file hiện hành trên một chứng từ. Giữ liên kết đã kết thúc để truy vết và giữ nguyên nội dung file vật lý đã tham chiếu.
- **DOSSIER-005.** Lưu và phê duyệt chứng từ không phụ thuộc hồ sơ.
- **DOSSIER-006.** Quyền xem và tải theo phạm vi đọc chứng từ. Với PR, quyền `PR.DOSSIER_MANAGE` độc lập với quyền sửa PR, cho phép cập nhật hồ sơ trong phạm vi đọc ở mọi trạng thái trừ Đã hủy. Lưu hồ sơ trong View giữ nguyên header, hàng hóa, phiên bản chứng từ và workflow.
- **Lưu PO và ĐNNK (B23).** Áp dụng COMMON-DOC-SAVE-001 cho cả Nháp và Bị từ chối. Người duyệt dự kiến là lựa chọn tùy chọn của người lập theo cùng điều kiện ứng viên của chứng từ. Gửi duyệt kiểm lại người đã chọn trong ngữ cảnh hiện hành. Với ĐNNK đổi kho, áp dụng GRR-WF-03.
- **DOSSIER-007.** PO quản lý hồ sơ độc lập với PR, gồm phần theo cấu hình và phần bổ sung nhiều file. Create/Edit lưu hồ sơ cùng chứng từ trong một transaction, kể cả khi gửi duyệt trong cùng lần lưu. View lưu hồ sơ độc lập với `PO.DOSSIER_MANAGE` và scope hiệu lực, kể cả sau `DONE`. Việc lưu hồ sơ giữ trạng thái chứng từ và không yêu cầu duyệt lại.
- **DOSSIER-008.** Chụp ID, mã, tên và thứ tự các loại hồ sơ Active khi lưu chứng từ thành công lần đầu, gồm Lưu nháp và Gửi duyệt trực tiếp. Ghi nhận cả snapshot rỗng. Khi cấu hình PR đổi trong Create, báo xung đột, giữ dữ liệu đang nhập và cho đối chiếu lại trước khi lưu. PR tồn tại trước Phase 4.2 giữ hồ sơ trống trong suốt vòng đời.
- **DOSSIER-009.** Create/Edit lưu hồ sơ cùng header, hàng hóa và workflow trong một transaction. View dùng Lưu hồ sơ riêng và kiểm tra phiên bản từng dòng. Upload chuẩn bị file tạm. Lưu thành công mới thay liên kết hiện hành và ghi Activity History với loại hồ sơ, người thực hiện, thời điểm, dữ liệu trước/sau và thao tác file. Khi hồ sơ còn thay đổi chưa lưu, xử lý các thay đổi trước khi chạy thao tác workflow riêng.

## Vòng đời Master Data

Mã chính, Mã tạm, Hãng, Đơn vị tính, Chi nhánh, Nhóm kho, Kho, Vị trí lưu, Khách hàng, Nhà cung cấp, Tiền tệ, Thuế suất và Loại hồ sơ chỉ dùng Active/Inactive. Mọi bản ghi được giữ, kể cả bản ghi chưa sử dụng. Mô tả danh mục là tùy chọn và độc lập với mô tả trên chứng từ. Khi tạo bản sao, chỉ kế thừa dữ liệu có thể nhập; mã để trống và trạng thái mặc định Active. Tham chiếu không còn hợp lệ cần được chọn lại trước khi lưu.

**Chi nhánh (BRANCH-001, INV1 BA-01).** Mã duy nhất (không phân biệt hoa thường), tên bắt buộc; địa chỉ, mô tả tùy chọn; trạng thái Active/Inactive. Một Chi nhánh có nhiều kho; mỗi kho bắt buộc thuộc đúng một Chi nhánh. Không xóa Chi nhánh đã được tham chiếu (Master Data không xóa). Chi nhánh Inactive không được chọn cho cấu hình mới (gán kho, thêm ứng viên workflow) nhưng kho, cấu hình và chứng từ lịch sử vẫn hiển thị. CRUD, quyền, validation và UI kế thừa Common Master Data. Chi nhánh **không** dùng để phân công nhân viên, làm Data Scope, phân cấp cây hay tổng hợp tồn riêng; vai trò duy nhất là xác định ứng viên workflow kho (§2b). Không dùng đơn vị tổ chức thay Chi nhánh (INV-Q01).

**Vòng đời Chi nhánh và kho (BRANCH-002, INV-Q02 đã chốt).**
- Chặn ngừng hoạt động Chi nhánh khi còn kho Active thuộc Chi nhánh đó.
- Đổi Chi nhánh của kho chỉ được khi kho **chưa từng** được dùng trên bất kỳ chứng từ nào (ĐNNK, PNK, ĐNXK, PXK), kể cả chứng từ Nháp, đã kết thúc hoặc Đã hủy. Từ lần dùng đầu tiên, Chi nhánh của kho bị khóa vĩnh viễn.
- Kho chưa có Chi nhánh (giai đoạn M2a → M2d, BA R01) không được dùng cho quy trình nhập kho mới (`WAREHOUSE_BRANCH_REQUIRED`). Gán Chi nhánh **lần đầu** cho kho chưa có Chi nhánh được phép kể cả khi kho đã dùng; từ đó áp khóa ở trên.
- Không xóa Chi nhánh đang được tham chiếu; Chi nhánh Inactive không dùng cho cấu hình/nghiệp vụ mới; dữ liệu và lịch sử giữ nguyên.
- Backend bắt buộc kiểm các ràng buộc trên dưới khóa hàng phù hợp; UI hiển thị trường Chi nhánh bị khóa kèm lý do.
- Chi nhánh của chứng từ nhập kho luôn suy ra từ kho; người dùng không chọn Chi nhánh độc lập trên chứng từ.
- *INV5.1:* ĐNXK theo Nhóm kho không tham chiếu kho vật lý nên không làm kho "đã dùng"; PXK vẫn tính. Chi nhánh của PXK suy ra từ kho thực xuất.

**Nhóm kho (WH-GROUP-001, INV5.1 B1–B3).** Mã duy nhất (không phân biệt hoa thường), tên bắt buộc, mô tả tùy chọn, trạng thái Active/Inactive; CRUD, quyền, validation và UI kế thừa Common Master Data. Mỗi kho thuộc đúng một Nhóm kho; một Nhóm kho có nhiều kho. Nhóm kho và Chi nhánh là **hai chiều phân loại độc lập**: Chi nhánh xác định ứng viên workflow theo kho vật lý (ĐNNK, PNK, PXK); Nhóm kho xác định phạm vi kho của ĐNXK và ứng viên ĐNXK. Nhóm kho không phải loại Data Scope riêng (dùng qua scope W, [04 §Quyền ĐNXK và PXK](04-PERMISSIONS.md#quyền-đnxk-và-pxk)), không phân cấp cây, không tổng hợp tồn riêng.

**Nhóm kho dự án (WH-GROUP-002, B1–B3, B6).** Một cấu hình hệ thống duy nhất chỉ định Nhóm kho dự án; không hardcode mã/tên. Danh mục hỗ trợ nhiều Nhóm kho, nhưng nghiệp vụ A/C hiện tại chỉ dùng Nhóm kho dự án: ĐNNK (hàng bán A và vật tư C) chỉ chọn kho vật lý thuộc nhóm này (GRR-01); ĐNXK tự xác định nhóm này, chỉ đọc (§3). Chưa cấu hình Nhóm kho dự án → không lập ĐNNK/ĐNXK mới; không fallback. **Mặc định hệ thống (INV5.1a):** System Seeder tạo nhóm `PROJECT` · Nhóm kho dự án (Active) và đặt làm Nhóm kho dự án **chỉ khi chưa có cấu hình**; chạy lại không tạo trùng, không ghi đè tên, trạng thái hay cấu hình Admin đã đặt, không gán kho; mã `PROJECT` đã thuộc nhóm khác → để trống, báo BA. Nghiệp vụ vẫn xác định nhóm qua cấu hình, không theo mã. Nhóm kho khác (vd. doanh nghiệp) do Admin tự định nghĩa.

**Vòng đời Nhóm kho và kho (WH-GROUP-003, B8–B9).**
- Được đổi tên và mô tả Nhóm kho. **Mã Nhóm kho (BA, INV5.1a UAT):** sửa được khi chưa có ĐNNK/PNK/ĐNXK/PXK nào tại kho của nhóm; đã có (kể cả Đã hủy hoặc đã kết thúc) → khóa mã, backend từ chối (`WAREHOUSE_GROUP_CODE_LOCKED`). Điều kiện xét theo chứng từ, không theo mã nhóm; không áp dụng cho danh mục khác.
- Được gán Nhóm kho **lần đầu** cho kho chưa có Nhóm kho (kho legacy), kể cả khi kho đã dùng. Từ khi kho đã phát sinh chứng từ (ĐNNK, PNK, PXK; mọi trạng thái, kể cả Nháp và Đã hủy), Nhóm kho của kho bị khóa vĩnh viễn — cùng điều kiện "đã dùng" của BRANCH-002.
- Chặn ngừng hoạt động Nhóm kho khi còn kho Active thuộc nhóm hoặc khi nhóm đang là Nhóm kho dự án.
- Kho chưa có Nhóm kho không thuộc Nhóm kho dự án nên không được chọn cho ĐNNK mới (mẫu `WAREHOUSE_BRANCH_REQUIRED`).
- **Cấu hình Nhóm kho dự án (BA O1).** Được thiết lập lần đầu và được đổi sang Nhóm kho khác **chỉ khi chưa phát sinh chứng từ nhập/xuất liên quan**: không có ĐNNK, PNK, ĐNXK hay PXK nào (mọi trạng thái, **kể cả Đã hủy**) thuộc Nhóm kho dự án hiện hành hoặc tại kho thuộc nhóm đó. Đã phát sinh → chặn đổi cấu hình. Đổi tên Nhóm kho vẫn được phép.
- Backend kiểm các ràng buộc dưới khóa hàng phù hợp; UI hiển thị trường Nhóm kho bị khóa kèm lý do.

**Vị trí lưu (STORAGE-LOC-001, BA07–BA09 INV2.7 và INV3.5 Q5).** Mỗi vị trí thuộc đúng một kho, có mã và tên bắt buộc, mô tả tùy chọn và trạng thái Active/Inactive. Mã duy nhất trong kho, không phân biệt hoa thường. Từ lần đầu được chọn trên chi tiết PNK (mọi trạng thái, kể cả Đã hủy) hoặc Inventory, vị trí giữ nguyên kho trực thuộc, kể cả khi bỏ tham chiếu hoặc thu hồi PNK. Master Data không xóa vị trí. Vị trí Inactive tiếp tục hiển thị trên dữ liệu đã ghi và chỉ vị trí Active được chọn mới. Số dư tồn được quản lý theo kho.

Hãng và NCC là hai danh mục độc lập. PR và Danh sách hàng cần mua chọn NCC đang hoạt động, không lọc hay gợi ý theo Hãng (Q-PO3-1).

## 1. Số lượng và liên kết mua hàng — đã chốt
- Mỗi PR thuộc một HĐ `ACTIVE` (cấp chứng từ); mỗi dòng PR giữ snapshot yêu cầu ban đầu; có nhiều dòng và có thể lặp PN/mã tạm.
- **Phân loại dòng** (đã chốt 2026-11-13, ADR-0012): mỗi dòng PR có phân loại tường minh hàng bán/vật tư; MVP không trộn hai loại trong một PR.
- **Product không mang phân loại cố định** (đã chốt 2026-11-14, sau UAT Round 1): hàng bán / vật tư là mục đích nghiệp vụ của **chứng từ** (YCMH, ĐNXK), không phải thuộc tính của Product. Cùng một Product có thể dùng trong A/B hoặc C/D; luồng D được dùng Product từng được mua dưới dạng hàng bán nếu nguồn hợp lệ (HĐ nguồn + Sales nguồn) và có mục đích sử dụng. Vẫn không trộn hàng bán và vật tư trong một chứng từ. Không thêm phân loại vào danh mục Product.
- **Liên kết dòng HĐ (DEC-19-02):** PR hàng bán và vật tư chọn hàng từ toàn bộ danh mục. Hàng bán bắt buộc liên kết một dòng HĐ đúng hợp đồng trước Gửi duyệt; Vật tư có thể để trống. Một dòng HĐ có thể liên kết nhiều dòng PR. Thiết kế HĐ mới dùng mapping thủ công theo ID dòng. Baseline kỹ thuật còn gợi ý theo FK legacy. Không có hạn mức Σ PR ≤ dòng HĐ.
- **Trùng mã (DEC-19-01):** cho phép trùng mã chính hoặc mã tạm, kể cả cùng NCC. Grid cảnh báo mềm và tự bỏ cảnh báo khi hết trùng. Không gộp dòng và không đặt khóa duy nhất theo mã hàng hoặc mã hàng + NCC. Liên kết và hạn mức theo ID dòng.
- PO có một nhà cung cấp; dòng PO tham chiếu một dòng PR; không gộp các dòng PR (kể cả cùng Product). Trong cùng PO mỗi dòng PR được tham chiếu tối đa một lần; một dòng PR được xuất hiện ở nhiều PO khác nhau (đã chốt 2026-11-13).
- Khi gửi duyệt PO, backend kiểm tra đơn giá từng dòng lớn hơn 0 và không vượt đơn giá của dòng PR đã duyệt trên cùng cơ sở tiền tệ, ĐVT và giá trước thuế.
- **SL đã phân bổ** = tổng SL dòng PO tham chiếu ID dòng PR trên mọi PO chưa `CANCELED`. **SL còn được đặt** = SL dòng PR − SL đã phân bổ. Lưu Nháp giữ SL vô thời hạn. Giảm SL, bỏ dòng hoặc hủy PO hoàn lại SL khi commit. Backend kiểm tra tổng không vượt SL dòng PR dưới khóa dòng nguồn trong transaction. Hạn mức GIR A/C dùng riêng **SL đã đặt PO `DONE`** (tổng trên PO `DONE`, §3); hai số này không thay thế nhau và CT1 sửa đổi (PROD5.2a) không đổi nghĩa SL đã phân bổ/còn được đặt.
- PO kế thừa tiền tệ PR, dùng tỷ giá riêng theo Catalog/Manual. Có thể gom các PR cùng tiền tệ khác tỷ giá. Thuế mặc định từ dòng PR, được chọn thuế suất danh mục và không bị giới hạn bởi mức thuế PR. Tính tiền theo §1d.
- Một GRR tham chiếu một PO Hoàn tất (`DONE`), một kho; mỗi dòng GRR tham chiếu một dòng PO. Trong cùng GRR, mỗi dòng PO được chọn tối đa một lần và không được tách.
- Tổng số lượng mọi GRR **chưa Hủy** (Nháp, Chờ duyệt, Bị từ chối, Đã duyệt) theo dòng PO không vượt số lượng dòng PO Hoàn tất (GRR-LIMIT-01, INV-Q12). *Superseded:* quy tắc cũ "chỉ GRR Chờ duyệt + Đã duyệt chiếm hạn mức" bị thay bởi INV-Q12.
- GRR có thể chọn một phần dòng/số lượng của PO; không tự tăng vượt hạn mức.
- **Tình trạng nhập kho của PO `DONE`** (CT12, BA INV2.6c), độc lập với workflow PO; tự xác định khi đọc từ **số lượng thực nhập** (Σ dòng GR `APPROVED` còn hiệu lực = `received_quantity`). **Không** tính số lượng ĐNNK đang giữ hay ĐNNK đã duyệt; Thu hồi PNK làm tình trạng lùi lại ngay. Áp dụng cho **từng dòng** và **toàn PO**:
  - **Chưa nhập:** dòng có Đã nhập kho = 0; PO khi mọi dòng chưa nhập.
  - **Nhập một phần:** dòng có 0 < Đã nhập kho < Đặt mua; PO khi đã có lượng nhập nhưng chưa phải mọi dòng nhập đủ.
  - **Đã nhập đủ:** dòng có Đã nhập kho = Đặt mua; PO khi mọi dòng nhập đủ.
  - PO List có cột và bộ lọc Tình trạng nhập kho (lọc phía server); giữ các cột tiến độ số lượng (§2c).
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

- DEC-19-07 quy định đơn giá tối đa 4 chữ số thập phân, tỷ giá tối đa 8 và thuế suất phần trăm tối đa 2. Số lượng theo QTY-001 (§1e); giới hạn 3 chữ số thập phân cũ của DEC-19-07 bị thay thế.
- Làm tròn `ROUND_HALF_UP` theo số chữ số thập phân trong snapshot tiền tệ. Thành tiền = ROUND(số lượng × đơn giá). Tiền thuế = ROUND(thành tiền đã làm tròn × thuế suất / 100). Tổng dòng = thành tiền + tiền thuế.
- Tổng thành tiền, tổng thuế và tổng thanh toán của chứng từ lần lượt bằng tổng các giá trị tương ứng của từng dòng đã làm tròn. Backend tính chính thức bằng Decimal chính xác. Thay đổi danh mục tiền tệ hoặc thuế suất giữ nguyên snapshot của chứng từ đã lưu.
- Khi hiển thị, bỏ chữ số 0 thập phân dư của số lượng, đơn giá và tỷ giá. Thành tiền, tiền thuế và tổng thanh toán theo precision của tiền tệ.

## 1e. Số lượng (QTY-001) — đã chốt INV1 BA-07

- Áp dụng xuyên suốt PR → PO → ĐNNK → PNK → ĐNXK → PXK và các số lượng tồn/lô/giữ chỗ suy ra từ chúng.
- Hàng quản lý SN: số lượng nguyên dương. Hàng không quản lý SN: số lượng dương, tối đa 2 chữ số thập phân. Không phụ thuộc đơn vị tính.
- Giá trị không hợp lệ bị từ chối với lỗi rõ ràng; không tự làm tròn ở frontend, backend hay database. Frontend, backend và database dùng cùng quy tắc và cùng định dạng hiển thị (§1d).
- Thay đổi precision/scale phải kiểm tra dữ liệu hiện có trước; không làm mất hoặc âm thầm thay đổi dữ liệu.
- Hạn mức và tổng hợp giữa các chứng từ liên tiếp dùng cùng precision; không để chứng từ sau không nhận được số lượng hợp lệ của chứng từ trước.
- Áp dụng cả dòng HĐ (§9.2) (INV-Q08). Mã tạm: số dương, tối đa 2 chữ số thập phân.
- Khi chọn hoặc xác định mã chính (PR, PO, ĐNNK), kiểm ngay số lượng dòng với cờ SN của mã chính; mã có SN mà số lượng không nguyên → **chặn thao tác xác định mã chính** với lỗi rõ ràng. Backend kiểm lại ở mọi bước nghiệp vụ dùng số lượng đó (lưu, Gửi, Duyệt).
- **Giới hạn số lượng trên dòng chứng từ (BA02, đã chốt):**

  | Loại hàng | Tối thiểu | Tối đa | Thập phân |
  |---|---:|---:|---|
  | Có SN | 1 | 999.999.999 | Không |
  | Không SN | 0,01 | 999.999.999,99 | Tối đa 2 |
  | Mã tạm | 0,01 | 999.999.999,99 | Tối đa 2 |

  Áp dụng cho số lượng từng dòng HĐ → PR → PO → ĐNNK → PNK → ĐNXK → PXK (gồm chi tiết PNK, lô và phân bổ của dòng PXK). Số dư tồn, giữ chỗ, đã nhận, còn lại và các số tổng hợp **không** chịu giới hạn tối đa này; chúng vẫn tối đa 2 chữ số thập phân và giữ quy tắc dấu hiện có (≥ 0).
- **Toàn vẹn ở database (BA01, đã chốt):** database từ chối số lượng sai precision hoặc vượt tối đa, kể cả khi ghi bằng SQL trực tiếp; không bao giờ tự làm tròn hay cắt (1,255 không thành 1,26; 0,001 không thành 0; 2,999 không thành 3). Quy tắc SN (cần cờ của mã hàng) do backend bắt buộc.
- Phân biệt validation nghiệp vụ (từ chối) với hành vi làm tròn của PostgreSQL khi ép scale: migration chỉ chạy sau preflight không có giá trị vượt 2 chữ số thập phân, vượt tối đa hoặc hàng SN có số lẻ; có vi phạm → dừng, báo cáo, không sửa dữ liệu.
- INV2.4 chuẩn hóa validation số lượng của ĐNXK/PXK hiện có (PXK đang chỉ nhận số nguyên) theo QTY-001, **không** thay đổi workflow xuất kho.

## 1f. Loại mua hàng (PURCHASE-TYPE) — BA-IMP-01, BA-IMP-13 (BA chốt INV2.6a)

- **PURCHASE-TYPE-01.** Loại mua hàng là thuộc tính header PO: `DOMESTIC` (Trong nước) hoặc `IMPORT` (Nhập khẩu). Một PO chỉ có một loại. PO mới mặc định `DOMESTIC`.
- **PURCHASE-TYPE-02.** Không suy ra loại mua hàng từ Product, Hãng hay quốc gia nhà cung cấp. Loại mua hàng độc lập với tiền tệ: PO `DOMESTIC` có thể dùng ngoại tệ và ngược lại.
- **PURCHASE-TYPE-03.** Một PR có thể được phân bổ sang nhiều PO khác loại; PR không có loại mua hàng. Hạn mức Σ PO ≤ PR (§1) không đổi.
- **PURCHASE-TYPE-04.** Chỉ đổi được loại mua hàng khi PO còn sửa được theo Common Workflow (Nháp, Bị từ chối). Vì ĐNNK chỉ lập từ PO `DONE` và PO `DONE` không sửa được, ràng buộc chứng từ phía sau được bảo đảm; muốn đổi loại của PO đã có ĐNNK phải xử lý ĐNNK trước theo quy tắc Hủy PO hiện hành.
- **PURCHASE-TYPE-05.** ĐNNK và PNK kế thừa loại mua hàng từ PO nguồn, không được thay đổi; backend không nhận trường này trong request ĐNNK/PNK.
- **PURCHASE-TYPE-06 (BA-IMP-13).** Migration chuyển toàn bộ PO hiện hữu sang `DOMESTIC`; không tính lại hay thay đổi bất kỳ số liệu tài chính nào đã lưu.

## 1g. Quyền xem giá (PRICE-AUTH) — BA-IMP-03…07, BA-IMP-12 (BA chốt INV2.6a Finalization)

Thiết kế: [ADR-0020](architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md). Quyền: [04 §Quyền xem giá](04-PERMISSIONS.md#quyền-xem-giá-view_price). Common Price Authorization áp dụng xuyên suốt PR, PO, ĐNNK, PNK, Inventory và outbound sau này. Không kế thừa hạn chế phân quyền giá của hệ thống cũ.

- **PRICE-AUTH-01.** Mỗi loại chứng từ có quyền xem giá riêng `<LOẠI>.VIEW_PRICE`: `PR.VIEW_PRICE`, `PO.VIEW_PRICE`, `GRR.VIEW_PRICE`, `GR.VIEW_PRICE`, `INVENTORY.VIEW_PRICE` (§5a INV-FIN); ĐNXK/PXK bổ sung ở milestone outbound. **Không tạo `SALES_CONTRACT.VIEW_PRICE`** vì HĐ không có dữ liệu giá (PQ01); khi HĐ có trường giá thì bổ sung theo cùng cơ chế. Không có quyền xem giá chung toàn hệ thống; không kiểm theo tên role.
- **PRICE-AUTH-02 (BA-IMP-04) — Không Data Scope riêng.** `VIEW_PRICE` chỉ có hiệu lực trên dữ liệu người dùng đã đọc được theo `<LOẠI>.VIEW` + scope; thiếu VIEW thì không có tác dụng. Đánh giá theo **chứng từ đang xem**.
- **PRICE-AUTH-03 — Dữ liệu tài chính kế thừa tại chứng từ đích (PQ04).** Dữ liệu tài chính của chứng từ nguồn cần cho nghiệp vụ của chứng từ đích (ví dụ đơn giá PR đã duyệt trên PO để lập và kiểm PO ≤ PR; đơn giá PO trên ĐNNK; tài chính ĐNNK trên PNK) hiển thị theo `VIEW_PRICE` **của chứng từ đích**. Quyền này không cấp quyền mở chứng từ nguồn hay xem các dữ liệu khác của nó.
- **PRICE-AUTH-04 — Dữ liệu được bảo vệ.** Đơn giá, thành tiền, tiền thuế, thuế suất, tỷ giá, tổng tiền, giá trị quy đổi, thuế nhập khẩu, thuế GTGT nhập khẩu, đơn giá nhập kho và giá trị tồn tham khảo, **tiền tệ của chứng từ** (BA01, chốt INV2.6b), và mọi giá trị dẫn xuất từ chúng. **Không** là dữ liệu giá (PQ05): loại mua hàng, thông tin hóa đơn, thông tin tờ khai và lý do không có tờ khai; các trường này hiển thị theo quyền đọc chứng từ.
- **PRICE-AUTH-05 (BA-IMP-06) — Phạm vi áp dụng.** List, Create, Edit, View, Picker; API response và request; Search, Filter, Sort; Activity History; in chứng từ và Export (khi có); dữ liệu dẫn xuất và Traceability. Không có `VIEW_PRICE`: backend **không trả** trường giá (không trả rồi ẩn ở frontend), không cho tìm kiếm/lọc/sắp xếp theo trường giá; thông báo lỗi validation không tiết lộ giá trị giá.
- **PRICE-AUTH-06 (PQ12) — Activity History.** Giữ mức ghi nhận hiện tại (hành động, trạng thái, vòng, lý do, metadata hiện có); không mở rộng field-level audit cho dữ liệu tài chính. Audit INV2.6a: metadata lịch sử PR/PO hiện không chứa dữ liệu giá ([runbook §3.1](runbooks/inv2.6a-price-and-import-specification.md#31-audit-activity-history-prpo)). Quy tắc cho mọi thay đổi sau: không ghi dữ liệu giá vào metadata lịch sử; nếu buộc phải ghi thì metadata đó chỉ được trả cho người có `VIEW_PRICE` của chứng từ.
- **PRICE-AUTH-07.** Không đổi quyền hồ sơ đính kèm và ghi chú; BA chấp nhận nội dung file/ghi chú có thể chứa giá. Không phân loại hồ sơ tài chính.
- **PRICE-AUTH-08 (BA-IMP-05) — Ghi dữ liệu tài chính.** Không có `EDIT_PRICE`. Sửa trường tài chính cần đồng thời: `<LOẠI>.VIEW_PRICE`, quyền thao tác (CREATE hoặc APPROVE theo bước), Data Scope, trạng thái, phân công workflow và trường đó được phép sửa ở trạng thái/bước đó. Request chứa trường tài chính mà người gửi không được sửa ở ngữ cảnh đó bị **từ chối** (không ghi gì), không bỏ qua âm thầm; thiếu trường tài chính nghĩa là giữ nguyên/kế thừa, không phải xóa.
- **PRICE-AUTH-09 (PQ03, PQ13) — Phụ thuộc quyền.** `PR.CREATE` phụ thuộc `PR.VIEW_PRICE`; `PO.CREATE` phụ thuộc `PO.VIEW_PRICE`: role không được nắm CREATE mà thiếu VIEW_PRICE tương ứng. `GRR.CREATE` và `GR.CREATE` **không** phụ thuộc `VIEW_PRICE`. Không tự cấp `VIEW_PRICE` tại runtime. Thực thi bằng validation dùng chung (Role Management khi lưu role + kiểm khi thao tác PR/PO); không xây dependency engine hay bảng cấu hình riêng. Migration INV2.6b bổ sung `VIEW_PRICE` cho **mọi** role đang nắm CREATE tương ứng, kể cả role tùy chỉnh (PQ15, ngoại lệ có chủ đích để giữ khả năng nghiệp vụ hiện tại). Cơ chế: [04 §Quyền xem giá](04-PERMISSIONS.md#quyền-xem-giá-view_price).
- **PRICE-AUTH-09a (BA chốt INV2.6b, G2) — Phạm vi yêu cầu VIEW_PRICE của PR/PO.** `PR/PO.VIEW_PRICE` bắt buộc khi **tạo/sửa nội dung** PR/PO (Create, Save, Update, Submit kèm sửa, các Picker dùng để lập chứng từ). **Không** yêu cầu cho thao tác workflow (Gửi duyệt không kèm sửa, Thu hồi, Hủy, Xác nhận đặt hàng), hồ sơ đính kèm và ghi chú: người nắm CREATE (dữ liệu trước kiểm tra) thiếu VIEW_PRICE vẫn thực hiện được và response không chứa giá.
- **PRICE-AUTH-10 — Không làm mất giá.** Người không có `VIEW_PRICE` (chỉ còn xảy ra ở ĐNNK/PNK) vẫn tạo/sửa/gửi khi có quyền thao tác. Backend tự kế thừa và tính dữ liệu tài chính từ nguồn, giữ nguyên giá trị đã lưu và thực thi các quy tắc reset (GRR-FIN-08) bất kể người thao tác có xem giá hay không.
- **PRICE-AUTH-11 (PQ10) — Trạng thái hoàn thiện tài chính.** Người đọc được chứng từ nhưng không có `VIEW_PRICE` được thấy trạng thái Đầy đủ/Chưa đầy đủ, không thấy giá trị và không thấy trường nào còn thiếu. Trạng thái tính từ dữ liệu khi đọc, không lưu DB.
- **PRICE-AUTH-12 — Triển khai theo giai đoạn (BA-IMP-07).** PR, PO tại INV2.6b; ĐNNK tại INV2.6d; PNK tại INV2.7; Inventory và Traceability tại INV3; outbound tại milestone outbound. Không đổi workflow chứng từ đã nghiệm thu ngoài phạm vi trên.

## 1d. Active/Inactive của Master Data

- Tất cả Master Data mới mặc định Active. Ngừng sử dụng giữ nguyên ID, lịch sử và liên kết. Không áp bộ lọc Active toàn cục lên danh sách quản trị hay dữ liệu lịch sử.
- Chỉ chọn bản ghi Active khi gán mới hoặc đổi tham chiếu. Khi sửa có thể giữ giá trị Inactive đã lưu. Chứng từ nguồn hợp lệ tiếp tục truyền tham chiếu đã lưu qua chuỗi nghiệp vụ. Backend xác định từ bản ghi đang sửa hoặc nguồn đã xác thực trong transaction.
- Mã chính, mã tạm, khách hàng, NCC và thuế suất được phép Inactive dù đã được dùng. Hãng và ĐVT bị chặn khi còn mã chính Active. Kích hoạt lại mã chính yêu cầu cả Hãng và ĐVT Active.
- Kho bị chặn nếu có tồn thực tế dương hoặc chứng từ kho chưa hoàn tất **tại kho đó**. GRR còn mở khi chưa hủy và chưa có GR Đã duyệt; GR và GI đóng ở Đã duyệt hoặc Đã hủy. *INV5.1 (B9):* ĐNXK thuộc Nhóm kho, không thuộc kho, nên ĐNXK mở không chặn ngừng một kho; hàng của ĐNXK mở vẫn được bảo vệ vì tồn dương và ĐNNK/PNK/PXK mở tại kho đều chặn ngừng. *Superseded:* "GIR đóng khi hoàn tất xuất hoặc bị hủy" là điều kiện chặn ngừng kho (mô hình GIR một kho). Ngừng Nhóm kho: WH-GROUP-003.
- Tiền tệ mặc định VND luôn Active. Chuyển trạng thái danh mục không cascade.
- Khi kiểm tra gán mới và chuyển trạng thái đồng thời, dùng khóa hàng trên bản ghi danh mục. Tạo hoặc kích hoạt mã chính khóa Hãng và ĐVT để tuần tự với kiểm tra ngừng sử dụng.

## 2. GR và chi tiết — đã chốt
- Một GRR Đã duyệt có tối đa một GR không Hủy; có thể tạo GR thay thế nếu GR cũ đã Hủy.
- GR kế thừa toàn bộ dòng, PN, số lượng và kho từ GRR, không tự chỉnh số lượng.
- PN quản lý SN: N đơn vị = N dòng chi tiết, mỗi dòng số lượng 1, SN bắt buộc khi Gửi duyệt.
- PN không quản lý SN: một dòng chi tiết với số lượng kế thừa, không có SN.
- Vị trí lưu và bảo hành là tùy chọn, khai báo theo GR-DET-04/05; vị trí chỉ mang tính lịch sử, không quản lý tồn theo vị trí.
- Quyền sửa chi tiết theo trạng thái: GR-DET-01…03 (§2b). Người tạo chịu trách nhiệm Gửi.
- SN duy nhất toàn lịch sử theo PN+SN sau chuẩn hóa (trim hai đầu, không phân biệt hoa thường), kể cả khi SN đã xuất.
- Ba cấp dữ liệu: dòng GRR (`goods_receipt_request_lines`) → dòng GR kế thừa (`goods_receipt_lines`) → chi tiết rã từ từng dòng GR (`goods_receipt_details`). SN khai báo tại `goods_receipt_details`.
- `goods_receipt_details` là dữ liệu chứng từ, độc lập với Inventory; không bị xóa khi Thu hồi hoặc Hủy GR.
- **Không giữ chỗ SN ở GR chưa Đã duyệt.** Hai GR chưa Đã duyệt có thể khai báo trùng SN.
- Kiểm tra SN là toàn bộ chứng từ; thiếu SN, SN trùng trong cùng chứng từ hoặc trùng SN đã ghi nhận nhập kho thì chặn. **INV1:** kiểm tra này chạy tại **Xem xét** (và lại tại Duyệt); Gửi xem xét cho phép chi tiết chưa đầy đủ nhưng vẫn chặn SN trùng trong chứng từ hoặc đã nhập kho nếu đã khai báo (§2b).
- Trùng SN với GR chưa Đã duyệt khác **không** chặn Gửi hoặc Xem xét.
- **Duyệt GR** (duyệt cuối) kiểm tra lại toàn bộ: PN + normalized SN hợp lệ và chưa từng được ghi nhận nhập kho; nếu không hợp lệ/trùng thì chặn Duyệt nguyên chứng từ và trả lỗi rõ ràng; GR **giữ nguyên Chờ duyệt** để người duyệt có thể Từ chối. Phải an toàn khi hai GR được duyệt đồng thời.
- Chỉ GR **Đã duyệt** tác động Inventory (tăng tồn, ghi biến động nhập, tạo SN và lịch sử SN) trong cùng một thao tác nhất quán. GR Nháp/Chờ duyệt/Bị từ chối/Đã hủy không tác động Inventory.
- SN đã từng được ghi nhận nhập kho (kể cả đã xuất) không được dùng lại như SN mới.
- Chặn lưu đè khi dữ liệu người dùng đang sửa đã cũ.

### 2.1 Hủy GR — đã chốt
- Nháp → Đã hủy và Bị từ chối → Đã hủy: được phép, **bắt buộc lý do** theo Common (COMMON-DOC-FOOTER-001, như PO và ĐNNK; BA01 INV2.7).
- Chờ duyệt: phải Thu hồi trước khi Hủy. Đã duyệt: không Hủy trực tiếp.
- Đã hủy là trạng thái kết thúc: không sửa, không Gửi duyệt lại.
- Hủy chỉ đổi trạng thái, không xóa dữ liệu GR. GR chưa từng Đã duyệt khi Hủy không tác động Inventory.
- Khi GR đã Hủy, GRR được tạo GR mới nếu vẫn đáp ứng điều kiện (tối đa một GR chưa Hủy).

### 2.2 Thu hồi GR — đã chốt
- **Chờ xem xét hoặc Chờ duyệt → Nháp:** không tác động Inventory; vô hiệu vòng hiện tại; sau đó có thể sửa, Gửi lại hoặc Hủy. Gửi lại chạy đủ Xem xét và Duyệt, không dùng kết quả xem xét của vòng trước.
- **Đã duyệt → Nháp:** được phép khi toàn bộ tác động tồn kho của lần duyệt đó còn hoàn tác được:
  - PN có SN: không SN nào của GR còn được tham chiếu bởi GI chưa Hủy (Nháp, Chờ duyệt, Bị từ chối, Đã duyệt). Hệ thống không tự gỡ SN khỏi GI; tham chiếu đã được gỡ hợp lệ hoặc GI đã Hủy thì không còn chặn. Dòng SN trên GI đã Hủy được giữ nguyên để truy vết.
  - PN không SN (đã chốt 2026-11-14, CT14; thay quy tắc cũ xét tổng Kho + PN): chặn nếu **lô của GR** đã được GI phân bổ/giữ chỗ (GI `WAITING_FOR_APPROVE`) hoặc đã phát sinh xuất kho (GI `APPROVED`). Hệ thống **không** tự phân bổ lại GI sang lô khác.
  - **GR tham chiếu trên GIR** (đã chốt 2026-11-13, CT11): chặn Thu hồi nếu GR đang được hiển thị làm GR tham chiếu (§3a) của bất kỳ dòng GIR chưa `CANCELED`. Không có hoặc mọi GIR đó đã Hủy → vẫn phải qua các kiểm tra tồn kho ở trên. Hệ thống **không** tự chuyển GR tham chiếu của GIR còn hiệu lực sang GR khác. Thu hồi hợp lệ → GR tham chiếu của dòng PR chuyển sang GR `APPROVED` còn hiệu lực **sớm nhất** khác (nếu có; không có → để trống); không thay đổi GIR còn hiệu lực (2026-11-14).
  - **GIR đã có PXK** (đã chốt 2026-11-14, quy tắc cuối của CT11): nếu một GIR chưa `CANCELED` có dòng tham chiếu dòng PR của GR **và** GIR đó có ít nhất một GI chưa `CANCELED` (kể cả Nháp/Bị từ chối), chặn Thu hồi **mọi** GR của dòng PR đó (không chỉ GR đầu tiên), kể cả GR có lô chưa được GI nào chọn. Mọi GI đã Hủy → chỉ còn quy tắc GR đầu tiên ở trên. Liên hệ chỉ xét theo dòng PR (GR → dòng PO → dòng PR → dòng GIR), không theo Product, kho hay HĐ.
  - Một dòng hoặc một SN không đạt → từ chối Thu hồi **toàn bộ** GR, không hoàn tác một phần.
- Thu hồi Đã duyệt thành công: hoàn tác toàn bộ tác động tồn kho của lần duyệt đó (Inventory hiện hành không còn thể hiện hàng đã thu hồi); giữ nguyên `goods_receipt_details`; tiến độ nhập PO được tính lại; GR được sửa và duyệt lại theo workflow. Lần duyệt mới ghi nhận Inventory theo dữ liệu GR tại thời điểm đó.
- Kiểm tra và cập nhật trong cùng một thao tác nhất quán, có khóa phù hợp để tránh tranh chấp với GI.
- Lịch sử Duyệt/Thu hồi phải được lưu ở cấp chứng từ để audit. Inventory chỉ giữ dữ liệu của lần duyệt còn hiệu lực (không có reversal ledger trong MVP).
- Người tạo GR thực hiện Thu hồi khi thỏa quyền và điều kiện; cần lý do (theo §6). Lịch sử thu hồi và duyệt lại lưu trên lịch sử chứng từ (BA-06); không bổ sung giao dịch đảo hay ledger bất biến.

## 2a. ĐNNK (GRR) theo Common — đã chốt INV1

Các quy tắc số lượng/nguồn ở §1 và §1a giữ nguyên. Mục này bổ sung phần authorization, workflow và hồ sơ; phần không ghi ở đây kế thừa Common (§6, [04](04-PERMISSIONS.md), DOSSIER-001…009).

- **INB-DESC-01 (BA PROD5.3 IN-F01).** ĐNNK và PNK có trường **Diễn giải** tùy chọn ở tab Thông tin chung, tối đa 1.000 ký tự (backend từ chối khi vượt), lưu cột `description` nullable; chứng từ cũ để trống, không backfill. Mỗi chứng từ có Diễn giải độc lập: **không kế thừa** PO → ĐNNK → PNK. Sửa theo quy tắc Edit hiện hành của từng chứng từ (ĐNNK: người lập ở Nháp/Bị từ chối; PNK: thao tác Lưu/Gửi xem xét ở Nháp/Bị từ chối); không tham gia workflow, số lượng, tồn kho. Hiển thị nhiều dòng ở Create/Edit/View, View chỉ đọc. Ghi chú vẫn là tab riêng.
- **GRR-AUTH-01.** Người lập cần `GRR.CREATE` với scope hợp lệ và quyền đọc PO nguồn (`PO.VIEW` + scope khớp PO). Không bắt buộc thuộc kho hay Chi nhánh; không cần được phân công. Picker PO `DONE`, API dòng PO khả dụng và lưu nguồn mới đều kiểm quyền đọc PO; PO không đọc được xử lý như không tồn tại.
- **GRR-AUTH-02.** Đọc ĐNNK theo `GRR.VIEW` + Data Scope (04). Không giới hạn cứng theo `user_warehouses` hay Chi nhánh; không đọc ngầm vì là người tạo hoặc người được giao.
- **GRR-01.** Bắt buộc chọn kho Active **thuộc Nhóm kho dự án** (WH-GROUP-002, INV5.1 B6; áp dụng cả hàng bán và vật tư) khi tạo; backend kiểm lại khi sửa và Gửi. Kho cố định nguồn Chi nhánh để xác định ứng viên. PNK kế thừa kho từ ĐNNK.
- **GRR-WF-01.** Workflow một cấp: Nháp → Chờ duyệt → Đã duyệt; Bị từ chối, Thu hồi, Gửi lại, Hủy, phân công, Chuyển giao, lịch sử theo vòng và thông báo kế thừa Common Workflow (mẫu PO).
- **GRR-WF-02.** Người duyệt là ứng viên nhóm `GRR_APPROVE` tại Chi nhánh của kho, đủ điều kiện theo 04 §Quyền ĐNNK và PNK và khác người tạo. Lưu Nháp được khi chưa có cấu hình/ứng viên; người lập chọn người duyệt trước khi Gửi duyệt; không có ứng viên hợp lệ → không Gửi được; không fallback sang cấu hình toàn cục. Đổi cấu hình ứng viên không tự chuyển giao chứng từ đang xử lý.
- **GRR-WF-03.** Đổi kho ở Nháp/Bị từ chối: kiểm lại người duyệt đã chọn và loại bỏ lựa chọn không còn hợp lệ với Chi nhánh mới; backend kiểm lại khi lưu và khi Gửi.
- **GRR-WF-04.** Thu hồi/Hủy ĐNNK Đã duyệt chỉ khi không còn PNK chưa Hủy (§6).
- **GRR-SRC-01 (INV2.7).** PO đủ điều kiện tạo ĐNNK = `DONE`, người dùng đọc được (`PO.VIEW` + scope) và còn ít nhất một dòng Còn được lập > 0; cùng một điều kiện cho bộ lọc List PO `eligibleFor=GRR`, cờ `canCreateGrr` (thêm `GRR.CREATE`) và kiểm tra khi lấy dòng nguồn/lưu ĐNNK.
- **DOC-LIST-ACT-01 (INV2.7).** Thu hồi/Hủy PO, ĐNNK và PNK (BA01) trên List dùng đúng quy tắc của Detail (người lập, quyền `*.CREATE` đúng scope, trạng thái, chứng từ con, lý do bắt buộc) và ActionContext của dòng; List không có quy tắc riêng.
- **GRR-DOC-01.** Áp dụng đầy đủ Common Document: hồ sơ theo cấu hình loại hồ sơ + hồ sơ bổ sung (theo mẫu DOSSIER-007 của PO), ghi chú, lịch sử thao tác, thông báo, Common Document Page. Quyền quản lý hồ sơ `GRR.DOSSIER_MANAGE` + scope.
- **GRR-LIMIT-01 (INV-Q12, thay BA-04 bản đầu).** ĐNNK giữ số lượng dòng PO **ngay từ Nháp**, nhất quán với PO giữ số lượng PR (§1):

  | Trạng thái ĐNNK | Giữ số lượng PO |
  |---|---|
  | Nháp | Có |
  | Chờ duyệt | Có |
  | Bị từ chối | Có |
  | Đã duyệt | Có |
  | Đã hủy | Không |

  - Σ số lượng dòng ĐNNK chưa Hủy tham chiếu một dòng PO ≤ số lượng dòng PO.
  - Kiểm khi tạo, sửa (lưu), Gửi duyệt và Duyệt, dưới khóa `FOR UPDATE` dòng PO trong cùng transaction; an toàn khi nhiều người thao tác đồng thời.
  - Lưu Nháp thành công là đã giữ số lượng. Giảm số lượng hoặc bỏ dòng giải phóng phần chênh lệch khi commit. Hủy giải phóng toàn bộ.
  - Thu hồi (về Nháp) và Từ chối **không** giải phóng. Không có thời hạn giữ hay tự giải phóng.
  - Giới hạn khi sửa một dòng = số lượng khả dụng của dòng PO + số lượng chính ĐNNK đó đang giữ trên dòng PO đó; không tính trùng phần giữ của chính chứng từ.
  - Chỉ PO Hoàn tất (`DONE`) được dùng làm nguồn. Giữ số lượng không ghi nhận tồn kho.
  - *Superseded:* "Nháp không chiếm hạn mức; chỉ Chờ duyệt + Đã duyệt; Từ chối giải phóng" (INV0, INV1 bản đầu, ARCHITECTURE §2.2 cũ) không còn hiệu lực. Implementation hiện tại (`checkGrrLimits`) chưa tính ĐNNK Nháp/Bị từ chối của chứng từ khác: thay ở INV2.6.

## 2b. PNK (GR) theo Common — đã chốt INV1

- **GR-AUTH-01.** Người lập cần `GR.CREATE` với scope hợp lệ và quyền đọc ĐNNK nguồn (`GRR.VIEW` + scope khớp ĐNNK). Không bắt buộc thuộc kho hay Chi nhánh. ĐNNK đủ điều kiện tạo PNK = Đã duyệt, chưa có PNK chưa Hủy, người dùng đọc được (`GRR.VIEW` + scope); cùng một điều kiện cho bộ lọc List ĐNNK `eligibleFor=GR`, cờ `canCreateGr` và kiểm tra khi tạo (INV2.7). `canCreateGr` còn yêu cầu `GR.CREATE` đúng scope trên PNK dự kiến (người lập, kho của ĐNNK).
- **GR-CREATE-01 (BA INV2.7 GR03).** Mở form Tạo PNK từ ĐNNK chỉ đọc (BA INV2.7 BA02): server đọc ĐNNK nguồn, kiểm tra quyền và điều kiện tạo, ánh xạ dòng/chi tiết kế thừa và trả về form, theo mẫu Create của ĐNNK; không ghi DB (không insert/rollback), không cấp ID, số chứng từ hay lịch sử. PNK chỉ được tạo khi **Lưu** (Nháp) hoặc **Gửi xem xét** (tạo + gửi trong một giao dịch, validation Gửi hiện hành: đủ người xem xét và người duyệt, SN đã khai báo không trùng; thiếu SN vẫn Gửi được). Tại thời điểm tạo, server kiểm tra lại quyền (GR-AUTH-01), điều kiện nguồn (ĐNNK Đã duyệt) và chống trùng (một PNK chưa Hủy cho mỗi ĐNNK, khóa ĐNNK); lỗi Gửi làm hủy toàn bộ, không để lại PNK. Hồ sơ nhập ở form Tạo lưu cùng PNK. **Hủy bỏ** không phát sinh PNK (dirty guard Common).
- **GR-AUTH-02.** Đọc PNK theo `GR.VIEW` + Data Scope; không giới hạn cứng theo kho, không đọc ngầm.
- **GR-01 (BA-03).** PNK kế thừa toàn bộ dòng, mã hàng, số lượng và kho của ĐNNK Đã duyệt; không thêm/xóa dòng, không sửa số lượng, không đổi kho. Một ĐNNK tối đa một PNK chưa Hủy tại một thời điểm. Hàng thực nhận khác ĐNNK → xử lý lại chứng từ nguồn theo quy trình hợp lệ (Hủy PNK, Thu hồi/sửa hoặc Hủy ĐNNK, lập lại); không nhập từng phần ở cấp ĐNNK.
- **GR-WF-01.** Workflow hai bước: Nháp → Chờ xem xét (`WAITING_FOR_REVIEW`) → Chờ duyệt (`WAITING_FOR_APPROVE`) → Đã duyệt. Từ chối ở bất kỳ bước nào → Bị từ chối, cần lý do. Người tạo Thu hồi được từ Chờ xem xét và Chờ duyệt về Nháp, cần lý do. Hủy Nháp/Bị từ chối (§2.1). Thu hồi Đã duyệt theo §2.2.
- **GR-WF-02.** Người xem xét là ứng viên nhóm `GR_REVIEW`, người duyệt cuối là ứng viên nhóm `GR_APPROVE`, cùng tại Chi nhánh của kho; không hardcode chức danh. Lưu Nháp được khi thiếu cấu hình; người lập chọn **đủ cả hai** trước khi Gửi xem xét; không có ứng viên hợp lệ ở bước nào → không Gửi được. Người tạo không tự xem xét hay tự duyệt. **GR-WF-02a (BA INV2.7 GR14, FRONTEND COMMON-DOC-SAVE-001):** người xem xét/người duyệt dự kiến được lưu cùng PNK Nháp/Bị từ chối khi Lưu (chưa chọn, một phần hoặc đủ; được đổi/xóa; người đã chọn phải là ứng viên hợp lệ khi lưu); Lưu không khởi tạo workflow hay thông báo; Gửi xem xét lưu thay đổi chưa lưu và kiểm tra lại đầy đủ.
- **GR-WF-03 (INV-Q04).** Cùng một người **được phép** vừa là người xem xét vừa là người duyệt cuối của một PNK nếu thuộc ứng viên cả hai nhóm và người lập chọn như vậy. Eligibility kiểm độc lập ở từng bước; không tự bỏ qua bước Duyệt khi trùng người.
- **GR-DET-01 (INV-Q03).** Quyền sửa chi tiết hàng nhập theo trạng thái:

  | Trạng thái | Người lập | Nhân viên kho có `GR.DECLARE_DETAILS` | Người được giao xem xét |
  |---|---|---|---|
  | Nháp | Có | Có | Không |
  | Bị từ chối | Có | Có | Không |
  | Chờ xem xét | Không | Không | Có |
  | Chờ duyệt, Đã duyệt, Đã hủy | Không | Không | Không |

  Nhân viên kho cần đồng thời `GR.DECLARE_DETAILS`, `GR.VIEW` + scope khớp PNK, và kho của PNK thuộc `user_warehouses`; không cần assignment. Chỉ sửa chi tiết hàng nhập; không sửa thông tin chung, dòng, số lượng kế thừa, không Gửi/Thu hồi/Hủy trừ khi có quyền tương ứng và là người tạo. Được Gửi xem xét khi chi tiết chưa đầy đủ; UI cảnh báo và chỉ rõ thông tin còn thiếu. SN đã khai báo vẫn phải không trùng trong chứng từ.
- **GR-DET-02.** Ở Chờ xem xét chỉ người được phân công xem xét của vòng hiện tại, đủ `GR.REVIEW` + scope, được bổ sung/điều chỉnh chi tiết. Không có nút Lưu riêng: **Xem xét** lưu chi tiết và chuyển sang Chờ duyệt trong **một transaction**. Không hoàn thiện được → Từ chối theo Common Workflow. Không có trạng thái hay bước khai báo riêng.
- **GR-DET-02a (BA04).** Người xem xét được sửa cả chi tiết người lập đã khai; lịch sử ghi giá trị trước/sau từng trường.
- **GR-DET-03.** Phạm vi bổ sung chỉ gồm trường chi tiết hàng nhập trên `goods_receipt_details` (SN, vị trí lưu, ngày bắt đầu/kết thúc bảo hành).
- **GR-DET-04 (BA08–09).** Vị trí lưu là tham chiếu Danh mục Vị trí lưu (STORAGE-LOC-001), chỉ chọn vị trí Active thuộc kho nhập của PNK; backend kiểm độc lập. Hàng SN: mỗi SN một vị trí; hàng không SN: một vị trí cho toàn bộ số lượng dòng, không tách dòng.
- **GR-DET-05 (BA10).** Bảo hành gồm ngày bắt đầu và ngày kết thúc, theo từng SN hoặc theo dòng hàng không SN. Được bỏ trống cả hai; đã khai báo thì phải đủ cả hai và ngày kết thúc không nhỏ hơn ngày bắt đầu.
- **GR-DET-06 (BA02).** Lưu chi tiết (Nháp/Bị từ chối) cho phép chưa khai báo đủ SN nhưng chặn ngay SN không hợp lệ: trùng trong chứng từ hoặc đã từng nhập kho (`SN_ALREADY_RECEIVED`), vị trí/bảo hành không hợp lệ. Gửi xem xét, Xem xét và Duyệt dùng lại cùng kiểm tra (Xem xét/Duyệt thêm điều kiện đủ SN).
- **GR-WF-04 (BA03, BA11).** Người lập chọn người xem xét và người duyệt tại tab Người phê duyệt; Gửi xem xét chỉ xác nhận lựa chọn và cảnh báo nghiệp vụ. Người duyệt cuối chỉ nhận thông báo công việc khi PNK đến bước Duyệt. Không sửa dòng, số lượng, mã hàng, kho, chứng từ nguồn hay thông tin chung.
- **GR-REVIEW-01.** Xem xét kiểm: quyền `GR.REVIEW` + scope, đúng người được phân công ở bước hiện tại, trạng thái Chờ xem xét, đúng `version`/vòng/bước; chi tiết đầy đủ; SN đủ số lượng, chuẩn hóa, không trùng trong chứng từ, chưa từng nhập kho; các validation §2. Thất bại → không lưu gì, không đổi trạng thái, trả lỗi theo trường/dòng; UI giữ dữ liệu đang nhập để sửa. Thành công → ghi lịch sử thay đổi chi tiết (trước/sau) và hành động Xem xét.
- **GR-REVIEW-02.** UI cảnh báo khi rời trang còn thay đổi chưa lưu (cả ở Nháp và Chờ xem xét).
- **GR-APPROVE-01.** Ở Chờ duyệt khóa chi tiết hàng nhập. Duyệt cuối kiểm lại toàn bộ điều kiện nghiệp vụ và toàn vẹn (§2, HĐ nguồn có Sales phụ trách, SN chưa nhập) và chỉ khi thành công mới ghi tồn kho, lô, SN, tiến độ PO trong một transaction.
- **GR-DOC-01.** Áp dụng đầy đủ Common Document như GRR-DOC-01 với `GR.DOSSIER_MANAGE`.
- **GR-FIN-01 (BA-IMP-02, 08, 10, 11; INV2.7).** PNK kế thừa loại mua hàng, tỷ giá, thuế, giá trị và hồ sơ hóa đơn/nhập khẩu từ ĐNNK Đã duyệt; không sửa ở bất kỳ bước nào. Hiển thị giá theo `GR.VIEW_PRICE` (§1g). Workflow hai bước của PNK giữ nguyên.

## 2c. Tiến độ nhập trên PO — đã chốt INV1 BA-04

Theo từng dòng PO `DONE` (cùng UoM), hiển thị bốn đại lượng không chồng lấn (cập nhật INV-Q12):
- **Đặt mua** = số lượng dòng PO.
- **Đã nhập kho** = Σ dòng PNK `APPROVED` còn hiệu lực (`received_quantity`).
- **Đang giữ, chưa nhập** = Σ dòng ĐNNK **chưa Hủy** (mọi trạng thái còn lại) − Đã nhập kho. Phần đã nhập của một ĐNNK không tính lại ở đây (không double-count).
- **Còn được lập ĐNNK** = Đặt mua − Σ dòng ĐNNK chưa Hủy. Picker dòng PO và giới hạn nhập liệu dùng đại lượng này (+ phần của chính ĐNNK đang sửa).

Hình thức hiển thị (cột, tooltip, thanh tiến độ) do UI chọn; không bắt buộc thêm cột lưu hoặc trạng thái.

Đặt mua = Đã nhập kho + Đang giữ hạn mức + Còn được lập ĐNNK. Không thêm trạng thái/cột lưu mới; tính khi đọc. Chứng từ liên quan (ĐNNK, PNK) tra cứu được từ PO theo quyền đọc của từng chứng từ.

## 2d. Thông tin tài chính và hồ sơ nhập khẩu của ĐNNK — BA-IMP-02, 08…11 (BA chốt INV2.6a Finalization)

Bổ sung §2a; không thay quy tắc số lượng, nguồn, workflow, Data Scope đã chốt. Quyền xem/sửa theo §1g. Đây là giá trị tham khảo quản lý hàng hóa, không phải giá vốn kế toán; không có landed cost, kế toán hay tax engine.

- **GRR-FIN-01 (BA-IMP-02) — Trách nhiệm.** PO quản lý giao dịch mua (NCC, tiền tệ, đơn giá nguyên tệ, thuế suất, tỷ giá PO). ĐNNK quản lý hóa đơn, nhập khẩu, tỷ giá nhập kho và thuế thực tế. PNK kế thừa tài chính từ ĐNNK, chỉ đọc (GR-FIN-01). Hàng thực nhập và SN vẫn ghi nhận tại PNK.
- **GRR-FIN-02 (BA-IMP-08) — Tiền tệ, đơn giá.** Tiền tệ và đơn giá nguyên tệ của dòng ĐNNK cố định theo dòng PO nguồn, không sửa trên ĐNNK. Tỷ giá lưu trên ĐNNK, không tự cập nhật theo danh mục tiền tệ.
- **GRR-FIN-03 (PQ09) — Trong nước (`DOMESTIC`).** Đơn giá, tiền tệ và tỷ giá kế thừa PO, cố định. Thuế suất GTGT từng dòng mặc định kế thừa dòng PO, **sửa được tại ĐNNK** theo GRR-FIN-07; không cập nhật ngược PO. Thành tiền, tiền thuế, tổng theo §1d trên số lượng ĐNNK.
- **GRR-FIN-04 — Nhập khẩu (`IMPORT`).**
  - Tỷ giá nhập kho mặc định tỷ giá PO; sửa được theo GRR-FIN-07 (> 0, tối đa 8 chữ số thập phân, §1d). VND luôn bằng 1.
  - Mỗi dòng: **tiền thuế nhập khẩu (VND)** do người dùng nhập, ≥ 0.
  - Header: **tổng tiền thuế GTGT nhập khẩu (VND)** do người dùng nhập, ≥ 0. Không phân bổ xuống dòng. Thuế suất GTGT của PO không dùng để tính thuế GTGT nhập khẩu.
  - **Null ≠ 0:** null = chưa khai báo; 0 = xác nhận không phát sinh thuế. Không tự điền 0.
- **GRR-FIN-05 (PQ06, PQ07) — Công thức.** Dùng lại Common Document Money (§1d, `documentLineMoneySql`):
  - Tiền hàng nguyên tệ dòng = ROUND(số lượng × đơn giá, precision tiền tệ).
  - **Tiền hàng quy đổi VND dòng** = ROUND(số lượng × đơn giá × tỷ giá, precision VND), làm tròn **theo dòng**; tổng = Σ dòng. Không làm tròn sớm đơn giá.
  - **Giá trị nhập hàng tham khảo** = tiền hàng quy đổi + thuế nhập khẩu (theo dòng và tổng). `DOMESTIC`: thuế nhập khẩu = 0.
  - **Tổng tiền bao gồm thuế** = giá trị nhập hàng tham khảo + thuế GTGT (`IMPORT`: thuế GTGT nhập khẩu header; `DOMESTIC`: thuế GTGT VND theo dòng bên dưới).
  - **`DOMESTIC` (BA chốt G1 INV2.6d, 11/12/2026; loại mua hàng và tiền tệ độc lập):** Thuế GTGT VND dòng = ROUND(số lượng × đơn giá × tỷ giá × thuế suất / 100, 0); không làm tròn trung gian (không quy đổi từ thuế nguyên tệ đã làm tròn); tổng thuế GTGT và tổng tiền = Σ dòng. Công thức `IMPORT` không đổi.
- **GRR-FIN-06 (PQ11) — Đầy đủ tài chính.** `DOMESTIC`: mọi dòng có thuế suất. `IMPORT`: tỷ giá > 0, mọi dòng có thuế nhập khẩu khác null và header có thuế GTGT nhập khẩu khác null. Lưu Nháp và Gửi duyệt **không** yêu cầu đầy đủ; **Duyệt bắt buộc đầy đủ**. Hóa đơn/tờ khai bắt buộc khi Gửi duyệt (GRR-DOCINFO-01).
- **GRR-FIN-07 (BA-IMP-10, PQ11) — Ai sửa tài chính.** Trường tài chính cho phép (người lập và người duyệt được giao, BA xác nhận): `DOMESTIC` — thuế suất GTGT dòng; `IMPORT` — tỷ giá nhập kho, thuế nhập khẩu dòng, thuế GTGT nhập khẩu header.

  | Người | Điều kiện | Được làm |
  |---|---|---|
  | Người lập có `GRR.VIEW_PRICE` | `GRR.CREATE` + scope, Nháp/Bị từ chối | Sửa trường tài chính cho phép khi Lưu/Gửi |
  | Người lập không có `GRR.VIEW_PRICE` | như trên | Lập, sửa số lượng/kho/hồ sơ, Gửi duyệt; không gửi được trường tài chính (PRICE-AUTH-08, PRICE-AUTH-10) |
  | Người duyệt được giao có `GRR.VIEW_PRICE` | `GRR.APPROVE` + scope, Chờ duyệt, đúng phân công/version | Bổ sung/chỉnh sửa trường tài chính cho phép trong chính thao tác **Duyệt**; lưu tài chính và chuyển Đã duyệt trong **một transaction** (lỗi → không lưu, không đổi trạng thái) |
  | Người duyệt được giao không có `GRR.VIEW_PRICE` | như trên | Duyệt khi tài chính đã đầy đủ; chưa đầy đủ → Duyệt bị chặn với lỗi không lộ giá trị, chỉ được Từ chối |

  Đây là **ngoại lệ có chủ đích** của nguyên tắc "người duyệt không sửa nội dung" (§6, 04 §1), chỉ cho trường tài chính cho phép ở bước Duyệt ĐNNK. Từ chối không lưu dữ liệu tài chính đang nhập. Lịch sử ghi hành động Duyệt theo mức hiện tại, không ghi giá trị trước/sau (PRICE-AUTH-06).
- **GRR-FIN-08 (PQ08) — Reset khi dữ liệu nguồn đổi.** Backend thực thi ở mọi lần ghi, kể cả khi người thao tác không có `GRR.VIEW_PRICE`; reset về **null** (chưa khai báo), không về 0:
  - Đổi số lượng một dòng → thuế nhập khẩu **dòng đó** = null.
  - Thêm/bỏ dòng hoặc đổi số lượng bất kỳ dòng → thuế GTGT nhập khẩu header = null.
  - Đổi tỷ giá → toàn bộ thuế nhập khẩu dòng và thuế GTGT nhập khẩu header = null.
  - Thuế suất `DOMESTIC` đã sửa không bị reset khi đổi số lượng. UI cảnh báo trước khi thao tác gây reset (người không có quyền xem giá chỉ thấy cảnh báo chung, không thấy giá trị).
- **GRR-FIN-09 — Sai sót sau duyệt.** Xử lý bằng Common Thu hồi/Sửa/Gửi lại và ràng buộc phía sau (GRR-WF-04: không Thu hồi/Hủy khi còn PNK chưa Hủy). Không có sửa tài chính sau duyệt.
- **GRR-DOCINFO-01 (BA-IMP-11) — Hồ sơ hóa đơn/nhập khẩu.** Mỗi ĐNNK tối đa một hóa đơn và một tờ khai; nhiều hóa đơn/tờ khai tách thành nhiều ĐNNK trong phạm vi Còn được lập.

  | Loại | Trường | Bắt buộc khi Gửi duyệt |
  |---|---|---|
  | `DOMESTIC` | Số hóa đơn VAT, ký hiệu hóa đơn, ngày hóa đơn | Cả ba |
  | `IMPORT` | Số và ngày hóa đơn thương mại | Cả hai |
  | `IMPORT` | Có tờ khai hải quan (mặc định **Có**) | Luôn có giá trị |
  | `IMPORT`, có tờ khai | Số tờ khai, ngày tờ khai, mã loại hình | Cả ba |
  | `IMPORT`, không có tờ khai | Lý do không có tờ khai | Có |

  Là dữ liệu nghiệp vụ, không thuộc `VIEW_PRICE` (PQ05): ai đọc được ĐNNK thì thấy. Lưu Nháp không chặn khi thiếu; Gửi duyệt bắt buộc; kiểm lại khi Duyệt. PNK kế thừa, chỉ đọc. Không thêm lựa chọn Hardware/Software; hệ thống không tự xác định nghĩa vụ hải quan. Đây là phạm vi Mini ERP, không phải giải pháp hải quan chuyên ngành; không có Tax Engine, tra cứu thuế suất, mã HS hay phân bổ chi phí nhập khẩu.

## 3. GIR theo PR (luồng A, C) — đã chốt (cập nhật 2026-11-13, ADR-0012; OA6.3b)

**OA6.3b (D01, D09-N, D12-N):** GIR chỉ lập theo PR nguồn (A hàng bán, C vật tư). Luồng B/D (`AVAILABLE_STOCK`, xuất tồn cho HĐ khác) đã gỡ cùng nguồn HĐ/Sales, duyệt hai bước, quyền `GIR.SALES_CONFIRM`, cờ kho `allow_available_stock_issue` và cột `issue_type` (phân loại hàng bán/vật tư giữ ở `category`, lấy từ PR). GI chỉ dùng lô có HĐ nguồn = HĐ của GIR. Các mô tả B/D còn lại trong mục này là lịch sử. Migration `1734480000000-RetireAvailableStockIssue`.
- **Mọi GIR bắt buộc HĐ `ACTIVE` ở cấp chứng từ** và thuộc **Nhóm kho dự án** (WH-GROUP-002), do hệ thống tự xác định, chỉ đọc, không chọn nhóm khác. PM không chọn kho vật lý và không cần thuộc kho (INV5.1). *Superseded:* "và một kho" (GIR theo một kho vật lý). Mỗi dòng GIR có phân loại tường minh hàng bán/vật tư; MVP không trộn hai loại trong một GIR.
- Luồng hiệu lực:
  - **A. Hàng bán theo PR**: nguồn là dòng PR hàng bán thuộc PR `DONE`, có SL đã đặt PO `DONE`; giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR (CT1) và hạn mức giao còn lại của dòng HĐ.
  - **C. Vật tư theo PR**: nguồn là dòng PR vật tư thuộc PR `DONE`, có SL đã đặt PO `DONE`; giữ riêng từng dòng PR; kiểm soát hạn mức dòng PR; không áp hạn mức dòng HĐ. Mục đích sử dụng (CT9) có thể kế thừa từ PR.
  - **Diễn giải ĐNXK (UI09):** trường `purpose` hiện hữu dùng cho diễn giải tùy chọn của A/C. Với C, khi để trống có thể kế thừa mục đích PR theo CT9 và chỉ hiển thị dữ liệu kế thừa trong phạm vi quyền đọc nguồn. Diễn giải tách khỏi Ghi chú và không tham gia tính hạn mức hay điều kiện phê duyệt.
- Luồng B, D (`AVAILABLE_STOCK`) đã gỡ: xem khối lịch sử bên dưới.
- **Hàng bán (A) dùng hạn mức giao của dòng HĐ** (§10.1), kể cả khi nhiều PR tham chiếu cùng dòng HĐ.
- **CT1 sửa đổi — hạn mức theo SL đã đặt PO `DONE` (BA chốt PROD5.2a, 2026-12-16; thay CT1 `PO done` 2026-11-13):**
  - **CT1-01.** Nguồn GIR A/C là **dòng PR** thuộc PR `DONE`. Không yêu cầu toàn bộ PR, cũng không yêu cầu từng dòng PR, được đặt mua đủ.
  - **CT1-02.** SL đã đặt PO `DONE` của dòng PR = Σ số lượng dòng PO tham chiếu dòng PR trên các PO `DONE` (cộng qua nhiều PO). PO `DRAFT`/`WAITING_*`/`REJECTED`/`CANCELED` không tính. Đây là trạng thái của từng PO, khác tiến độ đặt mua của PR (§1).
  - **CT1-03.** Hạn mức dòng PR còn lại = min(SL dòng PR, SL đã đặt PO `DONE`) − Σ GIR khác đang chiếm trên dòng PR (trạng thái chiếm theo §10.1, CT2; GIR `COMPLETED` chỉ chiếm bằng lượng thực xuất). Luồng A còn không vượt hạn mức giao dòng HĐ còn lại (§10.1). Các dòng GIR cùng dòng PR khác mã thực tế dùng chung hạn mức này (CT10; BA chốt PROD5.2b D2: không tách theo mã thực tế/mã thay thế; GI kiểm tra mã, lô, SN như hiện hành).
  - **CT1-04.** Dòng PR đủ điều kiện chọn khi hạn mức còn lại > 0 (luồng A: cả hạn mức dòng HĐ > 0). HĐ hiện action Tạo ĐNXK khi có ít nhất một dòng như vậy; danh sách HĐ, popup chọn dòng, Gửi duyệt và Duyệt dùng **cùng một** quy tắc.
  - **CT1-05.** Backend kiểm tra lại CT1-03 khi Gửi duyệt (GIR `DRAFT`, GIR `REJECTED` gửi lại) và khi Duyệt (BA chốt PROD5.2b D3), cùng một quy tắc, loại trừ chính GIR đang kiểm tra khỏi tổng đang chiếm, trong transaction có khóa dòng nguồn. Vượt → `PR_LINE_QUOTA_EXCEEDED` (mã sẵn có; `PR_NOT_PO_DONE` đã gỡ). Lưu `DRAFT` không bị chặn. GIR đã Gửi duyệt hợp lệ không bị hồi tố.
  - **CT1-06.** Dòng GIR chỉ dùng mã chính thực tế. GIR A/C lập và duyệt được trước khi nhập kho; không kiểm tồn. GI kiểm tra tồn khả dụng và lô/SN thực tế như hiện hành. Không áp cho B/D (đã gỡ).
  - *Superseded:* "`PO done` (CT1): PR `DONE` có từng dòng được đặt đủ trên các PO `DONE`" và "Mất `PO done` → chặn Gửi duyệt; đạt lại `PO done` → được Gửi duyệt" (2026-11-13).
- **Hạn mức dòng PR (A, C):** theo CT1-03 ở trên. *Superseded:* "Σ GIR không vượt số lượng dòng PR Hoàn tất" (vẫn là trần, nhưng không đủ). Trạng thái chiếm hạn mức, thời điểm kiểm tra và đồng thời theo §10.1 (CT2).
- **Lượng đã nhập tham khảo (A, C):** cộng số lượng GR `APPROVED` theo chuỗi dòng PR → dòng PO → dòng GRR → dòng GR và mã thực tế của dòng GIR. Chưa nhập hiển thị 0. Hạn mức GIR tính chung theo dòng PR.
- Dòng hàng bán (A) kế thừa `sales_contract_line_id` từ dòng PR nguồn và áp dụng mã hàng thực tế theo CT10. Không còn điều kiện Sales xác nhận Product (OA6.3a, D01).
- Không tự suy ra, tự gán hoặc tự gộp dòng HĐ/dòng PR theo Product.
- **Luồng theo PR (A, C):** phê duyệt một cấp (03 §6). Cột `issue_type` đã gỡ ở OA6.3b; phân loại ở `category`.
- **CT10 theo PO5:** mỗi dòng ĐNXK tham chiếu một dòng PR và một mã hàng chính thức thực tế. Trong cùng ĐNXK, tổ hợp (dòng PR, mã hàng) là duy nhất. Các dòng cùng nguồn PR chia sẻ hạn mức của dòng PR. ĐNXK không đổi mã. PXK kế thừa mã hàng từ ĐNXK và đối chiếu lô/SN theo mã hàng, dòng PR nguồn và kho.
#### Lịch sử: luồng B/D `AVAILABLE_STOCK` (đã gỡ OA6.3a/b, không còn hiệu lực)

- **`AVAILABLE_STOCK` (B, D):** dùng hàng có sẵn trong kho hợp lệ để phục vụ HĐ.
  - Chỉ chọn kho có `allow_available_stock_issue`. Kho hàng thừa chờ bán: hợp lệ; kho dự án, kho bảo hành/hàng hỏng: mặc định **không** hợp lệ.
  - Chọn tồn theo **Kho → Sales nguồn → HĐ nguồn → Product** (đã chốt 2026-11-14, CT16). Một GIR chỉ **một HĐ nguồn → một HĐ đích** (HĐ của GIR), một Sales nguồn và một kho; được nhiều Product. Mượn từ HĐ nguồn khác → GIR riêng. **HĐ nguồn ≠ HĐ đích** (CT18; cùng HĐ dùng luồng A/C). HĐ nguồn không bắt buộc `ACTIVE` (được dùng hàng dư của HĐ đã giao xong) nhưng **không được `CANCELED`** (CT19). Sales nguồn = Sales ghi trên lô; người đó đồng ý bước 1 (CT17). MVP không hỗ trợ nhiều kho trong một GIR hay nhóm kho.
  - Số lượng đề nghị ≤ tồn khả dụng của Product trong phạm vi nguồn (kho + HĐ nguồn + Sales nguồn); luồng B còn ≤ hạn mức giao dòng HĐ còn lại. UI cảnh báo; lưu `DRAFT` **không** bị chặn bởi tồn (2026-11-14); backend **bắt buộc đủ tồn khi Gửi duyệt** và kiểm tra lại khi Sales nguồn đồng ý và khi Quản lý kho duyệt; tồn không đủ → chặn bước đó (CT13). GIR B/D không giữ chỗ tồn; GI luôn kiểm tra lại khi thực xuất. GIR A/C không kiểm tồn, được Gửi duyệt khi chưa có GR.
  - **Hai bước duyệt tuần tự (ngoại lệ):** người phụ trách nguồn hàng đồng ý → Quản lý kho duyệt GIR và khả năng đáp ứng. GIR chỉ `APPROVED` sau bước Quản lý kho. Người phụ trách nguồn hàng có thể khác Sales của HĐ nhận hàng. Product, kho nguồn, số lượng là nội dung người phụ trách đã đồng ý.
  - Từ chối ở bước người phụ trách nguồn hàng hoặc Quản lý kho → GIR `REJECTED`, thông báo PM; muốn tiếp tục phải Thu hồi/sửa và duyệt lại từ bước đầu.

#### Quy tắc hiệu lực tiếp theo của §3

- **GIR không giữ chỗ Inventory**; GI giữ chỗ theo §4. PM lập GIR theo nhu cầu HĐ, không phụ thuộc tồn thực tế; GIR luồng A/C được lập/duyệt khi chưa có GR (2026-11-13, ADR-0013).
- GIR đã Gửi duyệt không sửa trực tiếp; sửa (kể cả chỉ giảm số lượng) phải Thu hồi về `DRAFT`, sửa, Gửi duyệt lại.
- Một GIR thuộc một Nhóm kho; có thể có nhiều GI xuất từng đợt tại **nhiều kho vật lý** thuộc Nhóm kho đó, mỗi GI một kho (OUT-INV-03). *Superseded:* "Một GIR có một kho".
- **OUT-GIR-01 (Q7).** Không tạo bản ghi chứng từ trước khi người dùng Lưu/Gửi. Số lượng mặc định của dòng = số lượng còn được đề nghị xuất (hạn mức dòng PR còn lại; luồng A thêm hạn mức dòng HĐ còn lại), người dùng sửa được; hạn mức kiểm theo §10.1. Một GIR chỉ một phân loại A hoặc C.
- **OUT-GIR-02 (B6–B7).** GIR được lập và duyệt trong hạn mức CT1 (SL đã đặt PO `DONE`), kể cả chưa có ĐNNK/PNK; không kiểm tồn, không giữ chỗ. Kho thực tế, PNK nguồn (GR tham chiếu §3a) và tiến độ nhập/xuất của dòng tính khi đọc; chưa nhập thì để trống. Khi PNK được duyệt hoặc PXK phát sinh, thông tin cập nhật khi đọc/refetch; không sửa nội dung, không tạo vòng duyệt mới, không duyệt lại GIR.
- **OUT-GIR-03 (B7).** Tiến độ theo từng kho chỉ hiển thị ở trang chi tiết GIR; List chỉ có tiến độ tổng thể.
- Các quy tắc **GIR chọn dòng PO và hạn mức PO** kiểu cũ đã bị thay thế; hạn mức dòng PR của luồng A/C là quy tắc mới theo ADR-0012.
- **Phân biệt số lượng:** dòng HĐ, PR, PO, GR thực nhập, GIR đề nghị/được duyệt, GI thực xuất và tồn khả dụng là các đại lượng riêng; không dùng cái này thay cái khác. Tồn khả dụng được kiểm soát tại GI (§4).
- Hạn mức, hoàn thành xuất, thu hồi: §10.

## 3b. Invariant Outbound — đã chốt INV5.1 (INV5.0b §5)

- **OUT-INV-01.** Mua cho HĐ nào xuất cho HĐ đó: GI chỉ xuất lô của đúng dòng PR + mã thực tế + kho của GI.
- **OUT-INV-02.** Σ GI Chờ duyệt + Đã duyệt của mỗi dòng GIR ≤ số lượng dòng GIR, **tính trên mọi kho**, kiểm dưới khóa dòng GIR.
- **OUT-INV-03.** Mỗi GI thuộc đúng một kho vật lý; kho thuộc Nhóm kho của GIR, kiểm khi lập, sửa, Gửi và Duyệt.
- **OUT-INV-04.** Giữ chỗ không vượt tồn khả dụng của từng kho (khóa tồn theo kho).
- **OUT-INV-05.** GIR không giữ chỗ, không kiểm tồn, được duyệt khi chưa có ĐNNK/PNK.
- **OUT-INV-06.** Kho, PNK nguồn và tiến độ trên GIR tính khi đọc; không sửa nội dung, không duyệt lại GIR.
- **OUT-INV-07.** Hoàn thành xuất bị chặn khi còn GI `DRAFT`, `WAITING_FOR_APPROVE` hoặc `REJECTED` ở **bất kỳ** kho nào (§10.3).
- **OUT-INV-08.** ĐNNK hàng mua cho HĐ (A và C) chỉ nhập kho thuộc Nhóm kho dự án (GRR-01).

## 3a. GR tham chiếu trên dòng GIR — đã chốt (2026-11-13, ADR-0013)
- Áp dụng dòng GIR luồng A/C; mỗi dòng tham chiếu một dòng PR và một mã thực tế (CT10). Luồng B/D không có GR tham chiếu. Mỗi dòng hiển thị tối đa một GR và kho, lấy GR `APPROVED` đầu tiên của đúng tổ hợp dòng PR và mã thực tế. Chưa có GR thì để trống.
- Hệ thống tự cập nhật khi GR đầu tiên được Duyệt, cho mọi dòng GIR liên quan chưa có GR tham chiếu, kể cả GIR `WAITING_FOR_APPROVE`/`APPROVED`. GR tiếp theo **không ghi đè**.
- Ngoại lệ có chủ đích giống mapping (§1a): thông tin hiển thị trên GIR đã duyệt có thể thay đổi; **không** đổi số lượng đề nghị, trạng thái, hạn mức, người duyệt; **không** giữ chỗ hay phân bổ tồn. GI vẫn chọn tồn/SN theo §4–§5.
- GR đang là GR tham chiếu của dòng GIR chưa `CANCELED` không được Thu hồi (§2.2, CT11).
- Tình trạng nhập kho thuộc PO (§1), không hiển thị như trạng thái của GIR.

## 4. GI — đã chốt

**OA6.3c (D01, D11-N):** mỗi lô ghi `purchase_requisition_line_id` khi Duyệt GR (chuỗi GR → GRR → PO → PR), cùng HĐ nguồn và Sales phụ trách như trước. GI chỉ xuất lô **của đúng dòng PR** của dòng GIR, cùng kho và Product. Người dùng chọn lô và số lượng cho hàng không SN, kể cả khi chỉ có một lô hợp lệ theo OUT-GI-03. Hàng SN chọn SN thuộc lô của dòng PR đó. **Không còn FIFO**, không tự lấy lô khác khi lô đã chọn thiếu. Giữ chỗ, giải phóng, khóa và đối soát dùng nguyên cơ chế `goods_issue_line_allocations`. Lô đang được GI chưa hủy chọn chặn Thu hồi GR (`GR_STOCK_IN_USE`) như SN. Migration `1734566400000-LotPurchaseRequisitionLine`.
- Một GI lấy từ một GIR Đã duyệt tại **một kho vật lý thuộc Nhóm kho của GIR** (OUT-INV-03); chọn một tập con dòng GIR, mỗi dòng GI tham chiếu một dòng GIR; không gộp. *Superseded:* "cùng kho" với GIR.
- **OUT-GI-01 (INV5.1 B10; thay đề xuất lập PXK trước khi có hàng và Q13 trước đó).** Chỉ lập GI từ GIR Đã duyệt, chưa `COMPLETED` và còn hạn mức (số lượng dòng GIR − Σ GI Chờ duyệt + Đã duyệt > 0 ở ít nhất một dòng).
- **OUT-GI-02.** Kho được chọn phải thuộc Nhóm kho của GIR, thuộc kho được phân công của người lập (`user_warehouses`) và có ít nhất một dòng đủ điều kiện xuất.
  - **OUT-GI-02a (UAT-F03, INV5.6, BA APPROVED 15/12/2026 — trình bày, không đổi nghiệp vụ).** Kho được xác định **trước** màn Lập PXK. Kho hiển thị = kho hoạt động thuộc Nhóm kho của GIR và thuộc phạm vi lập PXK của người dùng; kho đủ điều kiện = kho hiển thị có ít nhất một dòng còn hạn mức và có tồn khả dụng đúng dòng PR (OUT-GI-02/03). Không có kho đủ điều kiện: báo nguyên nhân, không mở Lập. Một kho đủ điều kiện: tự chọn và mở Lập (đếm theo kho đủ điều kiện, không theo kho hiển thị). Nhiều kho: người dùng chọn tường minh trong popup Chọn kho xuất; kho chưa có tồn khả dụng vẫn hiển thị để tham khảo nhưng không chọn được. Không cho phép thay đổi kho của PXK đã lưu, kể cả Nháp và Bị từ chối (API Sửa không nhận kho); chọn nhầm kho → Hủy bỏ và lập lại. Số liệu trong popup chỉ để tham khảo, Lưu/Gửi duyệt kiểm lại toàn bộ.
- **OUT-GI-03.** Chỉ nạp dòng có tồn khả dụng đúng dòng PR, mã thực tế, kho vật lý và còn hạn mức GIR. Số lượng mặc định = min(tồn khả dụng đúng nguồn tại kho, hạn mức GIR còn lại). Không tự chọn lô, không FIFO.
- **OUT-GI-04.** Không lập/lưu GI rỗng hoặc không có dòng với số lượng dương. Được lưu Nháp khi chưa hoàn thiện chọn lô/SN; GI Nháp không giữ chỗ. Vì vậy SN đã chọn trên Nháp/Bị từ chối có thể được phiếu khác giữ chỗ hoặc xuất trước (BA INV5.5 F03): khi Lưu/Gửi, backend vẫn chặn (`SN_NOT_AVAILABLE`, chỉ ra dòng); khi mở phiếu, SN đó được đánh dấu không còn khả dụng, không tính vào số đã chọn và không tính giá trị dự kiến cho dòng cho tới khi người dùng bỏ chọn và chọn SN khác.
  - **OUT-GI-04a (BA D1, INV5.6, 15/12/2026).** Validation Lưu/Gửi duyệt thống nhất giữa lô và SN; backend là nguồn xác thực cuối (Create, Edit, Lưu kèm Gửi):

    | Trạng thái phân bổ | Lưu nháp | Gửi duyệt |
    |---|---|---|
    | Chưa phân bổ | Cho phép | Chặn |
    | Phân bổ chưa đủ nhưng hợp lệ | Cho phép | Chặn |
    | Có SN không còn khả dụng | Chặn | Chặn |
    | Có lô được phân bổ vượt số lượng khả dụng của lô | Chặn | Chặn |
    | Phân bổ đầy đủ và hợp lệ | Cho phép | Cho phép |

    Khả dụng của lô = tồn thực tế − giữ chỗ tại thời điểm Lưu. Lỗi chỉ ra dòng (`fieldIssue`), không tự giảm số lượng hay xóa phân bổ, lựa chọn đang sửa được giữ nguyên. Lưu nháp vẫn không giữ chỗ; phiếu Nháp hợp lệ lúc Lưu có thể không còn hợp lệ khi tồn thay đổi sau đó (hiển thị không khả dụng, chặn Lưu/Gửi đến khi sửa). Không FIFO.
- **OUT-GI-05.** Gửi duyệt kiểm lại hạn mức GIR (OUT-INV-02), tồn khả dụng, lô/SN và mọi điều kiện nghiệp vụ trong cùng transaction với giữ chỗ; Duyệt kiểm lại trước khi trừ tồn.
- Số lượng xuất theo QTY-001 (§1e): hàng SN nguyên dương, hàng không SN dương tối đa 2 chữ số thập phân (thay "nguyên dương" cũ; triển khai cùng checkpoint đổi precision để chuỗi nhập–xuất tương thích); được xuất một phần, nhiều GI cho cùng GIR.
- GI Chờ duyệt giữ chỗ số lượng và SN; GI Đã duyệt trừ tồn thực tế. Nháp/Bị từ chối không giữ chỗ.
- Tổng GI Chờ duyệt + Đã duyệt trên mỗi dòng GIR không vượt số lượng dòng GIR Đã duyệt.
- Khi thêm dòng GI, số lượng đề xuất không vượt phần GIR còn lại và tồn khả dụng. Nếu không còn thì không thêm mới.
- Dòng GI Nháp đã lưu được giữ nguyên nếu tồn thay đổi; cảnh báo, chặn Gửi duyệt khi thiếu.
- `goods_issue_serials` lưu thêm `serial_number` dạng snapshot chỉ để hiển thị lịch sử; không dùng cho Inventory hay kiểm tra khả dụng (quan hệ vẫn qua `goods_receipt_detail_id`).
- PN có SN: phải chọn đủ SN khả dụng tại đúng Kho + PN thuộc lô của đúng dòng PR của dòng GIR (OA6.3c). SN chỉ khả dụng khi đang tồn tại và khả dụng trong tồn kho (từ GR Đã duyệt còn hiệu lực); SN chỉ có trên chi tiết GR chưa duyệt/đã thu hồi thì không được chọn. Kiểm tra và lưu SN phải an toàn khi đồng thời.
- SN có thể được nhập/tìm/scan; lựa chọn sai không làm mất SN đã chọn; chọn quá số lượng không hợp lệ; giảm số lượng dưới số SN đang chọn phải sửa trước khi Gửi duyệt.
- Gửi duyệt và Duyệt kiểm tra lại đồng thời số lượng, tồn và SN; xử lý nguyên chứng từ, không duyệt một phần.
- GI Đã duyệt bất biến, không Thu hồi/Hủy.

## 5. Tồn kho — đã chốt

- **Tồn thực tế** theo Kho + PN = tổng GR Đã duyệt − tổng GI Đã duyệt.
- **Tồn khả dụng** theo Kho + PN = tồn thực tế − số lượng GI Chờ duyệt giữ chỗ.
- Màn hình tồn kho phục vụ xem báo cáo; phép kiểm tồn khả dụng phục vụ lập/Gửi duyệt/Duyệt GI; không phải hai sổ tồn kho độc lập.
- SN khả dụng = SN thuộc GR Đã duyệt ở kho, chưa xuất qua GI Đã duyệt, chưa giữ chỗ bởi GI Chờ duyệt.
- **Người phụ trách nguồn hàng** (đã chốt 2026-11-13, ADR-0012): ghi nhận khi duyệt GR, là Sales phụ trách HĐ nguồn mà hàng được mua để phục vụ (CT5). Lô lưu thông tin này để truy vết. Mô hình dữ liệu: ADR-0013 (đã triển khai).
- **Nguồn gốc tồn kho** (đã chốt 2026-11-13, ADR-0013; thay thế "hàng tồn dùng chung giữa các HĐ" và "không quản lý tồn theo HĐ"): mọi PR gắn HĐ; hàng nhập từ PR thuộc trách nhiệm **Sales phụ trách HĐ** đó. Mỗi HĐ có **Sales phụ trách được chỉ định rõ** (CT5); hàng nhập qua GR kế thừa Sales phụ trách từ HĐ nguồn (ghi nhận khi Duyệt GR). Lô ghi Sales phụ trách **khi Duyệt GR** và **bất biến** (CT15, CT17). Vì Sales HĐ khóa từ `ACTIVE` và chỉ HĐ `ACTIVE` có PR/GR, mọi lô của một HĐ có cùng Sales.
- **Xuất kho theo lô của dòng PR** (OA6.3c, thay CT3 FIFO): GI chỉ xuất lô của đúng dòng PR của dòng GIR, cùng kho và Product; hàng không SN người dùng chọn lô và số lượng, hàng SN chọn SN thuộc lô đó (§4). Tồn truy vết được theo **Kho, Product, dòng PR, Sales phụ trách, HĐ nguồn, PNK**. Tồn thực tế/khả dụng theo Kho + PN là tổng các lô.
- Không xuất tồn của HĐ/dòng PR khác. Lịch sử: CT3 FIFO và luồng B/D dùng tồn HĐ/Sales khác đã bị thay thế (OA6.3b/c).
- Không quản lý tồn theo PO hay vị trí; lô ghi dòng PR để chọn nguồn xuất (OA6.3c), không phải sổ tồn riêng theo PR.
- Hai cấp giữ chỗ: theo Kho + PN (`inventories.reserved_quantity`) và theo lô (`goods_issue_line_allocations`). Tồn khả dụng của lô = tồn lô − giữ chỗ của lô.

## 5a. Tra cứu tồn kho và truy vết hàng hóa — đã chốt INV1 BA-06

- **INV-LOOKUP-01.** Tra cứu tồn theo Kho + PN và theo lô, hiển thị riêng **tồn thực tế**, **đang giữ chỗ** (GI Chờ duyệt) và **khả dụng**; không gộp các đại lượng.
- **INV-LOOKUP-02.** Lịch sử giao dịch nhập/xuất hiển thị các giao dịch **còn hiệu lực** (`inventory_transactions`): nhập từ PNK Đã duyệt, xuất từ PXK Đã duyệt. Giao dịch của lần duyệt đã Thu hồi bị loại bỏ theo §2.2; lịch sử Duyệt/Thu hồi/Duyệt lại xem ở lịch sử chứng từ. Không có giao dịch đảo hay ledger bất biến.
- **INV-LOOKUP-03.** Tra cứu SN: trạng thái hiện tại (trong kho, đang giữ chỗ, đã xuất) và lịch sử nhập/xuất còn hiệu lực theo 02 §E.
- **INV-LOOKUP-04.** Phạm vi đọc theo 04 §5 (`INVENTORY.VIEW` + kho, INV-Q11); không tiết lộ tồn, lô hay SN ngoài quyền. Chứng từ liên quan của SN mở theo quyền đọc của chứng từ đó.
- **TRACE-01.** Truy vết luồng hàng hóa có gốc là **dòng PR**: HĐ (và dòng HĐ nếu có) → dòng PR → dòng PO → dòng ĐNNK → dòng PNK → lô/SN → dòng ĐNXK → PXK. Dựa trên liên kết giữa các dòng chứng từ, không suy ra từ Product ID; phân nhánh khi một dòng PR có nhiều dòng PO, nhiều đợt nhập hoặc xuất.
- **TRACE-02.** Mỗi nút hiển thị mã chứng từ, trạng thái, số lượng và tiến độ; phân biệt số lượng **dự kiến** (dòng PR, PO), **đang xử lý** (ĐNNK chưa Hủy đang giữ, PNK/ĐNXK/PXK chưa Đã duyệt) và **thực tế** (PNK, PXK Đã duyệt còn hiệu lực).
- **TRACE-03.** Người tạo, xem xét, duyệt và thời điểm lấy từ lịch sử workflow thực tế của vòng còn hiệu lực, không suy ra từ cấu hình ứng viên hiện tại.
- **TRACE-04 (INV-Q07).** Người có đủ quyền xem toàn bộ luồng. Với chứng từ người xem không có quyền đọc, nút chỉ hiển thị **mã và trạng thái**; không mở được chi tiết, backend không trả số lượng chi tiết, người xử lý, SN, hồ sơ, ghi chú hay ID điều hướng. Mở truy vết cần quyền đọc đối tượng gốc (dòng PR) hoặc điểm truy cập tương ứng (PO, PNK, lô, SN theo quyền của chúng). Backend giới hạn dữ liệu, không chỉ ẩn ở frontend. Ưu tiên read model suy ra từ dữ liệu hiện có.
- **TRACE-05.** Truy cập từ các màn hình phù hợp (dòng PR, dòng PO, PNK, lô tồn kho, SN). Tính từ quan hệ dữ liệu hiện có; không tạo bảng lưu luồng trùng lặp.
- **TRACE-06.** INV3.4 giữ truy vết theo dòng PR và bổ sung Tra cứu SN, gồm cả quan hệ ĐNXK/PXK thực tế cho E03b. Phân biệt nguồn nhập và đích xuất. Audit trường hợp đổi hàng hoặc đổi nguồn qua khóa SN, lô, chi tiết nhập/xuất, dòng PR và liên kết chứng từ thực tế. Khi thiếu quan hệ hoặc lịch sử, chỉ hiển thị phần xác thực được. Trùng PN, SN hoặc HĐ không đủ để xác lập quan hệ.
- **INV-FIN (PQ14, BA chốt INV2.6a; triển khai INV3).** Giá trị tham khảo quản lý hàng hóa, không phải giá vốn kế toán; không landed cost, kế toán, tax engine.
  - **INV-FIN-01 (IF-Q1).** Đơn giá nhập kho tham khảo của lô = (tiền hàng quy đổi VND + thuế nhập khẩu của dòng ĐNNK nguồn) / số lượng dòng ĐNNK đó (PQ16). Số lượng này luôn bằng số lượng dòng PNK tương ứng: một ĐNNK tối đa một PNK không bị Hủy, PNK kế thừa toàn bộ dòng và số lượng (GR-01); không nhập từng phần trên cùng ĐNNK. Không gồm VAT. Không làm tròn sớm; làm tròn khi hiển thị/tổng hợp theo Common Document Money.
  - **INV-FIN-02 (IF-Q2).** Giá trị tồn tham khảo = số lượng tồn × đơn giá nhập kho tham khảo của lô; tổng hợp (theo Product, kho…) bằng tổng các lô thực tế. Cùng Product, các lô khác nguồn có giá khác nhau.
  - **INV-FIN-03 (IF-Q3).** `INVENTORY.VIEW_PRICE` không scope riêng, có hiệu lực trong phạm vi `INVENTORY.VIEW` (kho được xem). Mặc định: ADMIN, CHIEF_ACCOUNTANT, COO, PURCHASING, WAREHOUSE_MANAGER; `DIRECTOR` do Admin cấp thủ công.
  - **INV-FIN-04 (IF-Q4; BA chốt INV5.5, 15/12/2026).** Giá trị xuất kho = Σ (số lượng theo lô × đơn giá nhập kho tham khảo của lô, INV-FIN-01), không làm tròn trung gian, không lưu snapshot giá. Trên PXK theo `GI.VIEW_PRICE`: Nháp/Bị từ chối là **giá trị dự kiến** theo lô/SN đã chọn; Chờ duyệt là giá trị dự kiến theo phân bổ đã giữ chỗ; Đã duyệt là **giá trị xuất kho** theo phân bổ thực tế; Đã hủy không có giá trị. Nhãn: **Giá trị dự kiến (VND)** cho Nháp/Bị từ chối/Chờ duyệt, **Giá trị xuất (VND)** cho Đã duyệt. Màn Lập/Sửa PXK tính giá trị dự kiến trực tiếp khi đổi số lượng, lô hoặc SN (không gọi API mỗi lần nhập), chỉ để tham khảo; sau khi Lưu, backend là nguồn chính thức. Tab Chi tiết hàng xuất kho hiển thị đơn giá nhập kho tham khảo của lô và giá trị phân bổ (hàng theo lô), đơn giá lô của từng SN (hàng SN), cùng quyền `GI.VIEW_PRICE`. Dòng có lô/SN chưa phủ đủ số lượng không có giá trị, khi đó chứng từ hiển thị Chưa đầy đủ, không cộng phần đã phân bổ thành tổng và không coi phần còn lại bằng 0. Lịch sử giao dịch hiển thị giá trị từng giao dịch nhập/xuất thực tế theo `INVENTORY.VIEW_PRICE` (chỉ PXK Đã duyệt phát sinh giao dịch xuất). Hai quyền độc lập. Tồn kho phản ánh giá trị còn lại theo INV-FIN-02: giá trị tồn trước xuất − giá trị xuất = giá trị tồn sau xuất.
    - **Lô thiếu dữ liệu định giá (BA D2, INV5.6).** Lô legacy thiếu tỷ giá hoặc dữ liệu định giá không có đơn giá: dòng và tổng hiển thị Chưa đầy đủ. Không backfill, không suy đoán tỷ giá, không coi thiếu là 0, không hiển thị tổng thiếu như đầy đủ, không chặn xuất kho vì thiếu giá trị tham khảo.
  - **INV-FIN-05 (IF-Q5).** Chi tiết lô hiển thị đơn giá nguyên tệ, tỷ giá và đơn giá nhập kho tham khảo VND; mọi tổng hợp giá trị bằng VND.
  - **INV-FIN-06 (IF-Q6).** Chỉ tính trên lô/giao dịch có hiệu lực. Lô của PNK bị thu hồi bị xóa (§2.2) và không còn giá trị; lịch sử thu hồi theo Common Activity History. Không thêm reversal ledger hay snapshot tài chính cho lô đã thu hồi. Giá lô đọc qua chuỗi lô → dòng PNK → dòng ĐNNK → dòng PO, không snapshot ([ADR-0020](architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md)).

## 5b. Thông tin hiện tại của hàng trong kho — định hướng BA INV2.7 (chưa triển khai)

- **INV-CUR-01.** Phân biệt thông tin **tại thời điểm nhập kho** (chi tiết PNK: SN, vị trí lưu, bảo hành) và thông tin **hiện tại** của hàng trong kho. PNK Đã duyệt giữ nguyên thông tin lúc nhập; quản lý tồn kho phản ánh thông tin hiện tại.
- **INV-CUR-02.** Chức năng quản lý tồn kho sau nhập cho phép bổ sung/đổi vị trí lưu **trong cùng kho** và bổ sung/điều chỉnh bảo hành, theo permission và scope phù hợp, ghi lịch sử (người thực hiện, thời gian, giá trị trước/sau). Không cần Thu hồi PNK chỉ để bổ sung vị trí hoặc bảo hành.
- **INV-CUR-03.** Chức năng này không đổi SN, số lượng tồn hay kho (các thay đổi đó đi qua chứng từ nghiệp vụ).
- **INV3.5 · BA chốt.** Mỗi SN `IN_STOCK` hoặc `RESERVED` cập nhật độc lập. Lô không SN có tồn thực tế dương cập nhật cho toàn bộ lượng còn tồn, gồm lượng giữ chỗ. Lô hết tồn và SN đã xuất chỉ đọc. Cho phép xóa vị trí hoặc xóa cả cặp ngày bảo hành. Vị trí mới phải Active và cùng kho. Hai ngày bảo hành cùng trống hoặc cùng có giá trị, ngày kết thúc không trước ngày bắt đầu. Lịch sử chỉ ghi trường thay đổi, mới nhất trước.
- SN đã xuất hiển thị bảo hành tại thời điểm xuất và lịch sử cập nhật. Vị trí hiển thị dấu —. Dữ liệu vị trí đã ghi và kho hiện hành được giữ. Vị trí là thuộc tính hàng hóa. Số dư tồn vẫn theo kho.
- Khi Duyệt PNK, thông tin ban đầu của vòng nhập lấy từ chi tiết PNK. Thu hồi tiếp tục áp dụng điều kiện hiện hành và xóa thông tin tồn cùng lịch sử cập nhật của vòng đó trong cùng transaction. Giữ chi tiết PNK và lịch sử workflow. Duyệt lại lấy thông tin từ chi tiết PNK của lần duyệt mới, với lịch sử cập nhật trống.

## 6. Vòng đời chứng từ — đã chốt chung
- Nháp → Chờ duyệt → Đã duyệt; Chờ duyệt có thể Bị từ chối hoặc được người tạo Thu hồi về Nháp. Thu hồi luôn đưa chứng từ về `DRAFT`; muốn tiếp tục phải Gửi duyệt và duyệt lại.
- Một cấp duyệt là mặc định; ngoại lệ: PR (Phê duyệt → Tiếp nhận), PO (Duyệt → Xác nhận) và PNK (Xem xét → Duyệt, §2b). GIR `AVAILABLE_STOCK` hai bước là lịch sử (OA6.3b).
- HĐ không áp dụng vòng đời phê duyệt này (§9.1).
- Mã `approval_status`: `DRAFT` (Nháp), `WAITING_FOR_APPROVE` (Chờ duyệt; không dùng `PENDING`), `APPROVED` (Đã duyệt), `REJECTED` (Bị từ chối), `CANCELED` (Đã hủy; không dùng `CANCELLED`). PNK thêm `WAITING_FOR_REVIEW` (Chờ xem xét).
- Người tạo không tự duyệt; người duyệt không sửa nội dung. *Ngoại lệ (BA chốt INV2.6a):* người duyệt được giao ĐNNK có `GRR.VIEW_PRICE` bổ sung/chỉnh sửa trường tài chính cho phép trong thao tác Duyệt (§2d GRR-FIN-07).
- Từ chối, Thu hồi và Hủy chứng từ cần lý do; Nháp/Bị từ chối có thể Hủy; Chờ duyệt phải Thu hồi trước khi Hủy. **PR (BA-C3-07, COM3.2):** Hủy PR bắt buộc lý do ở mọi trạng thái được phép hủy (Nháp, Bị từ chối, Hoàn tất); điều kiện được phép hủy giữ nguyên.
- PR Hoàn tất chỉ được Hủy khi không có PO chưa Hủy tham chiếu (lý do bắt buộc như mọi lần Hủy PR). PR kiểm tra PO trực tiếp. Các chứng từ từ PO trở đi kiểm tra chứng từ phụ thuộc theo quy tắc nghiệp vụ của chính chúng. GIR/GI không phải điều kiện chặn trực tiếp khi Hủy PR. Thu hồi PR chỉ được thực hiện khi Chờ duyệt hoặc Chờ tiếp nhận (ADR-0015, quyết định Final Fix Phase 4.1).
- Một người đủ điều kiện có thể thực hiện cả Phê duyệt và Tiếp nhận; creator không tự xử lý PR của mình. Phân công lại chỉ áp dụng bước đang chờ và giữ nguyên trạng thái/vòng. Action phải chỉ rõ version, vòng, bước và hành động, được xác thực trong transaction (ADR-0015).
- **PO:** Nháp → Chờ duyệt → Chờ xác nhận → Hoàn tất. Từ chối cần lý do và cho sửa/gửi lại. Người tạo có thể thu hồi từ hai trạng thái chờ về Nháp, cần lý do và vô hiệu vòng cũ. Chuyển giao chỉ ở Chờ duyệt, cần ứng viên hợp lệ và lý do. Chỉ người tạo xác nhận với `PO.CREATE` đúng scope. Người tạo có thể hủy Nháp, Bị từ chối hoặc Hoàn tất, cần lý do và không còn GRR chưa hủy tham chiếu. **PO-CANCEL-GIR (BA chốt PROD5.2b D1):** Hủy PO Hoàn tất còn bị chặn nếu, với bất kỳ dòng PR nào của PO, SL đã đặt PO `DONE` sau khi Hủy nhỏ hơn Σ GIR đang chiếm hạn mức dòng PR (CT1-03), kể cả GIR chưa có GRR (mã lỗi `PO_IN_USE_BY_GIR`). Không chặn chỉ vì đã có GIR; các guard Hủy PO hiện hành giữ nguyên. Kiểm tra dưới khóa dòng PR (`FOR UPDATE`, theo id), cùng transaction Hủy, cùng thứ tự khóa với Gửi duyệt/Duyệt GIR. PO Thu hồi chỉ ở trạng thái chờ (chưa `DONE`) nên không ảnh hưởng hạn mức GIR. [BA Specification §8](runbooks/po0-ba-specification.md#8-workflow).
- GRR Đã duyệt không Thu hồi/Hủy khi còn GR chưa Hủy.
- GR Đã duyệt không Hủy trực tiếp; được Thu hồi theo điều kiện §2.2. GR Chờ xem xét/Chờ duyệt Thu hồi về Nháp (§2b). GI Đã duyệt không Thu hồi/Hủy.
- **ĐNNK, PNK (INV1):** Bị từ chối, Thu hồi, Gửi lại, phân công, Chuyển giao, lịch sử theo vòng và thông báo kế thừa Common Workflow theo mẫu PO; Gửi lại chạy lại đủ các bước.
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
- Mỗi dòng HĐ có ID riêng và chỉ lưu thông tin hàng hóa theo hợp đồng (S05): mã, tên, mô tả, ghi chú dòng, số lượng, ĐVT; **không** lưu FK Product/Mã tạm (OA6.5a). Mã/tên là text bắt buộc (trim), ĐVT chọn từ danh mục, số lượng dương tối đa **hai** chữ số thập phân (QTY-001, INV-Q08; thay "ba chữ số" cũ); mô tả và ghi chú tùy chọn. Trùng mã chỉ cảnh báo. Danh mục chỉ dùng để nhập nhanh (SC-LINE-INPUT-001, [ADR-0017](architecture/decisions/ADR-0017-pr-business-completion.md)); PR map dòng HĐ bằng ID dòng.
- PR xác định mã nội bộ và liên kết nhu cầu theo ID dòng HĐ. Chứng từ sau kế thừa liên kết nguồn phù hợp.
- **OA6.3a (D01, D09):** luồng đề xuất/xác nhận mã giao đã gỡ (bảng `sales_contract_line_products`, quyền `SALES_CONTRACT.PROPOSE_PRODUCT`/`CONFIRM_PRODUCT`, API, UI). Mã nội bộ xác định tại dòng PR; GIR kế thừa qua dòng PR nguồn, không mapping lại.
#### Hành vi legacy của baseline (đã gỡ tại OA6.3a, giữ để tra cứu)

- Đề xuất mapping dòng HĐ ↔ Product có trạng thái `PENDING` → `APPROVED` | `REJECTED` (PM tạo, Sales quyết định). Đây là trạng thái của đề xuất, không phải `approval_status` chứng từ.
- Không cho thu hồi xác nhận (`APPROVED`) đang được dòng GIR hàng bán chưa `CANCELED` sử dụng. Dòng GIR vật tư cùng Product không tính là sử dụng xác nhận này.
- Đề xuất `PENDING`/`REJECTED` không làm Product thành "đã sử dụng" (§1c).
- Không có hạn mức riêng theo từng Product; chỉ hạn mức theo dòng HĐ (§10.1).

## 10. Hạn mức, hoàn thành xuất, thu hồi GIR — đã chốt (2026-11-13)
### 10.1 Hạn mức theo dòng HĐ
- Quản lý theo **`sales_contract_line_id`**, không cộng gộp theo PN. Chỉ dòng GIR hàng bán (luồng A) chiếm hạn mức, kể cả khi nhiều PR tham chiếu cùng dòng HĐ. Dòng GIR vật tư không chiếm (ADR-0012). Luồng B dùng chung hạn mức là lịch sử (OA6.3b).
- **Trạng thái chiếm hạn mức** (đã chốt 2026-11-13, CT2; **thay thế** quy tắc cũ "GIR `DRAFT` chiếm hạn mức"): `WAITING_FOR_APPROVE`, `REJECTED`, `APPROVED` chiếm; `DRAFT` và `CANCELED` không chiếm. `REJECTED` giữ hạn mức vì có thể sửa và Gửi duyệt lại. Áp dụng như nhau cho hạn mức giao dòng HĐ và hạn mức dòng PR (§3).
- GIR `COMPLETED` chỉ chiếm bằng số lượng thực xuất (GI `APPROVED`).
- UI hiển thị số lượng HĐ, đã đề nghị ở GIR khác, còn được đề nghị.
- Backend kiểm tra hạn mức khi **Gửi duyệt** (kể cả GIR `DRAFT` đã tạo từ trước) và kiểm tra lại khi **Duyệt**. Lưu `DRAFT` không bị chặn bởi hạn mức (UI vẫn hiển thị số còn lại). Sửa số lượng GIR `REJECTED`: kiểm tra lại hạn mức, không tính trùng lượng chính GIR đó đang giữ. Chống race condition bằng transaction/khóa khi nhiều GIR cùng dùng một hạn mức.
- Lượng đã thực xuất (GI `APPROVED`) tính theo quy tắc hiện hữu: GIR `COMPLETED` chỉ chiếm bằng lượng thực xuất (§10.3); không cộng trùng GIR và GI.
- Luồng A còn bị giới hạn bởi hạn mức dòng PR theo SL đã đặt PO `DONE` (§3 CT1-03).

### 10.2 Phụ trách
- PM phụ trách GIR; nhân viên kho lập GI tại kho được phân công; duyệt GIR theo ứng viên Nhóm kho, duyệt GI theo ứng viên Chi nhánh của kho thực xuất ([04](04-PERMISSIONS.md#quyền-đnxk-và-pxk)). Không hardcode chức danh. *Superseded (INV5.1):* "Quản lý kho phụ trách GI".

### 10.3 Hoàn thành xuất
- Người có `GIR.COMPLETE` và thuộc nhóm ứng viên `GIR_APPROVE` của Nhóm kho của GIR (dùng chung nhóm duyệt ĐNXK, BA O2) "Xác nhận hoàn thành xuất" (INV5.1 B4); không bắt buộc là người đã duyệt GIR.
- Hoàn thành xuất gửi Common Notification cho người lập GIR, phân biệt **hoàn thành đủ** và **hoàn thành thiếu** (kèm lý do), dẫn đến chi tiết GIR (BA O5). Hiệu lực cho toàn bộ GIR; điều kiện xét mọi GI ở mọi kho (OUT-INV-07). *Superseded:* "Quản lý kho … từ màn hình GI".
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
- **INV1:** HĐ, PR, PO, ĐNNK, PNK dùng Common Document Page (02 §F, FRONTEND INV-UI-001); ĐNXK/PXK chuyển ở milestone xuất kho.
- **INV5.1:** ĐNXK/PXK dùng Common Document Page, Common Workflow (vòng, Chuyển giao, thông báo), hồ sơ, ghi chú, lịch sử, List Source Selection và Row Action Menu; luồng tạo ở 02 §B.5, UI ở FRONTEND OUT-UI-001. ĐNXK không có giá; giá trị xuất trên PXK theo `GI.VIEW_PRICE` (INV-FIN-04).

## Quy ước thuật ngữ và tên bảng
PR = Purchase Requisition (`purchase_requisitions`); PO = Purchase Order (`purchase_orders`); GRR = Goods Receipt Request (`goods_receipt_requests`); GR = Goods Receipt (`goods_receipts`); GIR = Goods Issue Request (`goods_issue_requests`); GI = Goods Issue (`goods_issues`). Các bảng dòng dùng hậu tố `_lines`. Tham chiếu chi tiết xem `01-MVP-SCOPE.md`.
