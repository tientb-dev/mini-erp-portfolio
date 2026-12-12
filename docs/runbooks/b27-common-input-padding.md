# B27 — Common Input Double Padding

**Trạng thái:** CLOSED · BA PASS ngày 2026-12-12 sau hai lượt đối ứng. BA trực tiếp xác nhận Search Input, Textarea, Form Input và Autocomplete, đồng thời chấp nhận kết quả kiểm chứng của agent cho các biến thể Common còn lại. Baseline `314907c` khớp `origin/main`, CI main [PASS](https://github.com/tientb-dev/mini-erp-portfolio/actions/runs/48955494001).

## Phạm vi

`MuiOutlinedInput` áp dụng `9.5px 12px` lên mọi input, ghi đè padding `0` của MUI cho textarea và phía có adornment. Trên dialog Thu hồi PNK, wrapper và textarea đều cộng lề. Trên List ĐNNK, `FilterToolbar` đã đặt padding dọc về `0`, nhưng vẫn còn `12px` padding của input ở mỗi phía có icon. `DocumentFormGrid` đã bù padding textarea bằng selector riêng.

Theme chuyển toàn bộ padding của multiline lên wrapper và chỉ giữ padding ngang trên phía không có adornment của input một dòng. `DocumentFormGrid` dùng quy tắc này và giữ chiều cao textarea tối thiểu. `FilterToolbar`, lịch, mật khẩu, Select, Autocomplete và ô nhập mở rộng trong grid được rà soát theo cách chúng dùng MUI. Thay đổi thuộc lớp trình bày, theo [chuẩn Common Input](../architecture/FRONTEND.md#10-design-system-hồ-sơ-chứng-từ-pr-17). Business Flows, Business Rules, quyền và ADR-0019 dùng để đối chiếu ngữ cảnh PNK/ĐNNK.

## Kiểm chứng

Chromium ở 1366×768, API thật và bản sao cục bộ tách riêng của PostgreSQL Test. Chỉ nhập trên UI, tìm/lọc, mở dialog và hủy thao tác. Web typecheck và 80 targeted tests trên 7 file PASS. Full regression thuộc CI. Graphify đã cập nhật AST nguồn.

| Trường hợp | Before → After |
| --- | --- |
| Dialog Thu hồi PNK, lý do hai dòng | Wrapper `9.5px 12px` ở cả hai lượt. Padding textarea `9.5px 12px` → `0`, textarea đo kích thước cũng về `0`. Chiều cao trường `78px` → `59px`. Escape khi đã nhập mở xác nhận bỏ thay đổi. |
| Tìm kiếm List ĐNNK | Control `240 × 36px` ở cả hai lượt. Khoảng icon tìm kiếm → chữ `20px` → `8px`, khoảng vùng chữ → adornment X `16px` → `4px`. Vùng chữ rộng thêm `24px`. Tìm thấy chứng từ, nút X xóa từ khóa và trả focus về ô. |
| Form PR | Textarea View giữ wrapper `9.5px 12px`, inner `0`, cao `62px`. Form Tạo PR nhập được hai dòng. Ô thường trong form compact giữ `7px 12px`. |
| Adornment cuối và Autocomplete | Ô ngày mở lịch và đóng bằng Escape, Password bật hiện ký tự. Các ô này giữ `12px` phía nhập và dùng khoảng `8px` của adornment cuối. Tìm HĐ trong Tạo PR mở và đóng popup bằng bàn phím, MUI Autocomplete áp dụng padding nội bộ riêng. |

Đã đối chiếu màn danh sách PO đã nghiệm thu và mở ảnh Before/After để so khoảng lề, thứ tự đọc và footer dialog. Review độc lập xác nhận chỉnh sửa tại theme và yêu cầu chụp List khi đã có kết quả. Lượt kiểm ảnh cuối dùng mã ĐNNK có kết quả. After ở [docs/screenshots/b27](../screenshots/b27/), Before ở `artifacts/evidence/b27/` trong workspace.

## BA UAT

1. Mở List ĐNNK, nhập mã chứng từ đủ dài. Kiểm khoảng cách icon, từ khóa và X, sau đó bấm X để xác nhận focus quay lại ô và các bộ lọc khác còn giá trị.
2. Mở PNK có quyền Thu hồi, nhập lý do hai dòng. Kiểm lề quanh nội dung và hủy dialog để giữ chứng từ.
3. Mở form Tạo PR. So lề chữ của ô thường và ô Diễn giải, mở chọn HĐ và lịch để kiểm khoảng cách, click và bàn phím. Thoát form sau khi kiểm.

## Phản hồi BA về Autocomplete

Trên Tạo PNK, wrapper có lề trái `12px` và MUI thêm `8px` cho `.MuiAutocomplete-input`. Selector theme cũ yêu cầu `.MuiInputBase-inputSizeSmall`, lớp không hiện diện trên input trong phiên bản MUI hiện hành. Theme áp quy tắc trực tiếp cho Autocomplete outlined và bỏ lề trái của input. Chip đầu tiên khi đứng đầu wrapper dùng cùng lề `12px`. Padding dọc, padding phải và cơ chế giữ chỗ cho nút xóa/xổ xuống tiếp tục theo MUI và kích cỡ control.

Chromium 1366×768 với API thật trên bản sao PostgreSQL Test. Đo trên Tạo PNK, Tạo PR và trang kiểm chứng tạm dùng Common components. Chỉ thao tác trên state biểu mẫu và truy vấn đọc, không lưu chứng từ. Các ca B27 đã BA PASS được giữ nguyên theo phạm vi selector. Ô thường và SearchInput trong ProductPicker được đối chiếu qua số đo Before/After.

| Trường hợp | Computed Before → After |
| --- | --- |
| Tạo PNK · Người xem xét và Người duyệt | Padding wrapper `0 39px 0 12px` khi rỗng và `0 65px 0 12px` khi có giá trị ở cả hai lượt. Inner `2.5px 4px 2.5px 8px` → `2.5px 4px 2.5px 0`. Lề chữ `20px` → `12px`, cao `40px`. Clear và dropdown giữ `28px` mỗi nút. Đã thử ArrowDown, Enter, xóa, click mở và Escape ở cả hai ô. |
| Tạo PR · HĐ | Khoảng icon tìm kiếm đến chữ `16px` → `8px`, cao `36px`. Đã mở và đóng popup bằng bàn phím. |
| Entity picker Chức danh, outlined medium | Lề chữ lần lượt `20px` → `12px` và `14px` → `12px`. Chiều cao tương ứng `40px` và `53px` ở cả hai lượt. |
| Multiple | Chip đứng đầu wrapper `14px` → `12px`. Biến thể Serial có icon đầu giữ vị trí chip. Cả hai mẫu cao `40px` với dữ liệu kiểm. Đã thử nhập, chọn chip bằng Enter và xóa bằng Backspace trên mẫu dùng `SearchAutocompleteInput`. |
| ProductPicker và ô thường | ProductPicker dùng dialog và SearchInput, khoảng icon–chữ `8px`, cao `36px` ở cả hai lượt. Ô thường giữ lề `12px`, cao `40px`. |

Review trực quan và review độc lập xác nhận hai placeholder PNK căn đều, chip đầu tiên sát lề chuẩn, phần nút bên phải giữ nguyên. Ảnh Before trong `artifacts/evidence/b27/`, ảnh After [Tạo PNK](../screenshots/b27/04-pnk-autocomplete.png) và [các biến thể Common](../screenshots/b27/05-autocomplete-variants.png).

63 targeted tests trên 5 file, web typecheck/build và `git diff --check` PASS. Đã cập nhật Graphify. Full regression dành cho CI.

**BA UAT Autocomplete.** Từ ĐNNK đủ điều kiện, mở Tạo PNK và tab Người phê duyệt. So lề hai ô với input thường, chọn người bằng bàn phím, thử xóa và mở lại bằng nút xổ xuống. Hủy tạo sau khi kiểm.
