# INV2.6d — Loại mua hàng và tài chính ĐNNK

Trạng thái: **BA PASS** (11/12/2026). Baseline `main` @ `0c5364a` (INV2.6c đã đóng). Căn cứ: [ADR-0020](../architecture/decisions/ADR-0020-price-authorization-and-purchase-type.md), [Đặc tả INV2.6a](inv2.6a-price-and-import-specification.md), 03 §1f/§1g/§2d, 04 VIEW_PRICE, 05 §I.9/§I.10, FRONTEND COMMON-PRICE-001 / INV-UI-001.

## 1. Phạm vi đã làm

- **PO**: `purchase_type` (`DOMESTIC` mặc định, `IMPORT`), chọn ở header PO; danh sách và chi tiết PO trả về loại.
- **ĐNNK kế thừa loại từ PO** (không lưu lại, đọc qua PO nguồn).
- **Chứng từ** (GRR-DOCINFO-01): số/ký hiệu/ngày hóa đơn; tờ khai hải quan (số, ngày, mã loại hình) hoặc lý do không có tờ khai (Nhập khẩu). Bắt buộc khi Gửi duyệt, kiểm lại khi Duyệt.
- **Tài chính**: tỷ giá (mặc định lấy từ PO), thuế suất dòng (Trong nước, mặc định từ dòng PO), thuế nhập khẩu từng dòng và thuế GTGT nhập khẩu trên header (Nhập khẩu); giá trị nhận tham chiếu tính khi đọc bằng `documentLineMoneySql`.
- **Phân quyền**: chỉ người có `GRR.VIEW_PRICE` mới xem/gửi trường tài chính (gửi khi không có quyền → 403). Trường không hợp lệ với loại mua → 400 `FINANCE_FIELD_NOT_EDITABLE`. `canEditFinance = canViewPrice && (canEdit || canDecide)`.
- **Đủ tài chính** (GRR-FIN-06): tính khi đọc, không lưu. Duyệt ĐNNK yêu cầu đủ; người duyệt có quyền giá có thể hoàn thiện ngay trong dialog Duyệt (một transaction).
- **Đặt lại** (GRR-FIN-08): đổi số lượng dòng → xóa thuế NK dòng đó và thuế GTGT NK; thêm/xóa dòng → xóa thuế GTGT NK; đổi tỷ giá → xóa toàn bộ thuế NK và thuế GTGT NK. Thuế suất Trong nước được giữ.

## 2. Migration

`1736121600000-PurchaseTypeGrrFinance`: thêm `purchase_orders.purchase_type` (CHECK), các cột chứng từ/tài chính trên `goods_receipt_requests` và `import_duty_amount`, `tax_rate` trên dòng, kèm CHECK miền giá trị.

Down **dừng** (không mất dữ liệu ngầm) khi: tồn tại PO `IMPORT` (P3) hoặc ĐNNK có dữ liệu đã nhập sẽ bị mất — tỷ giá khác PO, thuế GTGT NK, tờ khai, hóa đơn, thuế NK dòng, thuế suất dòng khác PO (P4). Đã kiểm thử trong `branches.int.spec.ts` và test P3/P4 của `inbound.int.spec.ts`.

## 3. Seed và kiểm thử

- `seed:grr-uat`: thêm USD vào danh mục, PO Nhập khẩu với một ĐNNK Chờ duyệt và một Nháp; mọi ĐNNK seed có hóa đơn/tờ khai.
- Acceptance `inbound.int.spec.ts` › "INV2.6d purchase type and GRR finance": I-PT-01…05, I-GRF-01…23, GRR-FIN-03 PO Trong nước ngoại tệ, P3/P4 rollback.
- Web: `GrrFinance.test.ts` đối chiếu `previewGrrFinance` với cùng số liệu acceptance API.
- Fixture test: `GRR_TEST_INVOICE`, `grrInvoiced()` trong `test-utils.ts` để các spec cũ đáp ứng GRR-DOCINFO-01.

## 4. UI

- PO: chọn Loại mua hàng trong header (sửa được khi PO Nháp/Bị từ chối, PURCHASE-TYPE-04).
- ĐNNK: nhóm "Hóa đơn GTGT" / "Hóa đơn thương mại và tờ khai" dưới thông tin chung; vùng Tài chính dùng `DocumentFinanceLayout` (như PR/PO); cột đơn giá, thuế suất/thuế NK, giá trị nhập trên lưới khi có quyền giá.
- **Tổng tiền tạm tính (BA G2):** editor Create/Edit tính lại theo dữ liệu đang nhập bằng `previewGrrFinance` (cùng công thức backend, BigInt, làm tròn theo dòng). Thiếu dữ liệu đầu vào → "Chưa khai báo", không hiển thị như số hoàn chỉnh; trạng thái Đầy đủ/Chưa đầy đủ cũng tính live. Ghi chú dưới panel: hệ thống tính lại khi Lưu (backend là nguồn xác thực).
- Người không có `GRR.VIEW_PRICE`: chỉ thấy chip "Tài chính: Đầy đủ/Chưa đầy đủ"; API không trả khóa giá nào (đã kiểm response).
- Dialog Duyệt nhận `extension` để nhập tài chính còn thiếu; nút Duyệt khóa đến khi đủ (xem FRONTEND).

