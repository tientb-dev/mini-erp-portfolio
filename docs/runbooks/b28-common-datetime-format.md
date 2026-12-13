# B28 — Common DateTime Display Format

**Trạng thái:** CLOSED · BA PASS ngày 2026-12-13. BA chấp nhận implementation, bằng chứng browser, kiểm chứng kỹ thuật và hai ngoại lệ bên dưới. Baseline `e9a6fd3` khớp `origin/main`.

## Nguyên nhân

- `fmtDate`/`fmtDateTime` dùng `toLocaleString('en-GB')`, sinh `dd/MM/yyyy, HH:mm` (có dấu phẩy).
- Inventory History và Document Trace tạo `Intl.DateTimeFormat` cục bộ; Trace dùng `vi-VN` nên giờ đứng trước ngày.
- `formatDocumentDate(value, locale)` vừa phục vụ ô nhập DatePicker vừa phục vụ hiển thị, nên ngày chứng từ ở chế độ xem theo locale (tiếng Anh `MM/dd/yyyy`). Cột Ngày tạo của List PNK/ĐNNK cũng đi qua hàm này.

## Thay đổi

Quy chuẩn: [FRONTEND.md COMMON-DATETIME-001](../architecture/FRONTEND.md).

- `shared/utils/format.ts`: `fmtDate` → `dd/MM/yyyy HH:mm`; `fmtDateIn(v, timeZone)` cho màn hình cố định múi giờ; `fmtDateTime` → `dd/MM/yyyy HH:mm:ss` (lịch sử bảo mật). Mọi consumer hiện có đổi theo mà không sửa từng màn hình.
- `shared/utils/document-date.ts`: tách `displayDocumentDate` (hiển thị, luôn `dd/MM/yyyy`) khỏi `formatDocumentDate` (văn bản ô nhập, theo locale). Mọi chỗ hiển thị trong PR, PO, HĐ, PNK, ĐNNK, Inventory và lịch sử hồ sơ chuyển sang `displayDocumentDate`. Giá trị khởi tạo của ô Bảo hành (Thông tin hiện hành) vẫn dùng `formatDocumentDate` theo locale.
- Inventory History và Document Trace bỏ formatter cục bộ, dùng `fmtDateIn(…, 'Asia/Ho_Chi_Minh')`. List PNK/ĐNNK cột Ngày tạo dùng `fmtDay`.

Timezone, API, DB, sorting, filtering và hành vi nhập DatePicker không đổi.

## Kiểm chứng

- Web typecheck PASS. `format.test.ts` khóa định dạng. Targeted vitest `shared`, `inventory`, `procurement`, `sales-contracts`, `workflow`: 19 file, 138/138 PASS. Lượt full đầu: I-IVF-03 timeout, chạy riêng PASS (BA chấp nhận). Full regression thuộc CI.
- Browser: Chromium 1366×768, fixture Test `127.0.0.1:5185`, tài khoản `warehouse`. Mỗi màn hình kiểm cả tiếng Việt và tiếng Anh: quét text không còn mẫu có dấu phẩy, giờ trước ngày hay năm 2 chữ số; không ô nào chứa ngày bị cắt (`scrollWidth > clientWidth`).

| Màn hình | Kết quả (vi = en) |
| --- | --- |
| List PO | 6 ngày `13/12/2026`, `31/12/2026` |
| List PNK | Ngày tạo `13/12/2026` |
| Detail PNK + Workflow Stepper | Stepper không hiển thị thời điểm; layout không đổi |
| Lịch sử PNK | 5 dòng `13/12/2026 01:42`, cột Thời gian không wrap |
| Lịch sử giao dịch tồn | `13/12/2026 01:42` |
| Tra cứu SN + Document Trace | 11 mốc `13/12/2026 01:42` dưới mỗi bước; ô Bảo hành EN vẫn nhập `12/13/2027`, VI `13/12/2027` |

- Self-review phát hiện và sửa một regression trong lượt đầu: ô Bảo hành nhận giá trị dạng hiển thị và báo "Enter a valid date" ở tiếng Anh.
- Ảnh: [docs/screenshots/b28](../screenshots/b28/).

## Ngoại lệ

- Lịch sử bảo mật giữ giây (BA PASS).
- Ô nhập DatePicker tiếng Anh giữ `mm/dd/yyyy` (BA PASS, giữ hành vi nhập).
- Tài khoản `warehouse` không có quyền PR/HĐ/Notification/Lịch sử bảo mật; các màn đó đổi qua cùng formatter Common và được test đơn vị/UI bao phủ, chưa chụp ảnh.
