# AO3.2 · Common UI/UX Improvements — CLOSED, BA ACCEPTED (18/18 findings)

Phạm vi: 18 findings đã được BA chốt. Không đổi API, permission, workflow, schema, seed hay dữ liệu Dev/UAT.

| Finding | Kết quả | Quyết định / triển khai |
|---|---|---|
| F07 | IMPLEMENTED | Danh mục và Hệ thống là dropdown ở cụm phải header (desktop ≥900px), thứ tự Danh mục → Hệ thống → Ngôn ngữ → Thông báo → Tài khoản; dropdown căn mép phải nút, không che sidebar, có ô Tìm chức năng (không phân biệt dấu), chỉ liệt kê trang có quyền, nhóm không có trang nào thì ẩn. Sidebar chỉ còn module vận hành. Mobile: mọi nhóm vẫn trong drawer. Mở dropdown → con trỏ ở ô Tìm chức năng. Route/permission giữ nguyên (`HeaderNav`, `NAV.header`). |
| F23 | IMPLEMENTED | `ErrorPage` 403/404/500 cùng layout, icon, nút Về trang chủ (500 thêm Tải lại). 403 chỉ khi thiếu quyền chức năng (trang, `/new` không có quyền tạo). Route/id sai → 404. Chứng từ/đối tượng không tồn tại **hoặc ngoài data scope**: API trả 404 như thiết kế authorization; `DetailPageLayout` hiển thị cùng trang 404 (thay cho alert "Not Found" thô), nên không phân biệt được "không có" với "không được xem" — không lộ sự tồn tại. Lỗi render → 500 qua `PageErrorBoundary`. Không hiển thị chi tiết kỹ thuật. |
| F25 | IMPLEMENTED | `PageBreadcrumbs` tối đa 3 cấp Module → Danh sách → Đối tượng; bỏ "Trang chủ". Tạo mới hiện "Tạo mới"; đã lưu hiện mã; không đổi khi View/Edit. Cấp Module không click; cấp Danh sách đi qua dirty guard (`onClick` = Quay lại) hoặc `backTo` giữ filter/sort/page. Áp dụng: HĐ, PR, Danh mục, Vai trò, Người dùng. |
| F08 | IMPLEMENTED | Danh mục, Chức danh, Cơ cấu tổ chức theo FE-VALIDATION-001: lỗi sau blur hoặc Lưu, nút Lưu không disable vì validation, Lưu khi lỗi → focus trường lỗi đầu. `FormDialog` thêm `noValidate`: trước đây bubble "required" của trình duyệt chặn submit nên lỗi inline của popup (Chức danh, Cơ cấu tổ chức, Phân công đơn vị, Tài khoản) không hiện. Vai trò/Người dùng/HĐ/PR, Phân công, Tài khoản đã đúng quy tắc (AS_DESIGNED). |
| F12 | IMPLEMENTED | Đã đúng: tạo danh mục → danh sách; tạo Vai trò/Người dùng/HĐ/PR → chi tiết; sửa từ chi tiết → View; lưu nháp ở lại; lỗi giữ dữ liệu. Bổ sung: sửa Vai trò/Người dùng mở từ danh sách (`?mode=edit`) → về danh sách giữ filter/sort/page, popup kết quả hiện ở danh sách. |
| F13 | AS_DESIGNED | Danh mục/Hệ thống đã tách View/Edit, nút Chỉnh sửa ẩn khi không có quyền; HĐ/PR giữ cơ chế theo trạng thái. |
| F14 | IMPLEMENTED | Theme: Autocomplete cùng inset 12px/cao 40px như TextField/Select; textarea căn trên. `DocumentFormGrid`: ô căn trên (helper text không làm lệch hàng), textarea tối thiểu 2 dòng. |
| F27 | IMPLEMENTED | Trường bất biến trong Edit danh mục (hàng hóa đã dùng, tỷ giá VND, theo dõi serial đã phát sinh kho) dùng `ReadOnlyField` thay cho disabled/readonly không style; Luồng xử lý PR dùng ReadOnlyField. |
| F10, F11 | IMPLEMENTED | `ActionResultDialog`: thành công tự đóng 3 s, thanh countdown 4px ở đáy thay dòng "Tự động đóng sau 3 giây"; countdown không khởi động lại khi re-render. Sửa thêm: lưu Chức danh (về danh sách) và tạo Cơ cấu tổ chức (mở đơn vị mới) làm trang mount lại nên popup kết quả biến mất ngay; nay kết quả đi theo history state như Vai trò/Người dùng. Thất bại giữ nút Đã hiểu. |
| F15 | AS_DESIGNED | Đã rà: không có xác nhận cho lưu thông thường/lưu nháp; xác nhận giữ cho đổi quyền/phạm vi (ImpactConfirmDialog OA5), cấu hình quy trình/hồ sơ, chuyển đơn vị, Gửi duyệt, duyệt, tiếp nhận, Hủy chứng từ, ngừng hoạt động. |
| F21, F22 | IMPLEMENTED | `PersonPickerField` thành Autocomplete tìm phía server (tên, mã NV · vai trò nghiệp vụ), chọn trực tiếp. Cùng endpoint, eligibility, validation; ứng viên chỉ tải khi mở danh sách (F05), danh sách trống có thông báo. Popup Phân công lại: người hiện tại readonly, Autocomplete người mới, lý do bắt buộc. Xác nhận đổi Sales/PM giữ nguyên. Picker nhiều người (Cấu hình quy trình, Vai trò) không đổi. |
| F28 | IMPLEMENTED | Product Picker cao cố định `min(760px, 100dvh-16px)`, header/tab/filter/footer đứng yên, chỉ bảng cuộn; selection giữ qua tab (như cũ). |
| F16 | IMPLEMENTED | Thuật ngữ thống nhất: Sửa → Chỉnh sửa (mọi nhãn VI: nút, tiêu đề, hành động lịch sử), Hủy → Hủy chứng từ, Đang dùng/Đang sử dụng → Hoạt động, Ngừng dùng/Ngừng sử dụng → Ngừng hoạt động (gồm trạng thái Danh mục và thông báo "đã ngừng hoạt động"; screenshot Đơn vị tính cũ chụp trước khi sửa), Người xử lý → Người thực hiện. Nội dung lịch sử: đã review Vai trò/Người dùng (`ActivityHistoryTable`: nhãn hành động, nhãn trường, trước → sau, `mã (tên)`, phạm vi dữ liệu bằng tiếng Việt, không JSON) — đáp ứng, giữ nguyên. HĐ/PR giữ `DocumentHistoryTable` (chỉ đổi thuật ngữ), chưa review trên dữ liệu thật vì Test không có chứng từ; không đổi API/schema. |
| F24, F29 | IMPLEMENTED | `@mui/x-data-grid` 9.17 (MIT) có column resizing native. `DataTable tableId`: lưu độ rộng kéo được vào localStorage `mini-erp.grid.<userId>.<tableId>`, nút "Khôi phục độ rộng cột" ở góc trái footer khi đã tùy chỉnh. Giữ cuộn ngang, sticky header, cột Thao tác sticky. Áp dụng các bảng danh sách (HĐ, PR, PO/GRR, Kho, Danh mục, Vai trò, Người dùng, Chức danh). Không áp dụng grid nhập liệu. Hoãn pinning/reorder. |
| F31 | IMPLEMENTED | `ExpandCollapseAll` (chuẩn Cơ cấu tổ chức: chevrons-down rồi chevrons-up, 32×32, `text.secondary`, tooltip, disabled khi rỗng) dùng cho Cơ cấu tổ chức và Phân quyền Vai trò. |


