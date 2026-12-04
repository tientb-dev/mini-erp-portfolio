# PO0 — BA Specification: Purchase Order

**Trạng thái: ACCEPTED / CLOSED** (BA review 2026-12-04, *Accept with corrections*). Tài liệu này phản ánh quyết định cuối cùng, gồm Q1–Q11 và quyết định mã hàng. Đối chiếu source và kế hoạch: [po0-gap-analysis.md](po0-gap-analysis.md).

**Baseline nghiệm thu UI PO6.** BA chấp nhận PO6.2b ngày 2026-12-05 tại `4a67498` trên `feat/po-purchase-order`, gồm bố cục Thông tin chung trên Create/Edit/View và Final UI/UX Polish. [Bằng chứng và giới hạn](po0-gap-analysis.md#po62b--final-uiux-polish--accepted--closed).

**Final Acceptance:** BA chấp nhận PO7.1–PO7.3 và đóng PO0–PO7 ngày 2026-12-05 tại `d47b1ac` trên `feat/po-purchase-order`. Kết quả nghiệm thu gồm 386/386 test API (30 suite), 239/239 test web (31 suite), 45 migrations từ DB rỗng, Clean Reset Q7 một lần trên Test, diễn tập khôi phục, bảo toàn Dev và Final UAT Chromium xuyên chuỗi. [Gap Analysis và bằng chứng](po0-gap-analysis.md#quyết-định-ba-final-acceptance).

**Quyết định có hiệu lực:** PO7 đồng bộ các quyết định trong đặc tả này vào [Business Flows](../02-BUSINESS-FLOWS.md), [Business Rules](../03-BUSINESS-RULES.md), [Permissions](../04-PERMISSIONS.md) và ADR liên quan.

## 1. Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Nhu cầu mua | Dòng PR thuộc PR `DONE`, SL còn được đặt > 0 |
| SL đã phân bổ | Σ SL dòng PO của mọi PO **chưa `CANCELED`** (kể cả Nháp) tham chiếu dòng PR |
| SL còn được đặt | SL dòng PR − SL đã phân bổ |
| NCC chỉ định | NCC gán cho dòng PR tại Danh sách hàng cần mua, dùng chung cho Purchasing, độc lập NCC trên PR gốc |
| Mã chính xác định | Mã chính gán cho **ID dòng PR mã tạm**, dùng chung cho mọi PO/ĐNNK của dòng đó |
| Mã thay thế | Mã chính khác gán riêng cho **một dòng PO** |
| Mã thực tế dòng PO | Mã thay thế ?? mã chính dòng PR ?? mã chính xác định ?? mã tạm dòng PR |
| ĐNNK | Đề nghị nhập kho (GRR) |

## 2. Danh sách hàng cần mua

**Điều hướng:** nút *Tạo PO* tại PO List → màn hình Danh sách hàng cần mua.

**Nguồn:** dòng PR của PR `DONE`, SL còn được đặt > 0. PR được gửi duyệt và hoàn tất khi dòng chưa có NCC. NCC trên PR chỉ là đề xuất. Hãng và NCC là hai danh mục độc lập, không có quan hệ Hãng – NCC (Q-PO3-1): không kiểm tra, lọc hay gợi ý NCC theo hãng ở PR, Chỉ định NCC hoặc PO.

**Quyền:** `PO.CREATE` thấy **toàn bộ** nhu cầu mua, không phụ thuộc Data Scope PR. Không mặc nhiên mở chi tiết PR/HĐ nguồn: mã PR chỉ là liên kết khi người dùng đọc được PR.

**Cột:** checkbox, STT, mã PR, loại mã, mã hàng, tên hàng, mô tả yêu cầu, hãng, ĐVT, SL yêu cầu, SL đã lập PO, SL còn được đặt, đơn giá đã duyệt, tiền tệ, ngày cần hàng. Mã/tên/hãng/ĐVT theo mã chính xác định nếu có.

**Hiển thị:**
- Gom nhóm theo NCC (NCC chỉ định nếu có, ngược lại NCC trên PR). Nhóm *Chưa xác định NCC* nằm đầu.
- Trong nhóm: theo thời điểm PR `DONE` gần nhất tăng dần, giữ thứ tự dòng trong PR.
- Thu gọn/mở rộng nhóm. Tìm kiếm, lọc NCC, lọc tiền tệ, làm mới.
- Không sửa số lượng trên màn hình này.

**Chọn dòng:** chọn nhiều dòng, chọn tất cả trong nhóm (checkbox duy nhất tại tiêu đề nhóm, không có checkbox header grid), chọn xuyên nhóm. *Chọn tất cả* chỉ lấy dòng thỏa bộ lọc. Đổi bộ lọc → bỏ chọn dòng không còn hiển thị. Nút hiển thị số dòng được chọn.

**Chỉ định NCC** (`PO.CREATE`):
- Áp dụng cho toàn bộ dòng được chọn, xuyên nhóm, không giới hạn hãng hoặc tiền tệ. Mọi NCC đang hoạt động.
- Common Supplier Picker chế độ chọn một (radio, không chọn tất cả, không số lượng) → đóng picker → Common Confirm Dialog kích thước thường (NCC đích, số dòng) → gọi API một lần → Common Action Result. Không mở chồng popup.
- Thành công: cập nhật danh sách, dòng chuyển nhóm, xóa lựa chọn. Thất bại: báo nguyên nhân theo ngôn ngữ hiện tại, giữ lựa chọn.
- Purchasing toàn quyền chỉ định lại, kể cả khi PR đã có NCC; không yêu cầu lý do, không cần người tạo PR xác nhận, không thêm permission. Không ảnh hưởng PR gốc và PO đã lưu.
- Toolbar căn phải: Mở rộng tất cả, Thu gọn tất cả (Common Icon Button + tooltip), *Chỉ định NCC* (Secondary outlined). *Tạo PO* tại từng nhóm NCC: Primary contained, căn phải, disable khi nhóm chưa chọn dòng, không có ở nhóm *Chưa xác định NCC*.
- Màn hình có Common Back về PO List, giữ menu PO active. Popup *Thêm hàng* gần toàn màn hình như Common Product Picker.

**Ràng buộc NCC trên PO:** khi tạo PO hoặc thêm dòng mới, dòng phải thuộc nhóm NCC hiện tại bằng NCC của PO. Dòng đã lưu trên PO không bị kiểm tra lại khi NCC nguồn đổi. Một PO một NCC, một tiền tệ.
- Dùng chung cho mọi Purchasing. Không cập nhật PR gốc và PO đã lưu.

**Tạo PO:**
- Nút *Tạo PO* tại từng nhóm, chỉ lấy dòng được chọn trong nhóm. Không có ở nhóm Chưa xác định NCC.
- Các dòng phải cùng NCC và cùng tiền tệ; khác tiền tệ → báo lỗi khi bấm.

## 3. Số lượng

- Một dòng PR mua qua nhiều PO; một PO lấy dòng từ nhiều PR. Mỗi ID dòng PR tối đa một lần trong một PO.
- SL còn được đặt bị trừ ngay khi lưu PO (kể cả Nháp). PO Nháp giữ SL vô thời hạn; không tự hủy, không cảnh báo.
- Xóa dòng, giảm SL hoặc hủy PO hoàn trả SL khi giao dịch thành công.
- Σ SL đã phân bổ ≤ SL dòng PR. Kiểm soát tại backend, atomic, an toàn đồng thời.
- ĐVT dòng PO = ĐVT dòng PR, không quy đổi.

## 4. Giá, thuế, tiền tệ

- Khi gửi duyệt, đơn giá đặt của mọi dòng phải lớn hơn 0 và ≤ đơn giá trước thuế đã duyệt của dòng PR nguồn, theo nguyên tệ.
- Thuế suất chọn từ Master Data, mặc định theo dòng PR, **không giới hạn theo PR**.
- Tiền tệ kế thừa PR, readonly; một PO một tiền tệ. Tỷ giá riêng của PO, cùng cơ chế PR (Catalog/Manual). Được gom PR cùng tiền tệ khác tỷ giá.
- Tái sử dụng công thức thành tiền, tiền thuế, tổng thanh toán, độ chính xác, làm tròn hiện có.

## 5. Mã hàng

### 5.1 Mã tạm → mã chính (mapping theo dòng PR)

- Thực hiện tại PO editable hoặc ĐNNK editable. Kết quả gắn **ID dòng PR**, dùng chung.
- PO được gửi duyệt và hoàn tất với mã tạm. **ĐNNK bắt buộc mã chính trước khi gửi duyệt.**
- Khi xác định thành công, các PO cùng dòng PR đang dùng mã tạm **tự hiển thị** mã chính đã xác định. Không cập nhật vật lý PO cũ hay PR gốc.
- Danh sách hàng cần mua và PO lập sau kế thừa mã chính đã xác định.
- Không xác định lại khi còn PO/ĐNNK chưa hủy ràng buộc với kết quả đó, kể cả PO lưu mã tạm nhưng đang hiển thị mã chính theo mapping.
- Tự động giải phóng mapping khi không còn PO hoặc ĐNNK chưa hủy sử dụng, trong cùng transaction với thao tác bỏ ràng buộc cuối cùng. PO mới dùng lại mã tạm gốc và có thể xác định mã chính khác. Giữ lịch sử và snapshot của các chứng từ cũ. Giải phóng không cần thao tác thủ công, quyền riêng hoặc tác vụ nền.

### 5.2 Mã chính → mã chính khác (thay thế theo dòng PO)

- Chỉ tại PO editable. Áp dụng riêng dòng PO đó.
- Không đổi mapping chung, không ảnh hưởng PO khác hay PR gốc.
- ĐNNK kế thừa mã thực tế dòng PO, **không** được thay sang mã chính khác.

### 5.3 Common Change Product (dùng chung 5.1 và 5.2)

- Common Product Picker, chỉ mã chính đang hoạt động.
- Common Confirm Dialog hiển thị mã trước/sau. **Bắt buộc lý do** (cả tại ĐNNK).
- Cùng ĐVT, không quy đổi. Giữ nguyên mô tả đặt hàng.
- Ghi lịch sử mã trước/sau và lý do. Chỉ ghi nhận khi lưu chứng từ thành công, atomic.
- Không thêm permission hay bước duyệt riêng.

### 5.4 Tích hợp kho

Một dòng PR có thể có nhiều mã thực tế. Ví dụ PR 10 cái mã tạm: PO01 (4, mã tạm) và PO02 (3, xác định A) hiển thị A; PO03 (3, kế thừa A rồi thay B) hiển thị B.

- GRR/GR dùng **mã thực tế dòng PO**.
- GIR/GI nhận diện mã và lô theo nguồn gốc dòng PR, không giả định một dòng PR chỉ một mã. Cùng dòng PR được xuất hiện nhiều lần trong một ĐNXK nếu khác mã thực tế; không trùng (dòng PR, mã thực tế); hạn mức xuất tính chung theo dòng PR; tồn kiểm soát theo mã và lô thực tế; không đổi mã tại ĐNXK. Thay CT10 (cập nhật tại PO5).
- Chỉ thay đổi kho ở mức cần cho chuỗi chứng từ nhất quán; không thiết kế lại nghiệp vụ kho.

## 6. Thông tin chung

| Trường | Quy tắc |
|---|---|
| Mã PO | Tự sinh `PO-YYYY-NNNNNN`. Không có tên PO |
| Người đặt hàng | Người tạo, readonly |
| Đơn vị sở hữu | Riêng của PO: mặc định đơn vị chính của người tạo, được chọn đơn vị khác trong membership đang hoạt động; bất biến sau khi tạo; không kế thừa PR |
| NCC | Readonly (từ nhóm tạo PO); lưu snapshot tên |
| Ngày đặt hàng | Mặc định hôm nay |
| Ngày giao hàng dự kiến | Bắt buộc khi gửi duyệt |
| Tiền tệ / Tỷ giá | §4 |
| Điều khoản thanh toán | Master Data; bắt buộc khi gửi duyệt; lưu snapshot tên |
| Địa điểm giao hàng | Master Data riêng, độc lập Kho; bắt buộc khi gửi duyệt; lưu snapshot tên |
| Số hợp đồng NCC | Text, không bắt buộc, không checkbox |
| Người liên hệ NCC, Diễn giải | Không bắt buộc |

Ngoài phạm vi: tiến độ hàng về, ngày dự kiến theo dòng, Delivery Schedule.

## 7. Hồ sơ

- PO quản lý hồ sơ độc lập; bỏ kế thừa PR → PO.
- Một tab *Hồ sơ*, hai phân vùng dọc thu gọn/mở rộng: (1) theo cấu hình Master Data; (2) Hồ sơ khác, nhiều file. Tái sử dụng và mở rộng Common Dossier.
- Được quản lý sau `DONE` với `PO.DOSSIER_MANAGE`; không đổi trạng thái, không duyệt lại.

## 8. Workflow

```
DRAFT ──gửi duyệt──▶ WAITING_FOR_APPROVE ──duyệt──▶ WAITING_FOR_CONFIRMATION ──người tạo xác nhận──▶ DONE
  ▲                     │ từ chối ▶ REJECTED ─sửa, gửi lại─┘
  └──── thu hồi ────────┴──────────────── thu hồi ────────┘
DRAFT / REJECTED / DONE ──hủy (lý do)──▶ CANCELED
```

- Mọi PO qua phê duyệt; có số hợp đồng NCC không được miễn. Người tạo không tự duyệt.
- Ứng viên duyệt: nhóm `PO_APPROVE` (Role/User), tài khoản và nhân sự hoạt động, có `PO.APPROVE`, đúng scope, không phải người tạo.
- Khi Chờ duyệt, người tạo có `PO.CREATE` đúng scope hoặc người có `PO.REASSIGN` đúng scope được chuyển giao cho ứng viên hợp lệ khác người hiện tại. Bắt buộc lý do. Bước xác nhận do người tạo thực hiện và không chuyển giao, kể cả ADMIN.
- Xác nhận hoàn thành: **chỉ người tạo**, cần `PO.CREATE` đúng scope và đúng trạng thái. Không `PO.CONFIRM`, không xác nhận thay, không đổi người xác nhận, kể cả ADMIN. BA chấp nhận rủi ro PO kẹt khi người tạo mất quyền/nghỉ việc.
- Từ chối → sửa → gửi lại. Thu hồi tại Chờ duyệt và Chờ xác nhận → `DRAFT`, vô hiệu kết quả duyệt cũ, giữ lịch sử (round mới).
- Thu hồi/hủy kế thừa nguyên tắc PR (người tạo; hủy bắt buộc lý do). Không hủy khi còn ĐNNK chưa hủy ràng buộc.
- Chỉ PO `DONE` làm nguồn ĐNNK. `PO done` (điều kiện GIR A/C) chỉ tính PO `DONE`; PO `DONE` dùng mã tạm vẫn được tính. Điều kiện xuất kho kiểm tra riêng mã chính và tồn hợp lệ.
- Notification, history, notes, confirm dialog, action result, round đồng nhất với PR.

## 9. Phân quyền

| Permission | Scope hỗ trợ | Phạm vi |
|---|---|---|
| `PO.VIEW` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Xem PO, history, notes, hồ sơ |
| `PO.CREATE` | CREATOR, ORG_UNIT, ORG_UNIT_TREE | Danh sách hàng cần mua, chỉ định NCC, tạo/sửa/gửi/thu hồi/hủy/xác nhận PO của mình |
| `PO.APPROVE` | ALL, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Duyệt/từ chối khi là người được giao |
| `PO.REASSIGN` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Đổi người duyệt khi Chờ duyệt |
| `PO.DOSSIER_MANAGE` | ALL, CREATOR, ASSIGNED, ORG_UNIT, ORG_UNIT_TREE | Quản lý hồ sơ, kể cả sau `DONE` |
| `PO.CONFIGURE` | (admin-only, không scope) | Cấu hình nhóm ứng viên `PO_APPROVE` |

- Không có `PO.CONFIRM`. Không hardcode quyền theo tên Role.
- Cấu hình seed: PURCHASING `PO.VIEW` CREATOR + ORG_UNIT, `PO.CREATE` CREATOR; WAREHOUSE_MANAGER `PO.VIEW` ALL (role seed đang giữ `GRR.CREATE`). Tham khảo: PURCHASING_HEAD `PO.VIEW` ORG_UNIT_TREE + ASSIGNED.
- Không có `PO.VIEW_ALL`: role lập ĐNNK được cấu hình `PO.VIEW` ALL; không tự cấp theo `GRR.CREATE`; không hardcode phòng ban/role lập ĐNNK. Mặc định định hướng Purchasing lập ĐNNK, Kho nhập kho; phân công ĐNNK rà soát ở giai đoạn nhập kho.

Luồng nhập kho từ PO yêu cầu PO `DONE`. Khi điều kiện này không đạt, API trả `PO_SOURCE_NOT_DONE`.

Quyết định BA PO4 Refinement thay thế BA-OA3-04 về phạm vi của ASSIGNED cho PR và PO. ASSIGNED gồm người được giao bước hiện tại còn hiệu lực và người thực sự duyệt, từ chối, tiếp nhận PR hoặc xác nhận PO ở bất kỳ vòng nào, kể cả vòng đã thu hồi. Lựa chọn cho bước chưa giao, phân công đã chuyển đi và phân công chưa xử lý bị vô hiệu khi thu hồi không cấp scope. Vẫn cần permission tương ứng. Các scope khác hợp theo OR độc lập. Lịch sử xử lý cấp quyền xem theo scope nhưng thao tác workflow vẫn cần phân công hiện tại và các điều kiện của bước. Giữ nguyên lịch sử phân công, chuyển giao và các vòng.
- Xem được PO đồng nghiệp ≠ sửa hoặc xử lý thay.
- Kiểm tra quyền và scope tại list, detail, dòng nguồn, picker, history, notes, dossier, notification. Không có VIEW → 403; ngoài scope → 404; đọc được nhưng thiếu quyền hành động → 403.

## 10. PO List

Cột: Mã PO · NCC · Số hợp đồng NCC · Người đặt hàng · Ngày đặt hàng · Ngày giao hàng dự kiến · Tổng thanh toán · Tiền tệ · Tình trạng nhập kho · Trạng thái · Người đang xử lý.

- Click Mã PO mở Edit/View theo Common UI. Không cột thao tác.
- Tìm kiếm, bộ lọc (gồm tình trạng nhập kho), phân trang, resize cột, điều hướng như PR List. Mặc định mới nhất lên đầu.
- Người đang xử lý: Draft/Rejected → người tạo; Chờ duyệt → người duyệt hiện tại; Chờ xác nhận → người tạo; Done/Canceled → `—`.
- Tình trạng nhập kho (chỉ PO `DONE`): Chưa nhập / Nhập một phần / Đã nhập đủ; khác → `—`. Tính từ GR `APPROVED` còn hiệu lực, không nhập tay.

## 11. PO Detail

- Common Document của PR. Tab: Thông tin chung, Hồ sơ, Người phê duyệt, Ghi chú, Lịch sử (theo mode). Grid hàng hóa dưới nội dung tab; tổng tiền dưới grid.
- Cột: dòng PR nguồn, thông tin hàng (theo mã thực tế), mô tả đặt hàng, SL còn được đặt, SL đặt, đơn giá đã duyệt, đơn giá đặt, thuế suất, thành tiền, tiền thuế, tổng thanh toán, SL đã nhập, SL còn phải nhập. Không cột NCC.
- **Common Inline Editing** (theo grid HĐ): chỉ 4 ô sửa trực tiếp — mô tả đặt hàng, SL đặt, đơn giá đặt, thuế suất. Ô khác readonly/tự tính. Tính tiền tức thời, không autosave từng ô, chiều cao dòng ổn định. Tái sử dụng inline text của HĐ, Common Numeric Input, validation hiện có.
- Toolbar căn phải trên grid: *Thêm hàng hóa*, *Xóa đã chọn* (disable khi chưa chọn). Checkbox chọn tất cả ở header.
- Cột Actions từng dòng: *Đổi mã hàng* (Common Change Product, §5.3), *Xóa dòng*.
- Không có Sửa dòng, Sửa đã chọn, popup Line Editor, Xóa tất cả.
- Popup *Thêm hàng hóa*: cố định NCC và tiền tệ của PO, loại trừ dòng PR đã có, mặc định toàn bộ SL còn được đặt.
- Không lưu PO không có dòng hợp lệ.
- View mode ẩn toolbar chỉnh sửa, checkbox và cột Actions.
- Không thay đổi UI HĐ và PR đã nghiệm thu.

## 12. Quyết định BA (Q1–Q11)

| # | Quyết định |
|---|---|
| Q1 | `PO done` chỉ tính PO `DONE` |
| Q2 | PO `DONE` dùng mã tạm vẫn được tính vào SL đặt hoàn tất; xuất kho kiểm tra riêng mã chính và tồn hợp lệ |
| Q3 | PO Nháp giữ SL vô thời hạn; không tự hủy, không cảnh báo |
| Q4 | Không `PO.CONFIRM`; người tạo có `PO.CREATE` đúng scope/trạng thái xác nhận; không xác nhận thay; chấp nhận rủi ro |
| Q5 | Quy tắc mã hàng §5 |
| Q6 | NCC chỉ định dùng chung Purchasing, được chỉ định lại, không ảnh hưởng PO đã lưu |
| Q7 | Clean Reset dữ liệu test; không backfill/tương thích ngược; migration chuẩn; reset một lần, xác minh đúng môi trường/DB |
| Q8 | Ứng viên duyệt: nhóm `PO_APPROVE`, tài khoản và nhân sự hoạt động, permission, scope, không phải người tạo |
| Q9 | Thu hồi/hủy kế thừa nguyên tắc PR |
| Q10 | Sắp xếp theo thời điểm PR `DONE` gần nhất |
| Q11 | Không giới hạn thuế suất theo PR; chỉ kiểm soát đơn giá trước thuế |

## 13. Quyết định BA sau PO1

| # | Quyết định |
|---|---|
| Q-PO1-1 | Nhiều mã thực tế trên một dòng PR trong ĐNXK: duy nhất theo (dòng PR, mã); hạn mức chung theo dòng PR; tồn theo mã + lô; không đổi mã tại ĐNXK; cập nhật CT10 ở PO5 |
| Q-PO1-2 | Bỏ bắt buộc NCC khi gửi duyệt PR; làm ở PO3. Phần kiểm tra NCC–hãng được thay bởi Q-PO3-1 |
| Q-PO3-1 | (PO3 refinement) Bỏ hoàn toàn quan hệ Hãng – NCC trong Master Data; Hãng và NCC độc lập; mọi NCC đang hoạt động được chọn ở PR và Chỉ định NCC |
| Q-PO1-3 | Không `PO.VIEW_ALL`; cấu hình `PO.VIEW` ALL cho role lập ĐNNK; không tự cấp theo `GRR.CREATE`; không hardcode |
