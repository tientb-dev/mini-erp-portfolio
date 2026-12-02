# AO3.3 · Hoàn thiện UI/UX màn hình cụ thể — CLOSED, BA ACCEPTED (7/7 findings)

Phạm vi: F09, F17, F18, F19, F20, F26, F30. Chỉ đổi frontend: không đổi API, permission, schema, workflow engine, eligibility, phân công, snapshot, state machine PR hay dữ liệu Dev/UAT.

| Finding | Kết quả | Triển khai |
|---|---|---|
| F09 | IMPLEMENTED | Cây Cơ cấu tổ chức: đơn vị cha có icon cây và tên đậm, đơn vị lá có icon tòa nhà; đường dẫn dọc theo cấp; dòng phụ có "Cấp N". Nút ⊕ "Thêm đơn vị con vào {mã}" trên từng đơn vị đang hoạt động (hiện khi hover/focus trên desktop, luôn hiện trên mobile; chỉ khi có quyền quản lý) mở popup Thêm đơn vị con có sẵn đơn vị cha. Mở/thu gọn toàn bộ vẫn dùng `ExpandCollapseAll` (F31). Validation cây giữ nguyên. |
| F17 | IMPLEMENTED | `PersonAutocomplete` (Quản lý trực tiếp, Nhân sự) tìm phía server theo mã NV/họ tên. Mỗi lựa chọn hiển thị họ tên đậm, bên dưới là mã NV · chức danh · đơn vị chính, theo mẫu Common Autocomplete; có `autoHighlight`. Danh sách chỉ ẩn chính nhân viên đang cấu hình (MANAGER_SELF), không ẩn người đang đăng nhập. Kiểm tra vòng lặp (MANAGER_CYCLE) vẫn do API thực hiện. `ServerAutocomplete` có thêm prop tùy chọn `renderOption`. |
| F18 | IMPLEMENTED | Bảng Người dùng có 10 cột (9 cột + Thao tác) trên Common DataTable. Cân lại độ rộng: Họ tên rộng hơn (flex 1.2, tối thiểu 190), hai cột trạng thái 145, Thao tác 76. Độ rộng người dùng đã kéo vẫn được lưu theo F24. |
| F19 | IMPLEMENTED | Tab Thông tin chung dùng lưới 6/6 cho mọi hàng (Mã NV, Họ tên, Email, SĐT) nên các ô cùng trục. Câu hướng dẫn ở tab Kho nói rõ kho chỉ xác định phạm vi WAREHOUSE và không cấp quyền. Tab Quyền hiệu lực có thêm một dòng phân biệt quyền (từ vai trò) với phạm vi dữ liệu (cấu hình vai trò, áp lên đơn vị và kho được cấp). `EffectiveAccess` chỉ dùng ở màn hình Người dùng, nên màn hình Vai trò không đổi. |
| F20 | IMPLEMENTED | Bên phải là một card gồm tiêu đề và mô tả, sơ đồ PR (Khởi tạo → rẽ nhánh Sales/PM → hợp nhánh → Tiếp nhận) vẽ bằng SVG kích thước cố định với các node 240×64, và bảng "Các bước xử lý" (DataTable) gồm Bước xử lý · Thành viên đã cấu hình (từng dòng `Vai trò · mã · tên` / `Người dùng · mã · tên`) · Ứng viên đủ điều kiện (link "N người" mở popup) · Thao tác (Chỉnh sửa, Lịch sử). Bảng không có cột Hình thức. Popup cấu hình nhóm bỏ tab Ứng viên, thay bằng link "Xem ứng viên đủ điều kiện (N)" mở popup `CandidatesDialog`; khi có thay đổi chưa lưu, popup hiển thị bản xem trước. Bước Khởi tạo (người tạo chứng từ) nằm trên sơ đồ và một dòng ghi chú, không có dòng trong bảng vì không cấu hình được. |
| F26 | IMPLEMENTED | Popup Hồ sơ cá nhân cao cố định `min(620px, 100dvh-64px)`, không đổi kích thước khi chuyển tab. Có 5 tab: Thông tin chung (nhân sự), Tài khoản, Tổ chức, Vai trò, Kho. Lưới 3 cột (span 4) thống nhất. Bảng tổ chức, vai trò, kho dùng Common DataTable; trạng thái dùng StatusChip/ActiveChip. Vẫn chỉ sửa được email và SĐT. |
| F30 | IMPLEMENTED | Khởi tạo chỉ "Hoàn thành" khi PR đã rời người tạo (Chờ duyệt, Chờ tiếp nhận, Hoàn tất, hoặc Đã hủy sau khi đã gửi). Nháp và Bị từ chối hiển thị Khởi tạo "Đang chờ"; PR hủy khi chưa gửi hiển thị "Chưa đến bước". Stepper và card dùng chung một `state`. Badge trong card xử lý cao 28px/13px; chỉ áp dụng trong `DocumentWorkflowNodes`, badge toàn hệ thống vẫn 24px. |