BA đã chấp nhận: Autocomplete chọn người 25 kết quả đầu (tìm phía server); bảng `hideFooter` không lưu độ rộng cột; không mở rộng DataTable.

## Kiểm tra trên trình duyệt (2026-12-02)

Môi trường: web local + API trỏ **DB Test `mini_erp_test`** (mật khẩu Dev nằm ở sổ UAT, không có trong repo). Mọi request ghi (POST/PUT/PATCH/DELETE, trừ đăng nhập) bị chặn trong trình duyệt và trả 200 giả; đã xác minh không có bản ghi thử ở cả Dev và Test. Screenshot: `.playwright-mcp/ao32/` (gitignored).

| Nội dung | Kết quả | Screenshot |
|---|---|---|
| Header Danh mục/Hệ thống, tìm không dấu | PASS ("vai tro" → Vai trò & Phân quyền) | 01, 02, 03 |
| Trang lỗi 404 / 403 / chứng từ 404 | PASS (403 giả lập bằng cách bớt quyền trong `/auth/me`) | 10, 11, 11b, 11c, 12 |
| Trang 500 | Không kiểm tra trên trình duyệt (chỉ unit test) | — |
| Form PR tạo mới: căn chỉnh | PASS (TextField/Autocomplete cao 36px, textarea căn trên) | 20 |
| Autocomplete chọn người (Sales HĐ) | PASS: tên + mã · vai trò, tải khi mở | 22, 23 |
| Validation popup Chức danh | PASS (lỗi sau blur, Lưu bật, focus Tên) | 30 |
| ActionResultDialog | PASS sau khi sửa (hiển thị ~3,0 s, countdown) | 31 |
| DataTable Người dùng | PASS (170→285px, giữ sau reload, khôi phục về 170, xóa localStorage) | 40, 41 |
| Product Picker 1366×768 / 1920×1080 | PASS kích thước cố định qua 2 tab (1100×704 / 1100×760); Test không có hàng hóa nên chưa thấy cuộn bảng với dữ liệu | 50-1366, 50-1920 |
| Lịch sử Vai trò | PASS với dữ liệu mẫu chèn ở trình duyệt (Test không có lịch sử) | 60-history-role-sample |
| Popup Phân công lại PR, lịch sử HĐ/PR, readonly Luồng xử lý PR | **Chưa kiểm tra**: Test không có HĐ/PR; chỉ có unit test | — |

## Nghiệm thu BA

- BA chấp nhận 18/18 findings. Hoàn thiện cuối: F07 chuyển dropdown sang cụm phải header; F16 xác nhận Danh mục dùng Hoạt động/Ngừng hoạt động.
- Giới hạn được chấp nhận: Autocomplete chọn người 25 kết quả; bảng `hideFooter` không lưu độ rộng cột; không mở rộng DataTable.
- Chuyển sang AO3.4 (không tạo vòng UAT riêng): cuộn Product Picker với nhiều hàng hóa, popup Phân công lại, lịch sử HĐ/PR, trường readonly Luồng xử lý PR, trang 500.
- Bộ đếm đăng nhập sai của admin Dev: BA quyết định không xử lý.