## 5. Bố cục tài chính (BA feedback, layout refinement)

- `DocumentFinanceLayout` mở rộng opt-in: `rows` (vùng thông tin chung : tài chính ≈ 60:40 từ `md`; từ `xl` panel tối đa 560px để không giãn khoảng trắng) và `status` (chip trên hàng tiêu đề "Tài chính"). Thêm `DocumentFinanceRow`: nhãn trái, giá trị/ô nhập căn phải cùng hàng; dòng tổng có kẻ trên, đậm, màu primary. PR/PO không truyền prop mới nên giữ nguyên (screenshot 07).
- ĐNNK: chip Đầy đủ/Chưa đầy đủ trên tiêu đề panel; tỷ giá PO chỉ hiện khi tỷ giá ĐNNK khác PO; ghi chú tạm tính rút gọn còn một dòng.
- Thông tin chung khi có panel: trường ngắn 4/12 cột, trường dài 8/12 (không cắt chữ ở 1366); Phiếu nhập kho cùng hàng Số HĐ NCC / Kho nhập. Không có quyền giá: chiếm toàn chiều rộng, lưới 3/6 như cũ.
- Hóa đơn/Tờ khai: "Bắt buộc khi gửi duyệt" ghi một lần trên tiêu đề nhóm; từng trường chỉ báo khi thiếu lúc Gửi duyệt.
- Dialog Duyệt: một hàng tiêu đề cột (Hàng hóa | Thuế suất/Thuế NK) thay cho nhãn lặp mỗi dòng; ô nhập vẫn có nhãn truy cập theo mã hàng; nội dung cuộn trong `FormDialog` khi nhiều dòng.

## 5a. Kiểm chứng browser (Test DB, `seed:grr-uat` + ĐNNK 3 dòng GRR-2026-000007)

| Screenshot | Tình huống | Viewport |
|---|---|---|
| 01-import-edit | Người lập, Nhập khẩu Nháp: tỷ giá/thuế GTGT NK nhập trong panel dạng hàng, chip Chưa đầy đủ | 1366, 2560 |
| 02-domestic-view | Trong nước Đã duyệt: tổng nổi bật | 1366, 2560 |
| 03-domestic-create | Tạo Trong nước (live preview) | 1366, 2560 |
| 04-no-price-import-view | `warehouse-staff` không có quyền giá: thông tin chung toàn chiều rộng, chỉ có trạng thái tài chính | 1366, 2560 |
| 05-import-waiting-approver | Người duyệt, Nhập khẩu Chờ duyệt chưa đủ tài chính | 1366, 2560 |
| 06-approve-dialog-3-lines | Dialog Duyệt 3 dòng | 1366, 2560 |
| 07-po-unchanged | PO giữ bố cục đã nghiệm thu | 1366 |
| 08-approve-dialog-18-lines (+ -scrolled) | Dialog Duyệt 18 dòng (response GET nhân bản dòng trên browser, không ghi dữ liệu): nội dung cuộn trong dialog, footer Hủy bỏ/Duyệt luôn hiển thị (1366: scrollHeight 1162 > clientHeight 587; 2560: vừa khung) | 1366, 2560 |
| 09-import-live-totals | Nhập thuế NK + GTGT NK → tổng tạm tính cập nhật ngay | 1366 |
| 10-import-rate-reset (+ -notice) | Đổi tỷ giá → thuế NK/GTGT NK về Chưa khai báo, cảnh báo GRR-FIN-08, tỷ giá PO hiện vì khác | 1366 |
| 11-approve-result | Kết quả Duyệt: "Đã phê duyệt… / trạng thái Đã duyệt" | 1366 |

Ảnh 09–11 chụp lại evidence nghiệp vụ của vòng trước trên bố cục mới (ảnh cũ chưa từng commit nên không khôi phục được). Cột "Giá trị nhập (VND)" và "Thuế suất (%)" sau khi nới không còn bị cắt (01-2560, 06-1366).

## 6. Gap Analysis

| # | Gap | Trạng thái |
|---|-----|---------|
| G1 | PO Trong nước bằng ngoại tệ | **Đã sửa theo §1d / GRR-FIN-03:** thành tiền và thuế GTGT tính bằng tiền tệ PO như PR/PO (làm tròn theo precision tiền tệ). **Cần BA chốt:** GRR-FIN-05 cộng "giá trị nhập hàng (VND) + thuế GTGT" nhưng không nói cách quy đổi thuế GTGT ngoại tệ sang VND. Đang dùng ROUND(thuế GTGT nguyên tệ dòng × tỷ giá, 0) theo dòng, ghi `shortcut` trong `grr-finance.ts`. PO VND không bị ảnh hưởng. |
| G2 | Tổng tiền editor | **Đã sửa:** tính live theo dữ liệu đang nhập (mục 4). |
| G3 | Kế thừa tài chính sang PNK/tồn kho | Chuyển tiếp INV2.7 (BA chấp nhận). |
| G4 | M2d | Không áp dụng (BA chấp nhận). |
| G5 | Grid ĐNNK có tài chính ở 1366 phải cuộn ngang để thấy cột Giá trị nhập | Theo pattern ScrollTable hiện hành; không đổi. |