## Thay đổi Common UI

- `ServerAutocomplete`: thêm `renderOption` tùy chọn và `autoHighlight`.
- `DocumentWorkflowNodes`: badge trong card lớn hơn (chỉ trong phạm vi component này).
- Không tạo DataTable/Dialog mới.

## Kiểm tra

- Targeted vitest (administration, identity, procurement, workflow, shared/components, permissions): 19 file, 161/161 PASS. Test mới/cập nhật: `workflow.test.tsx` (F20), quick-add F09, stepper Nháp F30, hồ sơ 5 tab F26, dòng phụ cây "Cấp 1 · …".
- `tsc --noEmit` + `vite build`: PASS. `git diff --check`: PASS.
- Web không có cấu hình ESLint, nên không chạy lint. Không chạy full regression (để AO3.4).

## Screenshot

**Chưa chụp.** Web (5180) và API (3100) đang chạy, nhưng agent không được phép đọc thông tin đăng nhập admin trong `.env`. Cần BA/dev chụp các màn: F09 cây tổ chức, F19 tab Thông tin chung, F20 sơ đồ + bảng + popup ứng viên, F26 hồ sơ, F30 PR Nháp, hoặc cấp thông tin đăng nhập Test để agent chụp (chặn request ghi như AO3.2).

## Điểm cần BA xác nhận (vòng 1 — đã chốt, xem bên dưới)

1. **F30 – PR Bị từ chối:** Khởi tạo nay hiển thị "Đang chờ" (chứng từ quay về người tạo, khớp `currentStep = CREATE` của API), trước đây là "Hoàn thành". Nếu BA muốn giữ "Hoàn thành" cho trường hợp này, sửa 1 dòng.
2. **F20 – Khởi tạo** không phải một dòng trong bảng bước xử lý (không có nhóm cấu hình); hiển thị trên sơ đồ và ghi chú.
3. **F17:** code hiện tại không có chỗ nào loại người đang đăng nhập (client chỉ ẩn nhân viên đang cấu hình). Chưa tái hiện được lỗi gốc trên dữ liệu thật; cần BA kiểm tra lại trên UAT.

## Chuyển sang AO3.4

- Screenshot/UAT trực quan các màn trên; F17 trên dữ liệu thật; F30 với PR Bị từ chối/Đã hủy.
- Các mục AO3.2 đã chuyển (Product Picker cuộn, Phân công lại, lịch sử HĐ/PR, trang 500).

## Vòng BA review 1 (2026-12-02) — quyết định và hoàn thiện

F17, F18 chấp nhận nguyên trạng. Các điểm "cần BA xác nhận" ở trên đã được BA chốt như sau:

| Finding | Quyết định BA | Hoàn thiện |
|---|---|---|
| F09 | Icon theo độ sâu; dòng thông tin thống nhất | Cấp 1 `BusinessOutlined`, cấp 2 `AccountTreeOutlined`, cấp ≥3 `GroupsOutlined` (theo `depth`, không theo tên/loại). Dòng phụ: "Cấp N · X đơn vị con · Y nhân sự", hiện cả số 0; đơn vị ngừng hoạt động thêm "· Ngừng hoạt động" ở cuối. Bố cục, đường phân cấp, nút thêm nhanh, tooltip giữ nguyên. |
| F19 | Chấp nhận bố cục; thay hai câu mô tả | i18n `users.warehousesHint`, `scope.summary.explain` (VI theo đúng câu BA, EN tương ứng). |
| F20 | Chấp nhận sơ đồ và bảng (Khởi tạo không nằm trong bảng) | Bỏ ghi chú "Khởi tạo: Người tạo chứng từ". Bỏ link xem ứng viên trong popup Cấu hình nhóm (không lồng popup), chỉ giữ dòng tổng số; link vẫn ở bảng chính. Hai popup không còn chiều cao cố định: bảng dùng `maxHeight`, ít dòng thì vừa nội dung, nhiều dòng thì cuộn trong bảng, thanh phân trang luôn hiện. Cột Nguồn flex 1.6/min 240, Điều kiện nhóm flex 1/min 170. Đầu popup ứng viên gọn thành một dòng: "Tên nhóm · X đủ điều kiện · Y chưa đủ điều kiện". |
| F26 | Không chấp nhận 5 tab, quay về 3 tab | Thông tin chung: Alert trong tab; lưới 2 cột (Mã NV \| Họ tên; Email \| SĐT; Trạng thái nhân sự), Divider, Tài khoản (Tên đăng nhập \| Trạng thái tài khoản). Tổ chức: đơn vị/chức danh chính 50/50; bảng giữ nguyên với độ rộng đủ cho tiêu đề, ưu tiên Đơn vị/Chức danh/Quản lý, dấu tích căn giữa, cuộn ngang. Vai trò & Kho: chip mã · tên cho vai trò (vai trò ngừng hoạt động có hậu tố và màu mờ), Divider, chip kho, caption BA. Popup 860 × `min(560px, 100dvh-32px)`, ổn định khi chuyển tab; thanh tab sticky, chỉ nội dung cuộn. Footer: chưa đổi → Đóng; có thay đổi → Hủy bỏ / Lưu. Draft và dirty guard giữ nguyên. |
| F30 | Áp dụng bảng trạng thái BA | Khởi tạo: Tạo mới/Nháp → "Đang khởi tạo" (xanh dương, state `creating`), các trạng thái khác giữ quy tắc trước AO3.3 (bỏ quy tắc Bị từ chối/Hủy tự thêm ở vòng trước). Đang chờ: vàng (card và stepper). Hoàn thành theo bước: Hoàn tất / Đã duyệt / Đã tiếp nhận (xanh lá). Badge header (`StatusChip prominent`) 28px/14px/600/px 12px/radius 6px; badge card 26px/13px/600/px 10px/radius 6px, vẫn căn đáy card; badge DataTable giữ 24px. |

Thay đổi Common UI thêm: `statusTones.info` (xanh dương, cho "Đang khởi tạo"); `WorkflowStepState` có thêm `creating`; kích thước `StatusChip prominent` theo BA.

Kiểm tra: targeted vitest 19 file, 161/161 PASS (cập nhật test hồ sơ 3 tab/footer, dòng phụ cây, stepper `creating`); `tsc` + `vite build` PASS; `git diff --check` PASS. Không chụp screenshot (BA kiểm tra trực tiếp).

Sai khác: không có. Ghi chú: `prominent` cũng dùng ở header chi tiết Người dùng (`UserChips`), nên badge ở đó cũng đổi từ 30px xuống 28px.

## Vòng BA review 2 (2026-12-02)

F20, F30: **PASS** (BA nghiệm thu). F26 tinh chỉnh tab Thông tin chung, chỉ trong `ProfileDialog`, không sửa Common UI:

- Lưới `DocumentFormGrid compact` (khoảng cách hàng 6px thay cho 12px); Divider sát hơn.
- Badge trạng thái nhân sự nằm cùng hàng với tiêu đề "Thông tin nhân sự" (bỏ ô Trạng thái nhân sự riêng).
- Alert hướng dẫn thu gọn (padding dọc nhỏ, chữ 13px).
- Ước tính nội dung tab ≈ 380px, nằm trong vùng nội dung của popup `min(560px, 100dvh-32px)`, nên ở 1366×768 tab không cần cuộn. Kích thước popup không đổi; tab Tổ chức, Vai trò & Kho, footer và logic giữ nguyên.

Kiểm tra: `account.test.tsx` 14/14 PASS; `tsc` + `vite build` PASS; `git diff --check` PASS. Chưa đo trên trình duyệt; BA kiểm tra trực tiếp.
